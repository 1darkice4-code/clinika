import { afterAll, describe, expect, it } from "vitest";
import {
  adminScheduleSettings,
  createAdminAppointment
} from "@/domain/booking/admin-booking.service";
import { appointmentBalance } from "@/domain/finance/money";
import { recordPayment, voidPayment } from "@/domain/finance/payment.service";
import {
  revertPackageUsage,
  sellPackage,
  applyPackageToAppointment
} from "@/domain/package/package.service";
import { getSlotGrid } from "@/domain/schedule/schedule.service";
import { addDaysToDateKey, formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

// Сквозная проверка CRM: запись из админки, промокод, абонемент и оплаты на настоящей БД.
describe.skipIf(!process.env.DATABASE_URL)("crm suite", () => {
  const phones = [
    "+7 (999) 710-00-01",
    "+7 (999) 710-00-02",
    "+7 (999) 710-00-03",
    "+7 (999) 710-00-04"
  ];
  const promoCode = `ITEST${Date.now().toString().slice(-6)}`;
  let timezone = "Asia/Chita";

  afterAll(async () => {
    const clients = await prisma.client.findMany({
      where: {
        normalizedPhone: { in: phones.map((phone) => `+7${phone.replace(/\D/g, "").slice(1)}`) }
      },
      select: { id: true, firstAttributionId: true }
    });
    const clientIds = clients.map((client) => client.id);
    const appointments = await prisma.appointment.findMany({
      where: { clientId: { in: clientIds } },
      select: { id: true, attributionId: true }
    });
    const appointmentIds = appointments.map((item) => item.id);
    await prisma.payment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.packageUsage.deleteMany({ where: { appointmentId: { in: appointmentIds } } });
    await prisma.clientPackage.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.notification.deleteMany({ where: { appointmentId: { in: appointmentIds } } });
    await prisma.appointment.deleteMany({ where: { id: { in: appointmentIds } } });
    await prisma.consent.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    const attributionIds = [
      ...clients.map((client) => client.firstAttributionId),
      ...appointments.map((item) => item.attributionId)
    ].filter((value): value is string => Boolean(value));
    await prisma.uTMAttribution.deleteMany({ where: { id: { in: attributionIds } } });
    await prisma.promoCode.deleteMany({ where: { code: promoCode } });
  });

  async function freeSlots(serviceId: string, specialistId?: string) {
    const settings = await prisma.clinicSettings.findFirstOrThrow();
    timezone = settings.timezone;
    const dateFrom = addDaysToDateKey(formatDateInTimezone(new Date(), timezone), 1);
    const { slots } = await getSlotGrid(
      { serviceId, specialistId, dateFrom, dateTo: addDaysToDateKey(dateFrom, 13) },
      { settings: adminScheduleSettings(settings) }
    );
    // С конца диапазона: другие интеграционные тесты берут первые свободные окна, а файлы идут параллельно.
    return slots
      .filter((slot) => slot.available)
      .reverse()
      .map((slot) => {
        const local = new Intl.DateTimeFormat("en-GB", {
          timeZone: timezone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23"
        }).format(slot.startsAtUtc);
        return { date: formatDateInTimezone(slot.startsAtUtc, timezone), time: local };
      });
  }

  it("books from the CRM, blocks overlaps and applies promo codes", async () => {
    const link = await prisma.specialistService.findFirstOrThrow({
      where: {
        isActive: true,
        service: {
          isActive: true,
          deletedAt: null,
          requiresResourceId: null,
          priceExact: { gt: 0 }
        }
      },
      include: { service: true }
    });
    const slots = await freeSlots(link.serviceId, link.specialistId);
    expect(slots.length).toBeGreaterThan(2);

    const first = await createAdminAppointment(
      {
        newClient: { firstName: "Тест Админ", phone: phones[0]! },
        serviceId: link.serviceId,
        specialistId: link.specialistId,
        date: slots[0]!.date,
        time: slots[0]!.time,
        allowOffGrid: false,
        status: "CONFIRMED"
      },
      null
    );
    expect(first.creationMethod).toBe("ADMIN");
    expect(first.status).toBe("CONFIRMED");

    await expect(
      createAdminAppointment(
        {
          newClient: { firstName: "Тест Пересечение", phone: phones[1]! },
          serviceId: link.serviceId,
          specialistId: link.specialistId,
          date: slots[0]!.date,
          time: slots[0]!.time,
          allowOffGrid: true,
          status: "CONFIRMED"
        },
        null
      )
    ).rejects.toThrow(/занято/);

    await prisma.promoCode.create({
      data: { code: promoCode, discountType: "PERCENT", discountValue: 10, isActive: true }
    });
    const withPromo = await createAdminAppointment(
      {
        newClient: { firstName: "Тест Промо", phone: phones[1]! },
        serviceId: link.serviceId,
        specialistId: link.specialistId,
        date: slots[2]!.date,
        time: slots[2]!.time,
        allowOffGrid: false,
        status: "CONFIRMED",
        promoCode: promoCode.toLowerCase()
      },
      null
    );
    expect(withPromo.discountAmount).toBe(Math.round((link.service.priceExact! * 10) / 100));
  });

  it("sells a package, deducts sessions safely and records payments", async () => {
    const staff = (await prisma.user.findFirstOrThrow({ select: { id: true } })).id;
    const laser = await prisma.service.findFirstOrThrow({
      where: { requiresResourceId: { not: null }, isActive: true, deletedAt: null }
    });
    const slots = await freeSlots(laser.id);
    expect(slots.length).toBeGreaterThan(3);

    const book = (index: number) =>
      createAdminAppointment(
        {
          ...(index === 0 ? { newClient: { firstName: "Тест Абонемент", phone: phones[2]! } } : {}),
          ...(index > 0 ? { clientId: clientIdRef.value } : {}),
          serviceId: laser.id,
          date: slots[index * 2]!.date,
          time: slots[index * 2]!.time,
          allowOffGrid: false,
          status: "CONFIRMED"
        },
        null
      );
    const clientIdRef = { value: "" };
    const a1 = await book(0);
    clientIdRef.value = a1.clientId;
    const a2 = await book(1);
    const a3 = await book(2);

    const clientPackage = await prisma.$transaction((tx) =>
      sellPackage(
        tx,
        {
          clientId: a1.clientId,
          serviceId: laser.id,
          totalSessions: 2,
          price: 5000,
          payment: { method: "CARD", amount: 5000 }
        },
        staff,
        timezone
      )
    );
    await prisma.$transaction((tx) => applyPackageToAppointment(tx, a1.id, clientPackage.id, null));
    await prisma.$transaction((tx) => applyPackageToAppointment(tx, a2.id, clientPackage.id, null));
    expect(
      (await prisma.clientPackage.findUniqueOrThrow({ where: { id: clientPackage.id } })).status
    ).toBe("COMPLETED");
    await expect(
      prisma.$transaction((tx) => applyPackageToAppointment(tx, a3.id, clientPackage.id, null))
    ).rejects.toThrow(/не активен/);

    await prisma.$transaction((tx) => revertPackageUsage(tx, a2.id, staff));
    expect(
      (await prisma.clientPackage.findUniqueOrThrow({ where: { id: clientPackage.id } })).status
    ).toBe("ACTIVE");

    const payment = await prisma.$transaction((tx) =>
      recordPayment(
        tx,
        {
          clientId: a3.clientId,
          appointmentId: a3.id,
          kind: "PAYMENT",
          method: "CASH",
          amount: 1000
        },
        staff,
        timezone
      )
    );
    const payments = await prisma.payment.findMany({ where: { appointmentId: a3.id } });
    expect(
      appointmentBalance({
        priceAtBooking: a3.priceAtBooking,
        discountAmount: 0,
        coveredByPackage: false,
        payments
      }).paid
    ).toBe(1000);
    await prisma.$transaction((tx) => voidPayment(tx, payment.id, "ошибка кассира", staff));
    const afterVoid = await prisma.payment.findMany({ where: { appointmentId: a3.id } });
    expect(
      appointmentBalance({
        priceAtBooking: a3.priceAtBooking,
        discountAmount: 0,
        coveredByPackage: false,
        payments: afterVoid
      }).paid
    ).toBe(0);
  });
});
