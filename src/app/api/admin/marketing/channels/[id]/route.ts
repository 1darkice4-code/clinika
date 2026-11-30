import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { assertKeysFree } from "@/domain/marketing/channel.service";
import { channelSchema } from "@/domain/marketing/marketing.schemas";
import { requireUser } from "@/lib/admin-route";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.marketingWrite);
    const { id } = await context.params;
    const input = channelSchema.partial().parse(await request.json());
    if (input.sourceKeys) await assertKeysFree(input.sourceKeys, id);
    await prisma.$transaction(async (tx) => {
      const channel = await tx.marketingChannel.findUnique({ where: { id } });
      if (!channel) throw new NotFoundError("Канал не найден");
      await tx.marketingChannel.update({ where: { id }, data: input });
      await writeAudit({
        tx,
        userId: user.id,
        action: "marketing.channel.update",
        entityType: "MarketingChannel",
        entityId: id,
        description: `Канал «${channel.name}» изменён`
      });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
