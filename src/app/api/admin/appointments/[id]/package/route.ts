import { z } from "zod";
import { permissions } from "@/config/permissions";
import { revertPackageUsage, applyPackageToAppointment } from "@/domain/package/package.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

const schema = z.object({ packageId: z.string().min(1) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const { id } = await context.params;
    const { packageId } = schema.parse(await request.json());
    await prisma.$transaction((tx) => applyPackageToAppointment(tx, id, packageId, user.id));
    return jsonOk({ ok: true }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(permissions.appointmentsWrite);
    const { id } = await context.params;
    await prisma.$transaction((tx) => revertPackageUsage(tx, id, user.id));
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
