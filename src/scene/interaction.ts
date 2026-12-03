// Mouse/toque e teclado. Arraste mexe só no mesh; ao soltar vira um commit (uma entrada de Undo).
import * as THREE from 'three';
import { camera, content, controls, renderer } from './setup';
import { blocks, clearSnap, drag, hitTargets, updateDrop } from './view';
import { actions, store } from '../app';
import { syncSliders } from '../ui/hud';
import { editInline } from '../ui/modal';

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const grabOffset = new THREE.Vector3();
let startY = 0;
let startZ = 0;
/** Posição inicial de cada bloco arrastado; os outros seguem o deslocamento do agarrado. */
const starts = new Map<string, THREE.Vector3>();
let last = { id: '', t: 0 };

function aim(e: { clientX: number; clientY: number }) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray;
}

// Entrada única: mouse/toque e controle/mão XR viram o mesmo "agarrar → mover raio → soltar".
// Posições do arraste são locais ao grupo `content` (que em AR tem escala/posição próprias).

/** Agarra o bloco atingido pelo raio (ou limpa a seleção). Dois toques rápidos = Quebrar. */
export function grab(ray: THREE.Ray, additive = false) {
  raycaster.ray.copy(ray);
  const hit = raycaster.intersectObjects(hitTargets(), false)[0];
  const sel = store.view.selection;
  if (!hit) {
    if (!additive) actions.select([]);
    return;
  }
  const id: string = hit.object.userData.id;

  const now = performance.now();
  if (last.id === id && now - last.t < 320 && !additive) {
    actions.select([id]);
    actions.split();
    last = { id: '', t: 0 };
    return;
  }
  last = { id, t: now };

  if (additive) actions.select(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]);
  else if (!sel.includes(id)) actions.select([id]);

  const mesh = blocks.get(id)!.obj;
  drag.id = id;
  // Bloco agarrado faz parte da seleção → arrasta a seleção inteira; senão, só ele.
  drag.ids = new Set(store.view.selection.includes(id) ? store.view.selection : [id]);
  starts.clear();
  for (const s of drag.ids) {
    const b = blocks.get(s);
    if (b) { b.animating = false; starts.set(s, b.obj.position.clone()); }
  }
  drag.moved = false;
  drag.drop = null;
  controls.enabled = false;
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  plane.setFromNormalAndCoplanarPoint(eye.getWorldDirection(new THREE.Vector3()).negate(), mesh.getWorldPosition(new THREE.Vector3()));
  const p = new THREE.Vector3();
  raycaster.ray.intersectPlane(plane, p);
  grabOffset.copy(mesh.position).sub(content.worldToLocal(p));
  startZ = mesh.position.z;
}

/** Leva o bloco agarrado para onde o raio cruza o plano de arraste. */
export function dragTo(ray: THREE.Ray) {
  const b = drag.id && blocks.get(drag.id);
  const p = new THREE.Vector3();
  if (!b || !ray.intersectPlane(plane, p)) return;
  content.worldToLocal(p).add(grabOffset);
  // Tremor de mão/controle não conta como arraste (senão um toque desancora o bloco).
  if (!drag.moved && Math.hypot(p.x - b.obj.position.x, p.y - b.obj.position.y) < 0.05) return;
  b.obj.position.x = p.x;
  b.obj.position.y = p.y;
  startZ = b.obj.position.z;
  drag.moved = true;
  follow(b.obj.position);
  syncSliders();
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  grab(aim(e), e.shiftKey);
  startY = e.clientY;
});

addEventListener('pointermove', (e) => {
  const b = drag.id && blocks.get(drag.id);
  if (!b) return;
  if (!e.shiftKey) {
    dragTo(aim(e));
    startY = e.clientY;
    return;
  }
  b.obj.position.z = THREE.MathUtils.clamp(startZ + (startY - e.clientY) * 0.025, -14, 10);
  drag.moved = true;
  follow(b.obj.position);
  syncSliders();
});

/** Aplica aos demais blocos arrastados o mesmo deslocamento do bloco agarrado. */
function follow(lead: THREE.Vector3) {
  const delta = lead.clone().sub(starts.get(drag.id!)!);
  for (const [s, start] of starts) if (s !== drag.id) blocks.get(s)?.obj.position.copy(start).add(delta);
  updateDrop();
  if (drag.snap?.impact) release(); // bateu forte numa irmã: reagrupa já, sem esperar soltar
}

addEventListener('pointerup', () => release());

/** Desiste do arraste em curso: blocos voltam para onde estavam, sem commit. */
export function cancelDrag() {
  for (const [s, start] of starts) blocks.get(s)?.obj.position.copy(start);
  Object.assign(drag, { id: null, ids: new Set(), moved: false, drop: null });
  clearSnap();
  controls.enabled = true;
}

/** Solta: um commit para todos os blocos arrastados (`discard` = excluí-los, também desfazível). */
export function release(discard = false) {
  if (!drag.id) return;
  const ids = [...drag.ids].filter((s) => blocks.has(s));
  const { moved, drop, snap } = drag;
  Object.assign(drag, { id: null, ids: new Set(), moved: false, drop: null });
  clearSnap();
  controls.enabled = true;
  // Um commit para todos (uma entrada de Undo). Só um clique não desancora.
  if (!moved) return;
  if (snap?.hit) actions.snap(ids, snap.id, snap.side); // colidiu com irmã: vence até o gesto de excluir
  else if (discard) { actions.select(ids); actions.remove(); }
  else if (drop) actions.place(ids, drop);
  else actions.moveTo(ids, (s) => ({ ...blocks.get(s)!.obj.position }));
}

addEventListener('wheel', (e) => {
  const b = drag.id && blocks.get(drag.id);
  if (!b) return;
  e.preventDefault();
  b.obj.position.z = THREE.MathUtils.clamp(b.obj.position.z - e.deltaY * 0.004, -14, 10);
  startZ = b.obj.position.z;
  drag.moved = true;
  follow(b.obj.position);
  syncSliders();
}, { passive: false });

addEventListener('keydown', (e) => {
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  const mod = e.ctrlKey || e.metaKey;
  const hasSel = store.view.selection.length > 0;

  if (mod && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? actions.redo() : actions.undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); actions.redo(); }
  else if (mod) return;
  else if (e.code === 'Space' && store.view.selection.length === 1) { e.preventDefault(); actions.split(); }
  else if ((e.key === 'Enter' || e.key === 'F2') && store.view.selection.length === 1) { e.preventDefault(); editInline(); }
  else if ((e.code === 'KeyW' || e.code === 'KeyQ') && hasSel) actions.nudgeZ(-0.35);
  else if ((e.code === 'KeyS' || e.code === 'KeyE') && hasSel) actions.nudgeZ(0.35);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSel) actions.remove();
});
