/** Фото специалистов из папки public — пока в CRM фото не загружено. */
export const SPECIALIST_PHOTO_FALLBACK: Record<string, { src: string; width: number; height: number; alt: string }> = {
  "nina-andreevna": {
    src: "/doctors/nina-andreevna.png",
    width: 719,
    height: 1280,
    alt: "Специалист по лазерной эпиляции Нина Андреевна Коротова"
  },
  "svetlana-nersisyan": {
    src: "/doctors/svetlana-nersisyan-hd.webp",
    width: 1000,
    height: 1000,
    alt: "Врач Светлана Арутюновна Нерсисян"
  }
};

/**
 * То же фото с вырезанным фоном — для шапки страницы специалиста (как у моделей на страницах услуг).
 * Используется, только если в CRM не загружено своё фото. У портрета Светланы волосы уходят за край
 * кадра, поэтому он остаётся в рамке.
 */
export const SPECIALIST_CUTOUT: Record<
  string,
  { src: string; width: number; height: number; chin: number; ring: { x: number; y: number; d: number } }
> = {
  "nina-andreevna": {
    src: "/doctors/nina-andreevna-cutout.webp",
    width: 719,
    height: 956,
    chin: 0.22,
    ring: { x: 44.8, y: 26.3, d: 56.7 }
  }
};
