import { normalizePhone } from "@/domain/client/phone";

function safeNormalize(phone: string): string | null {
  try {
    return normalizePhone(phone);
  } catch {
    return null;
  }
}

/** Ссылка на чат WhatsApp с готовым текстом; null, если телефон некорректный. */
export function whatsappLink(phone: string, text?: string): string | null {
  const normalized = safeNormalize(phone);
  if (!normalized) return null;
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${normalized.slice(1)}${query}`;
}

/** Открывает Telegram по номеру — сработает, если клиент разрешил поиск по телефону. */
export function telegramPhoneLink(phone: string): string | null {
  const normalized = safeNormalize(phone);
  return normalized ? `https://t.me/${normalized}` : null;
}

export function smsLink(phone: string, text?: string): string | null {
  const normalized = safeNormalize(phone);
  if (!normalized) return null;
  return text ? `sms:${normalized}?body=${encodeURIComponent(text)}` : `sms:${normalized}`;
}

export function telLink(phone: string): string | null {
  const normalized = safeNormalize(phone);
  return normalized ? `tel:${normalized}` : null;
}
