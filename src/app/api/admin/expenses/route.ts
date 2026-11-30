import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { EXPENSE_CATEGORIES } from "@/domain/finance/money";
import { requireUser } from "@/lib/admin-route";
import { localDateTimeToUtc } from "@/lib/date-time";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.number().int().positive("Сумма должна быть больше нуля").max(100_000_000),
  spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите дату"),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  channelId: z.string().min(1).nullable().optional()
});

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.financeReports);
    const input = schema.parse(await request.json());
    if (input.channelId && input.category !== "MARKETING") {
      throw new ValidationError("Канал указывается только для расходов на рекламу");
    }
    const timezone = await clinicTimezone();
    const expense = await prisma.$transaction(async (tx) => {
      if (input.channelId) {
        const channel = await tx.marketingChannel.findUnique({ where: { id: input.channelId } });
        if (!channel) throw new NotFoundError("Рекламный канал не найден");
      }
      const created = await tx.expense.create({
        data: {
          category: input.category,
          amount: input.amount,
          spentAt: localDateTimeToUtc(input.spentOn, "12:00", timezone),
          description: input.description || null,
          channelId: input.channelId ?? null,
          createdByUserId: user.id
        }
      });
      await writeAudit({
        tx,
        userId: user.id,
        action: "expense.create",
        entityType: "Expense",
        entityId: created.id,
        description: `Расход ${input.amount} ₽`
      });
      return created;
    });
    return jsonOk({ expense: { id: expense.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
