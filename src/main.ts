import './styles.css';
import { STRESS, posOf, store, toast } from './app';
import { split, visibleIds } from './model/doc';
import { autosave } from './store/persistence';
import { renderer } from './scene/setup';
import { blocks, sync, textureBytes, tick } from './scene/view';
import './scene/interaction';
import { initHud, renderHud } from './ui/hud';
import { initModal } from './ui/modal';
import { initDrawer } from './ui/drawer';

// Texturas medem o texto em Canvas: espera a fonte Inter (no máx. 1,5 s) para não medir com fallback.
await Promise.race([document.fonts.load('500 26px Inter'), new Promise((r) => setTimeout(r, 1500))]);

initHud();
initModal();
initDrawer();

const render = () => {
  sync(store.doc, store.view);
  renderHud(store.doc, store.view);
};
store.subscribe(render);
render();
renderer.setAnimationLoop(tick);

if (STRESS) stress();
else autosave(store, toast);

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
  await new Promise((r) => setTimeout(r, 2000)); // deixa a animação assentar
  let frames = 0;
  const count = () => { frames++; if (performance.now() - t0 < 3000) requestAnimationFrame(count); };
  const t0 = performance.now();
  requestAnimationFrame(count);
  await new Promise((r) => setTimeout(r, 3100));
  const report = {
    blocos: blocks.size,
    fps: Math.round(frames / 3),
    drawCalls: renderer.info.render.calls,
    texturas: renderer.info.memory.textures,
    texturasMB: +(textureBytes() / 2 ** 20).toFixed(1),
  };
  console.table(report);
  (window as unknown as { stressReport: typeof report }).stressReport = report;
  toast(`Estresse: ${report.blocos} blocos · ${report.fps} fps · ${report.texturasMB} MB de texturas`);
}
