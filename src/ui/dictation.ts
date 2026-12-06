// Ditado por voz (Web Speech API, pt-BR). Cada frase reconhecida vai para o campo de texto em foco
// (edição rápida ou janela de Novo/Editar); sem campo em foco, vira um bloco novo na página ativa.
// No Chrome o áudio é reconhecido nos servidores do Google. No Quest, o teclado do sistema já tem ditado.
import { actions, toast } from '../app';

interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
const API = (window as unknown as Record<string, (new () => Recognition) | undefined>).SpeechRecognition
  ?? (window as unknown as Record<string, (new () => Recognition) | undefined>).webkitSpeechRecognition;

let rec: Recognition | null = null;
const buttons = () => document.querySelectorAll<HTMLButtonElement>('[data-dictate]');

/** Texto ditado: entra no campo em foco (na posição do cursor) ou cria um bloco. */
export function insertDictation(text: string) {
  const t = text.trim();
  if (!t) return;
  const field = document.activeElement;
  if (field instanceof HTMLTextAreaElement) {
    const before = field.value.slice(0, field.selectionStart);
    field.setRangeText((before && !/\s$/.test(before) ? ' ' : '') + t, field.selectionStart, field.selectionEnd, 'end');
    field.dispatchEvent(new Event('input'));
  } else actions.addBlock(t);
}

function setListening(on: boolean) {
  for (const b of buttons()) {
    b.classList.toggle('active', on);
    b.textContent = on ? '■ Parar' : '🎤 Ditar';
  }
}

function toggle() {
  if (rec) return rec.stop();
  rec = new API!();
  rec.lang = 'pt-BR';
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) insertDictation(e.results[i][0].transcript);
  };
  rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') toast(`Ditado: ${e.error === 'not-allowed' ? 'microfone bloqueado' : e.error}.`, true); };
  rec.onend = () => { rec = null; setListening(false); };
  rec.start();
  setListening(true);
}

export function initDictation() {
  for (const b of buttons()) {
    if (!API) { b.disabled = true; b.title = 'Ditado indisponível neste navegador (precisa de Web Speech API, ex.: Chrome).'; continue; }
    b.addEventListener('mousedown', (e) => e.preventDefault()); // não tira o foco do campo que recebe o ditado
    b.addEventListener('click', toggle);
  }
}
