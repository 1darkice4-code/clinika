import { appointmentBalance } from "@/domain/finance/money";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Оказанные визиты за последние `days` дней, по которым клиент ещё должен. */
export async function loadDebts(days = 180) {
  const since = new Date(Date.now() - days * DAY_MS);
  const appointments = await prisma.appointment.findMany({
    where: { deletedAt: null, status: "COMPLETED", startsAtUtc: { gte: since } },
    orderBy: { startsAtUtc: "desc" },
    include: {
      client: { select: { id: true, firstName: true, lastName: true, phone: true } },
      service: { select: { name: true } },
      payments: true,
      packageUsage: { select: { id: true } }
    }
  });
  return appointments
    .map((appointment) => ({
      appointment,
      balance: appointmentBalance({
        priceAtBooking: appointment.priceAtBooking,
        discountAmount: appointment.discountAmount,
        coveredByPackage: Boolean(appointment.packageUsage),
        payments: appointment.payments
      })
    }))
    .filter((item) => item.balance.due > 0);
}
