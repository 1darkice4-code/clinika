import { permissions } from "@/config/permissions";
import { writeAudit } from "@/domain/audit/audit.service";
import { assertKeysFree } from "@/domain/marketing/channel.service";
import { channelSchema } from "@/domain/marketing/marketing.schemas";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.marketingWrite);
    const input = channelSchema.parse(await request.json());
    await assertKeysFree(input.sourceKeys);
    const channel = await prisma.$transaction(async (tx) => {
      const created = await tx.marketingChannel.create({ data: input });
      await writeAudit({
        tx,
        userId: user.id,
        action: "marketing.channel.create",
        entityType: "MarketingChannel",
        entityId: created.id,
        description: `Канал «${created.name}» создан`
      });
      return created;
    });
    return jsonOk({ channel: { id: channel.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
