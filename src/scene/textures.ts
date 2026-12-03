// Textura Canvas das páginas (só 1 por página). Blocos usam texto vetorial: ver card.ts.
import * as THREE from 'three';
import { renderer } from './setup';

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
