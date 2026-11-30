import { z } from "zod";
import { permissions } from "@/config/permissions";
import { allocateAdvance } from "@/domain/finance/payment.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({ appointmentId: z.string().min(1) });

/** Зачесть аванс клиента в визит. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const { id } = await context.params;
    const { appointmentId } = schema.parse(await request.json());
    const payment = await prisma.$transaction((tx) =>
      allocateAdvance(tx, id, appointmentId, user.id)
    );
    return jsonOk({ payment: { id: payment.id, appointmentId: payment.appointmentId } });
  } catch (error) {
    return jsonError(error);
  }
}
