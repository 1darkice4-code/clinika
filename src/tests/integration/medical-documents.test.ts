import { afterAll, describe, expect, it } from "vitest";
import {
  loadDocumentContext,
  markDocumentSigned,
  removeSignedDocument
} from "@/domain/legal/medical-document.service";
import { MEDICAL_DOCUMENT_VERSION } from "@/domain/legal/medical-documents";
import { prisma } from "@/lib/prisma";

// Печать документов по записи и отметки о подписании — на настоящей БД.
describe.skipIf(!process.env.DATABASE_URL)("medical documents", () => {
  const phone = "+7 (999) 740-00-01";
  const ids: { client?: string; appointment?: string } = {};

  afterAll(async () => {
    if (ids.client) {
      await prisma.signedDocument.deleteMany({ where: { clientId: ids.client } });
      await prisma.appointment.deleteMany({ where: { clientId: ids.client } });
      await prisma.client.deleteMany({ where: { id: ids.client } });
    }
  });

  it("fills the patient and visit and records a signature once", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const service = await prisma.service.findFirstOrThrow({ where: { slug: "laser-underarms" } });
    const client = await prisma.client.create({
      data: {
        firstName: "Анна",
        lastName: "Тестова",
        phone,
        normalizedPhone: "+79997400001",
        birthDate: new Date("1990-02-01T00:00:00Z")
      }
    });
    ids.client = client.id;
    const appointment = await prisma.appointment.create({
      data: {
        publicNumber: `A-D${Date.now().toString(36).slice(-7).toUpperCase()}`,
        clientId: client.id,
        serviceId: service.id,
        startsAtUtc: new Date("2030-03-01T06:00:00Z"),
        endsAtUtc: new Date("2030-03-01T06:15:00Z"),
        clinicTimezone: "Asia/Chita",
        priceAtBooking: 1490,
        discountAmount: 447,
        status: "CONFIRMED",
        creationMethod: "ADMIN"
      }
    });
    ids.appointment = appointment.id;

    const { context, suggestedConsent } = await loadDocumentContext(appointment.id);
    expect(context.patientName).toBe("Тестова Анна");
    expect(context.patientBirthDate).toBe("01.02.1990");
    expect(context.documentNumber).toBe(appointment.publicNumber);
    expect(context.price.replace(/ /g, " ")).toBe("1 043 ₽");
    expect(context.visitDate).toContain("01.03.2030");
    expect(suggestedConsent).toBe("consent-laser");

    const first = await markDocumentSigned(appointment.id, "contract", staff.id);
    const again = await markDocumentSigned(appointment.id, "contract", staff.id);
    expect(again.id).toBe(first.id);
    expect(first.version).toBe(MEDICAL_DOCUMENT_VERSION);
    expect(first.clientId).toBe(client.id);

    await removeSignedDocument(appointment.id, first.id, staff.id);
    expect(await prisma.signedDocument.count({ where: { appointmentId: appointment.id } })).toBe(0);
  });
});
