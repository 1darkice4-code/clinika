import { NextResponse } from "next/server";
import { permissions } from "@/config/permissions";
import {
  clientFormSchema,
  createClientManually,
  DuplicateClientError
} from "@/domain/client/client-admin.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.clientsWrite);
    const input = clientFormSchema.parse(await request.json());
    const client = await prisma.$transaction((tx) => createClientManually(tx, input, user.id));
    return jsonOk({ clientId: client.id, ok: true, client: { id: client.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof DuplicateClientError) {
      return NextResponse.json(
        { error: error.message, code: error.code, clientId: error.clientId },
        { status: 409 }
      );
    }
    return jsonError(error);
  }
}
