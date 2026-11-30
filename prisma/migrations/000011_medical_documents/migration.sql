-- Договор и информированные согласия: реквизиты клиники для печати и отметки о подписании.

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "medicalLicense" TEXT,
ADD COLUMN     "ogrn" TEXT,
ADD COLUMN     "signatoryBasis" TEXT,
ADD COLUMN     "signatoryName" TEXT,
ADD COLUMN     "signatoryPosition" TEXT;

-- CreateTable
CREATE TABLE "SignedDocument" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT,

    CONSTRAINT "SignedDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SignedDocument_clientId_idx" ON "SignedDocument"("clientId");

-- CreateIndex
CREATE INDEX "SignedDocument_appointmentId_idx" ON "SignedDocument"("appointmentId");

-- AddForeignKey
ALTER TABLE "SignedDocument" ADD CONSTRAINT "SignedDocument_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignedDocument" ADD CONSTRAINT "SignedDocument_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SignedDocument" ADD CONSTRAINT "SignedDocument_kind_check"
  CHECK ("kind" IN ('contract', 'consent-laser', 'consent-injection', 'consent-general'));
