// Entrar em AR (WebXR immersive-ar). A cena desktop está em "unidades de página" (página = 6,4 × 8);
// em AR 1 unidade = 1 metro, então a raiz do conteúdo (`content`) é reduzida e posta à frente de quem entrou.
// A interface HTML continua visível por cima da câmera via dom-overlay (celular Android/Chrome).
import * as THREE from 'three';
import { content, renderer, setHelpersVisible } from './setup';
import { cancelDrag, dragTo, grab, isPageDrag, leavePageText, release } from './interaction';
import { belowPage, drag } from './view';
import { panelPress, setPanelVisible, startEdit, togglePanelMode } from './xr-panel';
import { actions } from '../app';

const HOLD_MS = 1000; // segurar parado = editar
const hands: THREE.XRHandSpace[] = [];
let palmUp = false;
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
    btn.textContent = 'Sair do AR';
    session.addEventListener('end', () => {
      content.scale.setScalar(1);
      content.position.set(0, 0, 0);
      setHelpersVisible(true);
      setPanelVisible(false);
      document.body.classList.remove('xr');
      btn.textContent = 'Entrar em AR';
    });
  });

  // Controle/mão/toque usam a mesma camada de entrada do mouse: apertar (pinça/gatilho) = agarrar ou
  // limpar a seleção no vazio, mover = arrastar, soltar = commit; pinça dupla = quebrar (em grab).
  // Gestos (handoff §10): segurar parado ~1 s = editar; soltar abaixo da página = excluir;
  // as duas mãos pinçando e se aproximando = reagrupar. O painel A vem antes: toque nele não mexe em blocos.
  const raycaster = new THREE.Raycaster();
  const controllers = [0, 1].map((i) => renderer.xr.getController(i));
  const gap = () => controllers[0].position.distanceTo(controllers[1].position);
  let held: THREE.XRTargetRaySpace | null = null;
  let pairGap = 0; // > 0: duas mãos pinçando; distância inicial entre elas
  let pinches = 0;
  for (const controller of controllers) {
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
      if (held || panelPress(ray())) return;
      held = controller;
      grab(ray());
      const id = drag.id;
      const mine = ++pinches;
      if (id) setTimeout(() => {
        if (mine !== pinches || held !== controller || drag.id !== id || drag.moved || pairGap) return;
        cancelDrag();
        held = null;
        startEdit();
      }, HOLD_MS);
    });
    controller.addEventListener('move', () => { if (held === controller) dragTo(ray()); });
    controller.addEventListener('selectend', () => {
      if (pairGap) {
        const closer = gap() < pairGap * 0.6;
        pairGap = 0;
        held = null;
        if (closer) actions.regroup();
      } else if (held === controller) {
        held = null;
        release(belowPage());
      }
    });
  }
  for (const i of [0, 1]) hands.push(renderer.xr.getHand(i)); // juntas das mãos (palma para cima)
  // Toques em botões/painéis do overlay não viram "select" na cena.
  document.body.addEventListener('beforexrselect', (e) => {
    if (e.target !== document.body && (e.target as HTMLElement).id !== 'canvas-container') e.preventDefault();
  });
}
