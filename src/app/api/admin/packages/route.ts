import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { sellPackage, sellPackageSchema } from "@/domain/package/package.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const input = sellPackageSchema.parse(await request.json());
    const timezone = await clinicTimezone();
    const clientPackage = await prisma.$transaction((tx) =>
      sellPackage(tx, input, user.id, timezone)
    );
    return jsonOk({ package: { id: clientPackage.id } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
