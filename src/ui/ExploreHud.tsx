import type { Artwork, HallId } from '../types';
import type { PlayerMarker } from './types';
import { HALLS, KIND_LABEL } from './constants';
import { Minimap } from './Minimap';
import { Monogram } from './Monogram';
import { IconList, IconPause, IconSoundOff, IconSoundOn } from './icons';

interface ExploreHudProps {
  hall: HallId;
  focusedArtwork: Artwork | null;
  player: PlayerMarker;
  soundEnabled: boolean;
  isTouch: boolean;
  onOpenIndex: () => void;
  onOpenArtwork: (id: string) => void;
  onPause: () => void;
  onToggleSound: () => void;
}

function FocusThumb({ artwork }: { artwork: Artwork }) {
  return (
    <span className="gu-focus__thumb" style={{ backgroundColor: artwork.accent }}>
      <img src={artwork.thumb} alt="" loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}

function FocusText({ artwork }: { artwork: Artwork }) {
  return (
    <span className="gu-focus__text">
      <span className="gu-focus__eyebrow">В фокусе</span>
      <span className="gu-focus__title">{artwork.title}</span>
      <span className="gu-focus__meta">
        {artwork.year !== null ? `${artwork.year} · ` : ""}{KIND_LABEL[artwork.kind]}
      </span>
    </span>
  );
}

export function ExploreHud({
  hall,
  focusedArtwork,
  player,
  soundEnabled,
  isTouch,
  onOpenIndex,
  onOpenArtwork,
  onPause,
  onToggleSound,
}: ExploreHudProps) {
  const meta = HALLS[hall];
  const soundLabel = soundEnabled ? 'Выключить звук' : 'Включить звук';
  const openFocused = focusedArtwork ? () => onOpenArtwork(focusedArtwork.id) : undefined;

  return (
    <section className="gu-hud" aria-label="Прогулка по галерее">
      <div className="gu-hud__shade gu-hud__shade--top" aria-hidden="true" />
      <div className="gu-hud__shade gu-hud__shade--bottom" aria-hidden="true" />
      <div className="gu-hud__vignette" aria-hidden="true" />

      <header className="gu-hud__top">
        <div className="gu-hud__brand">
          <Monogram size="sm" />
          <span className="gu-hud__brand-name">КУГУШЕВ</span>
        </div>

        <div className="gu-hud__hall" key={hall}>
          <span className="gu-hud__hall-num">{meta.numeral}</span>
          <span className="gu-hud__hall-name">{meta.name}</span>
          <span className="gu-hud__hall-theme">{meta.theme}</span>
        </div>

        <div className="gu-hud__actions">
          <button
            type="button"
            className="gu-icon-btn"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundLabel}
            title={soundLabel}
          >
            {soundEnabled ? <IconSoundOn /> : <IconSoundOff />}
          </button>
          {isTouch ? (
            <>
              <button type="button" className="gu-icon-btn" onClick={onOpenIndex} aria-label="Список работ" title="Список работ">
                <IconList />
              </button>
              <button type="button" className="gu-icon-btn" onClick={onPause} aria-label="Пауза" title="Пауза">
                <IconPause />
              </button>
            </>
          ) : (
            <>
              <span className="gu-hud__sep" aria-hidden="true" />
              <span className="gu-hud__esc">
                <kbd className="gu-kbd">Esc</kbd>
                <span>пауза</span>
              </span>
            </>
          )}
        </div>
      </header>

      <div className={`gu-hud__reticle${focusedArtwork ? ' is-focused' : ''}`} aria-hidden="true">
        <svg viewBox="0 0 36 36" width="36" height="36" fill="none" focusable="false">
          <circle cx="18" cy="18" r="1.2" fill="currentColor" />
          <path
            d="M18 3.5v6M18 26.5v6M3.5 18h6M26.5 18h6"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {!isTouch && <Minimap player={player} hall={hall} />}

      {focusedArtwork && (
        <div className="gu-hud__focus-wrap" key={focusedArtwork.id}>
          {isTouch ? (
            <div className="gu-focus gu-focus--touch">
              <FocusThumb artwork={focusedArtwork} />
              <FocusText artwork={focusedArtwork} />
              <button
                type="button"
                className="gu-btn gu-btn--gold gu-btn--sm gu-focus__btn"
                onClick={openFocused}
                aria-label={`Рассмотреть работу «${focusedArtwork.title}»`}
              >
                Рассмотреть
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="gu-focus"
              onClick={openFocused}
              aria-label={`Рассмотреть работу «${focusedArtwork.title}»`}
            >
              <FocusThumb artwork={focusedArtwork} />
              <FocusText artwork={focusedArtwork} />
              <span className="gu-focus__action" aria-hidden="true">
                <kbd className="gu-kbd">E</kbd>
                <span>рассмотреть</span>
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
