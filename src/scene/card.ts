// Cartão de bloco sem textura própria: moldura em geometria (cores por vértice, 1 draw call)
// + texto vetorial MSDF (troika). Todas as fontes compartilham um único atlas de glifos.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Text } from 'troika-three-text';
import interMedium from '@fontsource/inter/files/inter-latin-500-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { LEVELS, type Level } from '../model/levels';

/** Medidas em "pixels de cartão", como no protótipo; 125 px = 1 unidade do mundo. */
const SIZES: Record<Level, { maxW: number; font: number; padX: number; padY: number; line: number; minW: number }> = {
  paragraph: { maxW: 680, font: 26, padX: 28, padY: 22, line: 36, minW: 140 },
  sentence: { maxW: 560, font: 25, padX: 24, padY: 18, line: 34, minW: 140 },
  word: { maxW: 360, font: 30, padX: 22, padY: 16, line: 38, minW: 140 },
  syllable: { maxW: 220, font: 34, padX: 20, padY: 16, line: 40, minW: 110 },
  letter: { maxW: 120, font: 42, padX: 18, padY: 16, line: 46, minW: 84 },
};
const U = 1 / 125;
const TEXT_Z = 0.002;
// Texto não grava profundidade: a moldura de um cartão sobreposto (mesmo plano) consegue cobri-lo.
// Um material base para todos; cor/opacidade são uniforms por instância no troika.
const TEXT_MATERIAL = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });

export interface Card {
  group: THREE.Group;
  chrome: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  label: Text;
  body: Text;
  /** Tamanho atual do cartão em unidades do mundo (0 até o primeiro layout). */
  size: { w: number; h: number };
  /** Parâmetros atuais (o sync do texto é assíncrono e usa sempre os mais recentes). */
  state: { level: Level; selected: boolean; dark: boolean };
}

export function createCard(id: string): Card {
  const group = new THREE.Group();
  const chrome = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide }),
  );
  chrome.userData.id = id;
  const label = new Text();
  label.font = interBold;
  label.anchorX = 'left';
  label.anchorY = 'middle';
  const body = new Text();
  body.font = interMedium;
  body.anchorY = 'top';
  label.material = body.material = TEXT_MATERIAL;
  // Ordenação por cartão (ver sortTransparent em view.ts): moldura (0) antes dos textos (1).
  chrome.userData.card = label.userData.card = body.userData.card = group;
  chrome.userData.layer = 0;
  label.userData.layer = body.userData.layer = 1;
  group.add(chrome, label, body);
  return { group, chrome, label, body, size: { w: 0, h: 0 }, state: { level: 'paragraph', selected: false, dark: true } };
}

export function updateCard(card: Card, text: string, level: Level, selected: boolean, dark: boolean) {
  card.state = { level, selected, dark };
  const s = SIZES[level];
  const cfg = LEVELS[level];
  const inline = level === 'word' || level === 'syllable' || level === 'letter';

  const { label, body } = card;
  // Rótulo só em parágrafo/período: em cartões pequenos, ponto e borda coloridos já dizem o nível.
  label.visible = !inline;
  label.text = inline ? '' : cfg.label.toUpperCase();
  label.fontSize = 11 * U;
  label.color = cfg.color;
  body.text = text;
  body.fontSize = s.font * U;
  body.lineHeight = s.line / s.font;
  body.color = dark ? '#f8fafc' : '#0f172a';
  body.anchorX = inline ? 'center' : 'left';
  body.textAlign = inline ? 'center' : 'left';
  body.whiteSpace = inline ? 'nowrap' : 'normal';
  body.overflowWrap = 'break-word';
  body.maxWidth = inline ? Infinity : (s.maxW - s.padX * 2) * U;

  label.sync();
  // Só cor/seleção mudou → o troika não refaz layout e o callback do sync não dispara.
  // Por isso redesenha já com o layout atual e de novo quando o texto novo ficar pronto.
  layout(card);
  body.sync(() => layout(card));
}

/** Sobe a cada relayout de algum cartão (o tamanho muda de forma assíncrona): o fluxo das páginas observa. */
export let cardLayoutVersion = 0;

function layout(card: Card) {
  const info = card.body.textRenderInfo;
  if (!info) return;
  const st = card.state; // sempre os parâmetros mais recentes (o sync é assíncrono)
  const sz = SIZES[st.level];
  const inline = st.level === 'word' || st.level === 'syllable' || st.level === 'letter';
  const [x0, y0, x1, y1] = info.blockBounds;
  const badge = inline ? 16 : 24;
  const w = Math.max(sz.minW, Math.min(sz.maxW, Math.ceil((x1 - x0) / U + sz.padX * 2 + 12)));
  const h = Math.ceil(Math.max(y1 - y0, sz.line * U) / U + sz.padY * 2 + badge);

  if (card.size.w !== w * U || card.size.h !== h * U) { card.size = { w: w * U, h: h * U }; cardLayoutVersion++; }
  card.chrome.geometry.dispose();
  card.chrome.geometry = chromeGeometry(w, h, st.level, st.selected, st.dark);
  card.label.position.set((-w / 2 + sz.padX + 11) * U, (h / 2 - sz.padY - 2) * U, TEXT_Z);
  card.body.position.set(inline ? 0 : (-w / 2 + sz.padX) * U, (h / 2 - sz.padY - badge) * U, TEXT_Z);
}

export function setCardOpacity(card: Card, opacity: number) {
  card.chrome.material.opacity = opacity;
  card.label.fillOpacity = opacity;
  card.body.fillOpacity = opacity;
}

export function disposeCard(card: Card) {
  card.chrome.geometry.dispose();
  card.chrome.material.dispose();
  card.label.dispose();
  card.body.dispose();
}

// ---------- moldura ----------

function roundedRect<T extends THREE.Path>(path: T, left: number, top: number, w: number, h: number, r: number) {
  const right = left + w;
  const bottom = top - h;
  path.moveTo(left + r, top);
  path.lineTo(right - r, top);
  path.quadraticCurveTo(right, top, right, top - r);
  path.lineTo(right, bottom + r);
  path.quadraticCurveTo(right, bottom, right - r, bottom);
  path.lineTo(left + r, bottom);
  path.quadraticCurveTo(left, bottom, left, bottom + r);
  path.lineTo(left, top - r);
  path.quadraticCurveTo(left, top, left + r, top);
  return path;
}

/** Retângulo arredondado recuado `inset` px da borda do cartão w×h (centrado na origem). */
const rect = (w: number, h: number, inset: number, r: number) =>
  roundedRect(new THREE.Shape(), -w / 2 + inset, h / 2 - inset, w - inset * 2, h - inset * 2, r);

function ring(w: number, h: number, inset: number, thickness: number, r: number) {
  const shape = rect(w, h, inset, r);
  shape.holes.push(roundedRect(new THREE.Path(), -w / 2 + inset + thickness, h / 2 - inset - thickness, w - (inset + thickness) * 2, h - (inset + thickness) * 2, Math.max(r - thickness, 1)));
  return shape;
}

const RGBA = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/;
function rgba(css: string): [THREE.Color, number] {
  const m = css.match(RGBA);
  if (!m) return [new THREE.Color(css), 1];
  return [new THREE.Color().setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace), m[4] ? +m[4] : 1];
}

function painted(shape: THREE.Shape, css: string) {
  const g = new THREE.ShapeGeometry(shape, 6);
  const [c, a] = rgba(css);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b, a], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

function chromeGeometry(w: number, h: number, level: Level, selected: boolean, dark: boolean) {
  const cfg = LEVELS[level];
  const s = SIZES[level];
  // Ordem importa: peças posteriores desenham por cima (mesma profundidade, depthFunc <=).
  const parts = [
    painted(rect(w, h, 4, 18), dark ? cfg.bgDark : cfg.bgLight),
    painted(ring(w, h, 4, selected ? 4.5 : 2.2, 18), selected ? '#ffffff' : cfg.color),
  ];
  if (selected) parts.push(painted(ring(w, h, 8.5, 2, 14), cfg.color));
  const dot = new THREE.Shape().absarc(-w / 2 + s.padX, h / 2 - s.padY - 2, 4.5, 0, Math.PI * 2, false);
  parts.push(painted(dot, cfg.color));

  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return merged.scale(U, U, 1);
}
