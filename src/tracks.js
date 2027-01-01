import * as THREE from 'three';
import { sandMaterial } from './terrain.js';

// Huellas: cintas pegadas al suelo que usan el mismo material de arena con relieve propio.
const MAX = 24000, STEP = 0.12, HALF = 0.215, EDGE = 1.35, COLS = [-EDGE, 0, EDGE];

export function createTracks(ground) {
  const pos = new THREE.BufferAttribute(new Float32Array(MAX * 18), 3);
  const nor = new THREE.BufferAttribute(new Float32Array(MAX * 18), 3);
  const trk = new THREE.BufferAttribute(new Float32Array(MAX * 24), 4); // u, distancia, dirección xz
  const idx = new Uint32Array(MAX * 12);
  for (let s = 0; s < MAX; s++) {
    for (let c = 0; c < 2; c++) {
      const a = s * 6 + c;
      idx.set([a, a + 3, a + 1, a + 3, a + 4, a + 1], s * 12 + c * 6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('aTrack', trk);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(g, sandMaterial({ track: true }));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  let next = 0, used = 0;
  const last = [], hit = {};
  const row = (x, z, dx, dz, dist) => ({
    x, z, dx, dz, dist,
    pts: COLS.map((u) => {
      const px = x + dz * u * HALF, pz = z - dx * u * HALF;
      ground(px, pz, hit);
      return [px, hit.y + 0.012, pz, hit.nx, hit.ny, hit.nz];
    }),
  });
  const write = (a, b) => {
    const v0 = next * 6;
    [a, b].forEach((r, k) => r.pts.forEach((p, c) => {
      const v = v0 + k * 3 + c;
      pos.setXYZ(v, p[0], p[1], p[2]);
      nor.setXYZ(v, p[3], p[4], p[5]);
      trk.setXYZW(v, COLS[c], r.dist, r.dx, r.dz);
    }));
    for (const t of [pos, nor, trk]) { t.addUpdateRange(v0 * t.itemSize, 6 * t.itemSize); t.needsUpdate = true; }
    next = (next + 1) % MAX;
    used = Math.min(used + 1, MAX);
    g.setDrawRange(0, used * 12);
  };

  return {
    mesh,
    get count() { return used; },
    update(wheels) {
      wheels.forEach((w, i) => {
        let p = last[i];
        if (!p) { last[i] = { x: w.cx, z: w.cz, dist: 0 }; return; }
        const mx = w.cx - p.x, mz = w.cz - p.z, d = Math.hypot(mx, mz);
        if (d < STEP) return;
        const dx = mx / d, dz = mz / d;
        // Primer tramo o cambio de sentido: la cinta empieza de nuevo para no retorcerse.
        if (!p.pts || p.dx * dx + p.dz * dz < 0.3) p = row(p.x, p.z, dx, dz, p.dist);
        const r = row(w.cx, w.cz, dx, dz, p.dist + d);
        write(p, r);
        last[i] = r;
      });
    },
  };
}
