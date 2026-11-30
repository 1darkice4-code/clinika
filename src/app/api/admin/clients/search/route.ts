import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.appointmentsWrite);
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    if (query.length < 2) return jsonOk({ clients: [] });

    const digits = query.replace(/\D/g, "");
    // 8XXX и 7XXX в поиске — один и тот же номер: в базе он хранится как +7XXX.
    const phoneDigits = digits.length > 1 && /^[78]/.test(digits) ? digits.slice(1) : digits;
    const or: Prisma.ClientWhereInput[] = [];
    const words = query.split(/\s+/).filter((word) => /\p{L}/u.test(word));
    if (words.length > 0) {
      or.push({
        AND: words.map((word) => ({
          OR: [
            { firstName: { contains: word, mode: "insensitive" } },
            { lastName: { contains: word, mode: "insensitive" } }
          ]
        }))
      });
    }
    if (phoneDigits.length >= 3) or.push({ normalizedPhone: { contains: phoneDigits } });
    if (or.length === 0) return jsonOk({ clients: [] });

    const clients = await prisma.client.findMany({
      where: { deletedAt: null, OR: or },
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        _count: { select: { appointments: true } }
      }
    });
    return jsonOk({
      clients: clients.map((client) => ({
        id: client.id,
        name: `${client.firstName} ${client.lastName ?? ""}`.trim(),
        phone: client.phone,
        visits: client._count.appointments
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}
