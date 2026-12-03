// Autoteste de AR com o Quest 3 emulado (IWER): ?xr-emulador&xr-autoteste.
// Entra em AR, aponta o controle para um bloco e "toca", aponta para o vazio e "toca", arrasta,
// usa o painel A (Quebrar, Desfazer) e sai do AR.
// Resultado no console, num aviso e em window.xrTestReport.
// ponytail: roda dentro da própria página; para CI, levar a mesma sequência para Playwright.
import { content, renderer } from './setup';
import { blocks } from './view';
import { actions, posOf, store, toast } from '../app';
import { visibleIds } from '../model/doc';
import { panelButtonPos, panelVisible } from './xr-panel';

type Remote = { dispatch(method: string, params?: Record<string, unknown>): Promise<unknown> };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Comandos do IWER só andam a cada quadro XR; aba em segundo plano roda devagar. */
const step = (p: Promise<unknown>) => Promise.race([p, wait(20000).then(() => { throw new Error('tempo esgotado'); })]);

export async function runXRSelfTest(remote: Remote) {
  const checks: { nome: string; ok: boolean; detalhe?: string }[] = [];
  const check = (nome: string, ok: boolean, detalhe?: string) => checks.push({ nome, ok, detalhe });
  try {
    const btn = document.getElementById('btn-enter-ar') as HTMLButtonElement;
    check('botão ativo', !btn.disabled);
    btn.click();
    for (let i = 0; i < 50 && !renderer.xr.isPresenting; i++) await wait(100);
    check('sessão AR aberta', renderer.xr.isPresenting);
    check('cena em escala de metros', content.scale.x === 0.08 && document.body.classList.contains('xr'));

    const [id, b] = [...blocks].find(([k]) => store.doc.nodes[k].anchored) ?? [];
    if (!id || !b) throw new Error('nenhum bloco ancorado');
    const p = b.obj.getWorldPosition(b.obj.position.clone());
    actions.select([]);
    await step(remote.dispatch('look_at', { device: 'controller-right', target: { x: p.x, y: p.y, z: p.z } }));
    await step(remote.dispatch('select', { device: 'controller-right' }));
    await wait(300);
    check('tocar num bloco seleciona', store.view.selection[0] === id, store.view.selection.join());

    await step(remote.dispatch('look_at', { device: 'controller-right', target: { x: p.x + 5, y: p.y + 5, z: p.z } }));
    await step(remote.dispatch('select', { device: 'controller-right' }));
    await wait(300);
    check('tocar no vazio limpa a seleção', store.view.selection.length === 0);

    // Arrastar: aperta no bloco, move o controle 40 cm para a direita (fora da página), solta.
    const x0 = posOf(id).x;
    await step(remote.dispatch('look_at', { device: 'controller-right', target: { x: p.x, y: p.y, z: p.z } }));
    await step(remote.dispatch('set_select_value', { device: 'controller-right', value: 1 }));
    await wait(300);
    await step(remote.dispatch('look_at', { device: 'controller-right', target: { x: p.x + 0.4, y: p.y, z: p.z } }));
    await wait(300);
    await step(remote.dispatch('set_select_value', { device: 'controller-right', value: 0 }));
    await wait(300);
    const dx = posOf(id).x - x0;
    check('arrastar com o controle move o bloco', dx > 2, `Δx local ${dx.toFixed(2)}`);
    actions.undo();

    // Painel A: aponta para "Quebrar" com um parágrafo selecionado, depois "Desfazer".
    check('painel visível em AR', panelVisible());
    const para = [...blocks.keys()].find((k) => store.doc.nodes[k].level === 'paragraph');
    if (!para) throw new Error('nenhum parágrafo');
    actions.select([para]);
    const press = async (name: string) => {
      const q = panelButtonPos(name);
      await step(remote.dispatch('look_at', { device: 'controller-right', target: { x: q.x, y: q.y, z: q.z } }));
      await step(remote.dispatch('select', { device: 'controller-right' }));
      await wait(300);
    };
    await press('Quebrar');
    check('painel: Quebrar divide o parágrafo', !visibleIds(store.doc).includes(para) && store.view.selection[0] !== para, store.view.selection.join());
    await press('Desfazer');
    check('painel: Desfazer restaura', visibleIds(store.doc).includes(para));

    await renderer.xr.getSession()!.end();
    await wait(300);
    check('sair do AR restaura a cena', !renderer.xr.isPresenting && content.scale.x === 1 && btn.textContent === 'Entrar em AR');
    check('painel some fora do AR', !panelVisible());
  } catch (e) {
    check('execução', false, (e as Error).message);
  }
  const ok = checks.every((c) => c.ok);
  console.table(checks);
  (window as unknown as { xrTestReport: unknown }).xrTestReport = { ok, checks };
  toast(ok ? `Autoteste AR: ${checks.length}/${checks.length} ok` : `Autoteste AR falhou: ${checks.filter((c) => !c.ok).map((c) => c.nome).join(', ')}`);
}
