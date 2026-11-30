-- Цены, курсы, длительности и акция переезжают в CRM: с этой миграции источник правды — база.

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "coursePrice10" INTEGER,
ADD COLUMN     "coursePrice4" INTEGER,
ADD COLUMN     "coursePrice6" INTEGER;

-- CreateTable
CREATE TABLE "SitePromo" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lastDay" TEXT NOT NULL,
    "firstSessionDiscountPercent" INTEGER NOT NULL,
    "referralDiscountPercent" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SitePromo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SitePromo_code_key" ON "SitePromo"("code");

ALTER TABLE "Service" ADD CONSTRAINT "Service_course_prices_positive" CHECK (
  ("coursePrice4" IS NULL OR "coursePrice4" > 0)
  AND ("coursePrice6" IS NULL OR "coursePrice6" > 0)
  AND ("coursePrice10" IS NULL OR "coursePrice10" > 0)
);

ALTER TABLE "SitePromo" ADD CONSTRAINT "SitePromo_terms_check" CHECK (
  "firstSessionDiscountPercent" BETWEEN 0 AND 90
  AND "referralDiscountPercent" BETWEEN 0 AND 90
  AND "lastDay" ~ '^\d{4}-\d{2}-\d{2}$'
);

-- Курсы и длительности зон лазера (длительности — по темпу Lamis XL) и комплексов из прайса в коде.
-- После этой миграции их меняют только в CRM: скрипты публикации существующие цены не трогают.
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 3400, "coursePrice6" = 4800, "coursePrice10" = 7500 WHERE "slug" = 'laser-upper-lip';
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 3400, "coursePrice6" = 4800, "coursePrice10" = 7500 WHERE "slug" = 'laser-chin';
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 3700, "coursePrice6" = 5300, "coursePrice10" = 8400 WHERE "slug" = 'laser-neck';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 8300, "coursePrice6" = 11800, "coursePrice10" = 19000 WHERE "slug" = 'laser-full-face';
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 5600, "coursePrice6" = 8000, "coursePrice10" = 12000 WHERE "slug" = 'laser-underarms';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 6000, "coursePrice6" = 8400, "coursePrice10" = 13000 WHERE "slug" = 'laser-shoulders';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 6000, "coursePrice6" = 8400, "coursePrice10" = 13000 WHERE "slug" = 'laser-forearms';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 11300, "coursePrice6" = 16200, "coursePrice10" = 25000 WHERE "slug" = 'laser-full-arms';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 10000, "coursePrice6" = 13800, "coursePrice10" = 22000 WHERE "slug" = 'laser-thighs';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 10000, "coursePrice6" = 13800, "coursePrice10" = 22000 WHERE "slug" = 'laser-shins';
UPDATE "Service" SET "durationMinutes" = 45, "coursePrice4" = 16000, "coursePrice6" = 23100, "coursePrice10" = 36000 WHERE "slug" = 'laser-full-legs';
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 6000, "coursePrice6" = 8400, "coursePrice10" = 13000 WHERE "slug" = 'laser-classic-bikini';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 10000, "coursePrice6" = 13800, "coursePrice10" = 22000 WHERE "slug" = 'laser-deep-bikini';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 9000, "coursePrice6" = 12900, "coursePrice10" = 20000 WHERE "slug" = 'laser-back';
UPDATE "Service" SET "durationMinutes" = 15, "coursePrice4" = 6000, "coursePrice6" = 8400, "coursePrice10" = 13000 WHERE "slug" = 'laser-lower-back';
UPDATE "Service" SET "durationMinutes" = 30, "coursePrice4" = 6000, "coursePrice6" = 8400, "coursePrice10" = 13000 WHERE "slug" = 'laser-abdomen';
UPDATE "Service" SET "durationMinutes" = 45 WHERE "slug" = 'laser-bikini-underarms';
UPDATE "Service" SET "durationMinutes" = 90 WHERE "slug" = 'laser-full-body';

-- Текущая акция сайта
INSERT INTO "SitePromo" ("id", "code", "name", "lastDay", "firstSessionDiscountPercent", "referralDiscountPercent", "isActive", "updatedAt")
VALUES ('promo_gladkiy_sezon', 'gladkiy-sezon', 'Сезон гладкой кожи', '2027-02-28', 30, 15, true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Цены и акции правит только владелец
INSERT INTO "Permission" ("id", "code", "description")
VALUES ('perm_' || md5('prices.write' || clock_timestamp()::text), 'prices.write', 'prices.write')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'prices.write'
WHERE r."code" = 'OWNER'
ON CONFLICT DO NOTHING;
