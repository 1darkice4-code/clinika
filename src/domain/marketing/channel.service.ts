import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

/** Ключ источника может принадлежать только одному каналу — иначе отчёт задвоит заявки. */
export async function assertKeysFree(keys: string[], exceptId?: string) {
  if (keys.length === 0) return;
  const clash = await prisma.marketingChannel.findFirst({
    where: { sourceKeys: { hasSome: keys }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { name: true, sourceKeys: true }
  });
  if (clash) {
    const key = clash.sourceKeys.find((item) => keys.includes(item));
    throw new ConflictError(`Ключ «${key}» уже привязан к каналу «${clash.name}»`);
  }
}
