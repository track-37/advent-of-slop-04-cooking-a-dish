// The page starts here: renderer, camera, the kitchen world, the hands, and the
// little DOM furniture (hint bar + clear button) over the canvas.
import * as THREE from 'three';
import { buildWorld } from './world';
import { createTools } from './tools';

const appEl = document.querySelector<HTMLElement>('#app');
if (appEl === null) throw new Error('Missing #app in index.html');
const app: HTMLElement = appEl;

let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  app.textContent = 'This page needs WebGL, which your browser could not start.';
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const canvas = renderer.domElement;
app.appendChild(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 60);

const world = buildWorld(scene, renderer);
resize();

// ---- DOM furniture ----
const hint = document.createElement('div');
hint.id = 'hint';
app.appendChild(hint);

const clearBtn = document.createElement('button');
clearBtn.id = 'clear';
clearBtn.textContent = 'Clear the table';
app.appendChild(clearBtn);

const tools = createTools(world, camera, scene, canvas, {
  hint: (text) => {
    hint.textContent = text;
  },
  toolChanged: () => undefined,
});
hint.textContent =
  'Tap the peanut butter jar, the honey bear, or the bread loaf to pick it up.';

clearBtn.addEventListener('click', () => {
  tools.clearTable();
});

// ---- sizing ----
function resize(): void {
  const w = app.clientWidth || window.innerWidth;
  const h = app.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
canvas.style.width = '100%';
canvas.style.height = '100%';
new ResizeObserver(resize).observe(app);
window.addEventListener('resize', resize);
resize();

// ---- loop ----
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  tools.update(dt);
  renderer.render(scene, camera);
});

// Debug handle for headless checks.
(window as unknown as Record<string, unknown>)['sandwich'] = {
  tool: () => tools.getTool(),
  slices: () => tools.sliceCount(),
  camera,
  scene,
  world,
  project: (x: number, y: number, z: number): { x: number; y: number } => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  },
};