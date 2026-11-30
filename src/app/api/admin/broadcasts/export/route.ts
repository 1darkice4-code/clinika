import Papa from "papaparse";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { loadSegment, parseSegment } from "@/domain/retention/segment";
import { requireUser } from "@/lib/admin-route";
import { jsonError } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Выгрузка сегмента рассылки в CSV (имя, телефон, последний визит) для сервиса SMS-рассылок. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(permissions.clientsExport);
    const params = Object.fromEntries(new URL(request.url).searchParams.entries());
    const filters = parseSegment(params);
    const recipients = await loadSegment(filters, 5000);
    await writeAudit({
      tx: prisma,
      userId: user.id,
      action: "broadcast.export",
      entityType: "Client",
      description: `Выгрузка сегмента для рассылки: ${recipients.length} клиентов`,
      afterJson: filters
    });
    const csv = Papa.unparse(
      recipients.map((recipient) => ({
        name: recipient.name,
        phone: recipient.phone,
        lastVisit: recipient.lastVisitAt ? recipient.lastVisitAt.toISOString().slice(0, 10) : "",
        marketingConsent: recipient.hasMarketingConsent ? "yes" : "no"
      }))
    );
    return new Response(`﻿${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=segment.csv"
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
