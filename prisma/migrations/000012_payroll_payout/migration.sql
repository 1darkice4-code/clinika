-- Выплата зарплаты проводится расходом «Зарплата»: одна выплата на специалиста за месяц.

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "payrollMonth" TEXT,
ADD COLUMN     "payrollSpecialistId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Expense_payrollSpecialistId_payrollMonth_key" ON "Expense"("payrollSpecialistId", "payrollMonth");
