import { z } from "zod";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  names: z.array(z.string().trim().min(1).max(40)).max(20)
});

const DEFAULT_TAG_COLOR = "#8b6b4a";

/** Заменяет набор тегов клиента; незнакомые теги создаются на лету. */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.clientsWrite);
    const { id } = await context.params;
    const { names } = schema.parse(await request.json());
    const unique = [...new Map(names.map((name) => [name.toLowerCase(), name])).values()];

    const client = await prisma.client.findFirst({ where: { id, deletedAt: null } });
    if (!client) throw new NotFoundError("Клиент не найден");

    await prisma.$transaction(async (tx) => {
      const tagIds: string[] = [];
      for (const name of unique) {
        const existing = await tx.tag.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
        const tag = existing ?? (await tx.tag.create({ data: { name, color: DEFAULT_TAG_COLOR } }));
        tagIds.push(tag.id);
      }
      await tx.clientTag.deleteMany({ where: { clientId: id, tagId: { notIn: tagIds } } });
      await tx.clientTag.createMany({
        data: tagIds.map((tagId) => ({ clientId: id, tagId })),
        skipDuplicates: true
      });
    });

    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
