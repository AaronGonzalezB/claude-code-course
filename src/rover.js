import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Modelo oficial de la NASA. Viene en metros, mira hacia +Z y apoya las ruedas en y = 0.
const BASE = import.meta.env.BASE_URL;
const DRIVE_POSE = 2; // segundo de la animación con el mástil arriba y el brazo recogido
const SINK = 0.02;
// El rover real va a 0.042 m/s; aquí corre unas 70 veces más para que sea manejable.
const MAX_FWD = 3, MAX_REV = 1.8, TURN_RADIUS = 3.5, SPOT_TURN = 0.55;

export const CAMERA_PARTS = {
  Mastcam_Z_cams: 'Mastcam-Z, par estéreo con zoom (mástil)',
  NavCams: 'cámaras de navegación (mástil)',
  lens: 'SuperCam, telescopio con cámara RMI (mástil)',
  hazcams_front: 'cámaras de peligros delanteras',
  hazcams_rear: 'cámaras de peligros traseras',
  WATSON: 'WATSON, cámara de detalle (brazo)',
  Up_Look_Camera: 'cámara de descenso que mira hacia arriba',
  Down_Look_Camera: 'cámara de descenso que mira hacia abajo',
};

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

// Crea una malla con solo algunos triángulos; comparte los vértices con la original.
function subMesh(src, tris) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.geometry.attributes)) g.setAttribute(k, a);
  g.setIndex(tris);
  const m = new THREE.Mesh(g, src.material);
  src.matrixWorld.decompose(m.position, m.quaternion, m.scale);
  return m;
}

const meshesOf = (o) => { const r = []; o.traverse((c) => c.isMesh && r.push(c)); return r; };

// Identifica piezas sueltas dentro de una malla uniendo vértices que coinciden.
function components(mesh) {
  const p = mesh.geometry.attributes.position, ix = mesh.geometry.index;
  const par = Uint32Array.from({ length: p.count }, (_, i) => i);
  const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    if (seen.has(k)) par[find(i)] = find(seen.get(k)); else seen.set(k, i);
  }
  for (let i = 0; i < ix.count; i += 3) {
    par[find(ix.getX(i + 1))] = find(ix.getX(i));
    par[find(ix.getX(i + 2))] = find(ix.getX(i));
  }
  const out = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < ix.count; i += 3) {
    const k = find(ix.getX(i));
    if (!out.has(k)) out.set(k, { tris: [], box: new THREE.Box3() });
    const c = out.get(k);
    for (let n = 0; n < 3; n++) {
      const j = ix.getX(i + n);
      c.tris.push(j);
      c.box.expandByPoint(v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrixWorld));
    }
  }
  return [...out.values()];
}

// Separa las seis ruedas (una sola malla en el archivo) y las horquillas de las esquinas.
function rigWheels(model) {
  const wheels = [];
  for (const x of [1, -1]) for (const z of [1, 0, -1]) wheels.push({ sx: x, sz: z, parts: [], box: new THREE.Box3() });
  const src = model.getObjectByName('Wheels_objs'), v = new THREE.Vector3();
  for (const mesh of meshesOf(src)) {
    const p = mesh.geometry.attributes.position, ix = mesh.geometry.index;
    const sets = wheels.map(() => []);
    for (let i = 0; i < ix.count; i += 3) {
      v.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(mesh.matrixWorld);
      const sz = v.z > 0.55 ? 1 : v.z < -0.65 ? -1 : 0;
      const w = wheels.findIndex((q) => q.sx === (v.x > 0 ? 1 : -1) && q.sz === sz);
      for (let n = 0; n < 3; n++) {
        const j = ix.getX(i + n);
        sets[w].push(j);
        wheels[w].box.expandByPoint(v.fromBufferAttribute(p, j).applyMatrix4(mesh.matrixWorld));
      }
    }
    sets.forEach((t, w) => t.length && wheels[w].parts.push(subMesh(mesh, t)));
  }
  src.removeFromParent();

  for (const w of wheels) {
    const c = w.box.getCenter(new THREE.Vector3());
    w.radius = (w.box.max.y - w.box.min.y) / 2;
    w.x = w.sz ? w.sx * 1.067 : c.x; w.z = c.z;
    w.steer = new THREE.Group(); w.steer.position.set(w.x, 0, w.z);
    w.axle = new THREE.Group(); w.axle.position.copy(c);
    model.add(w.steer, w.axle);
    model.updateMatrixWorld(true);
    w.parts.forEach((m) => w.axle.attach(m));
    w.steer.attach(w.axle);
    w.angle = 0;
  }
  for (const mesh of meshesOf(model.getObjectByName('suspension'))) {
    const rest = [], forks = new Map();
    for (const { tris, box } of components(mesh)) {
      const c = box.getCenter(v);
      const w = box.max.y < 0.675 && wheels.find((q) => q.sz && Math.abs(c.x - q.x) < 0.5 && Math.abs(c.z - q.z) < 0.25);
      if (w) forks.set(w, (forks.get(w) ?? []).concat(tris)); else rest.push(...tris);
    }
    if (!forks.size) continue;
    for (const [w, tris] of forks) { const m = subMesh(mesh, tris); model.add(m); m.updateMatrixWorld(true); w.steer.attach(m); }
    mesh.geometry = mesh.geometry.clone().setIndex(rest);
  }
  return wheels;
}

export async function createRover({ ground, colliders, center, limit, envMap }) {
  const draco = new DRACOLoader().setDecoderPath(`${BASE}draco/`);
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(`${BASE}models/perseverance.glb`);
  draco.dispose();
  const model = gltf.scene;

  const mixer = new THREE.AnimationMixer(model);
  for (const clip of gltf.animations) {
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; a.play();
    a.time = Math.min(DRIVE_POSE, Math.max(0, clip.duration - 1e-3));
  }
  mixer.update(0);
  model.updateMatrixWorld(true);

  const wheels = rigWheels(model);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (o.isSkinnedMesh) o.frustumCulled = false;
    const m = o.material;
    m.envMap = envMap; m.envMapIntensity = 0.9;
    // La transmisión obliga a dibujar toda la escena dos veces; basta un vidrio translúcido.
    if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.35; }
  });

  const cameras = Object.keys(CAMERA_PARTS).filter((n) => model.getObjectByName(n));
  console.log(`Piezas del rover que son cámaras (${cameras.length}):\n${cameras.map((n) => `  ${n}: ${CAMERA_PARTS[n]}`).join('\n')}`);

  const root = new THREE.Group();
  root.add(model);
  const state = { pos: new THREE.Vector3(), heading: 0, v: 0, w: 0 };
  const q = new THREE.Quaternion(), M = new THREE.Matrix4();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), hit = {};

  function settle(dt) {
    const s = Math.sin(state.heading), c = Math.cos(state.heading);
    let sum = 0, pitch = 0, roll = 0;
    for (const w of wheels) {
      w.cx = state.pos.x + w.x * c + w.z * s;
      w.cz = state.pos.z - w.x * s + w.z * c;
      w.gy = ground(w.cx, w.cz, hit).y;
      sum += w.gy; pitch += w.gy * w.sz; roll += w.gy * w.sx;
    }
    const len = wheels[0].z - wheels[2].z, mid = (wheels[0].z + wheels[1].z + wheels[2].z) / 3;
    const dz = pitch / 2 / len, dx = roll / 3 / (2 * 1.08);
    Z.set(s, dz, c).normalize();
    X.set(c, dx, -s).normalize();
    Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z);
    q.setFromRotationMatrix(M.makeBasis(X, Y, Z));
    const y = sum / 6 - dz * mid - SINK;
    if (dt === null) { root.quaternion.copy(q); state.pos.y = y; } else {
      root.quaternion.slerp(q, 1 - Math.exp(-10 * dt));
      state.pos.y = damp(state.pos.y, y, 14, dt);
    }
    root.position.copy(state.pos);
    // Cada rueda corrige lo que le falta para tocar el suelo.
    for (const w of wheels) {
      Y.set(w.x, 0, w.z).applyQuaternion(root.quaternion);
      const off = THREE.MathUtils.clamp(w.gy - SINK - state.pos.y - Y.y, -0.14, 0.14);
      w.steer.position.y = dt === null ? off : damp(w.steer.position.y, off, 18, dt);
    }
  }

  function update(dt, input) {
    const target = input.drive > 0 ? MAX_FWD : input.drive < 0 ? -MAX_REV : 0;
    state.v = damp(state.v, target, target ? 1.4 : 3, dt);
    if (Math.abs(state.v) < 0.01 && !target) state.v = 0;
    const spot = !input.drive && Math.abs(state.v) < 0.25;
    // Casi detenido (por ejemplo contra una roca) conserva un giro mínimo para poder salir.
    const arc = Math.sign(state.v || input.drive) * Math.max(Math.abs(state.v) / TURN_RADIUS, 0.22);
    state.w = damp(state.w, input.turn * (spot ? SPOT_TURN : arc), 5, dt);
    if (Math.abs(state.w) < 0.002 && !input.turn) state.w = 0;

    const px = state.pos.x, pz = state.pos.z;
    state.heading += state.w * dt;
    state.pos.x += Math.sin(state.heading) * state.v * dt;
    state.pos.z += Math.cos(state.heading) * state.v * dt;
    for (const r of colliders) {
      const dx = state.pos.x - r.x, dz = state.pos.z - r.z, d = Math.hypot(dx, dz), min = r.r + 1.5;
      if (d < min && d > 1e-4) { state.pos.x = r.x + (dx / d) * min; state.pos.z = r.z + (dz / d) * min; }
    }
    const ox = state.pos.x - center.x, oz = state.pos.z - center.z, far = Math.hypot(ox, oz);
    if (far > limit) { state.pos.x = center.x + (ox / far) * limit; state.pos.z = center.z + (oz / far) * limit; }

    // Velocidad real: si una roca lo frena, las ruedas también frenan.
    const real = ((state.pos.x - px) * Math.sin(state.heading) + (state.pos.z - pz) * Math.cos(state.heading)) / dt;
    if (Math.abs(real) < Math.abs(state.v) * 0.5) state.v = real;
    for (const w of wheels) {
      const vx = w.sz ? state.w * w.z : 0;
      let vz = real - state.w * w.x, angle = 0;
      if (w.sz && Math.hypot(vx, vz) > 0.02) {
        angle = Math.atan2(vx, vz);
        if (angle > Math.PI / 2) angle -= Math.PI; else if (angle < -Math.PI / 2) angle += Math.PI;
      } else if (w.sz) angle = w.angle;
      w.angle = damp(w.angle, angle, 7, dt);
      w.steer.rotation.y = w.angle;
      w.axle.rotation.x += ((vx * Math.sin(w.angle) + vz * Math.cos(w.angle)) / w.radius) * dt;
    }
    settle(dt);
  }

  return {
    root, state, wheels, cameras, update,
    place(x, z, heading) { state.pos.set(x, 0, z); state.heading = heading; state.v = state.w = 0; settle(null); },
  };
}
