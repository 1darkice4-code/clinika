import { permissions } from "@/config/permissions";
import { promoTermsSchema, updateSitePromo } from "@/domain/service/price-admin.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Условия акции на сайте — только владелец. */
export async function PUT(request: Request) {
  try {
    const user = await requireUser(permissions.pricesWrite);
    const input = promoTermsSchema.parse(await request.json());
    const promo = await updateSitePromo(input, user.id);
    return jsonOk({ promo: { code: promo.code, lastDay: promo.lastDay } });
  } catch (error) {
    return jsonError(error);
  }
}
