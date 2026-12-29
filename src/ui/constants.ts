import type { Artwork, ArtworkKind, HallId } from '../types';

export interface HallMeta {
  id: HallId;
  /** Римский номер зала для HUD, карты и списка работ. */
  numeral: string;
  name: string;
  theme: string;
}

export const EXHIBITION_TITLE = 'Тихая сила цвета';
export const ARTIST_NAME = 'Ярослав Кугушев';
export const ARTIST_CITY = 'Коломна';
export const PROJECT_TITLE = 'Кугушев. Виртуальная галерея';
/** Публичная страница художника во «ВКонтакте». */
export const ARTIST_VK_URL = 'https://vk.ru/idwoobro';

export const HALL_ORDER: readonly HallId[] = ['atrium', 'dark', 'blue'];

export const HALLS: Record<HallId, HallMeta> = {
  atrium: { id: 'atrium', numeral: 'I', name: 'Атриум', theme: 'Образы' },
  dark: { id: 'dark', numeral: 'II', name: 'Тёмный зал', theme: 'Живопись' },
  blue: { id: 'blue', numeral: 'III', name: 'Синий зал', theme: 'Цвет и форма' },
};

export const KIND_LABEL: Record<ArtworkKind, string> = {
  painting: 'Живопись',
  digital: 'Цифровая работа',
  graphic: 'Графика',
  object: 'Объект',
};

/** Залы, в которых действительно есть работы, в экспозиционном порядке. */
export function presentHalls(artworks: readonly Artwork[]): HallId[] {
  const seen = new Set<HallId>();
  for (const artwork of artworks) seen.add(artwork.hall);
  return HALL_ORDER.filter((id) => seen.has(id));
}

export function hallCounts(artworks: readonly Artwork[]): Record<HallId, number> {
  const counts: Record<HallId, number> = { atrium: 0, dark: 0, blue: 0 };
  for (const artwork of artworks) counts[artwork.hall] += 1;
  return counts;
}

/** Русская форма множественного числа: 1 работа, 2 работы, 5 работ. */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const mod100 = Math.abs(n) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return forms[2];
  if (mod10 > 1 && mod10 < 5) return forms[1];
  if (mod10 === 1) return forms[0];
  return forms[2];
}

export function worksLabel(n: number): string {
  return `${n} ${pluralRu(n, ['работа', 'работы', 'работ'])}`;
}

export function hallsLabel(n: number): string {
  return `${n} ${pluralRu(n, ['зал', 'зала', 'залов'])}`;
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function normalize(value: string): string {
  return value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
}

/** Поиск по названию: все слова запроса должны встретиться в названии. */
export function matchesQuery(title: string, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = normalize(title);
  return tokens.every((token) => haystack.includes(token));
}
