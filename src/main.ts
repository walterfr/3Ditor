import './styles.css';
import { STRESS, posOf, store, toast } from './app';
import { split, visibleIds } from './model/doc';
import { autosave } from './store/persistence';
import { renderer } from './scene/setup';
import { blocks, glyphAtlasBytes, sync, tick } from './scene/view';
import './scene/interaction';
import { initHud, renderHud } from './ui/hud';
import { initModal } from './ui/modal';
import { initDrawer } from './ui/drawer';
import { initDictation } from './ui/dictation';
import { initNav } from './ui/nav';
import { initSound } from './ui/sound';
import { initTutorial, tutorialSaved } from './ui/tutorial';
import { initXR, xrFrame } from './scene/xr';

// Títulos das páginas são desenhados em Canvas: espera a fonte Inter (no máx. 1,5 s) para não medir com fallback.
await Promise.race([document.fonts.load('500 26px Inter'), new Promise((r) => setTimeout(r, 1500))]);

initHud();
initModal();
initDrawer();
initDictation();
initNav();
initSound();
// Abre sozinho na 1ª visita (não no estresse nem no autoteste AR, que precisam do documento padrão).
initTutorial(!STRESS && !location.search.includes('xr-autoteste'));
void initXR();

const render = () => {
  sync(store.doc, store.view);
  renderHud(store.doc, store.view);
};
store.subscribe(render);
render();
renderer.setAnimationLoop(() => { xrFrame(); tick(); });

if (STRESS) stress();
else autosave(store, (m) => toast(m, true), () => tutorialSaved() ?? store);

/** ?stress: explode o documento inicial até letras e mede custo de GPU/quadros. Não salva nada. */
async function stress() {
  store.commit((d) => {
    for (const level of ['paragraph', 'sentence', 'word', 'syllable'] as const) {
      for (const id of visibleIds(d)) {
        const n = d.nodes[id];
        if (n.level === level) split(d, id, n.anchored ? posOf(id) : n.pos);
      }
    }
    return { select: [] };
  });
  await new Promise((r) => setTimeout(r, 2000)); // espera fontes/texto assíncrono
  // Quadros forçados à mão (funciona mesmo com a aba oculta, onde rAF para).
  // readPixels obriga a CPU a esperar a GPU terminar: mede o quadro inteiro.
  renderer.setAnimationLoop(null);
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  const frame = () => { tick(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < 120; i++) frame(); // assenta animações e aquece shaders
  const N = 60;
  const t0 = performance.now();
  for (let i = 0; i < N; i++) frame();
  const ms = (performance.now() - t0) / N;
  renderer.setAnimationLoop(tick);

  const report = {
    blocos: blocks.size,
    msPorQuadro: +ms.toFixed(2),
    drawCalls: renderer.info.render.calls,
    texturas: renderer.info.memory.textures,
    geometrias: renderer.info.memory.geometries,
    texturasMB: +(glyphAtlasBytes() / 2 ** 20).toFixed(1), // só blocos; páginas (Canvas) à parte
  };
  console.table(report);
  (window as unknown as { stressReport: typeof report }).stressReport = report;
  toast(`Estresse: ${report.blocos} blocos · ${report.msPorQuadro} ms/quadro · ${report.texturasMB} MB de texturas`);
}
