import { Settings } from "lucide-react";
import { permissions } from "@/config/permissions";
import { SettingsForm } from "@/components/admin/settings-form";
import { BotMessagesForm } from "@/components/admin/bot-messages-form";
import { LegalDetailsForm } from "@/components/admin/legal-details-form";
import { OwnerReportForm } from "@/components/admin/owner-report-form";
import { MessengerSettings } from "@/components/admin/messenger-settings";
import { PageHeader } from "@/components/admin/page-header";
import { ReviewLinksForm } from "@/components/admin/review-links-form";
import { parseReviewLinks } from "@/domain/retention/messages";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { assertPermission, hasPermission } from "@/domain/auth/rbac";
import { getBotSettings } from "@/domain/messenger/bots";
import { prisma } from "@/lib/prisma";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  assertPermission(user, permissions.dashboardRead);
  const canWrite = Boolean(user?.permissions.includes(permissions.settingsWrite));

  const settings = await prisma.clinicSettings.findFirst({
    select: {
      clinicName: true,
      legalName: true,
      taxId: true,
      address: true,
      phone: true,
      email: true,
      timezone: true,
      mapEmbedUrl: true,
      bookingMinLeadMinutes: true,
      bookingMaxHorizonDays: true,
      telegramAdminChatId: true,
      telegramNotificationsEnabled: true,
      telegramBotTokenEncrypted: true,
      reviewLinksJson: true,
      botRemindersEnabled: true,
      botReviewRequestsEnabled: true,
      botCourseInvitesEnabled: true,
      ogrn: true,
      medicalLicense: true,
      signatoryName: true,
      signatoryPosition: true,
      signatoryBasis: true
    }
  });
  // Отчёт владельцу — только владельцу: Chat ID и настройки не уходят в страницу администратора.
  const canReports = hasPermission(user, permissions.financeReports);
  const ownerReport = canReports
    ? await prisma.clinicSettings.findFirst({
        select: { ownerReportChatId: true, ownerDailyReportEnabled: true, ownerWeeklyReportEnabled: true }
      })
    : null;
  const reviewLinks = parseReviewLinks(settings?.reviewLinksJson);
  const [bots, linkedClients] = canWrite
    ? await Promise.all([
        getBotSettings(),
        prisma.clientMessenger.count({ where: { unsubscribedAt: null } })
      ])
    : [[], 0];
  const publicSettings = settings
    ? (({ telegramBotTokenEncrypted, reviewLinksJson, ...safe }) => ({
        ...safe,
        reviewLinksConfigured: reviewLinksJson !== null,
        telegramBotTokenConfigured: Boolean(telegramBotTokenEncrypted)
      }))(settings)
    : null;

  return (
    <div>
      <PageHeader
        icon={Settings}
        title="Настройки"
        description="Контакты клиники, юридические данные и правила онлайн-записи."
      />

      {canWrite ? (
        <div className="mt-6">
          <SettingsForm settings={publicSettings} />
          <MessengerSettings settings={bots} />
          <BotMessagesForm
            settings={{
              botRemindersEnabled: settings?.botRemindersEnabled ?? false,
              botReviewRequestsEnabled: settings?.botReviewRequestsEnabled ?? false,
              botCourseInvitesEnabled: settings?.botCourseInvitesEnabled ?? false
            }}
            connectedBots={bots
              .filter((bot) => bot.connectedAt)
              .map((bot) => (bot.platform === "max" ? "MAX" : "Telegram"))}
            linkedClients={linkedClients}
          />
          <LegalDetailsForm
            details={{
              ogrn: settings?.ogrn ?? null,
              medicalLicense: settings?.medicalLicense ?? null,
              signatoryName: settings?.signatoryName ?? null,
              signatoryPosition: settings?.signatoryPosition ?? null,
              signatoryBasis: settings?.signatoryBasis ?? null
            }}
          />
          <ReviewLinksForm links={reviewLinks} />
          {canReports && (
            <OwnerReportForm
              settings={{
                ownerReportChatId: ownerReport?.ownerReportChatId ?? null,
                ownerDailyReportEnabled: ownerReport?.ownerDailyReportEnabled ?? false,
                ownerWeeklyReportEnabled: ownerReport?.ownerWeeklyReportEnabled ?? false
              }}
            />
          )}
        </div>
      ) : (
        <Card className="mt-6">
          <CardContent>
            <dl className="grid gap-4 text-sm md:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Клиника</dt>
                <dd className="mt-1 font-medium">{settings?.clinicName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Часовой пояс</dt>
                <dd className="mt-1 font-medium">{settings?.timezone}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Телефон</dt>
                <dd className="mt-1 font-medium">{settings?.phone}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="mt-1 font-medium">{settings?.email}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
