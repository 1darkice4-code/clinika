import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Некорректная дата");

export const reviewFieldsSchema = z.object({
  clientDisplayName: z.string().trim().min(2, "Укажите имя клиента").max(80),
  text: z.string().trim().min(2, "Добавьте текст отзыва").max(2000),
  rating: z.number().int().min(1).max(5),
  reviewDate: date,
  source: z.string().trim().max(80).optional().or(z.literal("")),
  serviceId: z.string().min(1).nullable().optional(),
  specialistId: z.string().min(1).nullable().optional()
});

export const createReviewSchema = reviewFieldsSchema.extend({
  status: z.enum(["PENDING", "PUBLISHED", "REJECTED"]).default("PUBLISHED")
});

export const updateReviewSchema = reviewFieldsSchema.partial().extend({
  status: z.enum(["PENDING", "PUBLISHED", "REJECTED"]).optional()
});

/** Поля отзыва для записи в БД: дата хранится полуднем UTC, чтобы не съезжать на соседний день. */
export function reviewData(input: z.infer<typeof updateReviewSchema>) {
  return {
    clientDisplayName: input.clientDisplayName,
    text: input.text,
    rating: input.rating,
    reviewDate: input.reviewDate ? new Date(`${input.reviewDate}T12:00:00.000Z`) : undefined,
    source: input.source === undefined ? undefined : input.source || null,
    serviceId: input.serviceId,
    specialistId: input.specialistId,
    status: input.status
  };
}
