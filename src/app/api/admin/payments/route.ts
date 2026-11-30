import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { paymentSchema, recordPayment } from "@/domain/finance/payment.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const input = paymentSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    const payment = await prisma.$transaction((tx) => recordPayment(tx, input, user.id, timezone));
    return jsonOk({ payment: { id: payment.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
