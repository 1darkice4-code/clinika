import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  commissionPercent: z.number().int().min(0).max(100),
  salaryFixed: z.number().int().min(0).max(10_000_000)
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ specialistId: string }> }
) {
  try {
    const user = await requireUser(permissions.payrollManage);
    const { specialistId } = await context.params;
    const input = schema.parse(await request.json());
    await prisma.$transaction(async (tx) => {
      const specialist = await tx.specialist.findUnique({ where: { id: specialistId } });
      if (!specialist) throw new NotFoundError("Специалист не найден");
      await tx.specialist.update({ where: { id: specialistId }, data: input });
      await writeAudit({
        tx,
        userId: user.id,
        action: "payroll.update",
        entityType: "Specialist",
        entityId: specialistId,
        description: `Условия оплаты: ${input.commissionPercent}% + ${input.salaryFixed} ₽`,
        beforeJson: {
          commissionPercent: specialist.commissionPercent,
          salaryFixed: specialist.salaryFixed
        },
        afterJson: input
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
