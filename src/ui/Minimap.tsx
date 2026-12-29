import { memo } from 'react';
import type { HallId } from '../types';
import type { PlayerMarker } from './types';
import { HALLS } from './constants';
import { BEADS_CASE } from '../engine/beads';

/**
 * Схема трёх залов в мировых координатах (X — восток, Z — юг).
 * Север (−Z) — наверху. Контур — общий силуэт залов: переходы между
 * залами показаны как открытые участки, перегородки — заливкой.
 */
const VIEW_BOX = '-12.6 -35.6 25.2 51.7';
const OUTLINE =
  'M -7.5 14.5 H 7.5 V 1.5 H 11 V -12 H 7.5 V -34 H -7.5 V -12 H -11 V 1.5 H -7.5 Z';
/** Сектор обзора: радиус 6 м, ±32° от направления взгляда. */
const VIEW_CONE = 'M 0 0 L 3.18 -5.09 A 6 6 0 0 0 -3.18 -5.09 Z';
const PLAYER_ARROW = 'M 0 -1.25 L 0.82 0.95 L 0 0.45 L -0.82 0.95 Z';

const HALL_RECTS: Record<HallId, { x: number; y: number; width: number; height: number }> = {
  atrium: { x: -7.5, y: 1.5, width: 15, height: 13 },
  dark: { x: -11, y: -12, width: 22, height: 13.5 },
  blue: { x: -7.5, y: -34, width: 15, height: 22 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

interface MinimapProps {
  player: PlayerMarker;
  hall: HallId;
}

export const Minimap = memo(function Minimap({ player, hall }: MinimapProps) {
  const px = clamp(finite(player.x, 0), -10.4, 10.4);
  const pz = clamp(finite(player.z, 12.4), -33.4, 13.9);
  const degrees = ((finite(player.yaw, 0) * (180 / Math.PI)) % 360 + 360) % 360;
  const active = HALL_RECTS[hall];
  const hallName = HALLS[hall].name;

  return (
    <div className="gu-map" role="img" aria-label={`План трёх залов. Вы в зале «${hallName}».`}>
      <div className="gu-map__head" aria-hidden="true">
        <span>План залов</span>
        <span className="gu-map__north">
          <svg viewBox="0 0 12 16" width="9" height="12" fill="none" aria-hidden="true" focusable="false">
            <path d="M6 15V2M2.2 5.6L6 1.6l3.8 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>С</span>
        </span>
      </div>

      <svg className="gu-map__svg" viewBox={VIEW_BOX} aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="gu-map-cone" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="6">
            <stop offset="0" stopColor="#e8c08d" stopOpacity="0.4" />
            <stop offset="0.55" stopColor="#e8c08d" stopOpacity="0.14" />
            <stop offset="1" stopColor="#e8c08d" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect className="gu-map__floor gu-map__floor--atrium" x="-7.5" y="1.5" width="15" height="13" />
        <rect className="gu-map__floor gu-map__floor--dark" x="-11" y="-12" width="22" height="13.5" />
        <rect className="gu-map__floor gu-map__floor--blue" x="-7.5" y="-34" width="15" height="22" />

        <rect
          className="gu-map__active"
          x={active.x}
          y={active.y}
          width={active.width}
          height={active.height}
        />

        {/* Центральный портретный блок в атриуме */}
        <rect className="gu-map__wall" x="-2.4" y="5.8" width="4.8" height="0.5" />
        {/* Перегородки Тёмного зала */}
        <rect className="gu-map__wall" x="-4.25" y="-8.5" width="0.5" height="6" />
        <rect className="gu-map__wall" x="2.5" y="-5.8" width="5" height="0.5" />

        <rect className="gu-map__wall" x={BEADS_CASE.x - BEADS_CASE.width/2} y={BEADS_CASE.z - BEADS_CASE.depth/2} width={BEADS_CASE.width} height={BEADS_CASE.depth} />
        <path className="gu-map__outline" d={OUTLINE} />

        <g className="gu-map__numerals">
          <text x="0" y="3.7" textAnchor="middle" dominantBaseline="central">
            I
          </text>
          <text x="0" y="-7" textAnchor="middle" dominantBaseline="central">
            II
          </text>
          <text x="0" y="-23" textAnchor="middle" dominantBaseline="central">
            III
          </text>
        </g>

        <g transform={`translate(${px} ${pz}) rotate(${degrees})`}>
          <path d={VIEW_CONE} fill="url(#gu-map-cone)" />
          <circle className="gu-map__halo" r="1.75" />
          <path className="gu-map__arrow" d={PLAYER_ARROW} />
        </g>
      </svg>
    </div>
  );
});
