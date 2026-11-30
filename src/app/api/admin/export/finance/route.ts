import { z } from "zod";
import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import {
  ACCOUNTANT_EXPORTS,
  accountantExportLabels,
  buildAccountantExport
} from "@/domain/finance/accountant-export";
import { requireUser } from "@/lib/admin-route";
import { jsonError } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД");
const schema = z
  .object({ type: z.enum(ACCOUNTANT_EXPORTS), from: dateKey, to: dateKey })
  .refine((value) => value.from <= value.to, {
    message: "Начало периода позже конца",
    path: ["to"]
  });

/** Выгрузка для бухгалтера — только владелец. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(permissions.financeReports);
    const params = new URL(request.url).searchParams;
    const input = schema.parse({
      type: params.get("type"),
      from: params.get("from"),
      to: params.get("to")
    });
    const { filename, csv } = await buildAccountantExport(
      input.type,
      input.from,
      input.to,
      await clinicTimezone()
    );
    await writeAudit({
      tx: prisma,
      userId: user.id,
      action: "finance.export",
      entityType: "Finance",
      description: `Выгрузка «${accountantExportLabels[input.type]}» за ${input.from} — ${input.to}`
    });
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=${filename}`
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
