-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER', 'ONLINE', 'CERTIFICATE', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('PAYMENT', 'REFUND');

-- CreateEnum
CREATE TYPE "ClientPackageStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('RENT', 'SALARY', 'MARKETING', 'CONSUMABLES', 'EQUIPMENT', 'UTILITIES', 'TAXES', 'OTHER');

-- CreateEnum
CREATE TYPE "StockMovementReason" AS ENUM ('PURCHASE', 'PROCEDURE', 'WRITE_OFF', 'CORRECTION');

-- DropForeignKey
ALTER TABLE "Task" DROP CONSTRAINT "Task_assignedUserId_fkey";

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "discountAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "promoCodeId" TEXT,
ADD COLUMN     "reminderSentAt" TIMESTAMP(3),
ADD COLUMN     "reviewRequestedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "referredByClientId" TEXT;

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "reviewLinksJson" JSONB;

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "repeatIntervalDays" INTEGER;

-- AlterTable
ALTER TABLE "Specialist" ADD COLUMN     "commissionPercent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "salaryFixed" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Task" ALTER COLUMN "assignedUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "packageId" TEXT,
    "kind" "PaymentKind" NOT NULL DEFAULT 'PAYMENT',
    "method" "PaymentMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comment" TEXT,
    "createdByUserId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientPackage" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "totalSessions" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "purchasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "status" "ClientPackageStatus" NOT NULL DEFAULT 'ACTIVE',
    "comment" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageUsage" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackageUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" "DiscountType" NOT NULL,
    "discountValue" INTEGER NOT NULL,
    "validFrom" TIMESTAMP(3),
    "validTo" TIMESTAMP(3),
    "maxUses" INTEGER,
    "onlyNewClients" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingChannel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "amount" INTEGER NOT NULL,
    "spentAt" TIMESTAMP(3) NOT NULL,
    "description" TEXT,
    "channelId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "sku" TEXT,
    "minStock" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" "StockMovementReason" NOT NULL,
    "unitCost" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "appointmentId" TEXT,
    "comment" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcedureProtocol" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "phototype" INTEGER,
    "zones" TEXT,
    "parametersJson" JSONB,
    "skinReaction" TEXT,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcedureProtocol_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payment_paidAt_idx" ON "Payment"("paidAt");

-- CreateIndex
CREATE INDEX "Payment_clientId_paidAt_idx" ON "Payment"("clientId", "paidAt");

-- CreateIndex
CREATE INDEX "Payment_appointmentId_idx" ON "Payment"("appointmentId");

-- CreateIndex
CREATE INDEX "Payment_packageId_idx" ON "Payment"("packageId");

-- CreateIndex
CREATE INDEX "ClientPackage_clientId_status_idx" ON "ClientPackage"("clientId", "status");

-- CreateIndex
CREATE INDEX "ClientPackage_serviceId_idx" ON "ClientPackage"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PackageUsage_appointmentId_key" ON "PackageUsage"("appointmentId");

-- CreateIndex
CREATE INDEX "PackageUsage_packageId_idx" ON "PackageUsage"("packageId");

-- CreateIndex
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");

-- CreateIndex
CREATE INDEX "Expense_spentAt_idx" ON "Expense"("spentAt");

-- CreateIndex
CREATE INDEX "Expense_category_spentAt_idx" ON "Expense"("category", "spentAt");

-- CreateIndex
CREATE INDEX "Expense_channelId_spentAt_idx" ON "Expense"("channelId", "spentAt");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_createdAt_idx" ON "StockMovement"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_appointmentId_idx" ON "StockMovement"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "ProcedureProtocol_appointmentId_key" ON "ProcedureProtocol"("appointmentId");

-- CreateIndex
CREATE INDEX "ProcedureProtocol_clientId_createdAt_idx" ON "ProcedureProtocol"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "Appointment_promoCodeId_idx" ON "Appointment"("promoCodeId");

-- CreateIndex
CREATE INDEX "Client_referredByClientId_idx" ON "Client"("referredByClientId");

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_referredByClientId_fkey" FOREIGN KEY ("referredByClientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_promoCodeId_fkey" FOREIGN KEY ("promoCodeId") REFERENCES "PromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ClientPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPackage" ADD CONSTRAINT "ClientPackage_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPackage" ADD CONSTRAINT "ClientPackage_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageUsage" ADD CONSTRAINT "PackageUsage_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ClientPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageUsage" ADD CONSTRAINT "PackageUsage_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "MarketingChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcedureProtocol" ADD CONSTRAINT "ProcedureProtocol_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcedureProtocol" ADD CONSTRAINT "ProcedureProtocol_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity checks for money, sessions and stock
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "ClientPackage" ADD CONSTRAINT "ClientPackage_sessions_positive" CHECK ("totalSessions" > 0);
ALTER TABLE "ClientPackage" ADD CONSTRAINT "ClientPackage_price_non_negative" CHECK ("price" >= 0);
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_discount_non_negative" CHECK ("discountAmount" >= 0);
ALTER TABLE "PromoCode" ADD CONSTRAINT "PromoCode_value_valid" CHECK (
  "discountValue" > 0 AND ("discountType" <> 'PERCENT' OR "discountValue" <= 100)
);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_delta_non_zero" CHECK ("delta" <> 0);
ALTER TABLE "ProcedureProtocol" ADD CONSTRAINT "ProcedureProtocol_phototype_range" CHECK (
  "phototype" IS NULL OR "phototype" BETWEEN 1 AND 6
);
ALTER TABLE "Specialist" ADD CONSTRAINT "Specialist_payroll_valid" CHECK (
  "commissionPercent" BETWEEN 0 AND 100 AND "salaryFixed" >= 0
);

-- New permissions for the CRM suite, granted to the existing roles
INSERT INTO "Permission" ("id", "code", "description")
SELECT 'perm_' || md5(v.code || clock_timestamp()::text), v.code, v.code
FROM (VALUES
  ('finance.read'), ('finance.write'), ('finance.reports'),
  ('marketing.read'), ('marketing.write'),
  ('tasks.read'), ('tasks.write'),
  ('inventory.read'), ('inventory.write'),
  ('protocols.read'), ('protocols.write'),
  ('payroll.manage')
) AS v(code)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN (
  'finance.read', 'finance.write', 'finance.reports', 'marketing.read', 'marketing.write', 'tasks.read',
  'tasks.write', 'inventory.read', 'inventory.write', 'protocols.read', 'protocols.write', 'payroll.manage'
)
WHERE r."code" = 'OWNER'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN (
  'finance.read', 'finance.write', 'marketing.read', 'marketing.write', 'tasks.read', 'tasks.write',
  'inventory.read', 'inventory.write'
)
WHERE r."code" = 'ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('tasks.read', 'tasks.write', 'inventory.read', 'protocols.read', 'protocols.write')
WHERE r."code" = 'SPECIALIST'
ON CONFLICT DO NOTHING;

-- Администратор работает с кассой и долгами; выгрузка всей базы клиентов — только владельцу
DELETE FROM "RolePermission"
WHERE "roleId" IN (SELECT "id" FROM "Role" WHERE "code" = 'ADMIN')
  AND "permissionId" IN (SELECT "id" FROM "Permission" WHERE "code" = 'clients.export');

-- Course intervals: laser zones every ~6 weeks, botulinum therapy every ~4 months
UPDATE "Service" SET "repeatIntervalDays" = 42
WHERE "requiresResourceId" IS NOT NULL AND "repeatIntervalDays" IS NULL;

UPDATE "Service" s SET "repeatIntervalDays" = 120
FROM "ServiceCategory" c
WHERE s."categoryId" = c."id" AND c."slug" = 'botulinum-therapy' AND s."repeatIntervalDays" IS NULL;

-- Starter marketing channels (keys match utm_source, referrer host or the admin's choice)
INSERT INTO "MarketingChannel" ("id", "name", "sourceKeys", "sortOrder", "updatedAt")
SELECT 'chan_' || md5(v.name || clock_timestamp()::text), v.name, v.keys, v.sort_order, CURRENT_TIMESTAMP
FROM (VALUES
  ('Яндекс Директ', ARRAY['yandex', 'yandex_direct', 'direct.yandex'], 1),
  ('Яндекс Карты', ARRAY['yandex_maps', 'maps.yandex'], 2),
  ('Яндекс поиск', ARRAY['yandex.ru', 'ya.ru', 'www.yandex.ru'], 3),
  ('2ГИС', ARRAY['2gis', '2gis.ru'], 4),
  ('Zoon', ARRAY['zoon', 'zoon.ru'], 5),
  ('ВКонтакте', ARRAY['vk', 'vk.com', 'm.vk.com', 'vkontakte'], 6),
  ('Telegram и MAX', ARRAY['telegram', 't.me', 'max'], 7),
  ('Google', ARRAY['google', 'www.google.com', 'google.com'], 8),
  ('Рекомендация', ARRAY['referral'], 9),
  ('Звонок или визит', ARRAY['phone', 'walk_in'], 10),
  ('Сайт — прямой заход', ARRAY['direct'], 11)
) AS v(name, keys, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM "MarketingChannel");
