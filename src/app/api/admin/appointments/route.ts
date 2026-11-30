import { createAdminAppointmentSchema, getAdminSlotSettings } from "@/domain/booking/admin-panel-booking";
import { formatDateInTimezone } from "@/lib/date-time";
import { permissions } from "@/config/permissions";
import {
  adminAppointmentSchema,
  createAdminAppointment
} from "@/domain/booking/admin-booking.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const body = await request.json();
    let payload = body;
    if (body.startsAtUtc) {
      const panel = createAdminAppointmentSchema.parse(body);
      const settings = await getAdminSlotSettings();
      const date = formatDateInTimezone(new Date(panel.startsAtUtc), settings.timezone);
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: settings.timezone, hour: "2-digit", minute: "2-digit", hour12: false
      }).format(new Date(panel.startsAtUtc));
      payload = { ...body, date, time, internalComment: panel.comment };
    }
    const input = adminAppointmentSchema.parse(payload);
    const appointment = await createAdminAppointment(input, user.id);
    return jsonOk(
      { appointmentId: appointment.id, publicNumber: appointment.publicNumber, appointment: { id: appointment.id, publicNumber: appointment.publicNumber } },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
