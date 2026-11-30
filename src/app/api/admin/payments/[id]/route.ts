import { z } from "zod";
import { permissions } from "@/config/permissions";
import { voidPayment } from "@/domain/finance/payment.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({ reason: z.string().trim().min(3, "Укажите причину отмены").max(300) });

/** Отмена ошибочно внесённого платежа: строка остаётся в истории, но не участвует в итогах. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const { id } = await context.params;
    const { reason } = schema.parse(await request.json());
    await prisma.$transaction((tx) => voidPayment(tx, id, reason, user.id));
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
