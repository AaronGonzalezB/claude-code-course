import * as THREE from 'three';

// Dos capas: motas finas cerca de la cámara y velos grandes y tenues a ras de suelo.
function layer({ count, box, size, max, color, alpha, speed, near }) {
  const pos = new Float32Array(count * 3), rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = Math.random();
    rnd[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aR', new THREE.BufferAttribute(rnd, 1));
  const uniforms = { uTime: { value: 0 }, uPx: { value: 900 }, uC: { value: new THREE.Vector3() } };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime, uPx; uniform vec3 uC; attribute float aR; varying float vA;
      void main() {
        vec3 box = vec3(${box.map((b) => b.toFixed(1)).join(',')});
        vec3 f = fract(position + vec3(uTime * ${speed.toFixed(4)} * (0.6 + aR), 0.02 * sin(uTime * 0.4 + aR * 40.0), 0.0) - uC / box);
        vec4 mv = viewMatrix * vec4(uC + (f - 0.5) * box, 1.0);
        float d = -mv.z;
        vec3 edge = smoothstep(0.0, 0.15, f) * smoothstep(1.0, 0.85, f);
        vA = edge.x * edge.y * edge.z * smoothstep(${near[0].toFixed(1)}, ${near[1].toFixed(1)}, d) * (0.4 + 0.6 * aR);
        gl_PointSize = min(uPx * ${size.toFixed(4)} * (0.5 + aR) / max(d, 0.1), ${max.toFixed(1)});
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(${color}, vA * ${alpha} * pow(max(1.0 - r, 0.0), 1.6));
      }`,
  }));
  pts.frustumCulled = false;
  return { pts, uniforms };
}

export function createDust() {
  const group = new THREE.Group();
  const motes = layer({ count: 2600, box: [60, 9, 60], size: 0.032, max: 9, color: 'vec3(1.5, 0.95, 0.52)', alpha: '0.4', speed: 0.02, near: [0.8, 4] });
  const veils = layer({ count: 130, box: [420, 14, 420], size: 26, max: 500, color: 'vec3(0.95, 0.52, 0.25)', alpha: '0.10', speed: 0.008, near: [25, 70] });
  group.add(veils.pts, motes.pts);
  return {
    group,
    // Las dos capas se repiten alrededor de la cámara, así que nunca se acaban.
    update(t, cam, groundY) {
      motes.uniforms.uC.value.set(cam.x, groundY + 2, cam.z);
      veils.uniforms.uC.value.set(cam.x, groundY - 1, cam.z);
      motes.uniforms.uTime.value = veils.uniforms.uTime.value = t; },
    resize(px) { motes.uniforms.uPx.value = veils.uniforms.uPx.value = px; },
  };
}
