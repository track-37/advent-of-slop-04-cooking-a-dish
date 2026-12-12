// The hands: pointer routing (select / spread / drip / drop), the orbit camera,
// paint stamping onto plate and bread canvases, the flying honey bear, the knife.
import * as THREE from 'three';
import type { PaintSurface, Tool, World } from './world';
import { makeSlice } from './world';
import * as sfx from './audio';

export interface ToolHooks {
  hint(text: string): void;
  toolChanged(tool: Tool): void;
}

const HINTS: Record<Tool, string> = {
  none: 'Tap the peanut butter jar, the honey bear, or the bread loaf to pick it up.',
  pb: 'Drag on the plate or bread to spread peanut butter. Drag the table to look around.',
  honey: 'Drag on the plate or bread to pour honey. Drag the table to look around.',
  bread: 'Click the plate, the bread stack, or the table to drop a slice.',
};

interface PointerState {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  mode: 'maybeSelect' | 'orbit' | 'paint' | 'bread' | 'idle';
  selectTool: Tool;
}

export interface Tools {
  update(dt: number): void;
  clearTable(): void;
  getTool(): Tool;
  sliceCount(): number;
}

export function createTools(
  world: World,
  camera: THREE.PerspectiveCamera,
  scene: THREE.Scene,
  dom: HTMLElement,
  hooks: ToolHooks,
): Tools {
  let tool: Tool = 'none';

  // ---- camera orbit state (target + damped current) ----
  const camTarget = new THREE.Vector3(0, 0.99, 0.05);
  let theta = 0.35, phi = 0.98, dist = 2.6;
  let thetaT = theta, phiT = phi, distT = dist;
  // Portrait phones need more room than the desktop framing.
  if (camera.aspect < 1) {
    dist = distT = 3.4;
  }

  // ---- pointer state ----
  let ptr: PointerState | null = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  // ---- painting ----
  let paintSurface: PaintSurface | null = null;
  let lastU: number | null = null;
  let lastV: number | null = null;
  let moveAngle = 0;
  let speed = 0;

  // ---- honey pour ----
  let pourPoint: THREE.Vector3 | null = null;
  let lastPlink = 0;
  const stream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.0075, 1, 8),
    new THREE.MeshStandardMaterial({
      color: 0xe89a12,
      roughness: 0.15,
      emissive: 0x7a4a00,
      emissiveIntensity: 0.35,
    }),
  );
  stream.visible = false;
  scene.add(stream);
  const nozzleBlob = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf0a81e, roughness: 0.15 }),
  );
  nozzleBlob.visible = false;
  scene.add(nozzleBlob);

  // ---- bread ghost + drops ----
  const ghost = makeSlice(world, world.crustMat);
  ghost.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = (m.material as THREE.MeshStandardMaterial).clone();
      (m.material as THREE.MeshStandardMaterial).transparent = true;
      (m.material as THREE.MeshStandardMaterial).opacity = 0.5;
      m.castShadow = false;
    }
  });
  ghost.group.visible = false;
  scene.add(ghost.group);
  const drops: Array<{ group: THREE.Group; from: number; to: number; t: number; done: boolean }> = [];

  // ---- item bookkeeping ----
  const itemGroups: Array<{ tool: Tool; group: THREE.Group }> = [
    { tool: 'pb', group: world.items.pb },
    { tool: 'honey', group: world.items.honey },
    { tool: 'bread', group: world.items.bread },
  ];
  const bearHome = world.items.home;

  function setTool(t: Tool): void {
    if (tool === t) return;
    tool = t;
    world.knife.visible = t === 'pb';
    hooks.hint(HINTS[t]);
    hooks.toolChanged(t);
    sfx.pop(t !== 'none');
  }

  // ---- ray helpers ----
  function setRay(cx: number, cy: number): void {
    const r = dom.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  function hitItem(): Tool | null {
    const hits = ray.intersectObjects(
      itemGroups.map((i) => i.group),
      true,
    );
    if (hits.length === 0) return null;
    let o: THREE.Object3D | null = hits[0]!.object;
    while (o !== null) {
      const t = o.userData['tool'] as Tool | undefined;
      if (t !== undefined) return t;
      o = o.parent;
    }
    return null;
  }

  function hitSurface(): THREE.Intersection | null {
    const meshes = world.paintSurfaces.map((s) => s.mesh);
    const hits = ray.intersectObjects(meshes, false);
    return hits.length > 0 ? hits[0]! : null;
  }

  function surfaceOf(mesh: THREE.Object3D): PaintSurface | null {
    return world.paintSurfaces.find((s) => s.mesh === mesh) ?? null;
  }

  // ---- painting ----
  function pbStamp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const palette = ['#b9853c', '#a9762f', '#c29249', '#9c6c2a', '#b58239'];
    const n = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const ox = (Math.random() - 0.5) * r * 1.1;
      const oy = (Math.random() - 0.5) * r * 1.1;
      const rr = r * (0.5 + Math.random() * 0.6);
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)] ?? '#b9853c';
      ctx.globalAlpha = 0.85 + Math.random() * 0.15;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, rr, rr * (0.7 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // A couple of darker scrape streaks.
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#8a6226';
    ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      const a = Math.random() * Math.PI * 2;
      ctx.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2);
      ctx.lineTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function honeyStamp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const grad = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 1.3);
    grad.addColorStop(0, 'rgba(238,160,20,1)');
    grad.addColorStop(0.6, 'rgba(210,132,10,0.98)');
    grad.addColorStop(1, 'rgba(178,108,6,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Glossy highlight.
    ctx.fillStyle = 'rgba(255,244,210,0.7)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.3, y - r * 0.3, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // Now and then a run spreads outward.
    if (Math.random() < 0.12) {
      const a = Math.random() * Math.PI * 2;
      const len = r * (2 + Math.random() * 2.5);
      ctx.strokeStyle = 'rgba(210,132,10,0.75)';
      ctx.lineWidth = r * 0.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a + 0.4) * len * 0.6,
        y + Math.sin(a + 0.4) * len * 0.6,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len,
      );
      ctx.stroke();
    }
  }

  function stampTo(surf: PaintSurface, u: number, v: number, deposit: number): void {
    const x = u * surf.size;
    const y = (1 - v) * surf.size;
    const base = surf.kind === 'plate' ? 22 : 17;
    const r = base * (0.7 + deposit * 0.8);
    if (tool === 'pb') pbStamp(surf.ctx, x, y, r);
    else honeyStamp(surf.ctx, x, y, r);
    surf.tex.needsUpdate = true;
  }

  function strokeTo(hit: THREE.Intersection): void {
    const surf = surfaceOf(hit.object);
    if (surf === null || hit.uv === undefined) return;
    const u = hit.uv.x;
    const v = hit.uv.y;
    if (lastU !== null && lastV !== null) {
      const du = u - lastU;
      const dv = v - lastV;
      const d = Math.hypot(du * surf.size, dv * surf.size);
      moveAngle = Math.atan2(-dv, du);
      speed = Math.min(1, d / 26);
      const steps = Math.max(1, Math.floor(d / (surf.size * 0.012)));
      // Slower strokes deposit more.
      const deposit = THREE.MathUtils.clamp(1.25 - speed, 0.35, 1.2);
      for (let i = 1; i <= steps; i++) {
        stampTo(surf, lastU! + (du * i) / steps, lastV! + (dv * i) / steps, deposit);
      }
    } else {
      stampTo(surf, u, v, 1);
    }
    lastU = u;
    lastV = v;
    paintSurface = surf;
    // Park the knife / aim the pour at the hit point.
    world.knife.position.set(hit.point.x, hit.point.y + 0.006, hit.point.z);
    world.knife.rotation.set(0.18, moveAngle + Math.PI, -0.22);
    pourPoint = hit.point.clone();
  }

  function endStroke(): void {
    lastU = null;
    lastV = null;
    paintSurface = null;
    pourPoint = null;
    speed = 0;
    sfx.stopScrape();
    stream.visible = false;
    nozzleBlob.visible = false;
  }

  // ---- bread drop ----
  function breadLanding(hit: THREE.Intersection | null): { point: THREE.Vector3; surf: PaintSurface | null } | null {
    if (hit === null) return null;
    return { point: hit.point.clone(), surf: surfaceOf(hit.object) };
  }

  function dropSlice(at: THREE.Vector3): void {
    const { group, surface } = makeSlice(world, world.crustMat);
    group.position.copy(at);
    // Random slight rotation so a stack looks hand-placed.
    group.rotation.y = (Math.random() - 0.5) * 0.35;
    scene.add(group);
    world.paintSurfaces.push(surface);
    world.sliceGroups.push(group);
    drops.push({ group, from: at.y + 0.25, to: at.y, t: 0, done: false });
    group.position.y = at.y + 0.25;
  }

  // ---- pointer events ----
  function onDown(e: PointerEvent): void {
    sfx.ensureAudio();
    try {
      dom.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-dead pointers: the gesture still works without capture.
    }
    ptr = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      mode: 'idle',
      selectTool: 'none',
    };
    setRay(e.clientX, e.clientY);
    const item = hitItem();
    if (item !== null) {
      ptr.mode = 'maybeSelect';
      ptr.selectTool = item;
      return;
    }
    if (tool !== 'none') {
      const surfHit = hitSurface();
      if (surfHit !== null) {
        if (tool === 'bread') {
          ptr.mode = 'bread';
        } else {
          ptr.mode = 'paint';
          strokeTo(surfHit);
          if (tool === 'pb') sfx.startScrape();
        }
        return;
      }
      if (tool === 'bread') {
        // Allow dropping on the table top too.
        const tHit = ray.intersectObject(world.tableTopMesh, false);
        if (tHit.length > 0) {
          ptr.mode = 'bread';
          return;
        }
      }
    }
    ptr.mode = 'orbit';
  }

  function onMove(e: PointerEvent): void {
    if (ptr === null || e.pointerId !== ptr.id) {
      // Hover cursor.
      setRay(e.clientX, e.clientY);
      dom.style.cursor = hitItem() !== null ? 'pointer' : 'default';
      return;
    }
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    const moved = Math.hypot(e.clientX - ptr.startX, e.clientY - ptr.startY);
    if (ptr.mode === 'maybeSelect' && moved > 8) ptr.mode = 'orbit';
    if (ptr.mode === 'orbit') {
      const dx = e.movementX;
      const dy = e.movementY;
      thetaT -= dx * 0.005;
      phiT = THREE.MathUtils.clamp(phiT - dy * 0.004, 0.45, 1.5);
      return;
    }
    setRay(e.clientX, e.clientY);
    if (ptr.mode === 'paint') {
      const surfHit = hitSurface();
      if (surfHit !== null) {
        strokeTo(surfHit);
        if (tool === 'pb') sfx.updateScrape(0.25 + speed);
        else {
          sfx.updateScrape(0);
          const now = performance.now();
          if (now - lastPlink > 140) {
            sfx.plink();
            lastPlink = now;
          }
        }
      } else {
        endStroke();
      }
      return;
    }
    if (ptr.mode === 'bread') {
      const surfHit = hitSurface() ?? ray.intersectObject(world.tableTopMesh, false)[0] ?? null;
      if (surfHit !== null) {
        ghost.group.visible = true;
        ghost.group.position.set(surfHit.point.x, surfHit.point.y + 0.001, surfHit.point.z);
      }
    }
  }

  function onUp(e: PointerEvent): void {
    if (ptr === null || e.pointerId !== ptr.id) return;
    const moved = Math.hypot(e.clientX - ptr.startX, e.clientY - ptr.startY);
    const mode = ptr.mode;
    const selectTool = ptr.selectTool;
    ptr = null;
    try {
      dom.releasePointerCapture(e.pointerId);
    } catch {
      // Not captured (or already released); nothing to undo.
    }
    if (mode === 'maybeSelect' && moved <= 8) {
      setTool(tool === selectTool ? 'none' : selectTool);
      return;
    }
    if (mode === 'paint') {
      endStroke();
      return;
    }
    if (mode === 'bread' && moved <= 8) {
      setRay(e.clientX, e.clientY);
      const surfHit = hitSurface() ?? ray.intersectObject(world.tableTopMesh, false)[0] ?? null;
      const land = breadLanding(surfHit);
      if (land !== null) {
        dropSlice(land.point);
        sfx.thud();
      }
      ghost.group.visible = false;
      return;
    }
    if (mode === 'orbit' && moved <= 8) {
      // A tap on the background puts the thing down.
      setTool('none');
    }
  }

  // Small helper removed: the chosen tool is read straight off the pointer state.

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    distT = THREE.MathUtils.clamp(distT * Math.exp(e.deltaY * 0.001), 1.2, 5.0);
  }

  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('pointermove', onMove);
  dom.addEventListener('pointerup', onUp);
  dom.addEventListener('pointercancel', onUp);
  dom.addEventListener('wheel', onWheel, { passive: false });

  // ---- per-frame ----
  const tmpV = new THREE.Vector3();
  const nozzleW = new THREE.Vector3();

  function update(dt: number): void {
    // Camera damping.
    theta += (thetaT - theta) * Math.min(1, dt * 9);
    phi += (phiT - phi) * Math.min(1, dt * 9);
    dist += (distT - dist) * Math.min(1, dt * 9);
    camera.position.set(
      camTarget.x + dist * Math.sin(phi) * Math.sin(theta),
      camTarget.y + dist * Math.cos(phi),
      camTarget.z + dist * Math.sin(phi) * Math.cos(theta),
    );
    camera.lookAt(camTarget);

    // Honey bear: fly to the pour point, or drift home.
    const bear = world.items.honey;
    if (tool === 'honey' && pourPoint !== null) {
      tmpV.copy(pourPoint).add(new THREE.Vector3(0, 0.34, 0));
      bear.position.lerp(tmpV, Math.min(1, dt * 10));
      bear.rotation.x += (1.15 - bear.rotation.x) * Math.min(1, dt * 10);
      bear.rotation.y += (0 - bear.rotation.y) * Math.min(1, dt * 10);
      // Stream from nozzle to the surface.
      world.items.nozzleTip.getWorldPosition(nozzleW);
      const dir = tmpV.copy(pourPoint).sub(nozzleW);
      const len = dir.length();
      stream.visible = true;
      nozzleBlob.visible = true;
      nozzleBlob.position.copy(nozzleW);
      stream.position.copy(nozzleW).addScaledVector(dir, 0.5);
      stream.scale.set(1, len, 1);
      stream.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      // Squeeze wobble.
      const wob = 1 + Math.sin(performance.now() * 0.02) * 0.03;
      bear.scale.set(wob, 1 / wob, wob);
    } else {
      bear.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 8));
      bear.position.lerp(bearHome.pos, Math.min(1, dt * 5));
      bear.rotation.x += (0 - bear.rotation.x) * Math.min(1, dt * 5);
      bear.rotation.y += (bearHome.rotY - bear.rotation.y) * Math.min(1, dt * 5);
      stream.visible = false;
      nozzleBlob.visible = false;
    }

    // Selected item lifts slightly.
    for (const { tool: t, group } of itemGroups) {
      const want = t === tool && t !== 'none' ? 0.05 : 0;
      const base = t === 'pb' ? world.tableTopY : t === 'honey' ? bearHome.pos.y : world.tableTopY;
      if (t === 'honey') continue; // handled above
      group.position.y += (base + want - group.position.y) * Math.min(1, dt * 8);
    }

    // Knife idle wobble while spread is active.
    if (tool === 'pb' && world.knife.visible && pourPoint !== null) {
      world.knife.position.y = pourPoint.y + 0.006 + Math.sin(performance.now() * 0.03) * 0.002;
    }

    // Slice drop animations.
    for (const d of drops) {
      if (d.done) continue;
      d.t = Math.min(1, d.t + dt * 5.5);
      const e = 1 - (1 - d.t) * (1 - d.t);
      d.group.position.y = d.from + (d.to - d.from) * e;
      if (d.t >= 1) {
        d.done = true;
        sfx.thud();
      }
    }
    // Remove finished drops from the list (keep the meshes).
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]!;
      if (d.done && d.t >= 1 && d.group.position.y === d.to) drops.splice(i, 1);
    }
  }

  function clearTable(): void {
    for (const g of world.sliceGroups) {
      scene.remove(g);
    }
    world.sliceGroups.length = 0;
    world.paintSurfaces.length = 0;
    world.paintSurfaces.push(world.plateSurface);
    const ctx = world.plateSurface.ctx;
    ctx.clearRect(0, 0, world.plateSurface.size, world.plateSurface.size);
    world.plateSurface.tex.needsUpdate = true;
    sfx.pop(false);
  }

  return {
    update,
    clearTable,
    getTool: () => tool,
    sliceCount: () => world.sliceGroups.length,
  };
}