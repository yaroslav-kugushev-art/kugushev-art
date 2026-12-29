import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import type { Artwork } from '../types';
import { HALLS, pad2 } from './constants';
import { IconArrowLeft, IconArrowRight, IconArrowUpRight, IconClose } from './icons';
import { Monogram } from './Monogram';
import { useDialogFocus } from './useDialogFocus';
import { BeadsViewer } from './BeadsViewer';
import { BEADS_ID } from '../engine/beads';

interface ArtworkViewProps {
  artwork: Artwork;
  artworks: Artwork[];
  onCloseArtwork: () => void;
  onStepArtwork: (direction: -1 | 1) => void;
}

type ImageStatus = 'loading' | 'ready' | 'error';

export function ArtworkView({ artwork, artworks, onCloseArtwork, onStepArtwork }: ArtworkViewProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [imageState, setImageState] = useState<{ id: string; status: ImageStatus }>({
    id: artwork.id,
    status: 'loading',
  });
  useDialogFocus(dialogRef);

  // Состояние картинки привязано к id работы, поэтому при переходе
  // к следующей работе оно сбрасывается без лишнего кадра.
  const status: ImageStatus = imageState.id === artwork.id ? imageState.status : 'loading';

  const index = artworks.findIndex((item) => item.id === artwork.id);
  const total = Math.max(artworks.length, 1);
  const position = index >= 0 ? index + 1 : 1;

  // Клавиатура лайтбокса: ←/→ листают работы, Esc закрывает.
  // Слушаем в фазе перехвата, чтобы событие не обработалось ещё раз
  // внешним обработчиком приложения.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseArtwork();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        onStepArtwork(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        onStepArtwork(1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCloseArtwork, onStepArtwork]);

  const onBackdrop = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) onCloseArtwork();
  };

  // Клик по свободному полю вокруг изображения закрывает карточку;
  // клики по самой картине и кнопкам — нет.
  const onStageClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element | null;
    if (target && target.closest('[data-no-close]')) return;
    onCloseArtwork();
  };

  const hall = HALLS[artwork.hall];
  const isDigital = artwork.kind === 'digital';
  const isCuratorTitle = artwork.titleSource === 'curator';
  const hasDescription = artwork.description.trim().length > 0;
  const style = { '--gu-accent': artwork.accent } as CSSProperties;

  return (
    <section
      className="gu-modal gu-aw"
      style={style}
      aria-label={`Работа «${artwork.title}»`}
      onClick={onBackdrop}
    >
      <div className="gu-aw__wash" aria-hidden="true" />
      <div className="gu-grain gu-grain--aw" aria-hidden="true" />

      <div
        className="gu-aw__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gu-aw-title"
        ref={dialogRef}
      >
        <header className="gu-aw__bar">
          <div className="gu-aw__mark" aria-hidden="true">
            <Monogram size="sm" />
            <span className="gu-aw__brand">КУГУШЕВ</span>
          </div>
          <button
            type="button"
            className="gu-close"
            onClick={onCloseArtwork}
            aria-label="Закрыть карточку работы"
            data-autofocus
          >
            <IconClose />
          </button>
        </header>

        <div className="gu-aw__content">
          <figure className="gu-aw__stage" onClick={onStageClick}>
            {artwork.id === BEADS_ID ? <BeadsViewer key={artwork.id} artwork={artwork} /> : <div className="gu-aw__frame">
              <img
                className={`gu-aw__placeholder${status === 'error' ? ' is-fallback' : ''}`}
                src={artwork.thumb}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
              {status !== 'error' && (
                <img
                  key={artwork.id}
                  className={`gu-aw__image${status === 'ready' ? ' is-ready' : ''}`}
                  src={artwork.image}
                  alt={artwork.alt}
                  loading="eager"
                  decoding="async"
                  draggable={false}
                  data-no-close
                  onLoad={() => setImageState({ id: artwork.id, status: 'ready' })}
                  onError={() => setImageState({ id: artwork.id, status: 'error' })}
                />
              )}
            </div>}

            <button
              type="button"
              className="gu-aw__nav gu-aw__nav--prev"
              onClick={() => onStepArtwork(-1)}
              aria-label="Предыдущая работа"
              data-no-close
            >
              <IconArrowLeft />
            </button>
            <button
              type="button"
              className="gu-aw__nav gu-aw__nav--next"
              onClick={() => onStepArtwork(1)}
              aria-label="Следующая работа"
              data-no-close
            >
              <IconArrowRight />
            </button>
          </figure>

          <aside className="gu-aw__info gu-scroll">
            <div className="gu-aw__topline">
              <p className="gu-aw__hall">
                <span className="gu-aw__hall-num" aria-hidden="true">
                  {hall.numeral}
                </span>
                <span>{hall.name}</span>
              </p>
              <p className="gu-aw__count">
                <span className="sr-only">{`Работа ${position} из ${total}`}</span>
                <span className="gu-aw__count-now" aria-hidden="true">
                  {pad2(position)}
                </span>
                <span className="gu-aw__count-sep" aria-hidden="true">
                  /
                </span>
                <span className="gu-aw__count-all" aria-hidden="true">
                  {pad2(total)}
                </span>
              </p>
            </div>

            <h2 className="gu-aw__title" id="gu-aw-title">
              {artwork.title}
            </h2>

            <p className="gu-aw__meta">
              {artwork.year !== null && <>
                <span className="gu-aw__year">{artwork.year}</span>
                <span className="gu-aw__meta-dot" aria-hidden="true" />
              </>}
              <span>{artwork.medium}</span>
            </p>

            {(isDigital || isCuratorTitle) && (
              <div className="gu-aw__badges">
                {isDigital && <span className="gu-aw__badge gu-aw__badge--digital">Цифровая работа</span>}
                {isCuratorTitle && (
                  <span
                    className="gu-aw__badge gu-aw__badge--curator"
                    title="Название дано для виртуальной экспозиции"
                  >
                    кураторское название
                  </span>
                )}
              </div>
            )}

            {hasDescription && <p className="gu-aw__desc">{artwork.description}</p>}

            {artwork.sourceUrl && (
              <a
                className="gu-aw__source"
                href={artwork.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Источник в VK</span>
                <IconArrowUpRight />
              </a>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
