// Sons curtos dos gestos, sintetizados com WebAudio (sem arquivos). Simples, não posicionais.
// Tocam por `onDone` (app.ts): mesmo caminho para mouse e controle, então PC e Quest soam igual.
import { onDone, type Done } from '../app';

const KEY = '3ditor:som';
const VOLUME = 0.3;
let on = localStorage.getItem(KEY) !== '0'; // ligado por padrão
let ctx: AudioContext | null = null;

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  localStorage.setItem(KEY, v ? '1' : '0');
  const btn = document.getElementById('btn-sound');
  if (btn) { btn.textContent = v ? '🔊 Som' : '🔇 Som'; btn.classList.toggle('active', v); }
}

// Autoplay: o navegador só deixa tocar depois de um gesto; o contexto nasce no primeiro.
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { ctx ??= new AudioContext(); void ctx.resume(); }, { capture: true });

/** Envelope: ataque de 2 ms até o volume e queda exponencial até `dur`. */
function env(c: AudioContext, t: number, dur: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(VOLUME, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(c.destination);
  return g;
}

function tone(c: AudioContext, type: OscillatorType, f0: number, f1: number, dur: number, delay = 0) {
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  o.connect(env(c, t, dur));
  o.start(t);
  o.stop(t + dur);
}

function noise(c: AudioContext, type: BiquadFilterType, f0: number, f1: number, dur: number) {
  const t = c.currentTime;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  src.connect(f).connect(env(c, t, dur));
  src.start(t);
}

const SOUNDS: Partial<Record<Done, (c: AudioContext) => void>> = {
  encaixar: (c) => tone(c, 'sine', 180, 90, 0.04), // clique magnético grave
  quebrar: (c) => noise(c, 'highpass', 2000, 2000, 0.03), // estalo seco
  reagrupar: (c) => { tone(c, 'triangle', 440, 440, 0.035); tone(c, 'triangle', 660, 660, 0.035, 0.045); }, // dois toques subindo
  excluir: (c) => noise(c, 'bandpass', 1200, 300, 0.18), // "fuuump" descendo
  desfazer: (c) => tone(c, 'sine', 520, 780, 0.07), // "rebobinar" subindo
};

export function play(kind: Done) {
  if (on && ctx) SOUNDS[kind]?.(ctx);
}

export function initSound() {
  setSound(on);
  document.getElementById('btn-sound')!.addEventListener('click', () => setSound(!on));
  onDone.add(play);
}
