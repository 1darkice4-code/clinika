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
    const input = adminAppointmentSchema.parse(await request.json());
    const appointment = await createAdminAppointment(input, user.id);
    return jsonOk(
      { appointment: { id: appointment.id, publicNumber: appointment.publicNumber } },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
