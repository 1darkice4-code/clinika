import { z } from "zod";
import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { cancelPayrollPayout, payoutPayroll } from "@/domain/payroll/payroll.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

const schema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, "Месяц в формате ГГГГ-ММ") });

/** Провести выплату зарплаты специалисту за месяц — расходом «Зарплата». */
export async function POST(
  request: Request,
  context: { params: Promise<{ specialistId: string }> }
) {
  try {
    const user = await requireUser(permissions.payrollManage);
    const { specialistId } = await context.params;
    const { month } = schema.parse(await request.json());
    const expense = await payoutPayroll(specialistId, month, await clinicTimezone(), user.id);
    return jsonOk({ expense: { id: expense.id, amount: expense.amount } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

/** Отменить ошибочно проведённую выплату. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ specialistId: string }> }
) {
  try {
    const user = await requireUser(permissions.payrollManage);
    const { specialistId } = await context.params;
    const { month } = schema.parse({ month: new URL(request.url).searchParams.get("month") });
    await cancelPayrollPayout(specialistId, month, user.id);
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
