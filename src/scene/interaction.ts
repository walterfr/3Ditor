// Mouse/toque e teclado. Arraste mexe só no mesh; ao soltar vira um commit (uma entrada de Undo).
import * as THREE from 'three';
import { camera, controls, renderer } from './setup';
import { blocks, drag, meshes } from './view';
import { actions, store } from '../app';
import { syncSliders } from '../ui/hud';

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
const grabOffset = new THREE.Vector3();
let startY = 0;
let startZ = 0;
let moved = false;
let last = { id: '', t: 0 };

function aim(e: { clientX: number; clientY: number }) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  aim(e);
  const hit = raycaster.intersectObjects(meshes(), false)[0];
  const sel = store.view.selection;
  if (!hit) {
    if (!e.shiftKey) actions.select([]);
    return;
  }
  const id: string = hit.object.userData.id;

  const now = performance.now();
  if (last.id === id && now - last.t < 320 && !e.shiftKey) {
    actions.select([id]);
    actions.split();
    last = { id: '', t: 0 };
    return;
  }
  last = { id, t: now };

  if (e.shiftKey) actions.select(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]);
  else if (!sel.includes(id)) actions.select([id]);

  const mesh = blocks.get(id)!.mesh;
  drag.id = id;
  moved = false;
  controls.enabled = false;
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), mesh.position);
  const p = new THREE.Vector3();
  raycaster.ray.intersectPlane(plane, p);
  grabOffset.copy(mesh.position).sub(p);
  startY = e.clientY;
  startZ = mesh.position.z;
});

addEventListener('pointermove', (e) => {
  const b = drag.id && blocks.get(drag.id);
  if (!b) return;
  if (e.shiftKey) {
    b.mesh.position.z = THREE.MathUtils.clamp(startZ + (startY - e.clientY) * 0.025, -14, 10);
  } else {
    aim(e);
    const p = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, p)) {
      p.add(grabOffset);
      b.mesh.position.x = p.x;
      b.mesh.position.y = p.y;
      startY = e.clientY;
      startZ = b.mesh.position.z;
    }
  }
  moved = true;
  syncSliders();
});

addEventListener('pointerup', () => {
  const id = drag.id;
  if (!id) return;
  drag.id = null;
  controls.enabled = true;
  const b = blocks.get(id);
  if (moved && b) actions.moveTo([id], () => ({ ...b.mesh.position })); // só um clique não desancora
});

addEventListener('wheel', (e) => {
  const b = drag.id && blocks.get(drag.id);
  if (!b) return;
  e.preventDefault();
  b.mesh.position.z = THREE.MathUtils.clamp(b.mesh.position.z - e.deltaY * 0.004, -14, 10);
  startZ = b.mesh.position.z;
  moved = true;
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
  else if ((e.code === 'KeyW' || e.code === 'KeyQ') && hasSel) actions.nudgeZ(-0.35);
  else if ((e.code === 'KeyS' || e.code === 'KeyE') && hasSel) actions.nudgeZ(0.35);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSel) actions.remove();
});
