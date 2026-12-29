import type { HallId } from '../types';
import { BEADS_CASE, BEADS_ID } from './beads';

export type FrameStyle = 'none' | 'black' | 'bronze';

export interface ArtPlacement {
  id: string;
  hall: HallId;
  /** Центр произведения на внутренней плоскости стены (мировые координаты). */
  x: number;
  y: number;
  z: number;
  /** Поворот вокруг Y. 0 — плоскость смотрит на +Z (юг). */
  yaw: number;
  width: number;
  height: number;
  frame: FrameStyle;
  label: boolean;
  /** Необязательное переопределение точки обзора при телепорте. */
  viewDistance?: number;
}

export interface RectCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Служебная подпись для отладки. */
  tag: string;
}

export const ROOMS: Record<
  HallId,
  { minX: number; maxX: number; minZ: number; maxZ: number; height: number; label: string; subtitle: string }
> = {
  atrium: { minX: -7.5, maxX: 7.5, minZ: 1.5, maxZ: 14.5, height: 5.45, label: 'Атриум', subtitle: 'Образы' },
  dark: { minX: -11, maxX: 11, minZ: -12, maxZ: 1.5, height: 4.6, label: 'Тёмный зал', subtitle: 'Живопись' },
  blue: { minX: -7.5, maxX: 7.5, minZ: -34, maxZ: -12, height: 4.4, label: 'Синий зал', subtitle: 'Цвет и форма' },
};

export const START = { x: 0, z: 12.4, yaw: 0 };
export const EYE_HEIGHT = 1.65;
export const PLAYER_RADIUS = 0.3;

/** Внутренние плоскости стен на границах залов (толщина стены 0,3 м). */
export const A_NORTH_WALL_Z = 1.65;
export const D_SOUTH_WALL_Z = 1.35;
export const D_NORTH_WALL_Z = -11.85;
export const B_SOUTH_WALL_Z = -12.15;
export const B_END_WALL_Z = -34;

export const SKYLIGHT = { minX: -5.4, maxX: 5.4, minZ: 3.0, maxZ: 13.0 };
export const CENTRAL_BLOCK = { minX: -2.3, maxX: 2.3, minZ: 5.8, maxZ: 6.25, height: 4.4 };

export const PORTAL_A_D = { x1: -2.6, x2: 2.6, height: 3.4 };
export const PORTAL_D_B = { x1: -1.9, x2: 1.9, height: 3.2 };

export const P1 = { minX: -4.25, maxX: -3.75, minZ: -8.5, maxZ: -2.5, height: 3.75 };
export const P2 = { minX: 2.5, maxX: 7.5, minZ: -5.8, maxZ: -5.3, height: 3.6 };

/** Скамьи в атриуме (вдоль оси X). */
export const BENCHES = [
  { minX: 2.95, maxX: 5.25, minZ: 12.95, maxZ: 13.5 },
  { minX: -5.25, maxX: -2.95, minZ: 12.95, maxZ: 13.5 },
];

/** Все препятствия для игрока. Стены, перегородки, портретный блок и скамьи. */
export const COLLIDERS: RectCollider[] = [
  // Атриум: внешние стены
  { minX: -7.8, maxX: -7.5, minZ: 1.35, maxZ: 14.8, tag: 'atrium-west' },
  { minX: 7.5, maxX: 7.8, minZ: 1.35, maxZ: 14.8, tag: 'atrium-east' },
  { minX: -7.8, maxX: 7.8, minZ: 14.5, maxZ: 14.8, tag: 'atrium-south' },
  // Южная стена тёмного зала (и северная атриума), кроме проёма
  { minX: -11, maxX: PORTAL_A_D.x1, minZ: 1.35, maxZ: 1.65, tag: 'a-d-left' },
  { minX: PORTAL_A_D.x2, maxX: 11, minZ: 1.35, maxZ: 1.65, tag: 'a-d-right' },
  // Тёмный зал: боковые стены
  { minX: -11.3, maxX: -11, minZ: -12.15, maxZ: 1.65, tag: 'dark-west' },
  { minX: 11, maxX: 11.3, minZ: -12.15, maxZ: 1.65, tag: 'dark-east' },
  // Северная стена тёмного зала / южная синего, кроме проёма
  { minX: -11, maxX: PORTAL_D_B.x1, minZ: -12.15, maxZ: -11.85, tag: 'd-b-left' },
  { minX: PORTAL_D_B.x2, maxX: 11, minZ: -12.15, maxZ: -11.85, tag: 'd-b-right' },
  // Синий зал: боковые и торцевая стена
  { minX: -7.8, maxX: -7.5, minZ: -34.3, maxZ: -12, tag: 'blue-west' },
  { minX: 7.5, maxX: 7.8, minZ: -34.3, maxZ: -12, tag: 'blue-east' },
  { minX: -7.8, maxX: 7.8, minZ: -34.3, maxZ: -34, tag: 'blue-north' },
  // Мебель и перегородки
  { minX: CENTRAL_BLOCK.minX, maxX: CENTRAL_BLOCK.maxX, minZ: CENTRAL_BLOCK.minZ, maxZ: CENTRAL_BLOCK.maxZ, tag: 'portrait-wall' },
  { minX: P1.minX, maxX: P1.maxX, minZ: P1.minZ, maxZ: P1.maxZ, tag: 'partition-1' },
  { minX: P2.minX, maxX: P2.maxX, minZ: P2.minZ, maxZ: P2.maxZ, tag: 'partition-2' },
  { minX: BEADS_CASE.x - BEADS_CASE.width / 2, maxX: BEADS_CASE.x + BEADS_CASE.width / 2, minZ: BEADS_CASE.z - BEADS_CASE.depth / 2, maxZ: BEADS_CASE.z + BEADS_CASE.depth / 2, tag: BEADS_ID },
  ...BENCHES.map((b, i) => ({ ...b, tag: `bench-${i}` })),
];

export const HALL_START: Record<HallId, { x: number; z: number; yaw: number }> = {
  atrium: { x: START.x, z: START.z, yaw: START.yaw },
  dark: { x: 0, z: 0.35, yaw: 0 },
  blue: { x: 0, z: -13.5, yaw: 0 },
};

const Q = Math.PI / 2;
const PI = Math.PI;
const DEG = Math.PI / 180;

function framed(
  id: string,
  hall: HallId,
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
  frame: FrameStyle,
  label = true,
  viewDistance?: number,
): ArtPlacement {
  return { id, hall, x, y, z, yaw, width, height, frame, label, viewDistance };
}

export const ART_PLACEMENTS: ArtPlacement[] = [
  // ── Атриум · Образы ────────────────────────────────────────────────
  framed('kolomchanka', 'atrium', 0, 2.45, 6.25, 0, 2.05, 2.05, 'bronze', true, 3.25),
  framed('tsarevna', 'atrium', -7.5, 2.42, 9.2, Q, 1.72, 1.72, 'bronze'),
  framed('strannik', 'atrium', -7.5, 2.42, 11.9, Q, 1.72, 1.72, 'bronze'),
  framed('chernaya-zvezda', 'atrium', 7.5, 2.42, 9.2, -Q, 1.72, 1.72, 'bronze'),
  framed('krapivnica', 'atrium', 7.5, 2.42, 11.9, -Q, 1.72, 1.72, 'bronze'),
  framed('oko', 'atrium', -4.95, 2.38, A_NORTH_WALL_Z, 0, 1.5, 1.88, 'bronze'),

  // ── Тёмный зал · Живопись ─────────────────────────────────────────
  // Восточная стена
  framed('siren', 'dark', 11, 2.12, -9.6, -Q, 1.42, 1.79, 'bronze'),
  framed('fialka', 'dark', 11, 2.12, -6.2, -Q, 1.42, 1.79, 'bronze'),
  framed('osen', 'dark', 11, 2.12, -2.8, -Q, 1.43, 1.78, 'bronze'),
  // Западная стена
  framed('tuman', 'dark', -11, 2.12, -9.6, Q, 1.42, 1.78, 'bronze'),
  framed('floksy', 'dark', -11, 2.12, -6.2, Q, 1.32, 1.79, 'bronze'),
  framed('charoit', 'dark', -11, 2.12, -2.8, Q, 1.34, 1.78, 'bronze'),
  // Северная стена (по сторонам проёма в синий зал)
  framed('irisy', 'dark', -8.3, 2.12, D_NORTH_WALL_Z, 0, 1.34, 1.8, 'bronze'),
  framed('belye-irisy', 'dark', -5.4, 2.12, D_NORTH_WALL_Z, 0, 1.34, 1.8, 'bronze'),
  framed('yashma', 'dark', 5.4, 2.12, D_NORTH_WALL_Z, 0, 1.76, 1.39, 'bronze'),
  framed('potok', 'dark', 8.3, 2.12, D_NORTH_WALL_Z, 0, 1.42, 1.78, 'bronze'),
  // Южная стена
  framed('avrora', 'dark', -7.8, 2.12, D_SOUTH_WALL_Z, PI, 1.35, 1.8, 'bronze'),
  framed('magma', 'dark', 7.8, 2.12, D_SOUTH_WALL_Z, PI, 1.34, 1.79, 'bronze'),
  framed('rozovoe-pole', 'dark', -4.65, 2.12, D_SOUTH_WALL_Z, PI, 1.96, 1.444, 'bronze'),
  framed('fioletovye-linii', 'dark', 4.65, 2.12, D_SOUTH_WALL_Z, PI, 1.96, 1.459, 'bronze'),
  // Перегородка 1 (вдоль Z)
  framed('vihr', 'dark', P1.maxX, 2.1, -7.1, Q, 1.45, 1.73, 'bronze'),
  framed('ametist', 'dark', P1.maxX, 2.1, -3.9, Q, 1.3, 1.73, 'bronze'),
  framed('rozy', 'dark', P1.minX, 2.1, -7.1, -Q, 1.35, 1.73, 'bronze'),
  framed('kinovar', 'dark', P1.minX, 2.1, -3.9, -Q, 1.35, 1.73, 'bronze'),
  // Перегородка 2 (вдоль X)
  framed('fiolet', 'dark', 3.85, 2.1, P2.maxZ, 0, 1.3, 1.74, 'bronze'),
  framed('purpur', 'dark', 6.15, 2.1, P2.maxZ, 0, 1.32, 1.76, 'bronze'),
  framed('petlya', 'dark', 3.52, 2.05, P2.minZ, PI, 1.3, 1.71, 'bronze'),
  framed('haos', 'dark', 5.95, 2.14, P2.minZ, PI, 2.15, 1.25, 'bronze'),

  // ── Синий зал · Цвет и форма ──────────────────────────────────────
  // Западная стена
  framed('kristally', 'blue', -7.5, 2.25, -16.2, Q, 2.15, 1.6, 'black'),
  framed('ulybka', 'blue', -7.5, 2.2, -20.9, Q, 1.28, 1.66, 'black'),
  framed('parusnik', 'blue', -7.5, 2.25, -25.8, Q, 2.2, 1.65, 'black'),
  framed('tsvetnaya-ulybka', 'blue', -7.5, 2.18, -18.55, Q, 1.18, 1.54, 'black'),
  framed('solnechnaya-ulybka', 'blue', -7.5, 2.18, -23.35, Q, 1.24, 1.54, 'black'),
  framed('kamni-zelenye', 'blue', -7.5, 2.2, -28.65, Q, 1.65, 1.65, 'black'),
  framed('kamni-sinie', 'blue', -7.5, 2.2, -31.45, Q, 1.65, 1.65, 'black'),
  // Восточная стена
  framed('listy', 'blue', 7.5, 2.2, -16.2, -Q, 1.58, 1.59, 'black'),
  framed('olimpijka', 'blue', 7.5, 2.18, -20.9, -Q, 1.28, 1.67, 'black'),
  framed('list-a4', 'blue', 7.5, 2.25, -25.8, -Q, 1.75, 1.75, 'black'),
  framed('papka', 'blue', 7.5, 2.18, -18.55, -Q, 1.38, 1.617, 'black'),
  framed('limon', 'blue', 7.5, 2.2, -23.35, -Q, 1.55, 1.554, 'black'),
  framed('radiator', 'blue', 7.5, 2.2, -30.4, -Q, 1.9, 1.9, 'black'),
  // Три ряда «Овалов» на торцевой стене
  ...Array.from({ length: 9 }, (_, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    return framed(
      `oval-0${i + 1}`,
      'blue',
      [-0.96, 0, 0.96][col],
      [3.2, 2.0, 0.8][row],
      B_END_WALL_Z,
      0,
      0.72,
      0.96,
      'black',
      false,
      5.25,
    );
  }),
];

export const PLACEMENTS_BY_ID = new Map([...ART_PLACEMENTS, framed(BEADS_ID, 'blue', BEADS_CASE.x, 1.36, BEADS_CASE.z, 0, 1.14, 1.5, 'none', false, 1.75)].map((p) => [p.id, p]));

export function hallAt(x: number, z: number): HallId {
  if (z > 1.5) return 'atrium';
  if (z < -12) return 'blue';
  return 'dark';
}

export function isColliding(x: number, z: number, radius = PLAYER_RADIUS): boolean {
  for (const c of COLLIDERS) {
    if (x > c.minX - radius && x < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius) {
      return true;
    }
  }
  return false;
}

export function hallLabel(hall: HallId): string {
  return ROOMS[hall].label;
}

/** Позиция для осмотра работы: перед картиной, взгляд в её центр. */
export function getViewpoint(placement: ArtPlacement): { x: number; z: number; yaw: number; pitch: number } {
  // «Овалы» — единая серия из девяти работ: при переходе из списка показываем
  // всю группу целиком, а не утыкаемся в один небольшой холст.
  const isSeries = placement.id.startsWith('oval-');
  const targetX = isSeries ? 0 : placement.x;
  const targetY = isSeries ? 2.0 : placement.y;
  const targetZ = isSeries ? -34 : placement.z;
  const distance = isSeries
    ? 5.25
    : placement.viewDistance ??
      Math.min(3.05, Math.max(2.0, Math.max(placement.width, placement.height) * 1.35 + 0.55));
  const x = targetX + Math.sin(placement.yaw) * distance;
  const z = targetZ + Math.cos(placement.yaw) * distance;
  const eyeY = EYE_HEIGHT;
  const pitch = Math.atan2(targetY - eyeY, distance);
  // Камера смотрит в −Z при yaw = 0; направление на работу — это (−sin(yaw), −cos(yaw)).
  const yaw = Math.atan2(-(targetX - x), -(targetZ - z));
  return { x, z, yaw, pitch };
}

// Используется дизайн-тайм проверками (импортируется в QA-скрипты).
export const WORLD_BOUNDS = { minX: -11.3, maxX: 11.3, minZ: -34.3, maxZ: 14.8 };
export { DEG };
