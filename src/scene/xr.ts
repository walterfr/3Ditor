// Entrar em AR (WebXR immersive-ar). A cena desktop está em "unidades de página" (página = 6,4 × 8);
// em AR 1 unidade = 1 metro, então a raiz do conteúdo (`content`) é reduzida e posta à frente de quem entrou.
// A interface HTML continua visível por cima da câmera via dom-overlay (celular Android/Chrome).
import * as THREE from 'three';
import { content, renderer, setHelpersVisible } from './setup';
import { blockAt, cancelDrag, dragTo, grab, isPageDrag, leavePageText, release } from './interaction';
import { aimRay, belowPage, drag, hover, pageView, relayout, stripStep } from './view';
import { cancelEdit, commitEdit, isEditing, panelPress, setPanelVisible, setTrash, showNote, startEdit, togglePanelMode } from './xr-panel';
import { actions, setToast3D, store } from '../app';
import { forXR } from '../ui/avisos';
import { skipTutorial, tutorialPress } from '../ui/tutorial';

/** Vibração no controle que agiu (mãos não têm: o chamado vira nada). */
type Ctrl = THREE.XRTargetRaySpace & { userData: { src?: XRInputSource } };
const pulse = (gp: Gamepad | undefined | null, strength: number, ms: number) =>
  (gp?.hapticActuators as { pulse?(v: number, d: number): unknown }[] | undefined)?.[0]?.pulse?.(strength, ms);
const buzz = (c: Ctrl, strength: number, ms: number) => pulse(c.userData.src?.gamepad, strength, ms);

const pressed = new WeakMap<Gamepad, boolean[]>(); // estado anterior dos botões (borda de subida)
const stickAt = new WeakMap<Gamepad, number>(); // alavanca inclinada desde (repete a cada 0,45 s)
const hands: THREE.XRHandSpace[] = [];
let palmUp = false;
let bSince = 0; // quando o B começou a ser segurado (segurar 1 s pula o tutorial)
const palm = new THREE.Vector3();

/** A cada quadro: palma para cima (qualquer mão) alterna painel A ↔ só gestos C. Histerese evita repique. */
export function xrFrame() {
  if (!renderer.xr.isPresenting) return;
  // Pulso no WebXR: −Y sai da palma. Palma para cima = esse eixo apontando para o céu.
  const up = Math.max(-1, ...hands.map((h) => {
    const w = h.joints.wrist;
    return w?.visible ? palm.set(0, -1, 0).applyQuaternion(w.quaternion).y : -1;
  }));
  if (!palmUp && up > 0.7) { palmUp = true; togglePanelMode(); }
  else if (palmUp && up < 0.3) palmUp = false;
  // Botões do controle (xr-standard): 4 = A/X edita o selecionado (sem seleção: bloco novo); 5 = B/Y desfaz.
  // Editando (bloco no palco): A/X confirma, B/Y cancela.
  for (const src of renderer.xr.getSession()?.inputSources ?? []) {
    const gp = src.gamepad;
    if (!gp) continue;
    // Alavanca para os lados (eixo 2 no xr-standard) no Lado a Lado: a fita gira uma página.
    const x = gp.axes[2] ?? 0;
    if (store.view.layout === 'side' && Math.abs(x) > 0.7) {
      const t = performance.now();
      if (t - (stickAt.get(gp) ?? -1e9) > 450) { stickAt.set(gp, t); store.setView({ activePage: stripStep(Math.sign(x)) }); pulse(gp, 0.2, 10); }
    } else if (Math.abs(x) < 0.3) stickAt.delete(gp);
    const before = pressed.get(gp) ?? [];
    const now = gp.buttons.map((b) => b.pressed);
    pressed.set(gp, now);
    if (now[4] && !before[4]) {
      if (isEditing()) commitEdit();
      else { startEdit(store.view.selection.length === 0); if (isEditing()) setTimeout(() => pulse(gp, 0.3, 30), 300); } // vibra ao chegar no palco
    } else if (now[5] && !before[5] && isEditing()) cancelEdit();
    else if (now[5] && !before[5]) { bSince = performance.now(); const could = store.canUndo; actions.undo(); showNote(could ? 'Desfeito' : 'Nada para desfazer'); }
    else if (now[5] && bSince && performance.now() - bSince > 1000) { bSince = 0; skipTutorial(); }
  }
}

const AR_SCALE = 0.08; // página ≈ 51 × 64 cm
const AR_OFFSET = new THREE.Vector3(0, -0.15, -1.3); // ~1,3 m à frente, um pouco abaixo dos olhos

/** ?xr-emulador: sem AR nativo, instala um Quest 3 emulado (IWER) — para testar AR sem aparelho. */
async function installEmulator() {
  if (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) return;
  const { XRDevice, metaQuest3 } = await import('iwer'); // só baixado com a flag
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true }); // o Chrome desktop já tem navigator.xr (sem AR)
  (window as unknown as { xrDevice: typeof device }).xrDevice = device; // controle pelo console/testes
  if (new URLSearchParams(location.search).has('xr-autoteste')) {
    const { runXRSelfTest } = await import('./xr-selftest');
    setTimeout(() => runXRSelfTest(device.remote), 1500); // depois do initXR e do 1º render
  }
}

export async function initXR() {
  if (new URLSearchParams(location.search).has('xr-emulador')) await installEmulator();
  const btn = document.getElementById('btn-enter-ar') as HTMLButtonElement;
  const ok = (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false;
  btn.disabled = !ok;
  if (!ok) btn.title = 'AR indisponível aqui: precisa de WebXR (ex.: Chrome no Android com ARCore, ou Quest) e HTTPS.';

  btn.addEventListener('click', async () => {
    const current = renderer.xr.getSession();
    if (current) return current.end();
    const session = await navigator.xr!.requestSession('immersive-ar', {
      optionalFeatures: ['dom-overlay', 'hand-tracking'],
      domOverlay: { root: document.body },
    });
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
    content.scale.setScalar(AR_SCALE);
    content.position.copy(AR_OFFSET);
    setHelpersVisible(false);
    setPanelVisible(true);
    document.body.classList.add('xr');
    relayout(); // Lado a Lado vira cilindro em volta de quem vê
    // Todo aviso vira nota 3D (Ctrl+Z → B); erro também vibra os controles.
    setToast3D((msg, err) => {
      showNote(forXR(msg), err);
      if (err) for (const c of controllers) buzz(c, 0.6, 60);
    });
    btn.textContent = 'Sair do AR';
    session.addEventListener('end', () => {
      content.scale.setScalar(1);
      content.position.set(0, 0, 0);
      setHelpersVisible(true);
      setPanelVisible(false);
      document.body.classList.remove('xr');
      relayout();
      setToast3D(null);
      btn.textContent = 'Entrar em AR';
    });
  });

  // Controle/mão/toque usam a mesma camada de entrada do mouse: apertar (pinça/gatilho) = agarrar ou
  // limpar a seleção no vazio, mover = arrastar, soltar = commit; pinça dupla = quebrar (em grab).
  // Gestos: soltar na lixeira (abaixo da página) = excluir, com aviso 3D e B/Y para desfazer; as duas
  // mãos pinçando e se aproximando = reagrupar. Segurar parado não faz nada (editar é A/X ou o painel).
  // O painel A vem antes: toque nele não mexe em blocos. Vibração marca cada passo.
  const raycaster = new THREE.Raycaster();
  const controllers = [0, 1].map((i) => renderer.xr.getController(i) as Ctrl);
  const gap = () => controllers[0].position.distanceTo(controllers[1].position);
  let held: THREE.XRTargetRaySpace | null = null;
  let pairGap = 0; // > 0: duas mãos pinçando; distância inicial entre elas
  let hot = false; // bloco sobre a lixeira
  let snapKey = ''; // encaixe sugerido/colisão atual (vibra quando muda)
  let hoverBy: Ctrl | null = null;
  const activeTrash = () => setTrash(pageView(store.doc.pages[store.view.activePage]?.id ?? '') ?? null);
  for (const controller of controllers) {
    controller.addEventListener('connected', (e) => (controller.userData.src = e.data));
    controller.addEventListener('disconnected', () => (controller.userData.src = undefined));
    const ray = () => {
      controller.updateMatrixWorld();
      return raycaster.setFromXRController(controller).ray;
    };
    controller.addEventListener('selectstart', () => {
      if (held && held !== controller) {
        if (isPageDrag()) return leavePageText(); // outra mão segura o texto: a folha sai sem ele
        cancelDrag();
        pairGap = gap();
        return;
      }
      if (held) return;
      if (panelPress(ray()) || tutorialPress(ray())) return void buzz(controller, 0.2, 10);
      held = controller;
      grab(ray());
      if (isPageDrag()) buzz(controller, 0.4, 30);
      else if (drag.id) { buzz(controller, 0.25, 15); activeTrash(); }
    });
    controller.addEventListener('move', () => {
      if (!held) { // raio parado sobre um bloco = fio fraco (cada controle só apaga o que ele mesmo acendeu)
        aimRay.ray = ray().clone(); // e sobre uma página da prateleira = espiar
        const id = blockAt(ray());
        if (id) { hover.id = id; hoverBy = controller; } else if (hoverBy === controller) hover.id = null;
      }
      if (held !== controller) return;
      const had = drag.id;
      dragTo(ray());
      if (had && !drag.id) { buzz(controller, 0.7, 40); setTrash(null); return; } // colisão reagrupou na hora
      if (!drag.id) return;
      const pv = belowPage();
      if (!!pv !== hot) { hot = !!pv; if (hot) { buzz(controller, 0.5, 25); setTimeout(() => buzz(controller, 0.5, 25), 60); } }
      if (pv) setTrash(pv, true);
      else activeTrash();
      const key = drag.snap ? `${drag.snap.id}|${drag.snap.hit}` : '';
      if (key !== snapKey) { if (drag.snap) buzz(controller, drag.snap.hit ? 0.7 : 0.4, drag.snap.hit ? 40 : 20); snapKey = key; }
    });
    controller.addEventListener('selectend', () => {
      if (pairGap) {
        const closer = gap() < pairGap * 0.6;
        pairGap = 0;
        held = null;
        if (closer) actions.regroup();
      } else if (held === controller) {
        held = null;
        const page = isPageDrag();
        const below = !!belowPage();
        const del = below && drag.moved && !drag.snap?.hit;
        const n = drag.ids.size;
        release(below);
        if (del) { buzz(controller, 1, 80); showNote(`Excluído: ${n} bloco${n > 1 ? 's' : ''} · B = Desfazer`); }
        else if (page) buzz(controller, 0.3, 20);
      }
      hot = false;
      snapKey = '';
      setTrash(null);
    });
  }
  for (const i of [0, 1]) hands.push(renderer.xr.getHand(i)); // juntas das mãos (palma para cima)
  // Toques em botões/painéis do overlay não viram "select" na cena.
  document.body.addEventListener('beforexrselect', (e) => {
    if (e.target !== document.body && (e.target as HTMLElement).id !== 'canvas-container') e.preventDefault();
  });
}
