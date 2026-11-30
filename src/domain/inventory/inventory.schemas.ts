import { z } from "zod";

export const inventoryItemSchema = z.object({
  name: z.string().trim().min(2, "Укажите название").max(160),
  unit: z.string().trim().min(1, "Укажите единицу").max(20),
  sku: z.string().trim().max(60).optional().or(z.literal("")),
  minStock: z.number().int().min(0).max(1_000_000).default(0),
  isActive: z.boolean().default(true)
});

export const stockMovementSchema = z
  .object({
    itemId: z.string().min(1),
    reason: z.enum(["PURCHASE", "PROCEDURE", "WRITE_OFF", "CORRECTION"]),
    /** Для прихода — положительное количество, для расхода и списания — тоже положительное (знак ставится сам). */
    quantity: z
      .number()
      .int()
      .refine((value) => value !== 0, "Количество не может быть нулём"),
    unitCost: z.number().int().nonnegative().max(10_000_000).nullable().optional(),
    expiresOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("")),
    appointmentId: z.string().min(1).nullable().optional(),
    comment: z.string().trim().max(300).optional().or(z.literal(""))
  })
  .refine((value) => value.reason === "CORRECTION" || value.quantity > 0, {
    message: "Количество должно быть больше нуля",
    path: ["quantity"]
  });

/** Знак движения: приход плюсует, расход и списание минусуют, корректировка — как указано. */
export function movementDelta(
  reason: "PURCHASE" | "PROCEDURE" | "WRITE_OFF" | "CORRECTION",
  quantity: number
): number {
  if (reason === "PURCHASE") return Math.abs(quantity);
  if (reason === "CORRECTION") return quantity;
  return -Math.abs(quantity);
}

export const protocolSchema = z.object({
  phototype: z.number().int().min(1).max(6).nullable().optional(),
  zones: z.string().trim().max(300).optional().or(z.literal("")),
  parameters: z
    .object({
      fluence: z.string().trim().max(40).optional().or(z.literal("")),
      pulseMs: z.string().trim().max(40).optional().or(z.literal("")),
      frequencyHz: z.string().trim().max(40).optional().or(z.literal("")),
      spotSize: z.string().trim().max(40).optional().or(z.literal("")),
      flashes: z.string().trim().max(40).optional().or(z.literal("")),
      product: z.string().trim().max(120).optional().or(z.literal("")),
      dose: z.string().trim().max(60).optional().or(z.literal(""))
    })
    .default({}),
  skinReaction: z.string().trim().max(500).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal(""))
});

export type ProtocolParameters = z.infer<typeof protocolSchema>["parameters"];

export function parseProtocolParameters(value: unknown): ProtocolParameters {
  const parsed = protocolSchema.shape.parameters.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}
