import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { writeAudit } from "@/domain/audit/audit.service";
import { NotFoundError } from "@/lib/errors";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { reviewData, updateReviewSchema } from "@/domain/review/review.schemas";


export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    assertPermission(user, permissions.contentWrite);
    const { id } = await context.params;
    const input = updateReviewSchema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.review.findUnique({ where: { id } });
      if (!before) throw new NotFoundError("Отзыв не найден");
      const review = await tx.review.update({ where: { id }, data: reviewData(input) });
      await writeAudit({
        tx,
        userId: user?.id,
        action: "review.update",
        entityType: "Review",
        entityId: id,
        description: "Отзыв изменен",
        beforeJson: before ? JSON.parse(JSON.stringify(before)) : undefined,
        afterJson: JSON.parse(JSON.stringify(review))
      });
      return review;
    });

    return jsonOk({ review: updated });
  } catch (error) {
    return jsonError(error);
  }
}
