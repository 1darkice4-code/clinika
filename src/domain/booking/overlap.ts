import { nanoid } from "nanoid";
import { Prisma } from "@prisma/client/index";

export function publicNumber(prefix: "L" | "A") {
  return `${prefix}-${nanoid(8).toUpperCase()}`;
}

/** Нарушение exclusion-constraint (GiST «no overlap») на пересекающиеся активные записи. */
export function isOverlapViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2010" || error.code === "P2002" || error.code === "P2004") &&
    JSON.stringify(error.meta ?? {}).includes("no_overlap")
  );
}

/** Статусы, которые занимают время специалиста или аппарата. */
export const ACTIVE_APPOINTMENT_STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "ARRIVED"
] as const;
