import { permissions } from "@/config/permissions";
import { servicePriceSchema, updateServicePrice } from "@/domain/service/price-admin.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Цена, курсы, длительность и показ услуги на сайте — только владелец. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.pricesWrite);
    const { id } = await context.params;
    const input = servicePriceSchema.parse(await request.json());
    const service = await updateServicePrice(id, input, user.id);
    return jsonOk({ service: { id: service.id, priceExact: service.priceExact } });
  } catch (error) {
    return jsonError(error);
  }
}
