const DAY_MS = 24 * 60 * 60 * 1000;

export type StockStatus = "OUT" | "LOW" | "OK";

export function stockLevel(movements: readonly { delta: number }[]): number {
  return movements.reduce((sum, movement) => sum + movement.delta, 0);
}

export function stockStatus(level: number, minStock: number): StockStatus {
  if (level <= 0) return "OUT";
  if (level <= minStock) return "LOW";
  return "OK";
}

/** Поступления, срок годности которых истекает в ближайшие `withinDays` дней (или уже истёк). */
export function expiringBatches<T extends { delta: number; expiresAt: Date | null }>(
  movements: readonly T[],
  now: Date,
  withinDays: number
): T[] {
  const limit = now.getTime() + withinDays * DAY_MS;
  return movements
    .filter(
      (movement) =>
        movement.delta > 0 && movement.expiresAt && movement.expiresAt.getTime() <= limit
    )
    .sort((a, b) => a.expiresAt!.getTime() - b.expiresAt!.getTime());
}

/** Средняя закупочная цена единицы по приходам с указанной ценой. */
export function averageUnitCost(
  movements: readonly { delta: number; unitCost: number | null }[]
): number | null {
  let quantity = 0;
  let cost = 0;
  for (const movement of movements) {
    if (movement.delta > 0 && movement.unitCost !== null) {
      quantity += movement.delta;
      cost += movement.delta * movement.unitCost;
    }
  }
  return quantity > 0 ? Math.round(cost / quantity) : null;
}
