import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { adminSlotQuerySchema, getAdminSlots } from "@/domain/booking/admin-booking.service";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.appointmentsWrite);
    const url = new URL(request.url);
    const input = adminSlotQuerySchema.parse(Object.fromEntries(url.searchParams.entries()));
    const { timezone, slots } = await getAdminSlots(input);
    const formatter = new Intl.DateTimeFormat("ru-RU", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit"
    });
    return jsonOk({
      timezone,
      slots: slots.map((slot) => ({
        startsAtUtc: slot.startsAtUtc.toISOString(),
        available: slot.available,
        label: formatter.format(slot.startsAtUtc)
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}
