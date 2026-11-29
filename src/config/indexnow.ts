/**
 * IndexNow: протокол, по которому Яндекс (и Bing) сразу узнают о новых и изменённых страницах.
 * Ключ не секретный — поисковик проверяет его по файлу https://siyanieclinic.ru/<ключ>.txt
 * (лежит в public). Отправка списка страниц — scripts/indexnow-ping.ts после каждой выкатки.
 */
export const INDEXNOW_KEY = "91128ab06f050ff2ffdef4ab7e6b2ccb";
