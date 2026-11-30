-- Отчёт владельцу в Telegram: чат владельца и включение ежедневного и еженедельного отчёта.

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "ownerDailyReportEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ownerReportChatId" TEXT,
ADD COLUMN     "ownerWeeklyReportEnabled" BOOLEAN NOT NULL DEFAULT false;
