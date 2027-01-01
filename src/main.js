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

const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xffffff, 0.0038);
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 6000);

// La cámara se para en la cresta más alta cercana, para dominar el valle.
let ex = 0, ez = 0;
for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) if (heightAt(x, z) > heightAt(ex, ez)) { ex = x; ez = z; }
const eye = new THREE.Vector3(ex, heightAt(ex, ez) + 2.6, ez);

const sky = createSky();
sky.group.position.copy(eye);
const dust = createDust(eye.x, eye.y, eye.z);

const sun = new THREE.DirectionalLight(0xffb473, 5.2);
sun.target.position.set(ex, eye.y - 4, ez - 50);
sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 220);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 50, bottom: -50, near: 1, far: 420 });
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.radius = 4;
sun.shadow.normalBias = 0.06;
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xffb27a, 0x7a3517, 1.25));
scene.add(sky.group, createTerrain(ex, ez), createRocks(ex, ez), dust.group);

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
      c *= 1.0 - 0.38 * smoothstep(0.35, 0.95, length(vUv - 0.5) * 1.25);
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      gl_FragColor = vec4(c + (g - 0.5) * 0.022, 1.0);
    }`,
});
composer.addPass(grade);

// Arrastrar para mirar, rueda para acercar.
let yaw = 0, pitch = 0.085, tYaw = yaw, tPitch = pitch, zoom = 1, tZoom = 1;
const el = renderer.domElement;
el.style.touchAction = 'none';
el.addEventListener('pointerdown', (e) => el.setPointerCapture(e.pointerId));
el.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  tYaw += e.movementX * 0.0025;
  tPitch = THREE.MathUtils.clamp(tPitch + e.movementY * 0.0025, -0.5, 1.2);
});
el.addEventListener('wheel', (e) => {
  e.preventDefault();
  tZoom = THREE.MathUtils.clamp(tZoom * Math.exp(-e.deltaY * 0.001), 1, 4);
}, { passive: false });

let baseFov = 46;
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  // En ventanas angostas abre el lente para que sol y lunas sigan dentro del cuadro.
  const minH = Math.tan(THREE.MathUtils.degToRad(25));
  baseFov = Math.max(46, THREE.MathUtils.radToDeg(2 * Math.atan(minH / camera.aspect)));
  const dpr = Math.min(devicePixelRatio, 1.75);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h);
  composer.setPixelRatio(dpr); composer.setSize(w, h);
  dust.resize(h * dpr);
}
addEventListener('resize', resize);
resize();

let frames = 0;
renderer.setAnimationLoop((ms) => {
  const t = ms / 1000;
  yaw += (tYaw - yaw) * 0.08; pitch += (tPitch - pitch) * 0.08; zoom += (tZoom - zoom) * 0.08;
  camera.fov = baseFov / zoom;
  camera.updateProjectionMatrix();
  camera.position.set(eye.x + Math.sin(t * 0.07) * 0.5, eye.y + Math.sin(t * 0.11) * 0.12, eye.z);
  camera.rotation.set(pitch + Math.sin(t * 0.09) * 0.004, yaw + Math.sin(t * 0.06) * 0.012, 0, 'YXZ');
  sky.update(t); dust.update(t);
  grade.uniforms.uTime.value = t;
  composer.render();
  if (++frames === 5) window.__ready = true;
});
