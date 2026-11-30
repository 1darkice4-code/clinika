import Link from "next/link";
import { CalendarClock, CalendarOff } from "lucide-react";
import type { Prisma } from "@prisma/client/index";
import { permissions } from "@/config/permissions";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { ScheduleEditor, type TimeBlockView, type WeekdaySchedule } from "@/components/admin/schedule-editor";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { AccessDenied } from "@/components/admin/access-denied";
import { can, hasPermission } from "@/domain/auth/rbac";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { addDaysKey, formatMinutes, zonedDayKey, zonedMinutes } from "@/lib/week";

function firstBreak(value: Prisma.JsonValue | null): { breakStart: string; breakEnd: string } {
  const item = Array.isArray(value) ? value[0] : null;
  if (
    item &&
    typeof item === "object" &&
    !Array.isArray(item) &&
    typeof item.startsAtLocalTime === "string" &&
    typeof item.endsAtLocalTime === "string"
  ) {
    return { breakStart: item.startsAtLocalTime, breakEnd: item.endsAtLocalTime };
  }
  return { breakStart: "", breakEnd: "" };
}

function blockLabel(startsAt: Date, endsAt: Date, timezone: string) {
  const day = (key: string) =>
    new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "short" }).format(
      new Date(`${key}T12:00:00.000Z`)
    );
  const startKey = zonedDayKey(startsAt, timezone);
  const startMinutes = zonedMinutes(startsAt, timezone);
  const endMinutes = zonedMinutes(endsAt, timezone);
  if (startMinutes === 0 && endMinutes === 0) {
    const lastKey = addDaysKey(zonedDayKey(endsAt, timezone), -1);
    return lastKey === startKey ? `${day(startKey)}, весь день` : `${day(startKey)} — ${day(lastKey)}, весь день`;
  }
  const endKey = zonedDayKey(endsAt, timezone);
  if (endKey === startKey) return `${day(startKey)}, ${formatMinutes(startMinutes)}–${formatMinutes(endMinutes)}`;
  return `${day(startKey)} ${formatMinutes(startMinutes)} — ${day(endKey)} ${formatMinutes(endMinutes)}`;
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const user = await getCurrentUser();
  if (!can(user, permissions.scheduleRead)) return <AccessDenied />;
  const canWrite = hasPermission(user, permissions.scheduleWrite);
  // Специалист без права правки видит только свой график.
  const ownOnly = !canWrite;

  const [settings, specialists, resources] = await Promise.all([
    prisma.clinicSettings.findFirst({ select: { timezone: true } }),
    prisma.specialist.findMany({
      where: { deletedAt: null, ...(ownOnly ? { id: user.specialistId ?? "__none__" } : {}) },
      select: { id: true, firstName: true, lastName: true, isActive: true },
      orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { lastName: "asc" }]
    }),
    ownOnly
      ? Promise.resolve([])
      : prisma.resource.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
        })
  ]);
  const timezone = settings?.timezone ?? "Asia/Chita";

  const owners = [
    ...specialists.map((item) => ({
      key: `s:${item.id}`,
      kind: "specialist" as const,
      id: item.id,
      name: `${item.firstName} ${item.lastName}`,
      inactive: !item.isActive
    })),
    ...resources.map((item) => ({
      key: `r:${item.id}`,
      kind: "resource" as const,
      id: item.id,
      name: item.name,
      inactive: !item.isActive
    }))
  ];

  if (owners.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader icon={CalendarClock} title="Расписание" />
        <EmptyState
          icon={CalendarOff}
          title={ownOnly ? "Учётная запись не привязана к специалисту" : "Нет специалистов и аппаратов"}
          description={
            ownOnly
              ? "Попросите владельца привязать ваш вход к карточке в разделе «Специалисты»."
              : "Добавьте специалиста, чтобы задать его рабочие часы."
          }
        />
      </div>
    );
  }

  const requested = (await searchParams).owner;
  const owner = owners.find((item) => item.key === requested) ?? owners[0];
  const now = new Date();
  const [schedules, blocks] = await Promise.all([
    owner.kind === "specialist"
      ? prisma.workSchedule.findMany({ where: { specialistId: owner.id, isActive: true }, orderBy: { weekday: "asc" } })
      : prisma.resourceWorkSchedule.findMany({ where: { resourceId: owner.id, isActive: true }, orderBy: { weekday: "asc" } }),
    owner.kind === "specialist"
      ? prisma.timeBlock.findMany({
          where: { specialistId: owner.id, endsAtUtc: { gt: now } },
          orderBy: { startsAtUtc: "asc" },
          take: 50
        })
      : prisma.resourceTimeBlock.findMany({
          where: { resourceId: owner.id, endsAtUtc: { gt: now } },
          orderBy: { startsAtUtc: "asc" },
          take: 50
        })
  ]);

  const schedule: WeekdaySchedule[] = schedules.map((item) => ({
    weekday: item.weekday,
    startsAtLocalTime: item.startsAtLocalTime,
    endsAtLocalTime: item.endsAtLocalTime,
    ...firstBreak(item.breaksJson)
  }));
  const blockViews: TimeBlockView[] = blocks.map((block) => ({
    id: block.id,
    label: blockLabel(block.startsAtUtc, block.endsAtUtc, timezone),
    reason: block.reason
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        icon={CalendarClock}
        title="Расписание"
        description="Рабочие часы по дням недели и закрытое время. Изменения сразу влияют на свободные окна для записи."
      />
      {owners.length > 1 && (
        <nav aria-label="Чьё расписание" className="flex flex-wrap gap-1.5">
          {owners.map((item) => (
            <Link
              key={item.key}
              href={`/admin/schedule?owner=${item.key}`}
              aria-current={item.key === owner.key ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition",
                item.key === owner.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
                item.inactive && item.key !== owner.key && "opacity-60"
              )}
            >
              {item.kind === "resource" ? `${item.name} · аппарат` : item.name}
            </Link>
          ))}
        </nav>
      )}
      <ScheduleEditor
        key={owner.key}
        owner={{ kind: owner.kind, id: owner.id, name: owner.name }}
        timezone={timezone}
        schedule={schedule}
        blocks={blockViews}
        canWrite={canWrite}
      />
    </div>
  );
}
