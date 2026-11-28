/**
 * Builds a Yandex Maps embed (iframe) URL and an external "directions" URL from
 * the clinic address. If an admin stores a real widget URL in settings
 * (`mapEmbedUrl`), that is honored as-is. The clinic's default address uses its
 * organization card; other addresses use a search widget.
 */
import { CLINIC_CONTACTS } from "@/config/clinic";

const CLINIC_MAP_EMBED_URL = "https://yandex.ru/map-widget/v1/?z=12&ol=biz&oid=58762240303";

function isEmbeddableYandexUrl(url: string): boolean {
  return /(?:^https:\/\/)(?:[\w-]+\.)*yandex\.[a-z]+\/map-widget\//i.test(url);
}

export function buildMapEmbedUrl(address: string, storedUrl?: string | null): string {
  if (storedUrl && isEmbeddableYandexUrl(storedUrl)) return storedUrl;
  if (address.trim() === CLINIC_CONTACTS.address) return CLINIC_MAP_EMBED_URL;
  const query = encodeURIComponent(address);
  return `https://yandex.ru/map-widget/v1/?mode=search&text=${query}&z=16`;
}

export function buildDirectionsUrl(address: string): string {
  return `https://yandex.ru/maps/?rtext=~${encodeURIComponent(address)}&rtt=auto`;
}
