export const permissions = {
  dashboardRead: "dashboard.read",
  clientsRead: "clients.read",
  clientsWrite: "clients.write",
  clientsExport: "clients.export",
  leadsRead: "leads.read",
  leadsWrite: "leads.write",
  appointmentsRead: "appointments.read",
  appointmentsWrite: "appointments.write",
  scheduleRead: "schedule.read",
  scheduleWrite: "schedule.write",
  contentRead: "content.read",
  contentWrite: "content.write",
  notificationsRead: "notifications.read",
  notificationsWrite: "notifications.write",
  analyticsRead: "analytics.read",
  usersManage: "users.manage",
  rolesManage: "roles.manage",
  auditRead: "audit.read",
  settingsWrite: "settings.write",
  financeRead: "finance.read",
  financeWrite: "finance.write",
  /** Прибыль, расходы, выручка за месяц и деньги в маркетинге — только владелец. */
  financeReports: "finance.reports",
  marketingRead: "marketing.read",
  marketingWrite: "marketing.write",
  tasksRead: "tasks.read",
  tasksWrite: "tasks.write",
  inventoryRead: "inventory.read",
  inventoryWrite: "inventory.write",
  protocolsRead: "protocols.read",
  protocolsWrite: "protocols.write",
  payrollManage: "payroll.manage",
  /** Цены, курсы, длительности, видимость услуг на сайте и условия акции — только владелец. */
  pricesWrite: "prices.write"
} as const;

export type PermissionCode = (typeof permissions)[keyof typeof permissions];

export const roleDefaults: Record<string, PermissionCode[]> = {
  OWNER: Object.values(permissions),
  ADMIN: [
    permissions.dashboardRead,
    permissions.clientsRead,
    permissions.clientsWrite,
    permissions.leadsRead,
    permissions.leadsWrite,
    permissions.appointmentsRead,
    permissions.appointmentsWrite,
    permissions.scheduleRead,
    permissions.scheduleWrite,
    permissions.contentRead,
    permissions.contentWrite,
    permissions.notificationsRead,
    permissions.notificationsWrite,
    permissions.analyticsRead,
    permissions.auditRead,
    permissions.settingsWrite,
    permissions.financeRead,
    permissions.financeWrite,
    permissions.marketingRead,
    permissions.marketingWrite,
    permissions.tasksRead,
    permissions.tasksWrite,
    permissions.inventoryRead,
    permissions.inventoryWrite,
    // Специалисты в CRM не входят — протокол процедуры заполняет администратор.
    permissions.protocolsRead,
    permissions.protocolsWrite
  ],
  SPECIALIST: [
    permissions.dashboardRead,
    permissions.clientsRead,
    permissions.appointmentsRead,
    permissions.scheduleRead,
    permissions.tasksRead,
    permissions.tasksWrite,
    permissions.inventoryRead,
    permissions.protocolsRead,
    permissions.protocolsWrite
  ]
};
