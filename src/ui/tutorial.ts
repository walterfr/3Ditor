// Tutorial interativo curto: 6 passos num documento de exemplo. O texto do usuário (documento, histórico
// e vista) fica guardado e volta intacto ao terminar ou pular; o autosave continua gravando o guardado.
// Cada passo avança sozinho quando o gesto acontece, ou com "Próximo ›". Abre sozinho só na 1ª vez.
// PC: cartão no canto inferior esquerdo. Quest: cartão 3D ao lado do painel, com Pular / Próximo.
import * as THREE from 'three';
import { createDoc, fullText } from '../model/doc';
import { onDone, store, toast, type Done } from '../app';
import type { History, View } from '../store/store';
import { renderer, scene } from '../scene/setup';
import { label, panel, PANEL_W, roundedRect } from '../scene/xr-panel';

const KEY = '3ditor:tutorial';
const EXAMPLE = [{ title: 'Tutorial', paragraphs: ['O trem saiu cedo. Ninguém na plataforma acenou.', 'Lá fora, o campo corria.'] }];

type Gesture = Done | 'selecionar' | 'texto';
const STEPS: { title: string; pc: string; xr: string; on: Gesture[] }[] = [
  { title: 'Selecionar', pc: 'Clique num bloco para selecioná-lo.', xr: 'Aponte para um bloco e aperte o gatilho.', on: ['selecionar'] },
  { title: 'Mover', pc: 'Arraste o bloco selecionado para outro lugar da página.', xr: 'Segure o gatilho no bloco e leve-o para outro lugar.', on: ['mover', 'encaixar'] },
  { title: 'Quebrar', pc: 'Clique em Quebrar (ou Espaço, ou clique duplo no bloco) para dividir o bloco.', xr: 'Toque em Quebrar no painel (ou pinça dupla no bloco).', on: ['quebrar'] },
  { title: 'Reagrupar', pc: 'Arraste um pedaço e bata no outro: eles se juntam com um clique.', xr: 'Pegue um pedaço e bata no outro: eles se juntam com um clique.', on: ['reagrupar', 'encaixar'] },
  { title: 'Ver Texto Montado', pc: 'Clique em "Ver Texto Montado" (no alto, à direita) para ler o texto na ordem.', xr: '', on: ['texto'] },
  { title: 'Desfazer', pc: 'Aperte Ctrl+Z (ou ↶) para desfazer o último passo.', xr: 'Aperte B para desfazer o último passo.', on: ['desfazer'] },
];

let step = -1; // -1 = fechado
let saved: (History & { view: View }) | null = null;
/** Trabalho do usuário guardado durante o tutorial (o autosave grava este, não o exemplo). */
export const tutorialSaved = () => saved;

export function startTutorial() {
  localStorage.setItem(KEY, '1');
  if (saved) return go(0);
  const view = store.view;
  saved = { ...store.swap({ doc: createDoc(EXAMPLE), past: [], future: [] }), view };
  store.setView({ activePage: 0, selection: [] });
  go(0);
}

/** Fecha e devolve o texto do usuário exatamente como estava. */
function finish(done: boolean) {
  if (!saved) return;
  const { view, ...history } = saved;
  saved = null;
  step = -1;
  render();
  store.swap(history);
  store.setView(view);
  toast(done ? 'Pronto! Bom texto. Seu documento voltou.' : 'Tutorial fechado. Seu documento voltou.');
}
export const skipTutorial = () => finish(false);

function go(i: number) {
  step = i;
  render();
}
function next() {
  if (step === STEPS.length - 1) finish(true);
  else if (step >= 0) go(step + 1);
}
function hit(g: Gesture) {
  if (step < 0 || !STEPS[step].on.includes(g)) return;
  // Último passo: deixa ver o desfazer acontecer antes de trocar o documento.
  if (step === STEPS.length - 1) { step = -2; setTimeout(() => finish(true), 600); } else next();
}

// ---------- PC: cartão HTML ----------
const card = document.createElement('div');
card.id = 'tutorial-card';
card.className = 'fixed bottom-4 left-3 z-[45] w-80 glass-panel rounded-2xl p-3.5 border border-sky-400/60 hidden';
card.innerHTML = `
  <div class="text-[11px] font-semibold text-sky-400" data-t="title"></div>
  <div class="flex gap-1 my-2" data-t="bar"></div>
  <div class="text-sm font-medium leading-snug" data-t="body"></div>
  <div class="mt-2.5 text-[11px] flex items-center gap-2 opacity-90">
    <button class="glass-btn px-2 py-1 rounded-lg" data-t="skip">Pular tutorial · Esc</button>
    <button class="glass-btn px-2 py-1 rounded-lg font-semibold text-sky-400" data-t="next">Próximo ›</button>
  </div>`;
const part = (t: string) => card.querySelector<HTMLElement>(`[data-t="${t}"]`)!;

// ---------- Quest: cartão 3D ao lado do painel ----------
const W = 0.36;
const H = 0.22;
const card3d = new THREE.Group();
card3d.visible = false;
card3d.add(new THREE.Mesh(roundedRect(W, H, 0.015), new THREE.MeshBasicMaterial({ color: 0x0f172a })));
const edge = new THREE.Mesh(roundedRect(W + 0.006, H + 0.006, 0.017), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
edge.position.z = -0.001;
card3d.add(edge);
const title3d = label('', 0.013);
const body3d = label('', 0.016);
const hint3d = label('Pular: segure B 1 s', 0.011);
for (const [t, y, color] of [[title3d, H / 2 - 0.022, 0x38bdf8], [body3d, H / 2 - 0.055, 0xf8fafc], [hint3d, -H / 2 + 0.025, 0x94a3b8]] as const) {
  t.anchorX = 'left';
  t.position.set(-W / 2 + 0.015, y, 0.002);
  t.color = color;
  t.maxWidth = W - 0.03;
  card3d.add(t);
}
body3d.anchorY = 'top';
const SEG = (W - 0.03 - 5 * 0.006) / 6;
const segs = STEPS.map((_, i) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SEG, 0.006), new THREE.MeshBasicMaterial());
  m.position.set(-W / 2 + 0.015 + SEG / 2 + i * (SEG + 0.006), H / 2 - 0.04, 0.001);
  card3d.add(m);
  return m;
});
const btn3d = (text: string, w: number, x: number, color: number) => {
  const m = new THREE.Mesh(roundedRect(w, 0.034, 0.008), new THREE.MeshBasicMaterial({ color }));
  m.position.set(x, -H / 2 + 0.025, 0.001);
  m.add(label(text, 0.013));
  card3d.add(m);
  return m;
};
const next3d = btn3d('Próximo ›', 0.085, W / 2 - 0.015 - 0.0425, 0x0284c7);
const skip3d = btn3d('Pular', 0.06, W / 2 - 0.015 - 0.085 - 0.008 - 0.03, 0x334155);
scene.add(card3d);

const raycaster = new THREE.Raycaster();
/** Raio do controle no cartão 3D: Próximo / Pular. true = o cartão consumiu o toque. */
export function tutorialPress(ray: THREE.Ray): boolean {
  if (!card3d.visible) return false;
  raycaster.ray.copy(ray);
  const obj = raycaster.intersectObject(card3d, true)[0]?.object;
  if (!obj) return false;
  if (obj === next3d || obj.parent === next3d) next();
  else if (obj === skip3d || obj.parent === skip3d) skipTutorial();
  return true;
}
/** Centro de um botão do cartão 3D no mundo (autoteste). */
export const tutorialButtonPos = (name: 'Próximo' | 'Pular') => (name === 'Próximo' ? next3d : skip3d).getWorldPosition(new THREE.Vector3());
export const tutorialStep = () => step;

/** Texto montado da página (Quest não tem a gaveta): cabe no cartão. */
function assembled() {
  const s = store.doc.pages[0]?.children.map((id) => fullText(store.doc, id).trim()).join(' ') ?? '';
  return `Este é o texto montado, na ordem de leitura:\n"${s.length > 100 ? `${s.slice(0, 99)}…` : s}"\nToque em Próximo ›`;
}

function render() {
  const open = step >= 0;
  card.classList.toggle('hidden', !open);
  card3d.visible = open && renderer.xr.isPresenting;
  if (!open) return;
  const s = STEPS[step];
  const head = `Passo ${step + 1} de ${STEPS.length} · ${s.title}`;
  part('title').textContent = head;
  part('bar').replaceChildren(...STEPS.map((_, i) => {
    const d = document.createElement('div');
    d.className = `h-1 flex-1 rounded-full ${i <= step ? 'bg-sky-400' : 'bg-slate-500/40'}`;
    return d;
  }));
  part('body').textContent = s.pc;
  part('next').textContent = step === STEPS.length - 1 ? 'Concluir ✓' : 'Próximo ›';
  if (!card3d.visible) return;
  // Ao lado direito do painel, mesma orientação.
  panel.updateMatrixWorld();
  card3d.position.copy(panel.localToWorld(new THREE.Vector3(PANEL_W / 2 + 0.02 + W / 2, 0, 0)));
  card3d.quaternion.copy(panel.quaternion);
  title3d.text = head;
  body3d.text = s.xr || assembled();
  segs.forEach((m, i) => m.material.color.set(i <= step ? 0x38bdf8 : 0x334155));
  for (const t of [title3d, body3d]) t.sync();
}

export function initTutorial(auto: boolean) {
  document.body.append(card);
  part('skip').addEventListener('click', skipTutorial);
  part('next').addEventListener('click', next);
  document.getElementById('btn-tutorial')!.addEventListener('click', startTutorial);
  document.getElementById('btn-open-drawer')!.addEventListener('click', () => hit('texto'));
  onDone.add(hit);
  store.subscribe(() => { if (store.view.selection.length) hit('selecionar'); });
  addEventListener('keydown', (e) => {
    const tag = (document.activeElement as HTMLElement | null)?.tagName;
    if (e.key === 'Escape' && step !== -1 && tag !== 'INPUT' && tag !== 'TEXTAREA') skipTutorial();
  });
  renderer.xr.addEventListener('sessionstart', render);
  renderer.xr.addEventListener('sessionend', render);
  if (auto && !localStorage.getItem(KEY)) startTutorial();
}
