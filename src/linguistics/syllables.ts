// Separação silábica heurística para português brasileiro.
// Invariante: splitSyllablesPT(w).join('') === w (nenhum caractere é perdido).

const VOWELS = 'aáàâãeéêiíoóôõuúü';
const STRONG = 'aáàâãeéêoóôõ';
const ACCENTED_HIGH = 'íú';
const NASAL = 'ãõ';
const CLOSING = 'mnlrz'; // i/u + estas consoantes fechando a sílaba = hiato (ru-im, a-in-da, ra-i-nha)
const INSEPARABLE = new Set([
  'bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tl', 'tr', 'vr',
  'ch', 'lh', 'nh', 'qu', 'gu',
]);

interface Token { text: string; lower: string; isV: boolean }

export function splitSyllablesPT(rawWord: string): string[] {
  // Pontuação inicial/final fica grudada na primeira/última sílaba
  const match = rawWord.match(/^([^\p{L}]*)([\p{L}-]+)([^\p{L}]*)$/u);
  if (!match) return [rawWord];
  const [, prefix, core, suffix] = match;

  const parts = core.split('-').flatMap((part, idx, arr) => {
    const s = splitCore(part);
    if (idx < arr.length - 1) s[s.length - 1] += '-';
    return s;
  });
  parts[0] = prefix + parts[0];
  parts[parts.length - 1] += suffix;
  return parts;
}

function splitCore(word: string): string[] {
  if (word.length <= 2) return [word];

  const lower = word.toLowerCase();
  const isVowel = (c: string) => VOWELS.includes(c);

  // qu/gu antes de vogal viram uma unidade consonantal
  const tokens: Token[] = [];
  for (let i = 0; i < word.length; ) {
    const pair = lower.slice(i, i + 2);
    if ((pair === 'qu' || pair === 'gu') && i + 2 < word.length && isVowel(lower[i + 2])) {
      tokens.push({ text: word.slice(i, i + 2), lower: pair, isV: false });
      i += 2;
    } else {
      tokens.push({ text: word[i], lower: lower[i], isV: isVowel(lower[i]) });
      i += 1;
    }
  }

  const isHiatus = (idx: number, nextV: number): boolean => {
    const v1 = tokens[idx].lower;
    const v2 = tokens[nextV].lower;
    if (NASAL.includes(v1)) return false; // mãe, mão, põe
    if (v1 === v2) return true; // voo, xiita
    if (STRONG.includes(v1) && STRONG.includes(v2)) return true; // po-e-ta
    if (ACCENTED_HIGH.includes(v2)) return true; // sa-ú-de, pa-ís
    if ('iíuú'.includes(v1) && STRONG.includes(v2)) return true; // pi-a-no, ri-o, du-e-to
    if ('iu'.includes(v2)) {
      const t1 = tokens[nextV + 1];
      const t2 = tokens[nextV + 2];
      // ru-im, ra-i-nha; exceto dígrafo dobrado (bair-ro)
      if (t1 && CLOSING.includes(t1.lower) && (!t2 || (!t2.isV && t2.lower !== t1.lower))) return true;
    }
    return false;
  };

  const result: string[] = [];
  let current = '';

  for (let idx = 0; idx < tokens.length; idx++) {
    current += tokens[idx].text;
    if (!tokens[idx].isV) continue;

    let nextV = idx + 1;
    while (nextV < tokens.length && !tokens[nextV].isV) nextV++;

    if (nextV >= tokens.length) {
      for (let k = idx + 1; k < tokens.length; k++) current += tokens[k].text;
      result.push(current);
      current = '';
      break;
    }

    const consonants = nextV - idx - 1;

    if (consonants === 0) {
      if (isHiatus(idx, nextV)) {
        result.push(current);
        current = '';
      }
    } else if (consonants === 1) {
      result.push(current); // V-CV
      current = '';
    } else if (consonants === 2) {
      const cluster = tokens[idx + 1].lower + tokens[idx + 2].lower;
      if (!INSEPARABLE.has(cluster)) {
        current += tokens[idx + 1].text; // VC-CV (rr, ss, sc, xc...)
        idx += 1;
      }
      result.push(current);
      current = '';
    } else {
      // 3+ consoantes: as duas últimas ficam juntas se inseparáveis (trans-por-te, obs-tá-cu-lo)
      const lastTwo = tokens[nextV - 2].lower + tokens[nextV - 1].lower;
      const splitAt = INSEPARABLE.has(lastTwo) ? nextV - 2 : nextV - 1;
      for (let k = idx + 1; k < splitAt; k++) current += tokens[k].text;
      idx = splitAt - 1;
      result.push(current);
      current = '';
    }
  }

  if (current) result.push(current);
  return result.length ? result : [word];
}
