import type { ComponentType } from "react";
import {
  BadgeRussianRuble,
  BarChart3,
  Bell,
  MessageSquareQuote,
  Boxes,
  CalendarClock,
  CalendarDays,
  Gift,
  ClipboardList,
  HeartHandshake,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Tags,
  Ticket,
  Users,
  Wallet,
  WandSparkles,
  Zap
} from "lucide-react";
import { permissions, type PermissionCode } from "@/config/permissions";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission: PermissionCode;
};

export type AdminNavGroup = {
  /** Section caption shown above the group; empty string renders no caption. */
  label: string;
  items: AdminNavItem[];
};

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: "",
    items: [{ href: "/admin", label: "Обзор", icon: LayoutDashboard, permission: permissions.dashboardRead }]
  },
  {
    label: "Работа",
    items: [
      { href: "/admin/calendar", label: "Календарь", icon: CalendarDays, permission: permissions.scheduleRead },
      { href: "/admin/leads", label: "Заявки", icon: ClipboardList, permission: permissions.leadsRead },
      { href: "/admin/appointments", label: "Записи", icon: CalendarClock, permission: permissions.appointmentsRead },
      { href: "/admin/clients", label: "Клиенты", icon: Users, permission: permissions.clientsRead },
      { href: "/admin/tasks", label: "Задачи", icon: ListTodo, permission: permissions.tasksRead }
    ]
  },
  {
    label: "Клиенты и реклама",
    items: [
      { href: "/admin/retention", label: "Удержание", icon: HeartHandshake, permission: permissions.clientsRead },
      { href: "/admin/marketing", label: "Маркетинг", icon: Megaphone, permission: permissions.marketingRead },
      { href: "/admin/broadcasts", label: "Рассылки", icon: Send, permission: permissions.marketingRead }
    ]
  },
  {
    label: "Деньги",
    items: [
      { href: "/admin/finance", label: "Финансы", icon: Wallet, permission: permissions.financeRead },
      { href: "/admin/packages", label: "Абонементы", icon: Ticket, permission: permissions.financeRead },
      { href: "/admin/certificates", label: "Сертификаты", icon: Gift, permission: permissions.financeRead },
      { href: "/admin/payroll", label: "Зарплата", icon: BadgeRussianRuble, permission: permissions.payrollManage }
    ]
  },
  {
    label: "Каталог",
    items: [
      { href: "/admin/prices", label: "Цены", icon: Tags, permission: permissions.pricesWrite },
      { href: "/admin/services", label: "Услуги", icon: Sparkles, permission: permissions.contentRead },
      { href: "/admin/specialists", label: "Специалисты", icon: Stethoscope, permission: permissions.contentRead },
      { href: "/admin/resources", label: "Аппараты", icon: Zap, permission: permissions.contentRead },
      { href: "/admin/schedule", label: "Расписание", icon: CalendarClock, permission: permissions.scheduleRead },
      { href: "/admin/inventory", label: "Склад", icon: Boxes, permission: permissions.inventoryRead },
      { href: "/admin/reviews", label: "Отзывы", icon: MessageSquareQuote, permission: permissions.contentRead },
      { href: "/admin/content", label: "Контент", icon: WandSparkles, permission: permissions.contentRead }
    ]
  },
  {
    label: "Система",
    items: [
      { href: "/admin/notifications", label: "Уведомления", icon: Bell, permission: permissions.notificationsRead },
      { href: "/admin/analytics", label: "Аналитика", icon: BarChart3, permission: permissions.analyticsRead },
      { href: "/admin/users", label: "Пользователи", icon: ShieldCheck, permission: permissions.usersManage },
      { href: "/admin/audit", label: "Аудит", icon: ScrollText, permission: permissions.auditRead },
      { href: "/admin/settings", label: "Настройки", icon: Settings, permission: permissions.dashboardRead }
    ]
  }
];

/** Flat list of every nav item, kept for lookups and back-compat. */
export const adminNavItems: AdminNavItem[] = adminNavGroups.flatMap((group) => group.items);

export function isActiveNavHref(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
