import { Tags } from "lucide-react";
import { permissions } from "@/config/permissions";
import { PageHeader } from "@/components/admin/page-header";
import {
  PriceRowsHeader,
  PromoTermsForm,
  ServicePriceRow,
  type PriceRowValues
} from "@/components/admin/price-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission } from "@/domain/auth/rbac";
import { formatRub } from "@/domain/finance/money";
import { PUBLIC_HIDDEN_SERVICE_SLUGS } from "@/domain/service/current-price-list";
import { comboRegularPrice } from "@/domain/service/laser-combo";
import { CATALOG_SLUGS, loadPriceCatalog } from "@/domain/service/price-catalog";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function PricesAdminPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.pricesWrite);

  const [catalog, rows] = await Promise.all([
    loadPriceCatalog(),
    prisma.service.findMany({
      where: { slug: { in: [...CATALOG_SLUGS] } },
      select: { id: true, slug: true, coursePrice4: true, coursePrice6: true, coursePrice10: true }
    })
  ]);
  const idOf = (slug: string) => rows.find((row) => row.slug === slug)?.id ?? null;

  const laserGroups = [...new Set(catalog.laserServices.map((zone) => zone.group))].map(
    (group) => ({
      name: group,
      rows: catalog.laserServices
        .filter((zone) => zone.group === group)
        .map((zone): PriceRowValues => ({
          id: idOf(zone.slug),
          name: zone.zone,
          kind: "laser",
          priceExact: zone.prices.one,
          priceFrom: null,
          coursePrice4: zone.prices.four,
          coursePrice6: zone.prices.six,
          coursePrice10: zone.prices.ten,
          durationMinutes: zone.durationMinutes,
          isActive: zone.visible
        }))
    })
  );
  const comboRows = catalog.combos.map((combo): PriceRowValues => ({
    id: idOf(combo.slug),
    name: combo.name,
    kind: "combo",
    priceExact: combo.price,
    priceFrom: null,
    coursePrice4: null,
    coursePrice6: null,
    coursePrice10: null,
    durationMinutes: combo.durationMinutes,
    isActive: combo.visible,
    hint: `Зоны по отдельности — ${formatRub(comboRegularPrice(combo, catalog.laserServices))}`
  }));
  const cosmetologyGroups = catalog.cosmetologyGroups.map((group) => ({
    name: group.name,
    rows: group.items.map((item): PriceRowValues => ({
      id: idOf(item.slug),
      name: item.name,
      kind: "cosmetology",
      priceExact: item.priceExact,
      priceFrom: item.priceFrom ?? null,
      coursePrice4: null,
      coursePrice6: null,
      coursePrice10: null,
      durationMinutes: item.durationMinutes,
      isActive: item.visible,
      hint: PUBLIC_HIDDEN_SERVICE_SLUGS.has(item.slug)
        ? "Только в CRM: на сайте показывается общая цена «от»"
        : undefined
    }))
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Tags}
        title="Цены"
        description="Цены, курсы, длительность и акция для сайта, онлайн-записи и ботов. Сохранённая цена сразу видна везде; уже созданные записи сохраняют свою цену."
      />

      <Card>
        <CardHeader>
          <CardTitle>Акция</CardTitle>
        </CardHeader>
        <CardContent>
          <PromoTermsForm promo={catalog.promo} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Лазерная эпиляция</CardTitle>
          <p className="text-sm text-muted-foreground">
            Цена сеанса и курсов на 4, 6 и 10 сеансов. Длительность задаёт окна для записи.
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          <PriceRowsHeader kind="laser" />
          {laserGroups.map((group) => (
            <section key={group.name}>
              <h3 className="text-sm font-semibold text-muted-foreground">{group.name}</h3>
              {group.rows.map((row) => (
                <ServicePriceRow key={row.name} row={row} />
              ))}
            </section>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Комплексы лазера</CardTitle>
          <p className="text-sm text-muted-foreground">
            Комплекс должен стоить меньше суммы своих зон по отдельности.
          </p>
        </CardHeader>
        <CardContent>
          <PriceRowsHeader kind="combo" />
          {comboRows.map((row) => (
            <ServicePriceRow key={row.name} row={row} />
          ))}
        </CardContent>
      </Card>

      {cosmetologyGroups.map((group) => (
        <Card key={group.name}>
          <CardHeader>
            <CardTitle>{group.name}</CardTitle>
            <p className="text-sm text-muted-foreground">
              «Цена» — точная стоимость, «Цена от» — когда итог зависит от дозировки. Пустые поля —
              «стоимость уточняется».
            </p>
          </CardHeader>
          <CardContent>
            <PriceRowsHeader kind="cosmetology" />
            {group.rows.map((row) => (
              <ServicePriceRow key={row.name} row={row} />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
