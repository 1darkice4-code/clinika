-- Подарочные сертификаты: продажа и погашение через платежи.

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "giftCertificateId" TEXT;

-- CreateTable
CREATE TABLE "GiftCertificate" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "buyerClientId" TEXT NOT NULL,
    "recipientName" TEXT,
    "soldAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "comment" TEXT,
    "createdByUserId" TEXT,

    CONSTRAINT "GiftCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GiftCertificate_number_key" ON "GiftCertificate"("number");

-- CreateIndex
CREATE INDEX "GiftCertificate_buyerClientId_idx" ON "GiftCertificate"("buyerClientId");

-- CreateIndex
CREATE INDEX "Payment_giftCertificateId_idx" ON "Payment"("giftCertificateId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_giftCertificateId_fkey" FOREIGN KEY ("giftCertificateId") REFERENCES "GiftCertificate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftCertificate" ADD CONSTRAINT "GiftCertificate_buyerClientId_fkey" FOREIGN KEY ("buyerClientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GiftCertificate" ADD CONSTRAINT "GiftCertificate_amount_positive" CHECK ("amount" > 0);
