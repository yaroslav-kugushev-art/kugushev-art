import type { Artwork } from '../types';
import {
  ARTIST_VK_URL,
  HALLS,
  EXHIBITION_TITLE,
  pluralRu,
  presentHalls,
} from './constants';
import { Brand } from './Monogram';
import { IconArrowRight, IconArrowUpRight, IconHelp, IconSoundOff, IconSoundOn } from './icons';

interface IntroViewProps {
  artworks: Artwork[];
  soundEnabled: boolean;
  isTouch: boolean;
  onEnter: () => void;
  onOpenHelp: () => void;
  onToggleSound: () => void;
}

export function IntroView({
  artworks,
  soundEnabled,
  isTouch,
  onEnter,
  onOpenHelp,
  onToggleSound,
}: IntroViewProps) {
  const halls = presentHalls(artworks);
  const soundLabel = soundEnabled ? 'Выключить звук' : 'Включить звук';

  return (
    <section className="gu-intro" aria-labelledby="gu-intro-title">
      <div className="gu-intro__scrim" aria-hidden="true" />
      <div className="gu-grain" aria-hidden="true" />
      <div className="gu-vignette" aria-hidden="true" />

      <div className="gu-intro__inner">
        <header className="gu-intro__top">
          <Brand size="md" subtitle />
          <button
            type="button"
            className="gu-icon-btn gu-intro__sound"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundLabel}
            title={soundLabel}
          >
            {soundEnabled ? <IconSoundOn /> : <IconSoundOff />}
          </button>
        </header>

        <div className="gu-intro__main">
          <p className="gu-eyebrow gu-intro__eyebrow">Виртуальная экспозиция</p>

          <h1 className="gu-intro__title" id="gu-intro-title" aria-label={EXHIBITION_TITLE}>
            <span className="gu-intro__line">Тихая</span>
            <span className="gu-intro__line">сила</span>
            <span className="gu-intro__line">
              <em>цвета</em>
            </span>
          </h1>

          <p className="gu-intro__lede">
            Живопись, объекты и&nbsp;цифровые образы Ярослава&nbsp;Кугушева в&nbsp;трёх залах тихого музея.
            Войдите, чтобы пройтись по&nbsp;залам и&nbsp;рассмотреть работы вблизи.
          </p>

          <div className="gu-intro__actions">
            <button type="button" className="gu-btn gu-btn--primary gu-intro__enter" onClick={onEnter} autoFocus>
              <span>Войти в галерею</span>
              <IconArrowRight className="gu-btn__arrow" />
            </button>
            <button type="button" className="gu-btn gu-btn--ghost" onClick={onOpenHelp}>
              <IconHelp />
              <span>Как это устроено</span>
            </button>
          </div>

          <ul className="gu-intro__stats" aria-label="Экспозиция в цифрах">
            <li>
              <strong>{artworks.length}</strong>
              <span>{pluralRu(artworks.length, ['работа', 'работы', 'работ'])}</span>
            </li>
            <li>
              <strong>{halls.length}</strong>
              <span>{pluralRu(halls.length, ['зал', 'зала', 'залов'])}</span>
            </li>
          </ul>
        </div>

        {halls.length > 0 && (
          <aside className="gu-intro__halls" aria-label="Залы экспозиции">
            <p className="gu-intro__halls-cap">Залы</p>
            <ul className="gu-intro__hall-list">
              {halls.map((id) => {
                const hall = HALLS[id];
                return (
                  <li key={id}>
                    <span className="gu-intro__hall-num" aria-hidden="true">
                      {hall.numeral}
                    </span>
                    <span className="gu-intro__hall-name">{hall.name}</span>
                    <span className="gu-intro__hall-theme">{hall.theme}</span>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}

        <footer className="gu-intro__foot">
          <p className="gu-intro__hint">
            {isTouch ? (
              <span>Слева&nbsp;— идти · справа&nbsp;— смотреть</span>
            ) : (
              <>
                <span className="gu-intro__hint-item">
                  <kbd className="gu-kbd">W A S D</kbd>
                  <span>идти</span>
                </span>
                <span className="gu-intro__hint-sep" aria-hidden="true">
                  ·
                </span>
                <span className="gu-intro__hint-item">
                  <kbd className="gu-kbd">мышь</kbd>
                  <span>смотреть</span>
                </span>
                <span className="gu-intro__hint-sep" aria-hidden="true">
                  ·
                </span>
                <span className="gu-intro__hint-item">
                  <kbd className="gu-kbd">Shift</kbd>
                  <span>быстрее</span>
                </span>
              </>
            )}
          </p>

          <a
            className="gu-intro__vk"
            href={ARTIST_VK_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Страница Ярослава Кугушева во «ВКонтакте» — откроется в новой вкладке"
          >
            <span>vk.ru/idwoobro</span>
            <IconArrowUpRight />
          </a>
        </footer>
      </div>
    </section>
  );
}
