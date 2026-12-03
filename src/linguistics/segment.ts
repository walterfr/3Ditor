import type { Level } from '../model/levels';
import { splitSyllablesPT } from './syllables';

// Divide o texto de um nó em pedaços do nível seguinte.
// Invariante: splitInto(t, l).join('') === t. Espaços ficam grudados ao pedaço anterior.
export function splitInto(text: string, level: Level): string[] {
  let pieces: string[];
  switch (level) {
    case 'paragraph':
      pieces = mergeAbbreviations(segments(text, 'sentence'));
      break;
    case 'sentence':
      pieces = text.match(/\s+|\S+/g) ?? [];
      break;
    case 'word': {
      const lead = text.match(/^\s*/)![0];
      const core = text.trim();
      const trail = text.slice(lead.length + core.length);
      pieces = core ? splitSyllablesPT(core) : [];
      if (pieces.length) {
        pieces[0] = lead + pieces[0];
        pieces[pieces.length - 1] += trail;
      }
      break;
    }
    case 'syllable':
      pieces = segments(text, 'grapheme');
      break;
    case 'letter':
      return [text];
  }
  return glueWhitespace(pieces);
}

function segments(text: string, granularity: 'sentence' | 'grapheme'): string[] {
  return Array.from(new Intl.Segmenter('pt', { granularity }).segment(text), (s) => s.segment);
}

// ICU não tem exceções de abreviação para pt; corrige as mais comuns.
const ABBREV = /(?:^|\s)(?:Sr|Sra|Srta|Dr|Dra|Prof|Profa|Exmo|Exma|Av|Sto|Sta|pág|p|n|nº)\.\s*$/i;

function mergeAbbreviations(sentences: string[]): string[] {
  const out: string[] = [];
  for (const s of sentences) {
    if (out.length && ABBREV.test(out[out.length - 1])) out[out.length - 1] += s;
    else out.push(s);
  }
  return out;
}

function glueWhitespace(pieces: string[]): string[] {
  const out: string[] = [];
  let lead = '';
  for (const p of pieces) {
    if (!p.trim()) {
      if (out.length) out[out.length - 1] += p;
      else lead += p;
    } else {
      out.push(lead + p);
      lead = '';
    }
  }
  if (lead) out.push(lead);
  return out;
}
