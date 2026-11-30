import { afterAll, describe, expect, it } from "vitest";
import { createPanelAppointment as createAdminAppointment, getAdminSlots } from "@/domain/booking/admin-panel-booking";
import { formatDateInTimezone } from "@/lib/date-time";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

// Запись из CRM: сразу подтверждена, клиент находится по телефону, слот нельзя занять дважды.
describe.skipIf(!process.env.DATABASE_URL)("admin booking", () => {
  const appointmentIds: string[] = [];
  const phone = "+7 (999) 700-00-88";

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: appointmentIds } } });
    await prisma.appointment.deleteMany({ where: { id: { in: appointmentIds } } });
    await prisma.client.deleteMany({ where: { normalizedPhone: "+79997000088" } });
  });

  it("creates a confirmed appointment and rejects a second one for the same slot", async () => {
    const link = await prisma.specialistService.findFirstOrThrow({
      where: {
        isActive: true,
        specialist: { isActive: true, deletedAt: null },
        service: { isActive: true, deletedAt: null, requiresResourceId: null }
      }
    });
    const owner = await prisma.user.findFirstOrThrow({ where: { email: "owner@clinika.test" } });
    const user = { id: owner.id, email: owner.email, name: owner.name, roles: ["OWNER"], permissions: [] };
    const settings = await prisma.clinicSettings.findFirstOrThrow({ select: { timezone: true } });

    // Ищем ближайший день со свободным окном (сегодня может быть выходной или всё занято).
    let free: Date | undefined;
    for (let offset = 1; offset <= 14 && !free; offset += 1) {
      const date = formatDateInTimezone(new Date(Date.now() + offset * 86_400_000), settings.timezone);
      const { slots } = await getAdminSlots({ serviceId: link.serviceId, specialistId: link.specialistId, date });
      free = slots.find((slot) => slot.available)?.startsAtUtc;
    }
    expect(free, "expected a free slot within two weeks").toBeTruthy();

    const input = {
      newClient: { firstName: "Тест Админ", phone },
      serviceId: link.serviceId,
      specialistId: link.specialistId,
      startsAtUtc: free!.toISOString()
    };
    const first = await createAdminAppointment(input, user);
    appointmentIds.push(first.id);
    expect(first.status).toBe("CONFIRMED");
    expect(first.creationMethod).toBe("ADMIN");
    expect(first.createdByUserId).toBe(owner.id);

    await expect(createAdminAppointment(input, user)).rejects.toBeInstanceOf(ConflictError);
    // Повторная запись по тому же телефону не плодит клиентов.
    expect(await prisma.client.count({ where: { normalizedPhone: "+79997000088" } })).toBe(1);
  });
});
