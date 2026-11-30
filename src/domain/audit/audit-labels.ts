import { appointmentStatusLabels, leadStatusLabels } from "@/domain/crm/status-labels";

/** Что произошло — по-человечески. Незнакомые коды показываются как есть. */
export const auditActionLabels: Record<string, string> = {
  "auth.login": "Вход в CRM",
  "appointment.create.public": "Запись с сайта",
  "appointment.create.admin": "Запись из CRM",
  "appointment.status.change": "Статус записи",
  "appointment.reschedule": "Перенос записи",
  "appointment.assign_operator": "Оператор записи",
  "lead.create.public": "Заявка с сайта",
  "lead.create.admin": "Заявка из CRM",
  "lead.status.change": "Статус заявки",
  "client.create.admin": "Новый клиент",
  "client.update": "Данные клиента",
  "client.note.create": "Заметка о клиенте",
  "client.note.archive": "Удалена заметка",
  "clients.export": "Выгрузка клиентов",
  "task.create": "Новая задача",
  "task.update": "Изменена задача",
  "task.status.change": "Статус задачи",
  "service.create": "Новая услуга",
  "service.update": "Изменена услуга",
  "specialist.create": "Новый специалист",
  "specialist.update": "Изменён специалист",
  "resource.create": "Новый аппарат",
  "resource.update": "Изменён аппарат",
  "schedule.work_schedule.replace": "Рабочие часы",
  "schedule.time_block.create": "Закрыто время",
  "schedule.time_block.delete": "Открыто время",
  "review.create": "Новый отзыв",
  "review.update": "Изменён отзыв",
  "user.create": "Новый пользователь",
  "user.update": "Изменён пользователь",
  "settings.update": "Настройки клиники",
  "notification.resend": "Повтор уведомления"
};

export const auditEntityLabels: Record<string, string> = {
  Appointment: "Записи",
  Lead: "Заявки",
  Client: "Клиенты",
  ClientNote: "Заметки",
  Task: "Задачи",
  Service: "Услуги",
  Specialist: "Специалисты",
  Resource: "Аппараты",
  TimeBlock: "Закрытое время",
  ResourceTimeBlock: "Закрытое время аппарата",
  Review: "Отзывы",
  User: "Пользователи",
  ClinicSettings: "Настройки",
  Notification: "Уведомления"
};

export function auditActionLabel(action: string) {
  return auditActionLabels[action] ?? action;
}

const statusLabels: Record<string, string> = { ...leadStatusLabels, ...appointmentStatusLabels };
const statusPattern = new RegExp(`\\b(${Object.keys(statusLabels).join("|")})\\b`, "g");

/** Описание из журнала с русскими названиями статусов вместо кодов: «CONFIRMED -> ARRIVED» → «Подтверждена → Клиент пришел». */
export function humanizeAuditDescription(description: string) {
  return description.replace(statusPattern, (code) => statusLabels[code] ?? code).replace(/ -> /g, " → ");
}
