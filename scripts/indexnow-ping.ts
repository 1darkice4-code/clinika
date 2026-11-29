/**
 * Сообщает Яндексу и другим поисковикам (через IndexNow) обо всех страницах из sitemap.
 * Запускать после выкатки:  npx tsx scripts/indexnow-ping.ts
 * Адрес сайта берётся из APP_URL (по умолчанию https://siyanieclinic.ru).
 */
import "dotenv/config";
import { INDEXNOW_KEY } from "../src/config/indexnow";

const site = (process.env.APP_URL || "https://siyanieclinic.ru").replace(/\/$/, "");
const host = new URL(site).host;
const endpoints = ["https://yandex.com/indexnow", "https://api.indexnow.org/indexnow"];

async function main() {
  const sitemap = await fetch(`${site}/sitemap.xml`).then((response) => {
    if (!response.ok) throw new Error(`sitemap.xml: HTTP ${response.status}`);
    return response.text();
  });
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1].trim());
  if (urlList.length === 0) throw new Error("В sitemap.xml нет адресов.");

  const keyFile = await fetch(`${site}/${INDEXNOW_KEY}.txt`);
  if (!keyFile.ok || (await keyFile.text()).trim() !== INDEXNOW_KEY) {
    throw new Error(`Файл ключа ${site}/${INDEXNOW_KEY}.txt недоступен — сначала выкатите сайт.`);
  }

  const body = JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${site}/${INDEXNOW_KEY}.txt`, urlList });
  for (const endpoint of endpoints) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body
    });
    // 200 и 202 — принято; 422 — адреса не совпадают с host; 403 — ключ не найден.
    console.info(`${endpoint}: HTTP ${response.status} (${urlList.length} адресов)`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
