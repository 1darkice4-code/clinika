import { Prisma } from "@prisma/client/index";
import { writeAudit } from "@/domain/audit/audit.service";
import { formatRub } from "@/domain/finance/money";
import { monthLabel, monthRange } from "@/domain/finance/period";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { payrollLine, visitValue } from "./payroll";

/** Зарплата за месяц: оклад плюс процент от оказанных визитов; отметка о выплате. */
export async function loadPayroll(month: string, timezone: string) {
  const { startUtc, endUtc } = monthRange(month, timezone);
  const [specialists, visits, payouts] = await Promise.all([
    prisma.specialist.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
    prisma.appointment.findMany({
      where: {
        deletedAt: null,
        status: "COMPLETED",
        specialistId: { not: null },
        startsAtUtc: { gte: startUtc, lt: endUtc }
      },
      select: {
        specialistId: true,
        priceAtBooking: true,
        discountAmount: true,
        packageUsage: { select: { package: { select: { price: true, totalSessions: true } } } }
      }
    }),
    prisma.expense.findMany({
      where: { payrollMonth: month, payrollSpecialistId: { not: null } },
      select: { id: true, payrollSpecialistId: true, amount: true, spentAt: true }
    })
  ]);

  return specialists.map((specialist) => {
    const own = visits.filter((visit) => visit.specialistId === specialist.id);
    const revenue = own.reduce(
      (sum, visit) =>
        sum +
        visitValue({
          priceAtBooking: visit.priceAtBooking,
          discountAmount: visit.discountAmount,
          package: visit.packageUsage?.package ?? null
        }),
      0
    );
    return {
      specialist,
      visits: own.length,
      revenue,
      ...payrollLine({
        commissionPercent: specialist.commissionPercent,
        salaryFixed: specialist.salaryFixed,
        revenue
      }),
      payout: payouts.find((item) => item.payrollSpecialistId === specialist.id) ?? null
    };
  });
}

/** Провести выплату: расход «Зарплата» на сумму к выплате. Повторно за тот же месяц нельзя. */
export async function payoutPayroll(
  specialistId: string,
  month: string,
  timezone: string,
  userId: string
) {
  const row = (await loadPayroll(month, timezone)).find(
    (item) => item.specialist.id === specialistId
  );
  if (!row) throw new NotFoundError("Специалист не найден");
  if (row.payout) throw new ConflictError("Выплата за этот месяц уже проведена");
  if (row.total <= 0) throw new ValidationError("За этот месяц нечего выплачивать");
  const name = `${row.specialist.firstName} ${row.specialist.lastName}`.trim();
  try {
    return await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          category: "SALARY",
          amount: row.total,
          spentAt: new Date(),
          description: `Зарплата: ${name}, ${monthLabel(month)}`,
          createdByUserId: userId,
          payrollSpecialistId: specialistId,
          payrollMonth: month
        }
      });
      await writeAudit({
        tx,
        userId,
        action: "payroll.payout",
        entityType: "Specialist",
        entityId: specialistId,
        description: `Выплата за ${monthLabel(month)}: ${formatRub(row.total)}`
      });
      return expense;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("Выплата за этот месяц уже проведена");
    }
    throw error;
  }
}

export async function cancelPayrollPayout(specialistId: string, month: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const expense = await tx.expense.findFirst({
      where: { payrollSpecialistId: specialistId, payrollMonth: month }
    });
    if (!expense) throw new NotFoundError("Выплата не найдена");
    await tx.expense.delete({ where: { id: expense.id } });
    await writeAudit({
      tx,
      userId,
      action: "payroll.payout.cancel",
      entityType: "Specialist",
      entityId: specialistId,
      description: `Отменена выплата за ${monthLabel(month)}: ${formatRub(expense.amount)}`
    });
  });
}
