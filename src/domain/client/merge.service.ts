import { writeAudit } from "@/domain/audit/audit.service";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

function earliest(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

/**
 * Объединить дубль с основной карточкой: всё, что относится к дублю, переходит к основной
 * карточке, пустые поля основной заполняются из дубля, дубль удаляется (мягко), его телефон
 * освобождается и записывается в комментарий основной карточки.
 */
export async function mergeClients(primaryId: string, duplicateId: string, userId: string) {
  if (primaryId === duplicateId)
    throw new ValidationError("Нельзя объединить карточку саму с собой");
  return prisma.$transaction(async (tx) => {
    const [primary, duplicate] = await Promise.all([
      tx.client.findFirst({ where: { id: primaryId, deletedAt: null } }),
      tx.client.findFirst({ where: { id: duplicateId, deletedAt: null } })
    ]);
    if (!primary) throw new NotFoundError("Основная карточка не найдена");
    if (!duplicate) throw new NotFoundError("Дубль не найден");

    const move = { where: { clientId: duplicateId }, data: { clientId: primaryId } };
    const moved = {
      appointments: (await tx.appointment.updateMany(move)).count,
      leads: (await tx.lead.updateMany(move)).count,
      payments: (await tx.payment.updateMany(move)).count,
      packages: (await tx.clientPackage.updateMany(move)).count
    };
    await tx.task.updateMany(move);
    await tx.clientNote.updateMany(move);
    await tx.consent.updateMany(move);
    await tx.notification.updateMany(move);
    await tx.procedureProtocol.updateMany(move);
    await tx.clientMessenger.updateMany(move);
    await tx.signedDocument.updateMany(move);
    await tx.giftCertificate.updateMany({
      where: { buyerClientId: duplicateId },
      data: { buyerClientId: primaryId }
    });
    // Кого привёл дубль — теперь привела основная карточка (кроме неё самой).
    await tx.client.updateMany({
      where: { referredByClientId: duplicateId, id: { not: primaryId } },
      data: { referredByClientId: primaryId }
    });
    const [primaryTags, duplicateTags] = await Promise.all([
      tx.clientTag.findMany({ where: { clientId: primaryId }, select: { tagId: true } }),
      tx.clientTag.findMany({ where: { clientId: duplicateId }, select: { tagId: true } })
    ]);
    const known = new Set(primaryTags.map((tag) => tag.tagId));
    for (const tag of duplicateTags) {
      if (!known.has(tag.tagId))
        await tx.clientTag.create({ data: { clientId: primaryId, tagId: tag.tagId } });
    }
    await tx.clientTag.deleteMany({ where: { clientId: duplicateId } });

    const now = new Date();
    const duplicateName = [duplicate.lastName, duplicate.firstName].filter(Boolean).join(" ");
    const note = `Объединена с карточкой «${duplicateName}», тел. ${duplicate.phone} (${now.toISOString().slice(0, 10)}).`;
    // Кто привёл: из основной, иначе из дубля — но не сами объединяемые карточки.
    const referrer =
      [primary.referredByClientId, duplicate.referredByClientId].find(
        (id) => id && id !== primaryId && id !== duplicateId
      ) ?? null;
    const merged = await tx.client.update({
      where: { id: primaryId },
      data: {
        lastName: primary.lastName ?? duplicate.lastName,
        email: primary.email ?? duplicate.email,
        birthDate: primary.birthDate ?? duplicate.birthDate,
        personalDataConsentAt: earliest(
          primary.personalDataConsentAt,
          duplicate.personalDataConsentAt
        ),
        marketingConsentAt: primary.marketingConsentAt ?? duplicate.marketingConsentAt,
        assignedUserId: primary.assignedUserId ?? duplicate.assignedUserId,
        referredByClientId: referrer,
        firstAttributionId: primary.firstAttributionId ?? duplicate.firstAttributionId,
        internalComment: [primary.internalComment, note, duplicate.internalComment]
          .filter(Boolean)
          .join("\n")
      }
    });
    // Телефон дубля освобождаем: по нему снова можно будет записать человека. Приглашение
    // подругой теперь числится за основной карточкой, у дубля его снимаем.
    await tx.client.update({
      where: { id: duplicateId },
      data: { deletedAt: now, normalizedPhone: `merged:${duplicateId}`, referredByClientId: null }
    });
    await writeAudit({
      tx,
      userId,
      action: "client.merge",
      entityType: "Client",
      entityId: primaryId,
      description: `Объединена с дублем ${duplicateId} (${duplicateName}): записей ${moved.appointments}, заявок ${moved.leads}, оплат ${moved.payments}, абонементов ${moved.packages}`
    });
    return { client: merged, moved };
  });
}
