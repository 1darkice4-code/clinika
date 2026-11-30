import { describe, expect, it } from "vitest";
import { permissions, roleDefaults } from "@/config/permissions";

describe("role permissions", () => {
  it("gives the owner everything", () => {
    expect(new Set(roleDefaults.OWNER)).toEqual(new Set(Object.values(permissions)));
  });

  it("keeps profit, expenses, payroll and client export away from the administrator", () => {
    const admin = new Set(roleDefaults.ADMIN);
    for (const code of [
      permissions.financeReports,
      permissions.payrollManage,
      permissions.pricesWrite,
      permissions.clientsExport,
      permissions.usersManage
    ]) {
      expect(admin.has(code), code).toBe(false);
    }
    for (const code of [
      permissions.financeRead,
      permissions.financeWrite,
      permissions.appointmentsWrite,
      permissions.tasksWrite,
      // Специалисты в CRM не входят — протоколы ведёт администратор.
      permissions.protocolsRead,
      permissions.protocolsWrite
    ]) {
      expect(admin.has(code), code).toBe(true);
    }
  });
});
