// Texturas Canvas 2D High-DPI (portadas do protótipo). Fase 2: trocar por troika-three-text (MSDF).
import * as THREE from 'three';
import { LEVELS, type Level } from '../model/levels';
import { renderer } from './setup';

const SIZES: Record<Level, { maxW: number; font: number; padX: number; padY: number; line: number; minW: number }> = {
  paragraph: { maxW: 680, font: 26, padX: 28, padY: 22, line: 36, minW: 140 },
  sentence: { maxW: 560, font: 25, padX: 24, padY: 18, line: 34, minW: 140 },
  word: { maxW: 360, font: 30, padX: 22, padY: 16, line: 38, minW: 140 },
  syllable: { maxW: 220, font: 34, padX: 20, padY: 16, line: 40, minW: 110 },
  letter: { maxW: 120, font: 42, padX: 18, padY: 16, line: 46, minW: 84 },
};
const SCALE = 3;
const PX_PER_UNIT = 125;
const measure = document.createElement('canvas').getContext('2d')!;

export function createCardTexture(text: string, level: Level, selected: boolean, dark: boolean) {
  const cfg = LEVELS[level];
  const s = SIZES[level];
  const inline = level === 'word' || level === 'syllable' || level === 'letter';

  measure.font = `500 ${s.font}px Inter, sans-serif`;
  const lines: string[] = [];
  if (inline) lines.push(text);
  else {
    let cur = '';
    for (const w of text.split(/\s+/)) {
      const test = cur ? `${cur} ${w}` : w;
      if (measure.measureText(test).width > s.maxW - s.padX * 2 && cur) {
        lines.push(cur);
        cur = w;
      } else cur = test;
    }
    if (cur) lines.push(cur);
  }

  const contentW = Math.max(0, ...lines.map((l) => measure.measureText(l).width));
  const badge = inline ? 16 : 24;
  const w = Math.max(s.minW, Math.min(s.maxW, Math.ceil(contentW + s.padX * 2 + 12)));
  const h = Math.ceil(lines.length * s.line + s.padY * 2 + badge);

  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);

  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 18);
  ctx.fillStyle = dark ? cfg.bgDark : cfg.bgLight;
  ctx.fill();
  ctx.lineWidth = selected ? 4.5 : 2.2;
  ctx.strokeStyle = selected ? '#ffffff' : cfg.color;
  ctx.stroke();
  if (selected) {
    ctx.beginPath();
    ctx.roundRect(7, 7, w - 14, h - 14, 15);
    ctx.lineWidth = 2;
    ctx.strokeStyle = cfg.color;
    ctx.stroke();
  }

  ctx.fillStyle = cfg.color;
  ctx.beginPath();
  ctx.arc(s.padX, s.padY + 2, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 11px Inter, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.label.toUpperCase(), s.padX + 11, s.padY + 2);

  ctx.font = `500 ${s.font}px Inter, sans-serif`;
  ctx.fillStyle = dark ? '#f8fafc' : '#0f172a';
  ctx.textBaseline = 'top';
  if (inline) ctx.textAlign = 'center';
  lines.forEach((line, i) => ctx.fillText(line, inline ? w / 2 : s.padX, s.padY + badge + i * s.line));

  return { texture: toTexture(canvas), width: w / PX_PER_UNIT, height: h / PX_PER_UNIT, bytes: canvas.width * canvas.height * 4 };
}

export function createPageTexture(title: string, dark: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.roundRect(12, 12, 1000, 1256, 36);
  ctx.fillStyle = dark ? 'rgba(30, 41, 59, 0.34)' : 'rgba(255, 255, 255, 0.45)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.28)';
  ctx.stroke();
  ctx.font = '600 26px Inter, sans-serif';
  ctx.fillStyle = dark ? 'rgba(226, 232, 240, 0.75)' : 'rgba(30, 41, 59, 0.78)';
  ctx.fillText(title, 48, 66);
  ctx.beginPath();
  ctx.moveTo(48, 92);
  ctx.lineTo(976, 92);
  ctx.lineWidth = 2;
  ctx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.2)';
  ctx.stroke();
  return toTexture(canvas);
}

function toTexture(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
