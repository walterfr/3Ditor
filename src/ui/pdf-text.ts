// Texto de uma página do PDF (pdf.js `getTextContent`) → linhas, com linha em branco entre parágrafos.
import type { TextContent } from 'pdfjs-dist/types/src/display/api';

type Line = { x: number; end: number; y: number; h: number; s: string };
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** Linha nova pelo `hasEOL` ou pela mudança de y. Parágrafo novo (linha em branco) quando:
 *  salto vertical > 1,8 × altura da letra, recuo de primeira linha, ou a linha anterior terminou curta. */
export function pageText(items: TextContent['items']) {
  const lines: Line[] = [];
  let cur: Line | undefined;
  for (const it of items) {
    if (!('str' in it)) continue;
    const [, , , , x, y] = it.transform;
    if (it.str.trim()) {
      if (!cur || Math.abs(y - cur.y) > cur.h / 2) lines.push((cur = { x, end: x, y, h: it.height || 10, s: '' }));
      cur.end = Math.max(cur.end, x + it.width);
    }
    if (cur) cur.s += it.str;
    if (it.hasEOL) cur = undefined;
  }
  if (!lines.length) return '';
  const left = median(lines.map((l) => l.x));
  const full = median(lines.map((l) => l.end)) - left;
  return lines.map((l, i) => {
    const p = lines[i - 1];
    const para = p && (p.y - l.y > 1.8 * p.h || l.x > p.x + p.h || p.end < left + full * 2 / 3);
    return (para ? '\n' : '') + l.s;
  }).join('\n');
}

/** Fonte com mapa de caracteres quebrado: pdf.js devolve U+0000, U+FFFD ou códigos não atribuídos/privados no lugar das letras. */
export const garbled = (text: string) => (text.match(/[\0�\p{Co}\p{Cn}]/gu)?.length ?? 0) >= 3;
