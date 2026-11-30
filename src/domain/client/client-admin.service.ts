import type { LegalDocumentType, Prisma } from "@prisma/client/index";
import { z } from "zod";
import { writeAudit } from "@/domain/audit/audit.service";
import { normalizePhone } from "@/domain/client/phone";
import { recordConsent } from "@/domain/legal/consent.service";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export const clientFormSchema = z.object({
  firstName: z.string().trim().min(1, "Укажите имя").max(80),
  lastName: optionalText(80),
  phone: z.string().trim().min(5, "Укажите телефон").max(32),
  email: z.string().trim().email("Некорректный email").max(160).optional().or(z.literal("")),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Дата рождения в формате ГГГГ-ММ-ДД")
    .optional()
    .or(z.literal("")),
  preferredContactMethod: z.enum(["PHONE", "EMAIL", "TELEGRAM", "WHATSAPP"]).optional(),
  internalComment: optionalText(2000),
  referredByClientId: z.string().min(1).nullable().optional(),
  assignedUserId: z.string().min(1).nullable().optional(),
  channelId: z.string().min(1).nullable().optional(),
  personalDataConsent: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
  tagNames: z.array(z.string().trim().min(1).max(40)).max(20).optional()
});

export type ClientFormInput = z.infer<typeof clientFormSchema>;

/** Клиент с таким телефоном уже есть — UI предлагает перейти в его карточку. */
export class DuplicateClientError extends ConflictError {
  constructor(public readonly clientId: string) {
    super("Клиент с этим телефоном уже есть в базе");
  }
}

type Db = Prisma.TransactionClient;

const TAG_COLOR = "#a78b5b";

function parseBirthDate(value: string | undefined) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now()) {
    throw new ValidationError("Проверьте дату рождения");
  }
  return date;
}

async function latestPublishedVersion(tx: Db, type: LegalDocumentType) {
  const document = await tx.legalDocument.findFirst({
    where: { type, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    select: { version: true }
  });
  return document?.version ?? null;
}

async function recordAdminConsent(tx: Db, clientId: string, type: LegalDocumentType) {
  const version = await latestPublishedVersion(tx, type);
  if (version) await recordConsent({ tx, clientId, type, version, source: "ADMIN" });
}

async function assertReferrer(
  tx: Db,
  referredByClientId: string | null | undefined,
  selfId?: string
) {
  if (!referredByClientId) return;
  if (referredByClientId === selfId)
    throw new ValidationError("Клиент не может порекомендовать сам себя");
  const referrer = await tx.client.findFirst({
    where: { id: referredByClientId, deletedAt: null }
  });
  if (!referrer) throw new NotFoundError("Клиент, который порекомендовал, не найден");
}

async function setTags(tx: Db, clientId: string, tagNames: string[] | undefined) {
  if (!tagNames) return;
  const names = [...new Set(tagNames.map((name) => name.trim()).filter(Boolean))];
  await tx.clientTag.deleteMany({ where: { clientId } });
  for (const name of names) {
    const tag = await tx.tag.upsert({
      where: { name },
      update: {},
      create: { name, color: TAG_COLOR }
    });
    await tx.clientTag.create({ data: { clientId, tagId: tag.id } });
  }
}

/** Источник клиента: ключ выбранного рекламного канала (или «phone» по умолчанию). */
export async function channelSourceKey(tx: Db, channelId: string | null | undefined) {
  if (!channelId) return null;
  const channel = await tx.marketingChannel.findUnique({ where: { id: channelId } });
  if (!channel) throw new NotFoundError("Рекламный канал не найден");
  return channel.sourceKeys[0] ?? null;
}

export async function createClientManually(tx: Db, input: ClientFormInput, userId: string | null) {
  const normalizedPhone = normalizePhone(input.phone);
  const existing = await tx.client.findUnique({ where: { normalizedPhone } });
  if (existing) throw new DuplicateClientError(existing.id);
  await assertReferrer(tx, input.referredByClientId);

  const source =
    (await channelSourceKey(tx, input.channelId)) ??
    (input.referredByClientId ? "referral" : "phone");
  const attribution = await tx.uTMAttribution.create({
    data: { source, conversionType: "LEAD", landingPage: "crm" }
  });
  const now = new Date();
  const client = await tx.client.create({
    data: {
      firstName: input.firstName,
      lastName: input.lastName || null,
      phone: input.phone,
      normalizedPhone,
      email: input.email || null,
      birthDate: parseBirthDate(input.birthDate),
      preferredContactMethod: input.preferredContactMethod ?? "PHONE",
      internalComment: input.internalComment || null,
      referredByClientId: input.referredByClientId ?? null,
      assignedUserId: input.assignedUserId ?? null,
      firstAttributionId: attribution.id,
      personalDataConsentAt: input.personalDataConsent ? now : null,
      marketingConsentAt: input.marketingConsent ? now : null
    }
  });
  if (input.personalDataConsent) await recordAdminConsent(tx, client.id, "PERSONAL_DATA_CONSENT");
  if (input.marketingConsent) await recordAdminConsent(tx, client.id, "MARKETING_CONSENT");
  await setTags(tx, client.id, input.tagNames);
  await writeAudit({
    tx,
    userId,
    action: "client.create.admin",
    entityType: "Client",
    entityId: client.id,
    description: "Клиент добавлен вручную"
  });
  return client;
}

export async function updateClientManually(
  tx: Db,
  id: string,
  input: ClientFormInput,
  userId: string | null
) {
  const client = await tx.client.findFirst({ where: { id, deletedAt: null } });
  if (!client) throw new NotFoundError("Клиент не найден");
  const normalizedPhone = normalizePhone(input.phone);
  if (normalizedPhone !== client.normalizedPhone) {
    const duplicate = await tx.client.findUnique({ where: { normalizedPhone } });
    if (duplicate) throw new DuplicateClientError(duplicate.id);
  }
  await assertReferrer(tx, input.referredByClientId, id);

  const now = new Date();
  const grantsPersonalData = Boolean(input.personalDataConsent) && !client.personalDataConsentAt;
  const grantsMarketing = Boolean(input.marketingConsent) && !client.marketingConsentAt;
  const revokesMarketing = input.marketingConsent === false && Boolean(client.marketingConsentAt);

  const updated = await tx.client.update({
    where: { id },
    data: {
      firstName: input.firstName,
      lastName: input.lastName || null,
      phone: input.phone,
      normalizedPhone,
      email: input.email || null,
      birthDate: parseBirthDate(input.birthDate),
      preferredContactMethod: input.preferredContactMethod ?? client.preferredContactMethod,
      internalComment: input.internalComment || null,
      referredByClientId:
        input.referredByClientId === undefined ? undefined : input.referredByClientId,
      assignedUserId: input.assignedUserId === undefined ? undefined : input.assignedUserId,
      personalDataConsentAt: grantsPersonalData ? now : undefined,
      marketingConsentAt: grantsMarketing ? now : revokesMarketing ? null : undefined
    }
  });
  if (grantsPersonalData) await recordAdminConsent(tx, id, "PERSONAL_DATA_CONSENT");
  if (grantsMarketing) await recordAdminConsent(tx, id, "MARKETING_CONSENT");
  if (revokesMarketing) {
    await tx.consent.updateMany({
      where: { clientId: id, type: "MARKETING_CONSENT", revokedAt: null },
      data: { revokedAt: now }
    });
  }
  await setTags(tx, id, input.tagNames);
  await writeAudit({
    tx,
    userId,
    action: "client.update",
    entityType: "Client",
    entityId: id,
    description: revokesMarketing
      ? "Клиент изменён, маркетинговое согласие отозвано"
      : "Клиент изменён"
  });
  return updated;
}
