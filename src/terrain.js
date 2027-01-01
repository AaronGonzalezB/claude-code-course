import * as THREE from 'three';

const hash = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; }
  return s;
}
// Duna asimétrica: subida larga a barlovento, caída corta a sotavento.
const ridge = (p) => {
  const t = p - Math.floor(p), k = 0.72;
  const h = t < k ? t / k : (1 - t) / (1 - k);
  return h * h * (3 - 2 * h) * 0.5 + h * 0.5;
};
export function heightAt(x, z) {
  const warp = fbm(x * 0.008, z * 0.008, 3) * 2.4;
  const big = ridge(z * 0.011 + x * 0.006 + warp) * (4 + 10 * noise(x * 0.007 + 40, z * 0.007));
  const mid = ridge(z * 0.04 - x * 0.012 + warp * 0.9) * 1.5;
  const far = THREE.MathUtils.smoothstep(Math.hypot(x, z), 380, 850);
  const peaks = Math.pow(fbm(x * 0.0045 + 7, z * 0.0045 + 3, 5), 2) * 260 * far;
  return big + mid + fbm(x * 0.06, z * 0.06, 3) * 0.9 + peaks;
}
export function createTerrain(cx, cz) {
  // Malla polar: muy densa cerca de la cámara y ligera en el horizonte.
  const rings = 420, seg = 720, R = 1500;
  const pos = new Float32Array((rings + 1) * (seg + 1) * 3), idx = [];
  let p = 0;
  for (let i = 0; i <= rings; i++) {
    const r = 0.5 + R * Math.pow(i / rings, 2.6);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      pos[p++] = x; pos[p++] = heightAt(x, z); pos[p++] = z;
      if (i < rings && j < seg) {
        const k = i * (seg + 1) + j, n = k + seg + 1;
        idx.push(k, k + 1, n, n, k + 1, n + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
        float f2(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 5.0) * 0.28 + n2(p * 4.3 + 9.0) * 0.15 + n2(p * 9.1) * 0.07; }
        // Ondas de viento: cresta afilada, fase deformada para que no sean rectas.
        float sand(vec2 p) {
          float ph = p.y * 7.5 + p.x * 1.6 + f2(p * 0.35) * 16.0;
          float w = 0.5 + 0.5 * sin(ph + 0.6 * sin(ph));
          return w * 0.038 * smoothstep(0.25, 0.6, f2(p * 0.12 + 3.0));
        }
        float grain(vec2 p) { return n2(p * 24.0) * 0.006 + n2(p * 61.0) * 0.003; }`)
      .replace('#include <color_fragment>', `
        float tone = f2(vW.xz * 0.045), fine = f2(vW.xz * 1.7);
        diffuseColor.rgb = mix(vec3(0.34, 0.125, 0.052), vec3(0.60, 0.27, 0.12), smoothstep(0.25, 0.75, tone));
        diffuseColor.rgb *= 0.82 + 0.36 * fine;`)
      .replace('#include <normal_fragment_maps>', `
        float dist = length(vViewPosition);
        float kR = exp(-dist * 0.022), kG = exp(-dist * 0.13);
        vec2 P = vW.xz; float e = 0.02;
        float s0 = sand(P) * kR + grain(P) * kG;
        vec2 gr = vec2(sand(P + vec2(e, 0.0)) * kR + grain(P + vec2(e, 0.0)) * kG - s0,
                       sand(P + vec2(0.0, e)) * kR + grain(P + vec2(0.0, e)) * kG - s0) / e;
        normal = normalize(normal - mat3(viewMatrix) * vec3(gr.x, 0.0, gr.y));`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}
