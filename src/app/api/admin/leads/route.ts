import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { adminLeadSchema, createAdminLead } from "@/domain/crm/lead-admin.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Обращение без записи из CRM. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.leadsWrite);
    const body = await request.json();
    const input = adminLeadSchema.parse({ ...body, comment: body.comment, internalComment: body.internalComment ?? body.comment });
    const lead = await createAdminLead(input, user.id, await clinicTimezone());
    return jsonOk({ leadId: lead.id, publicNumber: lead.publicNumber, lead: { id: lead.id, publicNumber: lead.publicNumber } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
