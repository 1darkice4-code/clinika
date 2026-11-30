import { Download, Send } from "lucide-react";
import { permissions } from "@/config/permissions";
import { BroadcastComposer } from "@/components/admin/broadcast-composer";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { clinicTimezone } from "@/domain/booking/admin-booking-options";
import { loadSegment, parseSegment } from "@/domain/retention/segment";
import { CLINIC_SITE_URL } from "@/config/clinic";
import { promoLastDayLabel } from "@/domain/promo/current-promo";
import { loadPriceCatalog, promoRunning } from "@/domain/service/price-catalog";
import { formatClinicDate } from "@/lib/date-time";
import { prisma } from "@/lib/prisma";

export default async function BroadcastsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await getCurrentUser();
  assertPermission(user, permissions.marketingRead);
  const canExport = hasPermission(user, permissions.clientsExport);
  const params = await searchParams;
  const filters = parseSegment(params);
  const timezone = await clinicTimezone();
  const { promo } = await loadPriceCatalog();
  const [recipients, categories, tags] = await Promise.all([
    params.go ? loadSegment(filters, 500) : Promise.resolve(null),
    prisma.serviceCategory.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true }
    }),
    prisma.tag.findMany({ orderBy: { name: "asc" }, select: { name: true } })
  ]);
  const query = new URLSearchParams(
    Object.entries({
      consent: filters.consent,
      visited: filters.visited,
      inactiveDays: filters.inactiveDays?.toString(),
      categoryId: filters.categoryId,
      tag: filters.tag,
      activePackage: filters.activePackage
    }).filter((entry): entry is [string, string] => Boolean(entry[1]))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Send}
        title="Рассылки"
        description="Соберите сегмент клиентов и напишите им. Рекламные сообщения — только с согласием клиента."
      />
      <Card>
        <CardHeader>
          <CardTitle>Кому пишем</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <input type="hidden" name="go" value="1" />
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Согласие</span>
              <Select name="consent" defaultValue={filters.consent}>
                <option value="marketing">Только согласные на рассылку</option>
                <option value="all">Все (для служебных сообщений)</option>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Визиты</span>
              <Select name="visited" defaultValue={filters.visited}>
                <option value="any">Неважно</option>
                <option value="ever">Были хотя бы раз</option>
                <option value="never">Ещё не были (только заявка)</option>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Не были дольше, дней</span>
              <Input
                name="inactiveDays"
                type="number"
                min={0}
                max={3650}
                defaultValue={filters.inactiveDays ?? ""}
                placeholder="например 60"
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Получали услуги направления</span>
              <Select name="categoryId" defaultValue={filters.categoryId ?? ""}>
                <option value="">Любого</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Тег</span>
              <Select name="tag" defaultValue={filters.tag ?? ""}>
                <option value="">Любой</option>
                {tags.map((tag) => (
                  <option key={tag.name} value={tag.name}>
                    {tag.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Активный абонемент</span>
              <Select name="activePackage" defaultValue={filters.activePackage}>
                <option value="any">Неважно</option>
                <option value="yes">Есть</option>
                <option value="no">Нет</option>
              </Select>
            </label>
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-3">
              <Button type="submit">Показать клиентов</Button>
              {recipients && canExport && (
                <a
                  href={`/api/admin/broadcasts/export?${query}`}
                  className="inline-flex h-11 items-center gap-2 rounded-md border bg-card px-4 text-sm font-medium hover:bg-muted"
                >
                  <Download className="h-4 w-4" />
                  Скачать CSV для SMS-сервиса
                </a>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {recipients && (
        <Card>
          <CardHeader>
            <CardTitle>
              Получатели <span className="text-muted-foreground">{recipients.length}</span>
            </CardTitle>
            <CardDescription>
              Нажимайте WhatsApp по очереди — откроется чат с готовым текстом. Для сотен адресатов
              используйте CSV и SMS-сервис.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BroadcastComposer
              recipients={recipients.map((recipient) => ({
                id: recipient.id,
                name: recipient.name,
                phone: recipient.phone,
                lastVisit: recipient.lastVisitAt
                  ? formatClinicDate(recipient.lastVisitAt, timezone)
                  : null
              }))}
              defaultText={
                promoRunning(promo)
                  ? `{имя}, здравствуйте! Это клиника «Сияние». До ${promoLastDayLabel(promo.lastDay)} — скидка ${promo.firstSessionDiscountPercent}% на первый сеанс лазерной эпиляции. Подробнее и запись: ${CLINIC_SITE_URL}/akcii`
                  : `{имя}, здравствуйте! Это клиника «Сияние». Будем рады видеть вас снова — запись онлайн: ${CLINIC_SITE_URL}/booking`
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
