import { afterAll, describe, expect, it } from "vitest";
import { createAppointment } from "@/domain/booking/booking.service";
import { createAdminLead } from "@/domain/crm/lead-admin.service";
import { LEGAL_DOCUMENT_VERSION } from "@/domain/legal/legal-documents";
import { CURRENT_PROMO } from "@/domain/promo/current-promo";
import { LASER_COMBO_SLUGS } from "@/domain/service/laser-combo";
import { getSlotGrid } from "@/domain/schedule/schedule.service";
import { addDaysToDateKey, nextDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

// Обращение без записи, скидка по ссылке акции и оператор лазера — на настоящей БД.
describe.skipIf(!process.env.DATABASE_URL)("crm daily work", () => {
  const phones = ["+7 (999) 720-00-01", "+7 (999) 720-00-02"];
  const normalized = phones.map((phone) => `+7${phone.replace(/\D/g, "").slice(1)}`);

  afterAll(async () => {
    const clients = await prisma.client.findMany({
      where: { normalizedPhone: { in: normalized } },
      select: { id: true, firstAttributionId: true }
    });
    const clientIds = clients.map((client) => client.id);
    const leads = await prisma.lead.findMany({
      where: { clientId: { in: clientIds } },
      select: { id: true, attributionId: true }
    });
    const appointments = await prisma.appointment.findMany({
      where: { clientId: { in: clientIds } },
      select: { id: true, attributionId: true }
    });
    const leadIds = leads.map((lead) => lead.id);
    const appointmentIds = appointments.map((item) => item.id);
    await prisma.task.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.leadStatusHistory.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
    await prisma.notification.deleteMany({ where: { appointmentId: { in: appointmentIds } } });
    await prisma.appointmentStatusHistory.deleteMany({
      where: { appointmentId: { in: appointmentIds } }
    });
    await prisma.appointment.deleteMany({ where: { id: { in: appointmentIds } } });
    await prisma.consent.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    const attributionIds = [
      ...clients.map((client) => client.firstAttributionId),
      ...leads.map((lead) => lead.attributionId),
      ...appointments.map((item) => item.attributionId)
    ].filter((value): value is string => Boolean(value));
    await prisma.uTMAttribution.deleteMany({ where: { id: { in: attributionIds } } });
  });

  it("takes an inquiry without a booking and sets a call-back task", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const lead = await createAdminLead(
      {
        newClient: { firstName: "Тест Обращение", phone: phones[0]! },
        comment: "Спрашивала про курс",
        status: "IN_PROGRESS",
        nextContactDate: "2030-01-15",
        nextContactTime: "11:30"
      },
      staff.id,
      "Asia/Chita"
    );
    expect(lead.status).toBe("IN_PROGRESS");
    expect(lead.nextContactAt?.toISOString()).toBe("2030-01-15T02:30:00.000Z");
    const history = await prisma.leadStatusHistory.findMany({
      where: { leadId: lead.id },
      orderBy: { createdAt: "asc" }
    });
    expect(history.map((item) => item.toStatus)).toEqual(["NEW", "IN_PROGRESS"]);
    const task = await prisma.task.findFirstOrThrow({ where: { leadId: lead.id } });
    expect(task.assignedUserId).toBe(staff.id);
    expect(task.dueAt?.toISOString()).toBe("2030-01-15T02:30:00.000Z");

    // Тот же телефон — та же карточка клиента.
    const again = await createAdminLead(
      { newClient: { firstName: "Другое имя", phone: phones[0]! }, status: "NEW" },
      staff.id,
      "Asia/Chita"
    );
    expect(again.clientId).toBe(lead.clientId);
  });

  it("applies the promo discount and the sole laser operator to a site booking", async () => {
    const zone = await prisma.service.findFirstOrThrow({
      where: {
        requiresResourceId: { not: null },
        isActive: true,
        deletedAt: null,
        priceExact: { gt: 0 },
        slug: { notIn: [...LASER_COMBO_SLUGS] }
      }
    });
    const settings = await prisma.clinicSettings.findFirstOrThrow({ select: { timezone: true } });
    const dateFrom = nextDateInTimezone(new Date(), settings.timezone);
    const { slots } = await getSlotGrid({
      serviceId: zone.id,
      dateFrom,
      dateTo: addDaysToDateKey(dateFrom, 13)
    });
    const free = slots.filter((slot) => slot.available);
    // Середина диапазона: другие тесты берут окна с начала и с конца.
    const slot = free[Math.floor(free.length / 2)];
    expect(slot, "expected a free laser slot").toBeTruthy();

    const appointment = await createAppointment({
      serviceId: zone.id,
      startsAtUtc: slot!.startsAtUtc.toISOString(),
      name: "Тест Акция",
      phone: phones[1]!,
      personalDataConsentAccepted: true,
      marketingConsentAccepted: false,
      legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
      utmCampaign: CURRENT_PROMO.code,
      idempotencyKey: `test-promo-${slot!.startsAtUtc.getTime()}`
    });
    expect(appointment.discountAmount).toBe(
      Math.round((zone.priceExact! * CURRENT_PROMO.firstSessionDiscountPercent) / 100)
    );

    const operators = await prisma.resourceOperator.findMany({
      where: {
        resourceId: zone.requiresResourceId!,
        isActive: true,
        specialist: { isActive: true, deletedAt: null }
      },
      select: { specialistId: true }
    });
    if (operators.length === 1) expect(appointment.specialistId).toBe(operators[0]!.specialistId);
    else expect(appointment.specialistId).toBeNull();
  });
});
