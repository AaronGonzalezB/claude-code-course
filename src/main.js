import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createSky, SUN_DIR } from './sky.js';
import { createTerrain, heightAt } from './terrain.js';
import { createRocks } from './rocks.js';
import { createDust } from './dust.js';
import { createRover } from './rover.js';
import { createTracks } from './tracks.js';
import { createTelemetry } from './telemetry/api.js';
import { PercyPlugin } from './telemetry/percy.js';
import { createPanel } from './telemetry/panel.js';
import { createSpots } from './photos/spots.js';

// Control de misión: datos reales de Percy. Carga aparte, sin frenar la escena.
const hint = document.getElementById('hint');
const mission = createPanel(createTelemetry().install(PercyPlugin()), hint);

const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0.0038);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 6000);

// El recorrido empieza en la cresta más alta cercana, para dominar el valle.
let ex = 0, ez = 0;
for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) if (heightAt(x, z) > heightAt(ex, ez)) { ex = x; ez = z; }

const sky = createSky();
const dust = createDust();
const terrain = createTerrain(ex, ez);
const { ground } = terrain;
// Pasillo de llegada y salida del rover: sin rocas que estorben.
const rocks = createRocks(ex, ez, ground, (x, z) => {
  const dx = x - ex + 1.5, dz = z - ez, out = Math.max(0, -7 - dz);
  return dz < 10 && dz > -26 && Math.abs(dx + out * 0.5) < 3.4;
});

// El cielo ilumina el metal del rover con sus propios reflejos.
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envFloor = new THREE.Mesh(new THREE.CircleGeometry(2500, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.14, 0.06) }));
envFloor.position.y = -20;
envScene.add(sky.group, envFloor);
const envMap = pmrem.fromScene(envScene, 0.02, 1, 5000).texture;
pmrem.dispose();

const sun = new THREE.DirectionalLight(0xffb473, 5.2);
sun.castShadow = true;
const SH = { w: 60, h: 32, px: 4096 };
Object.assign(sun.shadow.camera, { left: -SH.w, right: SH.w, top: SH.h, bottom: -SH.h, near: 1, far: 420 });
sun.shadow.mapSize.set(SH.px, SH.px);
sun.shadow.radius = 3;
sun.shadow.normalBias = 0.04;
sun.shadow.bias = -0.0004;
const sunX = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize(), sunY = SUN_DIR.clone().cross(sunX);
// La zona con sombras sigue al rover a saltos de un píxel exacto; así no tiemblan los bordes.
function aimSun(p) {
  const tx = (2 * SH.w) / SH.px, ty = (2 * SH.h) / SH.px;
  const a = Math.round(p.dot(sunX) / tx) * tx, b = Math.round(p.dot(sunY) / ty) * ty;
  sun.target.position.copy(sunX).multiplyScalar(a).addScaledVector(sunY, b).addScaledVector(SUN_DIR, p.dot(SUN_DIR));
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 220);
}
scene.add(sun, sun.target, new THREE.HemisphereLight(0xffb27a, 0x7a3517, 1.25));
scene.add(sky.group, terrain.mesh, rocks.group, dust.group);

const rover = await createRover({ ground, colliders: rocks.colliders, center: { x: ex, z: ez }, limit: 260, envMap });
const tracks = createTracks(ground);
scene.add(rover.root, tracks.mesh);
// Llega rodando antes del primer cuadro: la escena abre con huellas ya marcadas.
rover.place(ex - 1.5, ez + 6, Math.PI);
for (let i = 0; i < 420 && rover.state.pos.z > ez - 9; i++) {
  rover.update(1 / 60, { drive: 1, turn: rover.state.pos.z < ez - 6.5 ? 1 : 0 });
  tracks.update(rover.wheels);
}
rover.state.v = rover.state.w = 0;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.6, 1.4));
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);
      c *= mix(vec3(1.0), vec3(0.78, 0.68, 0.56), smoothstep(0.35, 0.95, length(vUv - 0.5) * 1.25));
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(c + (g - 0.5) * 0.022, 1.0);
    }`,
});
composer.addPass(grade);

const keys = new Set();
const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
addEventListener('keydown', (e) => {
  if (!DRIVE_KEYS.includes(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
  keys.add(e.code);
  hint.classList.add('off');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const axis = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);

// Cámara de persecución. Arrastrar la gira alrededor del rover; al manejar vuelve atrás de él.
const cam = { yaw: 0, off: 0, el: 0.14, dist: 9.5, tDist: 9.5, lastDrag: -10 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
cam.yaw = rover.state.heading - Math.PI;
cam.off = -cam.yaw + 0.03;
const el = renderer.domElement;
el.style.touchAction = 'none';
el.addEventListener('pointerdown', (e) => el.setPointerCapture(e.pointerId));
el.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  cam.off = wrap(cam.off - e.movementX * 0.005);
  cam.el = THREE.MathUtils.clamp(cam.el + e.movementY * 0.004, -0.05, 1.3);
  cam.lastDrag = performance.now() / 1000;
});
el.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.tDist = THREE.MathUtils.clamp(cam.tDist * Math.exp(e.deltaY * 0.001), 4, 30);
}, { passive: false });

// Cámaras de Percy: cada punto de luz toma una foto real de Marte.
const spots = createSpots(rover, { canvas: el, onOpen() { keys.clear(); hint.classList.add('off'); } });

const pivot = new THREE.Vector3().copy(rover.state.pos);
pivot.y += 1.2;
let camY = null;
function follow(t, dt) {
  const s = rover.state, k = (rate) => 1 - Math.exp(-rate * dt);
  pivot.x += (s.pos.x - pivot.x) * k(9); pivot.z += (s.pos.z - pivot.z) * k(9);
  pivot.y += (s.pos.y + 1.2 - pivot.y) * k(5);
  cam.yaw += wrap(s.heading - Math.PI - cam.yaw) * k(1.8);
  if (Math.abs(s.v) > 0.3 && t - cam.lastDrag > 2.5) cam.off *= 1 - k(0.5);
  cam.dist += (cam.tDist - cam.dist) * k(8);
  const yaw = cam.yaw + cam.off + Math.sin(t * 0.06) * 0.012;
  const flat = Math.cos(cam.el) * cam.dist, dx = Math.sin(yaw) * flat, dz = Math.cos(yaw) * flat;
  // Sube lo necesario para no atravesar el suelo ni perder de vista al rover tras una duna.
  let y = pivot.y + Math.sin(cam.el) * cam.dist;
  for (const f of [0.4, 0.6, 0.8, 1]) y = Math.max(y, pivot.y + (ground(pivot.x + dx * f, pivot.z + dz * f).y + 0.7 - pivot.y) / f);
  camY = camY === null ? y : camY + (y - camY) * k(6);
  camY = Math.max(camY, ground(pivot.x + dx, pivot.z + dz).y + 0.5);
  camera.position.set(pivot.x + dx, camY, pivot.z + dz);
  // Con la cámara baja mira un poco hacia arriba, para que entren el sol y las lunas.
  const down = Math.atan2(camY - pivot.y, flat);
  camera.rotation.set(THREE.MathUtils.lerp(-down, 0.03, THREE.MathUtils.clamp(1 - (down - 0.3) / 0.5, 0, 1)), yaw, 0, 'YXZ');
}

let maxDpr = 1.75;
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  // En ventanas angostas abre el lente para que sol y lunas sigan dentro del cuadro.
  const minH = Math.tan(THREE.MathUtils.degToRad(25));
  camera.fov = Math.max(50, THREE.MathUtils.radToDeg(2 * Math.atan(minH / camera.aspect)));
  camera.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio, maxDpr);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h);
  composer.setPixelRatio(dpr); composer.setSize(w, h);
  dust.resize(h * dpr);
}
addEventListener('resize', resize);
resize();

// Si el equipo no llega a ~45 cuadros por segundo, baja la resolución poco a poco.
let slowT = 0, slowN = 0;
function adapt(raw) {
  if (raw > 0.25) return; // pestaña en pausa
  slowT += raw;
  if (++slowN < 90) return;
  if (slowT / slowN > 1 / 45 && Math.min(devicePixelRatio, maxDpr) > 1) { maxDpr = Math.max(1, Math.min(devicePixelRatio, maxDpr) - 0.25); resize(); }
  slowT = slowN = 0;
}

// Corre la escena hacia el espacio que deja libre el control de misión.
let shift = mission.inset();
function makeRoom(dt) {
  const goal = mission.inset();
  shift = Math.abs(goal - shift) < 0.5 ? goal : shift + (goal - shift) * (1 - Math.exp(-7 * dt));
  if (shift) camera.setViewOffset(innerWidth, innerHeight, -shift, 0, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
}

let frames = 0, before = 0;
renderer.setAnimationLoop((ms) => {
  const t = ms / 1000, dt = THREE.MathUtils.clamp(t - before, 0.001, 0.05);
  if (frames > 30) adapt(t - before);
  before = t;
  rover.update(dt, { drive: axis('KeyW', 'KeyS'), turn: axis('KeyA', 'KeyD') });
  tracks.update(rover.wheels);
  follow(t, dt);
  makeRoom(dt);
  aimSun(rover.state.pos);
  sky.group.position.copy(camera.position);
  sky.update(t);
  dust.update(t, camera.position, rover.state.pos.y);
  grade.uniforms.uTime.value = t;
  // Con una foto cubriendo la pantalla no hace falta dibujar el juego.
  if (!spots.viewer.covering) composer.render();
  spots.update(camera);
  if (++frames === 5) window.__ready = true;
});
// Solo lectura, para npm run check.
window.__mars = { rover, tracks, get frames() { return frames; } };
