// Cena = projeção do estado. sync() reconcilia doc/view → meshes; tick() anima.
// Posições "ao vivo" (arraste, sliders) mexem só no mesh e viram commit ao soltar.
import * as THREE from 'three';
import { LEVELS } from '../model/levels';
import { vec, visibleIds, type Doc, type TextNode, type Vec3 } from '../model/doc';
import type { View } from '../store/store';
import { camera, controls, renderer, scene, setGridTheme } from './setup';
import { createCardTexture, createPageTexture } from './textures';

type PlaneMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

interface BlockView { mesh: PlaneMesh; tether: THREE.Line; key: string; target: THREE.Vector3; animating: boolean; node: TextNode; bytes: number }
interface PageView { mesh: PlaneMesh; key: string; target: THREE.Vector3; targetRot: THREE.Euler }

export const blocks = new Map<string, BlockView>();
const pages = new Map<string, PageView>();
export const drag = { id: null as string | null };

let doc: Doc;
let view: View;
let gridDark: boolean | null = null;
let camTween: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

const toVec = (v: THREE.Vector3): Vec3 => vec(v.x, v.y, v.z);

export function sync(d: Doc, v: View) {
  doc = d;
  view = v;
  if (gridDark !== v.dark) setGridTheme((gridDark = v.dark));

  // Páginas
  const livePages = new Set(d.pages.map((p) => p.id));
  for (const [id, pv] of pages) if (!livePages.has(id)) { disposeMesh(pv.mesh); pages.delete(id); }
  for (const p of d.pages) {
    let pv = pages.get(p.id);
    if (!pv) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(6.4, 8),
        new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }),
      );
      scene.add(mesh);
      pv = { mesh, key: '', target: new THREE.Vector3(), targetRot: new THREE.Euler() };
      pages.set(p.id, pv);
    }
    const key = `${p.title}|${v.dark}`;
    if (pv.key !== key) {
      pv.mesh.material.map?.dispose();
      pv.mesh.material.map = createPageTexture(p.title, v.dark);
      pv.mesh.material.needsUpdate = true;
      pv.key = key;
    }
  }
  layoutPages();

  // Blocos: cria antes de remover, para filhos nascerem na posição do pai
  const visible = visibleIds(d);
  const sel = new Set(v.selection);
  for (const id of visible) {
    const node = d.nodes[id];
    const bv = blocks.get(id) ?? createBlock(id, node);
    bv.node = node;
    const key = `${node.text.trim()}|${node.level}|${sel.has(id)}|${v.dark}`;
    if (bv.key !== key) retexture(bv, key, sel.has(id));
    bv.mesh.scale.setScalar(node.scale);
    targetOf(node, bv.target);
    if (id !== drag.id) bv.animating = true;
  }
  const liveBlocks = new Set(visible);
  for (const [id, bv] of blocks) {
    if (liveBlocks.has(id)) continue;
    disposeMesh(bv.mesh);
    scene.remove(bv.tether);
    bv.tether.geometry.dispose();
    (bv.tether.material as THREE.Material).dispose();
    blocks.delete(id);
  }
}

function createBlock(id: string, node: TextNode): BlockView {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
  mesh.userData.id = id;
  mesh.position.copy(spawnPos(node));
  scene.add(mesh);
  const tether = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.25 }),
  );
  scene.add(tether);
  const bv: BlockView = { mesh, tether, key: '', target: new THREE.Vector3(), animating: true, node, bytes: 0 };
  blocks.set(id, bv);
  return bv;
}

/** Filho nasce no pai; pai reagrupado nasce no centro dos filhos; o resto nasce no alvo. */
function spawnPos(node: TextNode): THREE.Vector3 {
  const parent = node.parent && blocks.get(node.parent);
  if (parent) return parent.mesh.position.clone();
  const kids = [...blocks.values()].filter((b) => b.node.parent === node.id);
  if (kids.length) return kids.reduce((s, b) => s.add(b.mesh.position), new THREE.Vector3()).divideScalar(kids.length);
  return targetOf(node, new THREE.Vector3());
}

function retexture(bv: BlockView, key: string, selected: boolean) {
  const { texture, width, height, bytes } = createCardTexture(bv.node.text.trim(), bv.node.level, selected, view.dark);
  bv.mesh.material.map?.dispose();
  bv.mesh.material.map = texture;
  bv.mesh.material.needsUpdate = true;
  const g = bv.mesh.geometry.parameters;
  if (Math.abs(g.width - width) > 0.01 || Math.abs(g.height - height) > 0.01) {
    bv.mesh.geometry.dispose();
    bv.mesh.geometry = new THREE.PlaneGeometry(width, height);
  }
  (bv.tether.material as THREE.LineBasicMaterial).color.set(LEVELS[bv.node.level].color);
  bv.key = key;
  bv.bytes = bytes;
}

function disposeMesh(mesh: PlaneMesh) {
  scene.remove(mesh);
  mesh.geometry.dispose();
  mesh.material.map?.dispose();
  mesh.material.dispose();
}

function targetOf(node: TextNode, out: THREE.Vector3): THREE.Vector3 {
  const pv = node.anchored && pages.get(node.pageId);
  if (!pv) return out.set(node.pos.x, node.pos.y, node.pos.z);
  return out.set(node.offset.x, node.offset.y, node.offset.z).applyEuler(pv.targetRot).add(pv.target);
}

function layoutPages() {
  const count = doc.pages.length;
  doc.pages.forEach((p, idx) => {
    const pv = pages.get(p.id)!;
    if (view.layout === 'stack') {
      const rel = (idx - view.activePage + count) % count;
      pv.target.set(rel * 0.45, -rel * 0.15, -rel * 3.4);
      pv.targetRot.set(0, 0, 0);
    } else if (view.layout === 'side') {
      const offset = idx - (count - 1) / 2;
      pv.target.set(offset * 7.2, 0, -Math.abs(offset) * 1.1);
      pv.targetRot.set(0, -offset * 0.16, 0);
    } else {
      pv.target.set(0, -idx * 8.8 + 1.5, 0);
      pv.targetRot.set(0, 0, 0);
    }
  });
}

export function tick() {
  for (const pv of pages.values()) {
    pv.mesh.position.lerp(pv.target, 0.09);
    const r = pv.mesh.rotation;
    r.set(THREE.MathUtils.lerp(r.x, pv.targetRot.x, 0.09), THREE.MathUtils.lerp(r.y, pv.targetRot.y, 0.09), THREE.MathUtils.lerp(r.z, pv.targetRot.z, 0.09));
  }

  const focus = blocks.get(view.selection[0]);
  const focalZ = focus ? focus.mesh.position.z : (pages.get(doc.pages[view.activePage]?.id)?.mesh.position.z ?? 0);

  for (const [id, b] of blocks) {
    if (b.animating && id !== drag.id) {
      b.mesh.position.lerp(b.target, 0.11);
      if (b.mesh.position.distanceTo(b.target) < 0.01) {
        b.mesh.position.copy(b.target);
        b.animating = false;
      }
    }

    const page = pages.get(b.node.pageId);
    if (b.node.anchored && page && id !== drag.id) b.mesh.rotation.copy(page.mesh.rotation);
    else b.mesh.rotation.y = THREE.MathUtils.lerp(b.mesh.rotation.y, 0, 0.08);

    b.tether.visible = !b.node.anchored && !!page;
    if (b.tether.visible) {
      const a = b.tether.geometry.attributes.position as THREE.BufferAttribute;
      const p = b.mesh.position;
      const q = page!.mesh.position;
      a.setXYZ(0, p.x, p.y, p.z - 0.02);
      a.setXYZ(1, q.x, q.y, q.z);
      a.needsUpdate = true;
    }

    const target = view.depthFocus ? THREE.MathUtils.clamp(1 - Math.abs(b.mesh.position.z - focalZ) * 0.22, 0.14, 1) : 1;
    b.mesh.material.opacity = THREE.MathUtils.lerp(b.mesh.material.opacity, target, 0.12);
  }

  if (camTween) {
    camera.position.lerp(camTween.pos, 0.08);
    controls.target.lerp(camTween.look, 0.08);
    if (camera.position.distanceTo(camTween.pos) < 0.05) camTween = null;
  }
  controls.update();
  renderer.render(scene, camera);
}

// ---------- consultas usadas por ações/UI ----------

export function flyTo(pos: Vec3, look: Vec3) {
  camTween = { pos: new THREE.Vector3(pos.x, pos.y, pos.z), look: new THREE.Vector3(look.x, look.y, look.z) };
}

/** Posição atual no mundo: do mesh (folha) ou centro dos descendentes visíveis (nó expandido). */
export function worldPos(d: Doc, id: string): Vec3 {
  const b = blocks.get(id);
  if (b) return toVec(b.mesh.position);
  const kids = d.nodes[id]?.children ?? [];
  const ps = kids.map((k) => worldPos(d, k));
  return ps.length ? vec(...(['x', 'y', 'z'] as const).map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length) as [number, number, number]) : vec();
}

/** Página mais próxima e offset local (no plano da página) para ancorar. */
export function nearestPage(pos: Vec3): { pageId: string; offset: Vec3 } {
  const p = new THREE.Vector3(pos.x, pos.y, pos.z);
  let best: [string, PageView] | null = null;
  for (const e of pages) if (!best || e[1].mesh.position.distanceTo(p) < best[1].mesh.position.distanceTo(p)) best = e;
  const [pageId, pv] = best!;
  const inv = new THREE.Euler(-pv.targetRot.x, -pv.targetRot.y, -pv.targetRot.z);
  const rel = p.sub(pv.mesh.position).applyEuler(inv);
  return { pageId, offset: vec(THREE.MathUtils.clamp(rel.x, -2.2, 2.2), THREE.MathUtils.clamp(rel.y, -3.2, 2.8), 0.15) };
}

/** Prévia ao vivo (sliders): move o mesh sem commit. */
export function preview(id: string, fn: (m: PlaneMesh) => void) {
  const b = blocks.get(id);
  if (!b) return;
  fn(b.mesh);
  b.target.copy(b.mesh.position);
  b.animating = false;
}

export const meshes = () => [...blocks.values()].map((b) => b.mesh);
export const textureBytes = () => [...blocks.values()].reduce((s, b) => s + b.bytes, 0);
