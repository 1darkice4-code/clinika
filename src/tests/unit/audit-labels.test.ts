import { describe, expect, it } from "vitest";
import { auditActionLabel, humanizeAuditDescription } from "@/domain/audit/audit-labels";

describe("audit labels", () => {
  it("translates status codes in stored descriptions", () => {
    expect(humanizeAuditDescription("Статус записи изменен: CONFIRMED -> ARRIVED")).toBe(
      "Статус записи изменен: Подтверждена → Клиент пришел"
    );
    expect(humanizeAuditDescription("Статус заявки изменен: NEW -> NO_CONTACT")).toBe(
      "Статус заявки изменен: Новая → Не дозвонились"
    );
  });

  it("keeps unknown actions readable as they are", () => {
    expect(auditActionLabel("auth.login")).toBe("Вход в CRM");
    expect(auditActionLabel("custom.action")).toBe("custom.action");
  });
});
