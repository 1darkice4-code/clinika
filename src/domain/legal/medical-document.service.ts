import { writeAudit } from "@/domain/audit/audit.service";
import { appointmentCharge, formatRub } from "@/domain/finance/money";
import { formatClinicDate, formatClinicDateTime } from "@/lib/date-time";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  MEDICAL_DOCUMENT_VERSION,
  suggestedConsentKind,
  type MedicalDocumentContext,
  type MedicalDocumentKind
} from "./medical-documents";

/** Данные для печати договора и согласий по записи. Пустые поля печатаются линией. */
export async function loadDocumentContext(appointmentId: string) {
  const [appointment, settings] = await Promise.all([
    prisma.appointment.findFirst({
      where: { id: appointmentId, deletedAt: null },
      include: {
        client: true,
        service: { include: { category: { select: { slug: true } } } },
        specialist: { select: { firstName: true, lastName: true, position: true } },
        resource: { select: { name: true } },
        packageUsage: { select: { id: true } },
        signedDocuments: { orderBy: { signedAt: "desc" } }
      }
    }),
    prisma.clinicSettings.findFirst()
  ]);
  if (!appointment) throw new NotFoundError("Запись не найдена");
  const timezone = settings?.timezone ?? appointment.clinicTimezone;
  const coveredByPackage = Boolean(appointment.packageUsage);
  const charge = appointmentCharge({
    priceAtBooking: appointment.priceAtBooking,
    discountAmount: appointment.discountAmount,
    coveredByPackage
  });
  const client = appointment.client;
  const context: MedicalDocumentContext = {
    documentNumber: appointment.publicNumber,
    documentDate: formatClinicDate(new Date(), timezone),
    legalName: settings?.legalName ?? "",
    clinicName: settings?.clinicName ?? "",
    taxId: settings?.taxId ?? "",
    ogrn: settings?.ogrn ?? "",
    address: settings?.address ?? "",
    phone: settings?.phone ?? "",
    email: settings?.email ?? "",
    license: settings?.medicalLicense ?? "",
    signatoryName: settings?.signatoryName ?? "",
    signatoryPosition: settings?.signatoryPosition ?? "",
    signatoryBasis: settings?.signatoryBasis ?? "",
    patientName: [client.lastName, client.firstName].filter(Boolean).join(" "),
    // Дата рождения хранится как дата без времени — показываем её в UTC.
    patientBirthDate: client.birthDate ? formatClinicDate(client.birthDate, "UTC") : "",
    patientPhone: client.phone,
    serviceName: appointment.service.name,
    price: coveredByPackage
      ? "сеанс по абонементу, оплачен ранее"
      : appointment.priceAtBooking === null
        ? ""
        : formatRub(charge),
    visitDate: formatClinicDateTime(appointment.startsAtUtc, timezone),
    performer: appointment.specialist
      ? `${appointment.specialist.firstName} ${appointment.specialist.lastName}`.trim()
      : ""
  };
  const missingDetails = [
    !settings?.ogrn && "ОГРН",
    !settings?.medicalLicense && "лицензия",
    !settings?.signatoryName && "подписант"
  ].filter((item): item is string => Boolean(item));
  return {
    appointment,
    context,
    missingDetails,
    suggestedConsent: suggestedConsentKind({
      slug: appointment.service.slug,
      requiresResourceId: appointment.service.requiresResourceId,
      categorySlug: appointment.service.category?.slug
    })
  };
}

/** Отметить, что пациент подписал бумажный экземпляр. Повторная отметка не дублируется. */
export async function markDocumentSigned(
  appointmentId: string,
  kind: MedicalDocumentKind,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { id: appointmentId, deletedAt: null },
      select: { id: true, clientId: true, publicNumber: true }
    });
    if (!appointment) throw new NotFoundError("Запись не найдена");
    const existing = await tx.signedDocument.findFirst({
      where: { appointmentId, kind, version: MEDICAL_DOCUMENT_VERSION }
    });
    if (existing) return existing;
    const document = await tx.signedDocument.create({
      data: {
        kind,
        version: MEDICAL_DOCUMENT_VERSION,
        clientId: appointment.clientId,
        appointmentId,
        createdByUserId: userId
      }
    });
    await writeAudit({
      tx,
      userId,
      action: "document.signed",
      entityType: "Appointment",
      entityId: appointmentId,
      description: `Подписан документ «${kind}» (версия ${MEDICAL_DOCUMENT_VERSION}) по записи ${appointment.publicNumber}`
    });
    return document;
  });
}

/** Снять ошибочную отметку о подписании. */
export async function removeSignedDocument(
  appointmentId: string,
  documentId: string,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const document = await tx.signedDocument.findFirst({
      where: { id: documentId, appointmentId }
    });
    if (!document) throw new NotFoundError("Отметка не найдена");
    await tx.signedDocument.delete({ where: { id: document.id } });
    await writeAudit({
      tx,
      userId,
      action: "document.unsigned",
      entityType: "Appointment",
      entityId: appointmentId,
      description: `Снята отметка о подписании «${document.kind}»`
    });
  });
}
