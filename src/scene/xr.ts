// Entrar em AR (WebXR immersive-ar). A cena desktop está em "unidades de página" (página = 6,4 × 8);
// em AR 1 unidade = 1 metro, então o conteúdo é reduzido e posto à frente de quem entrou.
// A interface HTML continua visível por cima da câmera via dom-overlay (celular Android/Chrome).
import * as THREE from 'three';
import { renderer, scene, setHelpersVisible } from './setup';
import { hitTargets } from './view';
import { actions } from '../app';

const AR_SCALE = 0.08; // página ≈ 51 × 64 cm
const AR_OFFSET = new THREE.Vector3(0, -0.15, -1.3); // ~1,3 m à frente, um pouco abaixo dos olhos

export async function initXR() {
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
    scene.scale.setScalar(AR_SCALE);
    scene.position.copy(AR_OFFSET);
    setHelpersVisible(false);
    document.body.classList.add('xr');
    btn.textContent = 'Sair do AR';
    session.addEventListener('end', () => {
      scene.scale.setScalar(1);
      scene.position.set(0, 0, 0);
      setHelpersVisible(true);
      document.body.classList.remove('xr');
      btn.textContent = 'Entrar em AR';
    });
  });

  // Toque na cena (fora da interface) = raio a partir da tela: seleciona o bloco atingido, ou limpa.
  const controller = renderer.xr.getController(0);
  const raycaster = new THREE.Raycaster();
  controller.addEventListener('select', () => {
    controller.updateMatrixWorld();
    raycaster.setFromXRController(controller);
    const hit = raycaster.intersectObjects(hitTargets(), false)[0];
    actions.select(hit ? [hit.object.userData.id] : []);
  });
  // Toques em botões/painéis do overlay não viram "select" na cena.
  document.body.addEventListener('beforexrselect', (e) => {
    if (e.target !== document.body && (e.target as HTMLElement).id !== 'canvas-container') e.preventDefault();
  });
}
