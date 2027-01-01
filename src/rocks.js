import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, fbm } from './terrain.js';

// Azar con semilla: el paisaje es idéntico en cada carga.
let seed = 20261;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Esfera recortada por planos al azar: da caras talladas como basalto roto.
function rockGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const geo = mergeVertices(g, 1e-4), p = geo.attributes.position, v = new THREE.Vector3();
  const planes = Array.from({ length: 13 }, () => ({
    n: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), d: 0.52 + rnd() * 0.3,
  }));
  const o = rnd() * 50;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of planes) { const k = v.dot(n) - d; if (k > 0) v.addScaledVector(n, -k * 0.93); }
    const r = 1 + (fbm(v.x * 3 + o, v.y * 3 + o, 4) + fbm(v.y * 3 + o, v.z * 3 + o, 4) + fbm(v.z * 3 + o, v.x * 3 + o, 4) - 1.41) * 0.17;
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createRocks(cx, cz, ground, isClear) {
  const colliders = [];
  const block = (x, z, s) => { if (s > 0.3) colliders.push({ x, z, r: s * 0.85 }); };
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const o = new THREE.Object3D(), c = new THREE.Color();
  const scatter = (count, detail, size, near, far, shadow = true) => {
    const variants = 5, per = Math.ceil(count / variants);
    for (let k = 0; k < variants; k++) {
      const mesh = new THREE.InstancedMesh(rockGeometry(detail), mat, per);
      for (let i = 0; i < per; i++) {
        let x, z, tries = 0;
        do {
          const a = rnd() * Math.PI * 2, r = near + (far - near) * Math.pow(rnd(), 1.4);
          x = cx + Math.sin(a) * r; z = cz - Math.cos(a) * r;
        } while (noise(x * 0.07 + 11, z * 0.07 + 5) < 0.55 && ++tries < 12);
        const s = size();
        o.position.set(x, ground(x, z).y + s * 0.12, z);
        o.rotation.set((rnd() - 0.5) * 0.7, rnd() * 6.28, (rnd() - 0.5) * 0.7);
        o.scale.set(s * (0.85 + rnd() * 0.5), s * (0.6 + rnd() * 0.35), s * (0.85 + rnd() * 0.4));
        if (s > 0.1 && isClear(x, z)) o.scale.setScalar(0); else block(x, z, s);
        o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, c.setRGB(0.25, 0.115, 0.065).multiplyScalar(0.7 + rnd() * 0.7));
      }
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  };
  scatter(4500, 1, () => 0.03 + rnd() ** 3 * 0.14, 2, 60);
  scatter(650, 4, () => 0.15 + rnd() ** 3 * 0.75, 7, 120);
  scatter(60, 10, () => 1 + rnd() ** 2 * 2.2, 22, 190);

  // Peñascos colocados a mano para componer el primer plano.
  for (const [dx, dz, s, ry] of [[6.2, -13, 1.5, 0.4], [8.6, -14.5, 0.8, 2.1], [4.3, -12, 0.45, 4], [-9.5, -19, 1.2, 1.2], [14, -30, 2.6, 3]]) {
    const m = new THREE.Mesh(rockGeometry(18), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.25, 0.115, 0.065), roughness: 0.95, flatShading: true }));
    m.position.set(cx + dx, ground(cx + dx, cz + dz).y + s * 0.18, cz + dz);
    m.scale.set(s * 1.2, s * 0.85, s); m.rotation.set(0.15, ry, 0.1);
    m.castShadow = m.receiveShadow = true;
    block(cx + dx, cz + dz, s);
    group.add(m);
  }
  // Zona lejana a la que ahora se puede llegar manejando.
  scatter(1800, 2, () => 0.06 + rnd() ** 3 * 0.5, 60, 290, false);
  return { group, colliders };
}
