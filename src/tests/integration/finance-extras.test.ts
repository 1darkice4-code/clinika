import { afterAll, describe, expect, it } from "vitest";
import { buildAccountantExport } from "@/domain/finance/accountant-export";
import { allocateAdvance, recordPayment } from "@/domain/finance/payment.service";
import { cancelPayrollPayout, loadPayroll, payoutPayroll } from "@/domain/payroll/payroll.service";
import { formatDateInTimezone } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

// Выплата зарплаты, зачёт аванса и выгрузка для бухгалтера — на настоящей БД.
describe.skipIf(!process.env.DATABASE_URL)("finance extras", () => {
  const phones = ["+79997500001", "+79997500002"];
  const clientIds: string[] = [];
  const month = "2031-05";
  let specialistId = "";
  let originalTerms = { commissionPercent: 0, salaryFixed: 0 };

  afterAll(async () => {
    await prisma.expense.deleteMany({ where: { payrollMonth: month } });
    await prisma.payment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.appointment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    if (specialistId) {
      await prisma.specialist.update({ where: { id: specialistId }, data: originalTerms });
    }
  });

  it("pays salary once per month and can undo it", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const specialist = await prisma.specialist.findFirstOrThrow({ where: { deletedAt: null } });
    specialistId = specialist.id;
    originalTerms = {
      commissionPercent: specialist.commissionPercent,
      salaryFixed: specialist.salaryFixed
    };
    await prisma.specialist.update({ where: { id: specialist.id }, data: { salaryFixed: 30000 } });

    const expense = await payoutPayroll(specialist.id, month, "Asia/Chita", staff.id);
    expect(expense.category).toBe("SALARY");
    expect(expense.amount).toBe(30000);
    await expect(payoutPayroll(specialist.id, month, "Asia/Chita", staff.id)).rejects.toThrow(
      /уже проведена/
    );
    const row = (await loadPayroll(month, "Asia/Chita")).find(
      (item) => item.specialist.id === specialist.id
    );
    expect(row?.payout?.amount).toBe(30000);

    await cancelPayrollPayout(specialist.id, month, staff.id);
    expect(await prisma.expense.count({ where: { payrollMonth: month } })).toBe(0);
  });

  it("applies a client's advance to a visit and exports payments for the accountant", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const service = await prisma.service.findFirstOrThrow({
      where: { slug: "cosmetologist-consultation" }
    });
    const [owner, other] = await Promise.all(
      phones.map((phone, index) =>
        prisma.client.create({
          data: {
            firstName: index ? "Чужой" : "Аванс",
            lastName: "Тестовый",
            phone,
            normalizedPhone: phone
          }
        })
      )
    );
    clientIds.push(owner!.id, other!.id);
    const visit = await prisma.appointment.create({
      data: {
        publicNumber: `A-F${Date.now().toString(36).slice(-7).toUpperCase()}`,
        clientId: owner!.id,
        serviceId: service.id,
        startsAtUtc: new Date("2031-05-10T02:00:00Z"),
        endsAtUtc: new Date("2031-05-10T02:30:00Z"),
        clinicTimezone: "Asia/Chita",
        priceAtBooking: 2000,
        status: "CONFIRMED",
        creationMethod: "ADMIN"
      }
    });
    const advance = await prisma.$transaction((tx) =>
      recordPayment(
        tx,
        {
          clientId: owner!.id,
          method: "CASH",
          amount: 2000,
          kind: "PAYMENT",
          paidOn: "",
          comment: ""
        },
        staff.id,
        "Asia/Chita"
      )
    );
    const foreign = await prisma.$transaction((tx) =>
      recordPayment(
        tx,
        {
          clientId: other!.id,
          method: "CARD",
          amount: 500,
          kind: "PAYMENT",
          paidOn: "",
          comment: ""
        },
        staff.id,
        "Asia/Chita"
      )
    );

    await expect(
      prisma.$transaction((tx) => allocateAdvance(tx, foreign.id, visit.id, staff.id))
    ).rejects.toThrow(/другого клиента/);
    const allocated = await prisma.$transaction((tx) =>
      allocateAdvance(tx, advance.id, visit.id, staff.id)
    );
    expect(allocated.appointmentId).toBe(visit.id);
    await expect(
      prisma.$transaction((tx) => allocateAdvance(tx, advance.id, visit.id, staff.id))
    ).rejects.toThrow(/не аванс/);

    const day = formatDateInTimezone(advance.paidAt, "Asia/Chita");
    const { csv, filename } = await buildAccountantExport("payments", day, day, "Asia/Chita");
    expect(filename).toBe(`oplaty_${day}_${day}.csv`);
    expect(csv).toContain(`Запись ${visit.publicNumber}`);
    expect(csv).toContain("Тестовый Чужой");
  });
});
