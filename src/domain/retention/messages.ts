import { CLINIC_CONTACTS, CLINIC_SITE_URL } from "@/config/clinic";

export type ReviewLinks = {
  yandex?: string | null;
  twoGis?: string | null;
  prodoctorov?: string | null;
};

const signature = "Клиника «Сияние»";

export function visitReminderText(name: string, serviceName: string, when: string): string {
  return `${name}, здравствуйте! Напоминаем о записи в «Сияние» ${when}: ${serviceName}. Адрес: ${CLINIC_CONTACTS.address}. Если планы изменились, ответьте на это сообщение. ${signature}`;
}

/** Напоминание через бота: ответ в боте администратор не увидит, поэтому — телефон. */
export function botVisitReminderText(
  name: string,
  serviceName: string,
  when: string,
  phone: string = CLINIC_CONTACTS.phone
): string {
  return `${name}, здравствуйте! Напоминаем о записи в «Сияние» ${when}: ${serviceName}. Адрес: ${CLINIC_CONTACTS.address}. Если планы изменились, позвоните нам: ${phone}. ${signature}`;
}

export function courseReminderText(name: string, serviceName: string): string {
  return `${name}, здравствуйте! Подошло время следующего сеанса: ${serviceName}. Подобрать вам удобное время? Онлайн-запись: ${CLINIC_SITE_URL}/booking. ${signature}`;
}

export function reviewRequestText(name: string, links: ReviewLinks): string {
  const targets = [
    links.yandex ? `Яндекс Карты: ${links.yandex}` : null,
    links.twoGis ? `2ГИС: ${links.twoGis}` : null,
    links.prodoctorov ? `ПроДокторов: ${links.prodoctorov}` : null
  ].filter(Boolean);
  const where = targets.length > 0 ? ` ${targets.join("; ")}.` : "";
  return `${name}, спасибо, что пришли в «Сияние»! Нам очень поможет ваш отзыв — пара предложений о визите.${where} ${signature}`;
}

export function birthdayText(name: string): string {
  return `${name}, с днём рождения! Желаем здоровья и отличного настроения. Будем рады видеть вас в «Сиянии». ${signature}`;
}

export function reactivationText(name: string): string {
  return `${name}, здравствуйте! Давно не виделись. Если захотите продолжить уход или курс, запишитесь онлайн: ${CLINIC_SITE_URL}/booking или по телефону ${CLINIC_CONTACTS.phone}. ${signature}`;
}

export function hasAnyReviewLink(links: ReviewLinks): boolean {
  return Boolean(links.yandex || links.twoGis || links.prodoctorov);
}

export function parseReviewLinks(value: unknown): ReviewLinks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const pick = (key: string) =>
    typeof record[key] === "string" && record[key] ? (record[key] as string) : null;
  return { yandex: pick("yandex"), twoGis: pick("twoGis"), prodoctorov: pick("prodoctorov") };
}
