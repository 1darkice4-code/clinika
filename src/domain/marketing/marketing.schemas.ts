import { z } from "zod";
import { normalizeSourceKey } from "@/domain/marketing/channels";
import { PROMO_CODE_PATTERN, normalizePromoCode } from "@/domain/promo/promo-code";

export const channelSchema = z.object({
  name: z.string().trim().min(2, "Укажите название").max(80),
  sourceKeys: z
    .array(z.string().trim().min(1).max(120))
    .max(20)
    .transform((keys) => [...new Set(keys.map(normalizeSourceKey).filter(Boolean))]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(100)
});

export const promoCodeSchema = z
  .object({
    code: z
      .string()
      .transform(normalizePromoCode)
      .refine(
        (code) => PROMO_CODE_PATTERN.test(code),
        "Код: 3–32 символа, буквы, цифры, «-» и «_»"
      ),
    description: z.string().trim().max(300).optional().or(z.literal("")),
    discountType: z.enum(["PERCENT", "FIXED"]),
    discountValue: z.number().int().positive("Скидка должна быть больше нуля").max(1_000_000),
    validFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("")),
    validTo: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("")),
    maxUses: z.number().int().positive().max(100_000).nullable().optional(),
    onlyNewClients: z.boolean().default(false),
    isActive: z.boolean().default(true)
  })
  .refine((value) => value.discountType !== "PERCENT" || value.discountValue <= 100, {
    message: "Процент скидки — не больше 100",
    path: ["discountValue"]
  })
  .refine((value) => !value.validFrom || !value.validTo || value.validFrom <= value.validTo, {
    message: "Дата окончания раньше даты начала",
    path: ["validTo"]
  });
