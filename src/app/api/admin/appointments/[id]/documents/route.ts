import { z } from "zod";
import { permissions } from "@/config/permissions";
import { markDocumentSigned } from "@/domain/legal/medical-document.service";
import { MEDICAL_DOCUMENT_KINDS } from "@/domain/legal/medical-documents";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

const schema = z.object({ kind: z.enum(MEDICAL_DOCUMENT_KINDS) });

/** Отметить, что пациент подписал договор или согласие по записи. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const { id } = await context.params;
    const { kind } = schema.parse(await request.json());
    const document = await markDocumentSigned(id, kind, user.id);
    return jsonOk({ document: { id: document.id, kind: document.kind } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
