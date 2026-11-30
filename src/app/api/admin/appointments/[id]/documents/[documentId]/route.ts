import { permissions } from "@/config/permissions";
import { removeSignedDocument } from "@/domain/legal/medical-document.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Снять ошибочную отметку о подписании. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; documentId: string }> }
) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const { id, documentId } = await context.params;
    await removeSignedDocument(id, documentId, user.id);
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
