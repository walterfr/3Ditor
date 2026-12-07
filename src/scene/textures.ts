// Textura Canvas das páginas (só 1 por página). Blocos usam texto vetorial: ver card.ts.
import * as THREE from 'three';
import { renderer } from './setup';

const AMBER = '#f59e0b';

/**
 * `extra` > 0 = página cheia: borda âmbar, selo "⚠ página cheia (+N)" e linha tracejada no fim da folha.
 * `h` = altura da folha em unidades (8 = normal; a alongada é mais alta): 160 px por unidade, até 4096 px.
 */
export function createPageTexture(title: string, dark: boolean, extra = 0, h = 8) {
  const H = 160 * h;
  const s = Math.min(1, 4096 / H); // teto de textura (Quest)
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(1024 * s);
  canvas.height = Math.round(H * s);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.roundRect(12, 12, 1000, H - 24, 36);
  ctx.fillStyle = dark ? 'rgba(30, 41, 59, 0.34)' : 'rgba(255, 255, 255, 0.45)';
  ctx.fill();
  ctx.lineWidth = extra ? 8 : 4;
  ctx.strokeStyle = extra ? AMBER : dark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.28)';
  ctx.stroke();
  if (extra) {
    const badge = `⚠ página cheia (+${extra})`;
    ctx.font = '700 24px Inter, sans-serif';
    const w = ctx.measureText(badge).width + 32;
    ctx.beginPath();
    ctx.roundRect(976 - w, 38, w, 40, 20);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = AMBER;
    ctx.stroke();
    ctx.fillStyle = AMBER;
    ctx.fillText(badge, 992 - w, 66);
    ctx.setLineDash([18, 12]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(40, H - 40);
    ctx.lineTo(984, H - 40);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 22px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('fim da folha', 984, H - 54);
    ctx.textAlign = 'left';
  }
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

/** Etiqueta (pílula escura, texto e borda em `color`); `aspect` = largura/altura, para o plano. */
export function createLabelTexture(text: string, color: string) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '600 28px Inter, sans-serif';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.height = 48;
  ctx.font = font; // redimensionar o canvas zera o contexto
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, 44, 12);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 16, 25);
  return { texture: toTexture(canvas), aspect: canvas.width / canvas.height };
}

function toTexture(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
