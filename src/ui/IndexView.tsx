import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import type { Artwork, HallId } from '../types';
import {
  HALLS,
  HALL_ORDER,
  KIND_LABEL,
  hallCounts,
  hallsLabel,
  matchesQuery,
  presentHalls,
  worksLabel,
} from './constants';
import { IconChevronRight, IconClose, IconSearch } from './icons';
import { useDialogFocus } from './useDialogFocus';

type HallFilter = 'all' | HallId;

interface IndexViewProps {
  artworks: Artwork[];
  isTouch: boolean;
  onCloseIndex: () => void;
  onTeleport: (id: string) => void;
}

interface IndexGroup {
  hall: HallId;
  items: Artwork[];
}

export function IndexView({ artworks, isTouch, onCloseIndex, onTeleport }: IndexViewProps) {
  const [query, setQuery] = useState('');
  const [hallFilter, setHallFilter] = useState<HallFilter>('all');
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useDialogFocus(panelRef);

  const counts = useMemo(() => hallCounts(artworks), [artworks]);
  const halls = useMemo(() => presentHalls(artworks), [artworks]);

  const groups = useMemo<IndexGroup[]>(() => {
    const result: IndexGroup[] = [];
    for (const hall of HALL_ORDER) {
      if (hallFilter !== 'all' && hall !== hallFilter) continue;
      const items = artworks.filter(
        (artwork) => artwork.hall === hall && matchesQuery(artwork.title, query),
      );
      if (items.length > 0) result.push({ hall, items });
    }
    return result;
  }, [artworks, hallFilter, query]);

  const found = useMemo(() => groups.reduce((sum, group) => sum + group.items.length, 0), [groups]);
  const isFiltered = query.trim().length > 0 || hallFilter !== 'all';
  const hasArtworks = artworks.length > 0;

  // При смене запроса или зала возвращаем список к началу.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [query, hallFilter]);

  const onBackdrop = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) onCloseIndex();
  };

  const clearQuery = () => {
    setQuery('');
    searchRef.current?.focus();
  };

  const resetFilters = () => {
    setQuery('');
    setHallFilter('all');
    searchRef.current?.focus();
  };

  return (
    <section className="gu-modal gu-index" aria-label="Список работ" onClick={onBackdrop}>
      <div
        className="gu-index__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gu-index-title"
        ref={panelRef}
      >
        <header className="gu-index__head">
          <div className="gu-index__heading">
            <p className="gu-eyebrow">Экспозиция</p>
            <h2 className="gu-index__title" id="gu-index-title">
              Список работ
            </h2>
            <p className="gu-index__sub">
              {worksLabel(artworks.length)}
              {halls.length > 0 ? ` · ${hallsLabel(halls.length)}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="gu-close"
            onClick={onCloseIndex}
            aria-label="Закрыть список работ"
            data-autofocus
          >
            <IconClose />
          </button>
        </header>

        <div className="gu-index__tools">
          <div className="gu-search" role="search">
            <IconSearch className="gu-search__icon" />
            <input
              ref={searchRef}
              type="search"
              className="gu-search__input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по названию"
              aria-label="Поиск работ по названию"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            {query.length > 0 && (
              <button
                type="button"
                className="gu-search__clear"
                onClick={clearQuery}
                aria-label="Очистить поиск"
              >
                <IconClose />
              </button>
            )}
          </div>

          <div className="gu-chips" role="group" aria-label="Фильтр по залам">
            <button
              type="button"
              className="gu-chip"
              aria-pressed={hallFilter === 'all'}
              onClick={() => setHallFilter('all')}
            >
              <span>Все</span>
              <span className="gu-chip__count">{artworks.length}</span>
            </button>
            {halls.map((hall) => (
              <button
                key={hall}
                type="button"
                className="gu-chip"
                aria-pressed={hallFilter === hall}
                onClick={() => setHallFilter(hall)}
              >
                <span>{HALLS[hall].name}</span>
                <span className="gu-chip__count">{counts[hall]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="gu-index__body gu-scroll" ref={bodyRef}>
          {isFiltered && found > 0 && (
            <p className="gu-index__found" role="status">
              Найдено: {found}
            </p>
          )}

          {groups.length === 0 ? (
            <div className="gu-index__empty">
              <p className="gu-index__empty-title">
                {hasArtworks ? 'Ничего не найдено' : 'Список пока пуст'}
              </p>
              <p className="gu-index__empty-text">
                {hasArtworks
                  ? 'Попробуйте изменить запрос или выбрать другой зал.'
                  : 'Работы появятся здесь, как только экспозиция будет собрана.'}
              </p>
              {hasArtworks && isFiltered && (
                <button type="button" className="gu-btn gu-btn--ghost gu-btn--sm" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              )}
            </div>
          ) : (
            groups.map((group) => {
              const meta = HALLS[group.hall];
              return (
                <section key={group.hall} className="gu-group" aria-labelledby={`gu-group-${group.hall}`}>
                  <header className="gu-group__head">
                    <span className="gu-group__num" aria-hidden="true">
                      {meta.numeral}
                    </span>
                    <h3 className="gu-group__name" id={`gu-group-${group.hall}`}>
                      {meta.name}
                    </h3>
                    <span className="gu-group__theme">{meta.theme}</span>
                    <span className="gu-group__count">{worksLabel(group.items.length)}</span>
                  </header>

                  <ul className="gu-group__list">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="gu-item"
                          onClick={() => onTeleport(item.id)}
                          aria-label={`Перейти к работе «${item.title}»${item.year !== null ? `, ${item.year}` : ""}`}
                        >
                          <span className="gu-item__thumb" style={{ backgroundColor: item.accent }}>
                            <img
                              src={item.thumb}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                            />
                          </span>
                          <span className="gu-item__text">
                            <span className="gu-item__title">{item.title}</span>
                            <span className="gu-item__meta">
                              {item.year !== null && <>
                                <span>{item.year}</span>
                                <span className="gu-item__dot" aria-hidden="true" />
                              </>}
                              <span>{KIND_LABEL[item.kind]}</span>
                            </span>
                          </span>
                          <span className="gu-item__go" aria-hidden="true">
                            <IconChevronRight />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
