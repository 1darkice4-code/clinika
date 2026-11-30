import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.financeReports);
    const { id } = await context.params;
    await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({ where: { id } });
      if (!expense) throw new NotFoundError("Расход не найден");
      await tx.expense.delete({ where: { id } });
      await writeAudit({
        tx,
        userId: user.id,
        action: "expense.delete",
        entityType: "Expense",
        entityId: id,
        description: `Удалён расход ${expense.amount} ₽`,
        beforeJson: {
          category: expense.category,
          amount: expense.amount,
          spentAt: expense.spentAt.toISOString()
        }
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
