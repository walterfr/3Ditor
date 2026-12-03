// Entrar em AR (WebXR immersive-ar). A cena desktop está em "unidades de página" (página = 6,4 × 8);
// em AR 1 unidade = 1 metro, então a raiz do conteúdo (`content`) é reduzida e posta à frente de quem entrou.
// A interface HTML continua visível por cima da câmera via dom-overlay (celular Android/Chrome).
import * as THREE from 'three';
import { content, renderer, setHelpersVisible } from './setup';
import { dragTo, grab, release } from './interaction';
import { panelPress, setPanelVisible } from './xr-panel';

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
      optionalFeatures: ['dom-overlay'],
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

  // Controle/mão/toque usam a mesma camada de entrada do mouse: apertar = agarrar (ou limpar a
  // seleção no vazio), mover = arrastar, soltar = commit. Uma fonte de cada vez.
  // O painel A vem antes: toque nele nunca seleciona, arrasta ou limpa a seleção.
  const raycaster = new THREE.Raycaster();
  let held: THREE.XRTargetRaySpace | null = null;
  for (const i of [0, 1]) {
    const controller = renderer.xr.getController(i);
    const ray = () => {
      controller.updateMatrixWorld();
      return raycaster.setFromXRController(controller).ray;
    };
    controller.addEventListener('selectstart', () => { if (!held && !panelPress(ray())) { held = controller; grab(ray()); } });
    controller.addEventListener('move', () => { if (held === controller) dragTo(ray()); });
    controller.addEventListener('selectend', () => { if (held === controller) { held = null; release(); } });
  }
  // Toques em botões/painéis do overlay não viram "select" na cena.
  document.body.addEventListener('beforexrselect', (e) => {
    if (e.target !== document.body && (e.target as HTMLElement).id !== 'canvas-container') e.preventDefault();
  });
}
