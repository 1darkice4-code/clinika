import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import {
  createAdminAppointment,
  createAdminAppointmentSchema
} from "@/domain/booking/admin-booking.service";
import { jsonError, jsonOk } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.appointmentsWrite);
    const input = createAdminAppointmentSchema.parse(await request.json());
    const appointment = await createAdminAppointment(input, user!);
    return jsonOk({ appointmentId: appointment.id, publicNumber: appointment.publicNumber });
  } catch (error) {
    return jsonError(error);
  }
}
