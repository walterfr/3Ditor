// Autoteste de AR com o Quest 3 emulado (IWER): ?xr-emulador&xr-autoteste.
// Entra em AR, aponta o controle para um bloco e "toca", aponta para o vazio e "toca", arrasta,
// usa o painel A (Quebrar, Desfazer, Microscópio, Recolher) e sai do AR.
// Resultado no console, num aviso e em window.xrTestReport.
// ponytail: roda dentro da própria página; para CI, levar a mesma sequência para Playwright.
import { content, renderer } from './setup';
import { blocks, pageView, stage } from './view';
import { actions, posOf, store, toast } from '../app';
import { visibleIds } from '../model/doc';
import { isEditing, isGestureMode, noteShown, panelButtonPos, panelVisible } from './xr-panel';
import { tutorialButtonPos, tutorialStep } from '../ui/tutorial';
import * as THREE from 'three';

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

    // Lado a Lado no AR: cilindro — todas as páginas à mesma distância dos olhos (~1,3 m), viradas para eles.
    const layout0 = store.view.layout;
    store.setView({ layout: 'side' });
    const eye = content.localToWorld(new THREE.Vector3(0, 0, 16.25));
    const ds = store.doc.pages.map((pg) => content.localToWorld(pageView(pg.id)!.target.clone()).distanceTo(eye));
    check('Lado a Lado no AR: páginas à mesma distância (cilindro)', ds.length > 2 && Math.max(...ds) - Math.min(...ds) < 0.005 && Math.abs(ds[0] - 1.3) < 0.01, ds.map((d) => d.toFixed(3)).join(' '));
    // Fita: alavanca para a direita gira uma página (a ativa vai para a seguinte).
    const a0 = store.view.activePage;
    await step(remote.dispatch('set_gamepad_state', { device: 'controller-right', axes: [{ index: 0, value: 1 }] }));
    await wait(250);
    await step(remote.dispatch('set_gamepad_state', { device: 'controller-right', axes: [{ index: 0, value: 0 }] }));
    await wait(100);
    check('Lado a Lado no AR: alavanca gira a fita uma página', store.view.activePage === a0 + 1, `pág ${a0 + 1} → ${store.view.activePage + 1}`);
    store.setView({ activePage: a0 });
    store.setView({ layout: layout0 });
    for (let i = 0; i < 50 && store.doc.pages.some((pg) => pageView(pg.id)!.mesh.position.distanceTo(pageView(pg.id)!.target) > 0.05); i++) await wait(100);
    await wait(500); // blocos acompanham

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
    toast('Projeto aberto. Ctrl+Z desfaz.');
    check('aviso (toast) vira nota 3D no XR, Ctrl+Z → B', noteShown() === 'Projeto aberto. B desfaz.', noteShown());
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

    // Microscópio: fora dele Quebrar para no período; dentro desce a palavras; sair recolhe as peças no período.
    actions.select([para]);
    await press('Quebrar');
    const sent = store.view.selection[0];
    await press('Quebrar');
    check('painel: fora do Microscópio, Quebrar para no período', !!sent && !store.doc.nodes[sent].children);
    await press('Microscópio');
    check('painel: Microscópio isola o período', store.view.microscope === sent);
    await press('Quebrar');
    check('painel: no Microscópio, Quebrar desce a palavras', (store.doc.nodes[sent].children?.length ?? 0) > 1);
    await press('Microscópio'); // agora "Sair do Microscópio"
    check('painel: sair do Microscópio recolhe as peças', !store.view.microscope && !!store.doc.nodes[sent].collapsed && store.view.selection[0] === sent);
    await press('Recolher'); // recolhido selecionado: o botão vira "Expandir"
    check('painel: Expandir traz as peças de volta', !store.doc.nodes[sent].collapsed && visibleIds(store.doc).includes(store.doc.nodes[sent].children![0]));
    for (let i = 0; i < 4; i++) actions.undo(); // expandir, recolher, quebrar período, quebrar parágrafo
    check('Desfazer volta ao parágrafo inteiro', visibleIds(store.doc).includes(para));

    // Novo: abre o campo (teclado do sistema/físico); Enter cria o bloco com o texto digitado.
    await press('Novo');
    const field = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Editar bloco"]')!;
    const n0 = Object.keys(store.doc.nodes).length;
    field.value = 'Bloco do teclado.';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const novo = store.view.selection[0];
    check('painel: Novo cria bloco pelo teclado', Object.keys(store.doc.nodes).length === n0 + 1 && store.doc.nodes[novo]?.text.trim() === 'Bloco do teclado.');
    actions.undo();

    // Gestos (modo C). Posição do bloco recalculada: o fluxo da página pode tê-lo movido.
    const R = 'controller-right';
    const aimAt = async (dev: string, q: { x: number; y: number; z: number }) => step(remote.dispatch('look_at', { device: dev, target: { x: q.x, y: q.y, z: q.z } }));
    const pinch = (dev: string, v: number) => step(remote.dispatch('set_select_value', { device: dev, value: v }));
    const at = (k: string) => blocks.get(k)!.obj.getWorldPosition(new THREE.Vector3());

    await aimAt(R, at(id));
    await pinch(R, 1);
    await wait(1400);
    check('gesto: segurar parado não edita mais', !isEditing());
    await pinch(R, 0);
    await wait(200);
    const pad = (index: number, value: number) => step(remote.dispatch('set_gamepad_state', { device: R, buttons: [{ index, value }] }));
    await pad(3, 1); // A
    await wait(200);
    await pad(3, 0);
    check('botão A edita o selecionado', isEditing());
    document.querySelector('textarea[aria-label="Editar bloco"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await wait(500);

    // Palco: A leva o bloco a ~0,6 m dos olhos; B cancela e ele volta ao lugar; A de novo confirma o texto.
    const home = at(id);
    const head = new THREE.Vector3().setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
    await pad(3, 1);
    await wait(500);
    await pad(3, 0);
    const near = at(id).distanceTo(head);
    check('palco: A traz o bloco para perto dos olhos', isEditing() && stage.id === id && Math.abs(near - 0.6) < 0.08, `${near.toFixed(2)} m`);
    const text0 = store.doc.nodes[id].text;
    const sf = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Editar bloco"]')!;
    sf.value = 'Texto que será cancelado.';
    sf.dispatchEvent(new Event('input'));
    await pad(4, 1);
    await wait(500);
    await pad(4, 0);
    await wait(200);
    check('palco: B cancela e o bloco volta ao lugar', !isEditing() && !stage.id && at(id).distanceTo(home) < 0.002 && store.doc.nodes[id].text === text0, `${at(id).distanceTo(home).toFixed(4)} m`);
    await pad(3, 1);
    await wait(400);
    await pad(3, 0);
    sf.value = 'Texto novo no palco.';
    sf.dispatchEvent(new Event('input'));
    await pad(3, 1);
    await wait(600);
    await pad(3, 0);
    check('palco: A confirma o texto e o bloco volta para a página', !isEditing() && store.doc.nodes[id].text === 'Texto novo no palco.' && !stage.id && store.doc.nodes[id].anchored);
    actions.undo();
    check('palco: um Desfazer volta o texto', store.doc.nodes[id].text === text0);
    for (let i = 0; i < 50 && [...blocks.values()].some((b) => b.obj.position.distanceTo(b.target) > 0.01); i++) await wait(100); // fluxo assenta

    const q = at(id);
    await aimAt(R, q);
    await pinch(R, 1);
    await wait(300);
    await aimAt(R, { x: q.x, y: q.y - 0.6, z: q.z }); // ~7,5 unidades abaixo: sai pela base da página
    await wait(300);
    await pinch(R, 0);
    await wait(300);
    check('gesto: soltar abaixo da página exclui', !visibleIds(store.doc).includes(id));
    check('aviso 3D de exclusão', noteShown().startsWith('Excluído'), noteShown());
    await pad(4, 1); // B
    await wait(200);
    await pad(4, 0);
    await wait(200);
    check('botão B desfaz a exclusão', visibleIds(store.doc).includes(id));

    // Reagrupar: quebra o parágrafo, agarra um filho com a direita, pinça com a esquerda e aproxima as mãos.
    actions.select([para]);
    actions.split();
    const child = store.view.selection[0];
    await wait(500);
    const r0 = ((await step(remote.dispatch('get_transform', { device: R }))) as { position: { x: number; y: number; z: number } }).position;
    const L = 'controller-left';
    await step(remote.dispatch('set_transform', { device: L, position: { x: r0.x - 0.5, y: r0.y, z: r0.z } }));
    await aimAt(R, at(child));
    await pinch(R, 1);
    await pinch(L, 1);
    await wait(200);
    await step(remote.dispatch('set_transform', { device: L, position: { x: r0.x - 0.1, y: r0.y, z: r0.z } }));
    await wait(300);
    await pinch(L, 0);
    await pinch(R, 0);
    await wait(300);
    check('gesto: duas mãos se aproximando reagrupam', visibleIds(store.doc).includes(para), `filho ${child?.slice(0, 8)}`);
    actions.undo();
    actions.undo();

    // Reencaixe: leva a 2ª peça de uma vez até a 1ª (impacto) → a família se reagrupa ainda segurando.
    actions.select([para]);
    actions.split();
    for (let i = 0; i < 50 && [...blocks.values()].some((b) => b.obj.position.distanceTo(b.target) > 0.3); i++) await wait(100); // peças se afastam do pai
    const [k1, k2] = store.doc.nodes[para].children!;
    await aimAt(R, at(k2));
    await pinch(R, 1);
    await wait(200);
    await aimAt(R, at(k1)); // salto de um quadro = chega rápido = impacto
    await wait(300);
    check('impacto forte em peça irmã reagrupa sem soltar', visibleIds(store.doc).includes(para));
    await pinch(R, 0);
    await wait(300);
    actions.undo();
    actions.undo();

    // Página pela faixa do título: devagar para a direita → fica onde caiu, levando o texto.
    const front = store.doc.pages[store.view.activePage];
    const handle = pageView(front.id)!.mesh.localToWorld(new THREE.Vector3(1.5, 3.75, 0));
    await aimAt(R, handle);
    await pinch(R, 1);
    for (let i = 1; i <= 6; i++) { await aimAt(R, { x: handle.x + i * 0.06, y: handle.y, z: handle.z }); await wait(150); } // 36 cm: sai do centro
    await pinch(R, 0);
    await wait(300);
    const moved = store.doc.pages.find((p) => p.id === front.id)!;
    check('página arrastada pelo título sai do layout levando o texto', !!moved.pose && moved.children.every((c) => store.doc.nodes[c].anchored));
    // Trazida de volta ao centro: volta para a pilha como a da frente. Espera a página parar de animar.
    const pv = pageView(front.id)!;
    for (let i = 0; i < 50 && pv.mesh.position.distanceTo(pv.target) > 0.05; i++) await wait(100);
    const back = pv.mesh.localToWorld(new THREE.Vector3(1.5, 3.75, 0));
    await aimAt(R, back);
    await pinch(R, 1);
    for (let i = 1; i <= 4; i++) { await aimAt(R, back.clone().lerp(handle, i / 4)); await wait(150); }
    await pinch(R, 0);
    await wait(300);
    const docked = store.doc.pages.find((p) => p.id === front.id)!; // o store troca o documento a cada commit
    check('página trazida ao centro volta à pilha como a da frente', !docked.pose && store.doc.pages[store.view.activePage].id === front.id);
    actions.undo();
    actions.undo();

    // Mãos: pinça seleciona; palma para cima alterna painel A ↔ só gestos C.
    await step(remote.dispatch('set_input_mode', { mode: 'hand' }));
    await wait(300);
    actions.select([]);
    await aimAt('hand-right', at(id));
    await step(remote.dispatch('select', { device: 'hand-right' }));
    await wait(300);
    check('mão: pinça seleciona', store.view.selection[0] === id, store.view.selection.join());
    const palmTo = async (y: number) => {
      await step(remote.dispatch('set_transform', { device: 'hand-left', anchor: 'wrist', orientation: { fingers: { x: 0, y: 0, z: -1 }, palm: { x: 0, y, z: 0 } } }));
      await wait(300);
    };
    await palmTo(-1);
    await palmTo(1);
    check('palma para cima: modo só gestos (painel some)', isGestureMode() && !panelVisible());
    await palmTo(-1);
    await palmTo(1);
    check('palma para cima de novo: volta o painel', !isGestureMode() && panelVisible());
    await step(remote.dispatch('set_input_mode', { mode: 'controller' }));

    // Tutorial: "? Tutorial" no painel abre o cartão 3D num exemplo; Próximo avança; segurar B 1 s pula
    // e devolve o documento exatamente como estava.
    const mine = JSON.stringify(store.doc);
    await press('? Tutorial');
    check('tutorial: painel abre o exemplo', tutorialStep() === 0 && JSON.stringify(store.doc) !== mine);
    const nx = tutorialButtonPos('Próximo');
    await aimAt(R, nx);
    await step(remote.dispatch('select', { device: R }));
    await wait(300);
    check('tutorial: Próximo no cartão 3D avança', tutorialStep() === 1, String(tutorialStep()));
    await pad(4, 1);
    await wait(1300);
    await pad(4, 0);
    await wait(200);
    check('tutorial: segurar B 1 s pula e devolve o documento', tutorialStep() === -1 && JSON.stringify(store.doc) === mine);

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
