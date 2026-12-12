// The kitchen: a white-tiled room, a wooden table, a plate, and three selectable
// things on the table — a peanut butter jar, a honey squeeze bear, a bread loaf.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Tool = 'none' | 'pb' | 'honey' | 'bread';

export interface PaintSurface {
  mesh: THREE.Mesh;
  kind: 'plate' | 'slice';
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  size: number; // canvas is size×size
}

export interface ItemRefs {
  pb: THREE.Group;
  honey: THREE.Group;
  bread: THREE.Group;
  nozzleTip: THREE.Object3D;
  home: { pos: THREE.Vector3; rotY: number };
}

export interface World {
  plate: THREE.Group;
  plateSurface: PaintSurface;
  items: ItemRefs;
  knife: THREE.Group;
  sliceTopMat: THREE.MeshStandardMaterial;
  crustMat: THREE.MeshStandardMaterial;
  tableTopMesh: THREE.Mesh;
  tableTopY: number;
  paintSurfaces: PaintSurface[];
  sliceGroups: THREE.Group[];
  tileFloor: THREE.Mesh;
}

export const ROOM = 11;
export const WALL_H = 4.2;

// ---------------------------------------------------------------- textures

function tileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const n = 8;
  const s = c.width / n;
  g.fillStyle = '#b6b4ad'; // grout
  g.fillRect(0, 0, c.width, c.height);
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const v = 243 + Math.floor(Math.random() * 10) - 5;
      g.fillStyle = `rgb(${v},${v},${v - 2})`;
      const pad = 6;
      g.beginPath();
      g.roundRect(ix * s + pad, iy * s + pad, s - pad * 2, s - pad * 2, 8);
      g.fill();
      // soft sheen on each tile
      const grad = g.createLinearGradient(ix * s, iy * s, ix * s + s, iy * s + s);
      grad.addColorStop(0, 'rgba(255,255,255,0.5)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(190,190,188,0.25)');
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(ix * s + pad, iy * s + pad, s - pad * 2, s - pad * 2, 8);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8a5a30';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 512;
    const w = 1 + Math.random() * 3;
    const dark = Math.random() < 0.5;
    g.strokeStyle = dark ? 'rgba(90,55,25,0.35)' : 'rgba(180,120,60,0.25)';
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      g.lineTo(x, y + Math.sin(x * 0.02 + i) * 4 + (Math.random() - 0.5) * 3);
    }
    g.stroke();
  }
  // plank seams
  g.strokeStyle = 'rgba(60,35,15,0.5)';
  g.lineWidth = 3;
  for (const y of [128, 256, 384]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function crumbCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f0dfb8';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(226,205,160,0.8)' : 'rgba(255,250,235,0.8)';
    const r = 0.6 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return { canvas, ctx };
}

// ---------------------------------------------------------------- room & table

function buildRoom(scene: THREE.Scene): THREE.Mesh {
  const floorTex = tileTexture();
  floorTex.repeat.set(ROOM / 3.6, ROOM / 3.6); // one canvas = 8 tiles ≈ 3.6 m
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.32,
    metalness: 0.0,
    envMapIntensity: 0.7,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  scene.add(floor);

  const wallTex = tileTexture();
  wallTex.repeat.set(ROOM / 3.6, WALL_H / 3.6);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.3,
    envMapIntensity: 0.6,
  });
  const wallGeo = new THREE.PlaneGeometry(ROOM, WALL_H);
  const defs: Array<[number, number, number, number]> = [
    // x, z, rotY, —
    [0, -ROOM / 2, 0, 0],
    [0, ROOM / 2, Math.PI, 0],
    [-ROOM / 2, 0, Math.PI / 2, 0],
    [ROOM / 2, 0, -Math.PI / 2, 0],
  ];
  for (const [x, z, rotY] of defs) {
    const w = new THREE.Mesh(wallGeo, wallMat);
    w.position.set(x, WALL_H / 2, z);
    w.rotation.y = rotY;
    w.receiveShadow = true;
    w.name = 'wall';
    scene.add(w);
  }
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM, ROOM),
    new THREE.MeshStandardMaterial({ color: 0xf6f6f4, roughness: 0.9 }),
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = WALL_H;
  scene.add(ceil);
  return floor;
}

function buildTable(scene: THREE.Scene): { table: THREE.Group; top: THREE.Mesh; topY: number } {
  const table = new THREE.Group();
  const wood = woodTexture();
  wood.repeat.set(1.4, 1);
  const topMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, envMapIntensity: 0.4 });
  const topY = 0.95;
  const top = new THREE.Mesh(new RoundedBoxGeometry(2.5, 0.07, 1.5, 3, 0.02), topMat);
  top.position.y = topY - 0.035;
  top.castShadow = true;
  top.receiveShadow = true;
  top.name = 'table';
  table.add(top);

  const legMat = new THREE.MeshStandardMaterial({ color: 0x6e4522, roughness: 0.6 });
  const legGeo = new THREE.CylinderGeometry(0.045, 0.055, topY - 0.07, 12);
  for (const [lx, lz] of [
    [-1.1, -0.6],
    [1.1, -0.6],
    [-1.1, 0.6],
    [1.1, 0.6],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, (topY - 0.07) / 2, lz);
    leg.castShadow = true;
    table.add(leg);
  }
  scene.add(table);
  return { table, top, topY };
}

function buildPlate(scene: THREE.Scene, topY: number): { plate: THREE.Group; surface: PaintSurface } {
  const plate = new THREE.Group();
  const ceramic = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.12,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.0,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.025, 48), ceramic);
  base.position.y = 0.0125;
  base.castShadow = true;
  base.receiveShadow = true;
  plate.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.022, 16, 64), ceramic);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.03;
  rim.castShadow = true;
  plate.add(rim);

  // Paint layer on the plate well.
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const surfMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 48),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35 }),
  );
  surfMesh.rotation.x = -Math.PI / 2;
  surfMesh.position.y = 0.027;
  surfMesh.name = 'platePaint';
  plate.add(surfMesh);

  plate.position.set(0, topY, 0.05);
  scene.add(plate);
  const surface: PaintSurface = { mesh: surfMesh, kind: 'plate', ctx, tex, size };
  return { plate, surface };
}

// ---------------------------------------------------------------- the three things

function buildPBJar(): THREE.Group {
  const g = new THREE.Group();
  // Peanut butter mass.
  const pb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.115, 24),
    new THREE.MeshStandardMaterial({ color: 0xc08d45, roughness: 0.95 }),
  );
  pb.position.y = 0.062;
  g.add(pb);
  // Clear plastic jar.
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, 0.155, 32, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      side: THREE.DoubleSide,
      envMapIntensity: 1.2,
    }),
  );
  glass.position.y = 0.078;
  g.add(glass);
  const bottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.078, 0.012, 32),
    new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.5, roughness: 0.1 }),
  );
  bottom.position.y = 0.006;
  g.add(bottom);
  // Label band.
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0835, 0.0835, 0.07, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf3e9d2, roughness: 0.7, side: THREE.DoubleSide }),
  );
  label.position.y = 0.045;
  g.add(label);
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.084, 0.084, 0.018, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xb3272f, roughness: 0.7, side: THREE.DoubleSide }),
  );
  stripe.position.y = 0.062;
  g.add(stripe);
  // Blue lid, leaning against the jar.
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.022, 32),
    new THREE.MeshStandardMaterial({ color: 0x2b5fa3, roughness: 0.45 }),
  );
  lid.position.set(0.13, 0.012, 0.05);
  lid.rotation.z = 0.12;
  lid.castShadow = true;
  g.add(lid);
  g.traverse((o) => {
    o.castShadow = true;
  });
  return g;
}

function buildHoneyBear(): { group: THREE.Group; nozzleTip: THREE.Object3D } {
  const g = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xf7b32b,
    transparent: true,
    opacity: 0.88,
    roughness: 0.3,
    envMapIntensity: 0.9,
  });
  const honeyMat = new THREE.MeshStandardMaterial({ color: 0xd9860f, roughness: 0.25 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.095, 32, 24), skin);
  body.scale.set(1, 1.3, 0.85);
  body.position.y = 0.12;
  g.add(body);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.078, 24, 18), honeyMat);
  inner.scale.set(1, 1.25, 0.8);
  inner.position.y = 0.115;
  g.add(inner);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 24, 18), skin);
  head.position.y = 0.26;
  g.add(head);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.021, 16, 12), skin);
    ear.position.set(side * 0.042, 0.3, 0);
    g.add(ear);
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.0065, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x241a10, roughness: 0.3 }),
    );
    eye.position.set(side * 0.022, 0.272, 0.048);
    g.add(eye);
  }
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), skin);
  snout.position.set(0, 0.245, 0.05);
  g.add(snout);
  // Nozzle cap — the honey comes out of here.
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.015, 0.022, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2601c, roughness: 0.4 }),
  );
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 0.245, 0.075);
  g.add(nozzle);
  const nozzleTip = new THREE.Object3D();
  nozzleTip.position.set(0, 0.245, 0.09);
  g.add(nozzleTip);

  // Little arms.
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), skin);
    arm.scale.set(0.8, 1.2, 0.8);
    arm.position.set(side * 0.095, 0.15, 0.01);
    g.add(arm);
  }
  g.traverse((o) => {
    o.castShadow = true;
  });
  return { group: g, nozzleTip };
}

function buildLoaf(crustMat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.15, 0.21, 4, 0.04), crustMat);
  body.position.y = 0.075;
  g.add(body);
  // Domed top: half-cylinder along the loaf's length.
  const dome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.3, 24, 1, false, 0, Math.PI),
    crustMat,
  );
  dome.rotation.z = Math.PI / 2;
  dome.rotation.y = Math.PI / 2;
  dome.position.y = 0.145;
  g.add(dome);
  // Cut face showing the crumb.
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.19, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xecd9b0, roughness: 0.9 }),
  );
  face.position.set(0.191, 0.075, 0);
  face.rotation.y = Math.PI / 2;
  g.add(face);
  g.traverse((o) => {
    o.castShadow = true;
  });
  return g;
}

function buildKnife(): THREE.Group {
  const g = new THREE.Group();
  // Blade: flat shape with an angled tip, extruded thin.
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.016);
  shape.lineTo(0.13, -0.016);
  shape.lineTo(0.165, 0);
  shape.lineTo(0.13, 0.014);
  shape.lineTo(0, 0.016);
  shape.closePath();
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.0035, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.95, roughness: 0.18, envMapIntensity: 1.4 }),
  );
  blade.rotation.x = -Math.PI / 2; // lay flat, blade along +x
  g.add(blade);
  const handle = new THREE.Mesh(
    new RoundedBoxGeometry(0.095, 0.02, 0.026, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x3a2b20, roughness: 0.5 }),
  );
  handle.position.set(-0.048, 0.004, 0);
  g.add(handle);
  g.traverse((o) => {
    o.castShadow = true;
  });
  g.visible = false;
  return g;
}

// ---------------------------------------------------------------- slices

export function makeSlice(
  world: World,
  crustMat: THREE.MeshStandardMaterial,
): { group: THREE.Group; surface: PaintSurface } {
  const group = new THREE.Group();
  const crust = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.05, 0.24, 3, 0.014), crustMat);
  crust.position.y = 0.025;
  crust.castShadow = true;
  crust.receiveShadow = true;
  group.add(crust);

  const { canvas, ctx } = crumbCanvas(256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const topMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.215, 0.215),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }),
  );
  topMesh.rotation.x = -Math.PI / 2;
  topMesh.position.y = 0.0505;
  topMesh.name = 'sliceTop';
  group.add(topMesh);

  const surface: PaintSurface = { mesh: topMesh, kind: 'slice', ctx, tex, size: 256 };
  return { group, surface };
}

// ---------------------------------------------------------------- assembly

export function buildWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer): World {
  scene.background = new THREE.Color(0xf1f1ee);

  // Soft studio reflections for the ceramic, glass and knife.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // Keep the ambient fill low so the sun's shadows actually read.
  scene.environmentIntensity = 0.3;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcfc9bd, 0.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dd, 3.2);
  sun.position.set(4.5, 4.6, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -3;
  sun.shadow.camera.right = 3;
  sun.shadow.camera.top = 3;
  sun.shadow.camera.bottom = -3;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 15;
  sun.shadow.bias = -0.0003;
  sun.shadow.radius = 2;
  scene.add(sun);

  buildRoom(scene);
  const { table, top: tableTopMesh, topY } = buildTable(scene);
  void table;
  const { plate, surface: plateSurface } = buildPlate(scene, topY);

  const crustMat = new THREE.MeshStandardMaterial({ color: 0xb2763a, roughness: 0.8 });
  const sliceTopMat = new THREE.MeshStandardMaterial({ color: 0xf2e2bd, roughness: 0.85 });

  const pb = buildPBJar();
  pb.position.set(-0.85, topY, -0.35);
  pb.rotation.y = 0.5;
  pb.scale.setScalar(1.25);
  pb.userData.tool = 'pb';
  scene.add(pb);

  const { group: honey, nozzleTip } = buildHoneyBear();
  honey.position.set(0.85, topY, -0.3);
  honey.rotation.y = -0.6;
  honey.scale.setScalar(1.15);
  honey.userData.tool = 'honey';
  scene.add(honey);

  const bread = buildLoaf(crustMat);
  bread.position.set(-0.05, topY, -0.52);
  bread.rotation.y = 0.45;
  bread.scale.setScalar(1.2);
  bread.userData.tool = 'bread';
  scene.add(bread);

  const knife = buildKnife();
  scene.add(knife);

  const paintSurfaces: PaintSurface[] = [plateSurface];
  const sliceGroups: THREE.Group[] = [];

  return {
    plate,
    plateSurface,
    items: {
      pb,
      honey,
      bread,
      nozzleTip,
      home: { pos: honey.position.clone(), rotY: honey.rotation.y },
    },
    knife,
    sliceTopMat,
    crustMat,
    tableTopMesh,
    tableTopY: topY,
    paintSurfaces,
    sliceGroups,
    tileFloor: scene.getObjectByName('floor') as THREE.Mesh,
  };
}