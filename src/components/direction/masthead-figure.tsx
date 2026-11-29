import Image from "next/image";
import type { CSSProperties } from "react";
import direction from "@/app/direction.module.css";
import type { FigureRing } from "@/content/directions/types";

type MastheadFigureProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Кольцо за моделью (центр и диаметр в % фото), отцентрованное по голове. */
  ring?: FigureRing;
  /**
   * Доля высоты фото до подбородка: по ней на ПК голова у всех моделей одного размера (как у
   * портрета до плеч). Если фото выше шапки — низ уходит за кромку. 0.5 и больше — фото целиком
   * (для кадров в полный рост, где важно показать зону).
   */
  chin?: number;
  /** Увеличение на ПК (1.25 = +25%). Широкая модель при этом заходит влево, за колонку. */
  scale?: number;
  /** Свободный нижний край для кадра, в котором модель видна целиком. */
  centerOnDesktop?: boolean;
  unoptimized?: boolean;
};

/**
 * Модель на прозрачном фоне в тёмной шапке страницы: свечение, кольцо и звёзды из логотипа.
 * Срез портрета ставится на кромку шапки. Кадр с полной фигурой можно центрировать.
 */
export function MastheadFigure({
  src,
  alt,
  width,
  height,
  ring,
  chin = 0.45,
  scale = 1,
  centerOnDesktop,
  unoptimized
}: MastheadFigureProps) {
  const vars = {
    "--figure-ratio": width / height,
    "--chin": chin,
    "--figure-scale": scale,
    ...(ring ? { "--ring-x": `${ring.x}%`, "--ring-y": `${ring.y}%`, "--ring-d": `${ring.d}%` } : {})
  } as CSSProperties;
  return (
    <div
      className={direction.mastheadFigure}
      data-desktop-align={centerOnDesktop ? "center" : undefined}
      style={vars}
    >
      <div className={direction.figureFrame}>
        <div className={direction.figureStage}>
          <span className={direction.figureGlow} aria-hidden="true" />
          <span className={direction.figureRing} aria-hidden="true" />
          <CompassStar className={`${direction.figureStar} ${direction.figureStarLarge}`} />
          <CompassStar className={`${direction.figureStar} ${direction.figureStarSmall}`} />
          <Image
            src={src}
            alt={alt}
            width={width}
            height={height}
            sizes="(max-width: 759px) 86vw, (max-width: 1023px) 22rem, 40rem"
            preload
            unoptimized={unoptimized}
            className={direction.figureImage}
          />
        </div>
      </div>
    </div>
  );
}

/** Восьмилучевая звезда, как в логотипе «Сияния»: у каждого луча светлая и тёмная грань. */
export function CompassStar({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      <path d="M0 0L0.00 -50.00 -4.40 -10.62Z M0 0L25.46 -25.46 4.40 -10.62Z M0 0L50.00 0.00 10.62 -4.40Z M0 0L25.46 25.46 10.62 4.40Z M0 0L0.00 50.00 4.40 10.62Z M0 0L-25.46 25.46 -4.40 10.62Z M0 0L-50.00 0.00 -10.62 4.40Z M0 0L-25.46 -25.46 -10.62 -4.40Z" fill="#e3c48c" />
      <path d="M0 0L0.00 -50.00 4.40 -10.62Z M0 0L25.46 -25.46 10.62 -4.40Z M0 0L50.00 0.00 10.62 4.40Z M0 0L25.46 25.46 4.40 10.62Z M0 0L0.00 50.00 -4.40 10.62Z M0 0L-25.46 25.46 -10.62 4.40Z M0 0L-50.00 0.00 -10.62 -4.40Z M0 0L-25.46 -25.46 -4.40 -10.62Z" fill="#a3834c" />
    </svg>
  );
}
