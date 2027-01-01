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
export function sandMaterial({ track = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  if (track) {
    m.defines.TRACK = '';
    Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  }
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\n#ifdef TRACK\nattribute vec4 aTrack; varying vec4 vT;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;\n#ifdef TRACK\nvT = aTrack;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y); }
        float f2(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 5.0) * 0.28 + n2(p * 4.3 + 9.0) * 0.15 + n2(p * 9.1) * 0.07; }
        // Ondas de viento: cresta afilada, fase deformada para que no sean rectas.
        float sand(vec2 p) {
          float ph = p.y * 7.5 + p.x * 1.6 + (n2(p * 0.35) * 0.5 + n2(p * 0.735 + 5.0) * 0.28 + 0.11) * 16.0;
          float w = 0.5 + 0.5 * sin(ph + 0.6 * sin(ph));
          return w * 0.038;
        }
        float grain(vec2 p) { return n2(p * 24.0) * 0.006 + n2(p * 61.0) * 0.003; }
        #ifdef TRACK
        varying vec4 vT;
        // Surco hundido con bordes levantados y las 48 garras de la rueda (una cada 3,4 cm).
        float rut(float u, float s, float k) {
          float a = abs(u), inside = 1.0 - smoothstep(0.78, 1.02, a);
          float claw = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(s * 182.5 + 1.1 * sin(u * 3.0)));
          return -0.034 * inside + 0.016 * exp(-pow((a - 1.12) / 0.10, 2.0)) + 0.009 * claw * inside * k;
        }
        #endif`)
      .replace('#include <color_fragment>', `
        float tone = f2(vW.xz * 0.045), fine = f2(vW.xz * 1.7);
        diffuseColor.rgb = mix(vec3(0.34, 0.125, 0.052), vec3(0.60, 0.27, 0.12), smoothstep(0.25, 0.75, tone));
        diffuseColor.rgb *= 0.82 + 0.36 * fine;
        #ifdef TRACK
        float tu = abs(vT.x) + (n2(vW.xz * 9.0) - 0.5) * 0.14;
        diffuseColor.rgb *= mix(1.06, 0.66, 1.0 - smoothstep(0.80, 1.05, tu));
        diffuseColor.a = 1.0 - smoothstep(1.08, 1.30, tu);
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        float dist = length(vViewPosition);
        float kR = exp(-dist * 0.022), kG = exp(-dist * 0.13);
        vec2 P = vW.xz; float e = 0.02;
        #ifdef TRACK
        kR *= smoothstep(0.9, 1.2, abs(vT.x));
        #endif
        kR *= smoothstep(0.25, 0.6, f2(P * 0.12 + 3.0));
        vec2 gr = vec2(0.0);
        // De lejos el detalle no se distingue: se omite para no gastar en él.
        if (kR > 0.01) gr += (vec2(sand(P + vec2(e, 0.0)), sand(P + vec2(0.0, e))) - sand(P)) * kR / e;
        if (kG > 0.01) gr += (vec2(grain(P + vec2(e, 0.0)), grain(P + vec2(0.0, e))) - grain(P)) * kG / e;
        #ifdef TRACK
        float kC = 1.0 - smoothstep(0.25, 0.9, fwidth(vT.y) / 0.034);
        float r0 = rut(vT.x, vT.y, kC);
        float du = (rut(vT.x + 0.02, vT.y, kC) - r0) / (0.02 * 0.215);
        float ds = (rut(vT.x, vT.y + 0.003, kC) - r0) / 0.003;
        vec2 dir = normalize(vT.zw);
        gr += vec2(dir.y, -dir.x) * du + dir * ds;
        #endif
        normal = normalize(normal - mat3(viewMatrix) * vec3(gr.x, 0.0, gr.y));`);
  };
  return m;
}

const RINGS = 480, SEG = 840, R = 1500, POW = 2.6;
export function createTerrain(cx, cz) {
  // Malla polar: muy densa cerca del punto de partida y ligera en el horizonte.
  const pos = new Float32Array((RINGS + 1) * (SEG + 1) * 3), idx = [];
  let p = 0;
  for (let i = 0; i <= RINGS; i++) {
    const r = R * Math.pow(i / RINGS, POW);
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      pos[p++] = x; pos[p++] = heightAt(x, z); pos[p++] = z;
      if (i < RINGS && j < SEG) {
        const k = i * (SEG + 1) + j, n = k + SEG + 1;
        idx.push(k, k + 1, n, n, k + 1, n + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Une las normales donde la malla se cierra sobre sí misma.
  const nor = g.attributes.normal, v = new THREE.Vector3(), u = new THREE.Vector3();
  for (let i = 0; i <= RINGS; i++) {
    const a = i * (SEG + 1), b = a + SEG;
    v.fromBufferAttribute(nor, a).add(u.fromBufferAttribute(nor, b)).normalize();
    nor.setXYZ(a, v.x, v.y, v.z); nor.setXYZ(b, v.x, v.y, v.z);
  }
  const mesh = new THREE.Mesh(g, sandMaterial());
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  // Altura y normal exactas de la malla dibujada, para que nada flote ni se hunda.
  const N = nor.array;
  const ground = (x, z, out = {}) => {
    const dx = x - cx, dz = z - cz;
    const i = Math.min(Math.floor(Math.pow(Math.hypot(dx, dz) / R, 1 / POW) * RINGS), RINGS - 1);
    const j = Math.min(Math.floor(((Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1) * SEG), SEG - 1);
    const k = i * (SEG + 1) + j, n = k + SEG + 1;
    for (const [a, b, c] of [[k, k + 1, n], [n, k + 1, n + 1]]) {
      const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3] - ax, bz = pos[b * 3 + 2] - az;
      const ex = pos[c * 3] - ax, ez = pos[c * 3 + 2] - az, det = bx * ez - ex * bz;
      if (Math.abs(det) < 1e-12) continue;
      const wb = ((x - ax) * ez - ex * (z - az)) / det, wc = (bx * (z - az) - (x - ax) * bz) / det, wa = 1 - wb - wc;
      if (a === k && wc + wb > 1) continue;
      const mixv = (arr, o) => arr[a * 3 + o] * wa + arr[b * 3 + o] * wb + arr[c * 3 + o] * wc;
      out.y = mixv(pos, 1); out.nx = mixv(N, 0); out.ny = mixv(N, 1); out.nz = mixv(N, 2);
      return out;
    }
    out.y = heightAt(x, z); out.nx = 0; out.ny = 1; out.nz = 0;
    return out;
  };
  return { mesh, ground };
}
