import * as THREE from 'three';

/* ─────────────────────────── базовые утилиты ─────────────────────────── */

type Ctx = CanvasRenderingContext2D;

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available');
  return { canvas, ctx };
}

function setTexture(
  canvas: HTMLCanvasElement,
  options: { srgb?: boolean; repeat?: boolean; anisotropy?: number; name?: string } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = options.anisotropy ?? 8;
  texture.name = options.name ?? 'procedural';
  texture.needsUpdate = true;
  return texture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function drawSpacedText(
  ctx: Ctx,
  text: string,
  centerX: number,
  y: number,
  spacing: number,
  align: 'center' | 'left' = 'center',
): void {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((s, w) => s + w, 0) + spacing * Math.max(0, chars.length - 1);
  let x = align === 'center' ? centerX - total / 2 : centerX;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, x, y);
    x += widths[i] + spacing;
  });
}

function wrapLines(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.length) {
    // Если слов осталось больше, аккуратно добавляем многоточие в последнюю строку.
    const consumed = lines.join(' ').split(/\s+/).length;
    if (consumed < words.length) {
      let last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = `${last}…`;
    }
  }
  return lines;
}

/* ─────────────────────────── штукатурка / бетон ─────────────────────────── */

/**
 * Нейтральная светлая карта с мелкой неоднородностью. Умножается на цвет
 * материала, поэтому одну текстуру можно использовать для стен всех залов.
 */
export function createPlasterTexture(anisotropy = 8): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n =
        fbm(x * 0.008, y * 0.008, 4) * 0.55 +
        fbm(x * 0.035 + 9.1, y * 0.035 + 3.7, 3) * 0.32 +
        fbm(x * 0.14 + 2.2, y * 0.14 + 8.4, 2) * 0.13;
      const v = 0.9 + (n - 0.5) * 0.16;
      const i = (y * size + x) * 4;
      const c = Math.round(Math.min(255, Math.max(0, v * 255)));
      image.data[i] = c;
      image.data[i + 1] = c;
      image.data[i + 2] = c;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return setTexture(canvas, { repeat: true, anisotropy, name: 'plaster' });
}

/** Тёмный полированный бетон для пола атриума. */
export function createConcreteTexture(anisotropy = 8): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x * 0.012, y * 0.012, 5) * 0.7 + fbm(x * 0.09 + 5.3, y * 0.09 + 1.1, 3) * 0.3;
      const grain = (hash2(x, y) - 0.5) * 0.025;
      const v = 0.19 + (n - 0.5) * 0.1 + grain;
      const i = (y * size + x) * 4;
      image.data[i] = Math.round(Math.min(1, Math.max(0, v + 0.006)) * 255);
      image.data[i + 1] = Math.round(Math.min(1, Math.max(0, v + 0.004)) * 255);
      image.data[i + 2] = Math.round(Math.min(1, Math.max(0, v + 0.012)) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  // Швы бетонных плит.
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 3;
  for (const p of [0.5, 1, 1.5]) {
    const pos = Math.round(p * (size / 2)) % size;
    ctx.beginPath();
    ctx.moveTo(pos + 1.5, 0);
    ctx.lineTo(pos + 1.5, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos + 1.5);
    ctx.lineTo(size, pos + 1.5);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (const p of [0.5, 1, 1.5]) {
    const pos = (Math.round(p * (size / 2)) % size) + 3;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }
  return setTexture(canvas, { repeat: true, anisotropy, name: 'concrete' });
}

/* ─────────────────────────── деревянный пол ─────────────────────────── */

export interface WoodTextures {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

export function createWoodTextures(anisotropy = 8): WoodTextures {
  const size = 1024;
  const planks = 8;
  const plankW = size / planks;
  const { canvas, ctx } = makeCanvas(size, size);
  const rnd = mulberry32(1977);

  // Базовая заливка.
  ctx.fillStyle = '#7a5837';
  ctx.fillRect(0, 0, size, size);

  for (let p = 0; p < planks; p++) {
    const x0 = p * plankW;
    const hue = 27 + rnd() * 7;
    const sat = 36 + rnd() * 12;
    const light = 29 + rnd() * 9;
    const grad = ctx.createLinearGradient(x0, 0, x0 + plankW, 0);
    grad.addColorStop(0, `hsl(${hue} ${sat}% ${light - 3}%)`);
    grad.addColorStop(0.5, `hsl(${hue} ${sat + 2}% ${light + 2}%)`);
    grad.addColorStop(1, `hsl(${hue} ${sat}% ${light - 4}%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, plankW, size);

    // Волокна древесины.
    for (let g = 0; g < 90; g++) {
      const gx = x0 + rnd() * plankW;
      const tone = rnd() > 0.5 ? 'rgba(42,25,12,' : 'rgba(232,196,146,';
      ctx.strokeStyle = `${tone}${(0.03 + rnd() * 0.1).toFixed(3)})`;
      ctx.lineWidth = 0.6 + rnd() * 1.8;
      ctx.beginPath();
      const wobble = 2 + rnd() * 7;
      const phase = rnd() * Math.PI * 2;
      for (let y = -20; y <= size + 20; y += 24) {
        const xx = gx + Math.sin(y * 0.008 + phase) * wobble + (rnd() - 0.5) * 3;
        if (y === -20) ctx.moveTo(xx, y);
        else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }

    // Редкие неброские сучки (без повторов-«кофейных зёрен» на полу).
    if (rnd() > 0.78) {
      const kx = x0 + plankW * (0.25 + rnd() * 0.5);
      const ky = rnd() * size;
      for (let r = 26; r > 2; r -= 4) {
        const knot = ctx.createRadialGradient(kx, ky, 1, kx, ky, r);
        knot.addColorStop(0, 'rgba(35,20,10,0.16)');
        knot.addColorStop(1, 'rgba(35,20,10,0)');
        ctx.fillStyle = knot;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 0.5, r * 1.4, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Торцевые стыки досок (вразбежку).
    const jointCount = 2;
    for (let j = 0; j < jointCount; j++) {
      const jy = ((p * 0.37 + j * 0.5 + rnd() * 0.21) % 1) * size;
      ctx.fillStyle = 'rgba(18,11,6,0.5)';
      ctx.fillRect(x0, jy, plankW, 2.5);
      ctx.fillStyle = 'rgba(255,231,195,0.09)';
      ctx.fillRect(x0, jy + 2.5, plankW, 1.5);
    }

    // Тёмный шов между досками.
    ctx.fillStyle = 'rgba(13,8,4,0.62)';
    ctx.fillRect(x0, 0, 2.4, size);
    ctx.fillStyle = 'rgba(246,216,168,0.09)';
    ctx.fillRect(x0 + 2.4, 0, 1.2, size);
  }

  // Лёгкая общая тонировка и пыль.
  const shade = ctx.createLinearGradient(0, 0, 0, size);
  shade.addColorStop(0, 'rgba(10,6,3,0.14)');
  shade.addColorStop(0.45, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(10,6,3,0.1)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);

  const map = setTexture(canvas, { repeat: true, anisotropy, name: 'wood-map' });

  // Карта рельефа: переводим всё в серый и слегка размываем контраст.
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.drawImage(canvas, 0, 0);
  const bumpImage = bctx.getImageData(0, 0, size, size);
  for (let i = 0; i < bumpImage.data.length; i += 4) {
    const luma = bumpImage.data[i] * 0.3 + bumpImage.data[i + 1] * 0.59 + bumpImage.data[i + 2] * 0.11;
    const v = Math.round(90 + luma * 0.5);
    bumpImage.data[i] = v;
    bumpImage.data[i + 1] = v;
    bumpImage.data[i + 2] = v;
  }
  bctx.putImageData(bumpImage, 0, 0);
  const bump = setTexture(bumpCanvas, { srgb: false, repeat: true, anisotropy, name: 'wood-bump' });

  return { map, bump };
}

export function repeatTexture(base: THREE.Texture, repeatX: number, repeatY: number): THREE.Texture {
  const tex = base.clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/* ─────────────────────────── небо, свечения, подписи ─────────────────────────── */

export function createSkyTexture(anisotropy = 8): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // Небо: насыщенный синий у верхнего края, светлее у горизонтальной части.
      const grad = smoothstep(0.05, 0.98, v);
      let r = 74 + grad * 92;
      let g = 130 + grad * 83;
      let b = 205 + grad * 38;

      // Кучевые облака — FBM с порогом.
      const n1 = fbm(u * 3.4 + 1.8, v * 2.4 + 7.3, 5);
      const n2 = fbm(u * 7.5 + 5.1, v * 5.4 + 2.1, 4);
      const clouds = smoothstep(0.46, 0.7, n1 * 0.78 + n2 * 0.22 + (1 - grad) * 0.05);
      const wisps = smoothstep(0.55, 0.8, fbm(u * 11 + 2, v * 8 + 4, 3)) * 0.35;
      const coverage = Math.min(1, clouds * 0.92 + wisps * 0.5);
      const cloudLight = 0.86 + (n2 - 0.5) * 0.22;
      r = r * (1 - coverage) + 247 * cloudLight * coverage;
      g = g * (1 - coverage) + 249 * cloudLight * coverage;
      b = b * (1 - coverage) + 252 * coverage;

      // Мягкое солнце за облаками.
      const dx = u - 0.24;
      const dy = v - 0.3;
      const sun = Math.exp(-(dx * dx + dy * dy) * 26) * 0.38;
      r = r + 255 * sun;
      g = g + 244 * sun;
      b = b + 214 * sun;

      const i = (y * size + x) * 4;
      image.data[i] = Math.min(255, Math.max(0, r));
      image.data[i + 1] = Math.min(255, Math.max(0, g));
      image.data[i + 2] = Math.min(255, Math.max(0, b));
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return setTexture(canvas, { anisotropy, name: 'sky' });
}

export function createGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.2)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return setTexture(canvas, { anisotropy: 2, name: 'glow' });
}

export function createLabelTexture(
  options: { title: string; year: number | null; index?: number },
  anisotropy = 8,
): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#ebe7dd';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#d4a373';
  ctx.fillRect(0, 0, 10, H);

  if (typeof options.index === 'number') {
    ctx.fillStyle = 'rgba(29,28,25,0.55)';
    ctx.font = '500 26px "Manrope", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(options.index).padStart(2, '0'), W - 30, 50);
  }

  ctx.fillStyle = '#1d1c19';
  ctx.textAlign = 'left';
  ctx.font = '600 38px "Manrope", sans-serif';
  const lines = wrapLines(ctx, options.title, W - 64, 3);
  let y = 62;
  for (const line of lines) {
    ctx.fillText(line, 34, y);
    y += 44;
  }
  ctx.font = '500 30px "Manrope", sans-serif';
  ctx.fillStyle = 'rgba(29,28,25,0.78)';
  if (options.year !== null) ctx.fillText(String(options.year), 34, H - 30);

  const texture = setTexture(canvas, { anisotropy, name: 'label' });
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

export function createAtriumSignTexture(anisotropy = 8): THREE.CanvasTexture {
  const W = 2048;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  ctx.fillStyle = '#efe8d8';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 210px "Cormorant Garamond", serif';
  drawSpacedText(ctx, 'КУГУШЕВ', W / 2, 270, 26);

  ctx.fillStyle = 'rgba(239,232,216,0.55)';
  ctx.fillRect(W / 2 - 170, 315, 340, 2);

  ctx.fillStyle = 'rgba(239,232,216,0.78)';
  ctx.font = '500 36px "Manrope", sans-serif';
  drawSpacedText(ctx, 'ВИРТУАЛЬНАЯ ГАЛЕРЕЯ · КОЛОМНА', W / 2, 405, 9);

  return setTexture(canvas, { anisotropy, name: 'atrium-sign' });
}

export function createOvalSeriesSignTexture(anisotropy = 8): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#efe8d8';
  ctx.font = '600 128px "Cormorant Garamond", serif';
  drawSpacedText(ctx, 'ОВАЛЫ', W / 2, 140, 18);
  ctx.fillStyle = 'rgba(239,232,216,0.62)';
  ctx.font = '500 28px "Manrope", sans-serif';
  drawSpacedText(ctx, 'ХОЛСТ, АКРИЛ · 2023', W / 2, 208, 7);
  return setTexture(canvas, { anisotropy, name: 'oval-sign' });
}

export function createPortalSignTexture(options: {
  title: string;
  subtitle?: string;
  color?: string;
  anisotropy?: number;
}): THREE.CanvasTexture {
  const W = 1024;
  const H = 198;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = options.color ?? '#e8e1d3';
  ctx.font = '600 96px "Cormorant Garamond", serif';
  drawSpacedText(ctx, options.title.toUpperCase(), W / 2, 112, 14);
  if (options.subtitle) {
    ctx.fillStyle = 'rgba(232,225,211,0.58)';
    ctx.font = '500 26px "Manrope", sans-serif';
    drawSpacedText(ctx, options.subtitle.toUpperCase(), W / 2, 170, 7);
  }
  return setTexture(canvas, { anisotropy: options.anisotropy ?? 8, name: 'portal-sign' });
}

export function createPlaceholderTexture(title: string, anisotropy = 8): THREE.CanvasTexture {
  const W = 512;
  const H = 640;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#24201c';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(212,163,115,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.fillStyle = 'rgba(243,239,230,0.8)';
  ctx.textAlign = 'center';
  ctx.font = '500 28px "Cormorant Garamond", serif';
  const lines = wrapLines(ctx, title, W - 100, 3);
  lines.forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 40 + i * 38));
  ctx.fillStyle = 'rgba(243,239,230,0.45)';
  ctx.font = '400 18px "Manrope", sans-serif';
  ctx.fillText('изображение недоступно', W / 2, H / 2 + 100);
  return setTexture(canvas, { anisotropy, name: 'placeholder' });
}
