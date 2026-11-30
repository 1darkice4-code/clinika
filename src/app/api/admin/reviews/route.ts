import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { createReviewSchema, reviewData } from "@/domain/review/review.schemas";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Отзыв, перенесённый вручную — например, с Яндекс Карт или 2ГИС. */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.contentWrite);
    const input = createReviewSchema.parse(await request.json());
    const data = reviewData(input);

    const review = await prisma.$transaction(async (tx) => {
      const created = await tx.review.create({
        data: {
          clientDisplayName: input.clientDisplayName,
          text: input.text,
          rating: input.rating,
          reviewDate: data.reviewDate!,
          source: data.source ?? null,
          serviceId: input.serviceId ?? null,
          specialistId: input.specialistId ?? null,
          status: input.status
        }
      });
      await writeAudit({
        tx,
        userId: user?.id,
        action: "review.create",
        entityType: "Review",
        entityId: created.id,
        description: "Отзыв добавлен"
      });
      return created;
    });

    return jsonOk({ reviewId: review.id }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
