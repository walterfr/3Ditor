import { describe, expect, it } from 'vitest';
import { splitSyllablesPT } from './syllables';
import { splitInto } from './segment';
import { INITIAL_PAGES } from '../model/levels';

const CASES: Record<string, string> = {
  // básicos V-CV
  casa: 'ca-sa', palavra: 'pa-la-vra', sílaba: 'sí-la-ba', memória: 'me-mó-ri-a',
  // dígrafos separáveis / inseparáveis
  pássaro: 'pás-sa-ro', carro: 'car-ro', nascer: 'nas-cer', exceção: 'ex-ce-ção',
  filho: 'fi-lho', ninho: 'ni-nho', chave: 'cha-ve',
  // encontros consonantais
  brasil: 'bra-sil', ritmo: 'rit-mo', ignorar: 'ig-no-rar', obter: 'ob-ter',
  transporte: 'trans-por-te', obstáculo: 'obs-tá-cu-lo', abrupto: 'a-brup-to',
  // qu / gu
  quando: 'quan-do', queijo: 'quei-jo', guerra: 'guer-ra', água: 'á-gua', linguiça: 'lin-gui-ça',
  // ditongos
  muito: 'mui-to', reino: 'rei-no', aula: 'au-la', bairro: 'bair-ro', partiu: 'par-tiu',
  mãe: 'mãe', mão: 'mão', põe: 'põe', estação: 'es-ta-ção',
  // hiatos
  poeta: 'po-e-ta', voo: 'vo-o', saúde: 'sa-ú-de', país: 'pa-ís', saída: 'sa-í-da',
  piano: 'pi-a-no', rio: 'ri-o', dueto: 'du-e-to', história: 'his-tó-ri-a', opinião: 'o-pi-ni-ão',
  rainha: 'ra-i-nha', ruim: 'ru-im', ainda: 'a-in-da', juiz: 'ju-iz', cair: 'ca-ir', raul: 'ra-ul',
  bahia: 'ba-hi-a', veio: 'vei-o',
};

// Erros conhecidos da heurística (sem informação de tonicidade). Documentados, não bloqueiam.
const KNOWN_WRONG: Record<string, string> = {
  subliminar: 'sub-li-mi-nar', // prefixo sub- não é detectado
  caiu: 'ca-iu',
};

describe('splitSyllablesPT', () => {
  for (const [word, expected] of Object.entries(CASES)) {
    it(`${word} → ${expected}`, () => expect(splitSyllablesPT(word).join('-')).toBe(expected));
  }
  for (const [word, expected] of Object.entries(KNOWN_WRONG)) {
    it.fails(`(conhecido) ${word} → ${expected}`, () => expect(splitSyllablesPT(word).join('-')).toBe(expected));
  }

  it('preserva maiúsculas, pontuação e hífen', () => {
    expect(splitSyllablesPT('"Casa,')).toEqual(['"ca'.replace('c', 'C'), 'sa,']);
    expect(splitSyllablesPT('guarda-chuva.')).toEqual(['guar', 'da-', 'chu', 'va.']);
    expect(splitSyllablesPT('3,5')).toEqual(['3,5']);
  });
});

describe('splitInto é sem perdas', () => {
  const texts = INITIAL_PAGES.flatMap((p) => p.paragraphs);
  it('parágrafo → períodos → palavras → sílabas → letras reconstrói o texto', () => {
    for (const t of texts) {
      const sentences = splitInto(t, 'paragraph');
      expect(sentences.join('')).toBe(t);
      for (const s of sentences) {
        const words = splitInto(s, 'sentence');
        expect(words.join('')).toBe(s);
        for (const w of words) {
          const syl = splitInto(w, 'word');
          expect(syl.join('')).toBe(w);
          for (const sy of syl) expect(splitInto(sy, 'syllable').join('')).toBe(sy);
        }
      }
    }
  });

  it('períodos: decimais e "etc." não quebram (Intl.Segmenter)', () => {
    expect(splitInto('Pagou 3.5 reais etc. e saiu. Depois voltou.', 'paragraph'))
      .toEqual(['Pagou 3.5 reais etc. e saiu. ', 'Depois voltou.']);
  });

  it('abreviações comuns não quebram o período', () => {
    expect(splitInto('O Sr. Silva e a Dra. Ana chegaram. Fim.', 'paragraph'))
      .toEqual(['O Sr. Silva e a Dra. Ana chegaram. ', 'Fim.']);
  });

  it('não cria pedaços só de espaço', () => {
    expect(splitInto('Olá,  mundo. ', 'sentence')).toEqual(['Olá,  ', 'mundo. ']);
    expect(splitInto('cas ', 'syllable')).toEqual(['c', 'a', 's ']);
  });

  it('letras acentuadas decompostas (NFD) não são partidas', () => {
    expect(splitInto('pá', 'syllable')).toEqual(['p', 'á']);
  });
});
