import * as THREE from 'three';

const dirFrom = (azDeg, elDeg) => {
  const a = THREE.MathUtils.degToRad(azDeg), e = THREE.MathUtils.degToRad(elDeg);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};
export const SUN_DIR = dirFrom(-20, 11);
const v3 = (v) => `vec3(${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)})`;

// Color del aire según la dirección: lo comparten cielo, niebla y lunas para que todo funda bien.
const AIR = /* glsl */ `
vec3 airColor(vec3 d) {
  float up = max(d.y, 0.0);
  float c = max(dot(d, ${v3(SUN_DIR)}), 0.0);
  vec3 col = mix(vec3(0.66, 0.285, 0.098), vec3(0.27, 0.098, 0.032), 1.0 - exp(-up * 2.6));
  col += vec3(0.85, 0.38, 0.12) * pow(c, 7.0) * 0.34;
  col += vec3(1.0, 0.50, 0.19) * pow(c, 60.0) * 0.45;
  return col;
}`;
const NOISE = /* glsl */ `
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float f3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 11.0; a *= 0.5; } return s; }`;

// La niebla de three usa un color plano; aquí toma el color del aire en esa dirección.
Object.assign(THREE.ShaderChunk, {
  fog_pars_vertex: '#ifdef USE_FOG\nvarying vec3 vFogRay;\n#endif',
  fog_vertex: '#ifdef USE_FOG\nvFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif',
  fog_pars_fragment: `#ifdef USE_FOG\nuniform vec3 fogColor;\nuniform float fogDensity;\nvarying vec3 vFogRay;\n${AIR}\n#endif`,
  fog_fragment: `#ifdef USE_FOG
    float fogD = length(vFogRay);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor(vFogRay / fogD), 1.0 - exp(-fogD * fogDensity));
  #endif`,
});

export function createSky() {
  const group = new THREE.Group();
  const uTime = { value: 0 };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 64, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uTime },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform float uTime; ${AIR} ${NOISE}
      void main() {
        vec3 d = normalize(vD);
        vec3 col = airColor(d);
        float up = max(d.y, 0.0);
        // Bandas de polvo alargadas por el viento
        vec3 q = vec3(d.x * 2.2 + uTime * 0.004, d.y * 15.0, d.z * 2.2);
        float band = f3(q + f3(q * 0.7) * 1.6);
        float veil = smoothstep(0.40, 0.75, band) * smoothstep(0.55, 0.08, up) * smoothstep(0.0, 0.07, up);
        col *= 1.0 + (veil - 0.25) * 0.42;
        float ang = acos(clamp(dot(d, ${v3(SUN_DIR)}), -1.0, 1.0));
        col += vec3(1.0, 0.60, 0.28) * 0.8 * exp(-ang * 30.0);
        col += vec3(14.0, 10.5, 6.8) * smoothstep(0.0265, 0.0235, ang);
        gl_FragColor = vec4(col, 1.0);
      }`,
    }),
  );
  // Se dibuja después del terreno: así no se calcula el cielo que queda tapado.
  dome.renderOrder = 1;
  group.add(dome);

  const moon = (dir, radiusDeg, scale, seed) => {
    const D = 2400, r = D * Math.tan(THREE.MathUtils.degToRad(radiusDeg));
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(r, 96, 64),
      new THREE.ShaderMaterial({
        depthWrite: false,
        // Luz con algo de relleno frontal: el sol real dejaría solo un filo iluminado.
        uniforms: { uL: { value: SUN_DIR.clone().addScaledVector(dir, -0.95).normalize() }, uS: { value: seed } },
        vertexShader: `varying vec3 vP, vN, vW; uniform float uS; ${NOISE}
          void main() {
            vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal);
            vec3 p = position * (0.90 + 0.22 * n3(vP * 1.7 + uS));
            vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: `varying vec3 vP, vN, vW; uniform vec3 uL; uniform float uS; ${AIR} ${NOISE}
          float craters(vec3 p) {
            float h = 0.0;
            for (int k = 0; k < 3; k++) {
              vec3 q = p * (2.3 * pow(2.0, float(k))) + uS; vec3 i = floor(q);
              for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
                vec3 g = i + vec3(a, b, c);
                vec3 o = g + 0.2 + 0.6 * vec3(h3(g), h3(g + 7.1), h3(g + 13.7));
                float R = 0.25 + 0.3 * h3(g + 3.3), t = length(q - o) / R;
                h += (-0.9 * smoothstep(1.0, 0.1, t) + 0.35 * smoothstep(0.28, 0.0, abs(t - 1.0))) * R / pow(2.0, float(k));
              }
            }
            return h;
          }
          float H(vec3 p) { return craters(p) + 0.12 * f3(p * 5.0 + uS); }
          void main() {
            vec3 p = normalize(vP); float e = 0.02, h = H(p);
            vec3 g = vec3(H(p + vec3(e,0,0)) - h, H(p + vec3(0,e,0)) - h, H(p + vec3(0,0,e)) - h) / e;
            vec3 n = normalize(vN - 0.06 * (g - p * dot(g, p)));
            float lit = smoothstep(-0.15, 1.1, dot(n, uL));
            vec3 air = airColor(normalize(vW - cameraPosition));
            vec3 rock = vec3(0.95, 0.60, 0.36) * (0.75 + 0.5 * f3(p * 3.0 + uS));
            gl_FragColor = vec4(air * 0.72 + rock * lit * (0.8 + 0.45 * clamp(h, -0.6, 0.4)), 1.0);
          }`,
      }),
    );
    m.position.copy(dir).multiplyScalar(D);
    m.scale.set(...scale);
    m.renderOrder = 2;
    group.add(m);
    return m;
  };
  const phobos = moon(dirFrom(15, 19), 2.5, [1.16, 0.94, 1], 3.7);
  phobos.rotation.z = 0.4;
  const deimos = moon(dirFrom(1.5, 23), 0.95, [1.1, 0.95, 1], 21.3);
  deimos.rotation.z = -0.3;

  return { group, update: (t) => { uTime.value = t; } };
}
