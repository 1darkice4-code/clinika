import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Быстрый поиск клиента по телефону (цифры) или имени — для форм записи и абонементов. */
export async function GET(request: Request) {
  try {
    await requireUser(permissions.clientsRead);
    const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    if (query.length < 2) return jsonOk({ clients: [] });

    const digits = query.replace(/\D/g, "");
    const or: Prisma.ClientWhereInput[] = [
      { firstName: { contains: query, mode: "insensitive" } },
      { lastName: { contains: query, mode: "insensitive" } }
    ];
    if (digits.length >= 3) {
      or.push({ normalizedPhone: { contains: digits.length >= 10 ? digits.slice(-10) : digits } });
    }
    const clients = await prisma.client.findMany({
      where: { deletedAt: null, OR: or },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, firstName: true, lastName: true, phone: true }
    });
    return jsonOk({
      clients: clients.map((client) => ({
        id: client.id,
        name: `${client.firstName} ${client.lastName ?? ""}`.trim(),
        phone: client.phone
      }))
    });
  } catch (error) {
    return jsonError(error);
  }
}
