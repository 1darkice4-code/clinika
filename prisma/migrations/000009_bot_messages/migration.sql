-- Автосообщения клиентам через бота клиники: связь клиента с чатом, журнал без повторов, переключатели.

-- AlterEnum
ALTER TYPE "NotificationChannel" ADD VALUE 'MAX';

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "botCourseInvitesEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "botRemindersEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "botReviewRequestsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" TEXT;

-- CreateTable
CREATE TABLE "ClientMessenger" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "chatIdEncrypted" TEXT NOT NULL,
    "chatIdHash" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unsubscribedAt" TIMESTAMP(3),

    CONSTRAINT "ClientMessenger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientMessenger_clientId_idx" ON "ClientMessenger"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientMessenger_platform_chatIdHash_key" ON "ClientMessenger"("platform", "chatIdHash");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- AddForeignKey
ALTER TABLE "ClientMessenger" ADD CONSTRAINT "ClientMessenger_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ClientMessenger" ADD CONSTRAINT "ClientMessenger_platform_check" CHECK ("platform" IN ('telegram', 'max'));
