import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const FLOOR_Y = -4.2;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 120);
camera.position.set(0, 1.4, 11.5);

export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.getElementById('canvas-container')!.appendChild(renderer.domElement);

export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 42;
controls.minDistance = 1.5;
controls.target.set(0, 0.2, 0);

scene.add(new THREE.AmbientLight(0xffffff, 0.9));
const dirLight = new THREE.DirectionalLight(0xe0f2fe, 0.6);
dirLight.position.set(6, 12, 10);
scene.add(dirLight);

const axes = new THREE.AxesHelper(2.2);
axes.position.set(-10, FLOOR_Y + 0.02, -8);
(axes.material as THREE.Material).transparent = true;
(axes.material as THREE.Material).opacity = 0.55;
scene.add(axes);

let grid: THREE.GridHelper | null = null;
let helpersVisible = true;
/** Chão e eixos são referência no desktop; em AR o chão é o real. */
export function setHelpersVisible(v: boolean) {
  helpersVisible = axes.visible = v;
  if (grid) grid.visible = v;
}
export function setGridTheme(dark: boolean) {
  if (grid) {
    scene.remove(grid);
    grid.dispose();
  }
  grid = new THREE.GridHelper(36, 36, dark ? 0x38bdf8 : 0x0284c7, dark ? 0x1e293b : 0x94a3b8);
  grid.position.y = FLOOR_Y;
  grid.visible = helpersVisible;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = dark ? 0.25 : 0.32;
  scene.add(grid);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
