import { z } from "zod";
import { permissions } from "@/config/permissions";
import { cancelCertificate } from "@/domain/finance/gift-certificate.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

const schema = z.object({ reason: z.string().trim().min(2, "Укажите причину").max(300) });

/** Отменить сертификат без погашений: оплата за него отменяется (деньги вернули). */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const { id } = await context.params;
    const { reason } = schema.parse(await request.json());
    await cancelCertificate(id, reason, user.id);
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
