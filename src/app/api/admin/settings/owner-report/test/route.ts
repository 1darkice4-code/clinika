import { permissions } from "@/config/permissions";
import { sendOwnerReportTest } from "@/domain/reports/owner-report";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Отправить владельцу итоги сегодняшнего дня прямо сейчас. */
export async function POST() {
  try {
    await requireUser(permissions.financeReports);
    await sendOwnerReportTest();
    return jsonOk({ sent: true });
  } catch (error) {
    return jsonError(error);
  }
}
