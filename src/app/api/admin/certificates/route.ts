import { permissions } from "@/config/permissions";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { sellCertificate, sellCertificateSchema } from "@/domain/finance/gift-certificate.service";
import { requireUser } from "@/lib/admin-route";
import { jsonError, jsonOk } from "@/lib/http";

/** Продать подарочный сертификат. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(permissions.financeWrite);
    const input = sellCertificateSchema.parse(await request.json());
    const certificate = await sellCertificate(input, user.id, await clinicTimezone());
    return jsonOk(
      { certificate: { id: certificate.id, number: certificate.number } },
      { status: 201 }
    );
  } catch (error) {
    return jsonError(error);
  }
}
