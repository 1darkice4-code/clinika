import { z } from "zod";
import { permissions } from "@/config/permissions";
import { mergeClients } from "@/domain/client/merge.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

const schema = z.object({ duplicateId: z.string().min(1, "Выберите дубль") });

/** Объединить дубль с этой карточкой клиента. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.clientsWrite);
    const { id } = await context.params;
    const { duplicateId } = schema.parse(await request.json());
    const { moved } = await mergeClients(id, duplicateId, user.id);
    return jsonOk({ moved });
  } catch (error) {
    return jsonError(error);
  }
}
