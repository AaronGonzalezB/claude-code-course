import * as THREE from 'three';
import photos from './photos.json';
import { createViewer } from './viewer.js';

const CAMERAS = {
  Mastcam_Z_cams: ['Mastcam-Z', 'Los ojos con zoom del mástil'],
  NavCams: ['NavCam', 'Mira el camino por delante'],
  hazcams_front: ['Hazcam delantera', 'Vigila el suelo y el brazo'],
  WATSON: ['WATSON', 'La lupa al final del brazo'],
};
const GAP = 34;

// Puntos de luz sobre las cámaras del modelo. Se dibujan en HTML, pegados a la pieza 3D.
export function createSpots(rover, { canvas, onOpen, onClose }) {
  canvas.classList.add('game');
  const body = document.body.classList;
  const viewer = createViewer({
    onOpen() { body.add('shooting'); onOpen(); },
    onClose() { body.remove('shooting'); onClose?.(); },
  });
  rover.root.updateMatrixWorld(true);
  const solid = [];
  rover.root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.material.transparent) solid.push(o); });

  const spots = Object.entries(CAMERAS).map(([part, [name, what]]) => {
    const anchor = new THREE.Object3D();
    anchor.position.copy(rover.root.worldToLocal(new THREE.Box3().setFromObject(rover.root.getObjectByName(part), true).getCenter(new THREE.Vector3())));
    rover.root.add(anchor);
    const el = document.createElement('button');
    el.className = 'spot';
    el.dataset.part = part;
    el.innerHTML = `<i></i><b>${name}<small>${what}</small></b>`;
    el.setAttribute('aria-label', `Tomar foto con ${name}`);
    document.body.append(el);
    el.addEventListener('click', () => {
      el.blur();
      // El juego se acerca a la pieza mientras se cierra el obturador.
      canvas.style.transformOrigin = `${spot.x}px ${spot.y}px`;
      viewer.open({ name, photos: photos[part] });
    });
    viewer.preload(photos[part]);
    const spot = { el, anchor, x: 0, y: 0, world: new THREE.Vector3() };
    return spot;
  });

  const ray = new THREE.Raycaster(), v = new THREE.Vector3();
  let n = 0;
  return {
    viewer,
    update(camera) {
      if (viewer.active) return;
      camera.updateMatrixWorld();
      for (const s of spots) {
        s.anchor.getWorldPosition(s.world);
        v.copy(s.world).project(camera);
        s.x = ((v.x + 1) / 2) * innerWidth; s.y = ((1 - v.y) / 2) * innerHeight;
        s.el.classList.toggle('gone', v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02);
      }
      // Mastcam-Z y NavCam están casi juntas: se separan lo justo para poder elegir una.
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i], b = spots[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= GAP) continue;
        const ny = Math.sqrt(GAP * GAP - dx * dx), push = (ny - Math.abs(dy)) / 2, up = a.world.y >= b.world.y ? 1 : -1;
        a.y -= push * up; b.y += push * up;
      }
      for (const s of spots) s.el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
      // Una pieza por turno: si el rover la tapa, su punto brilla menos.
      if (n++ % 8 === 0) {
        const s = spots[(n >> 3) % spots.length];
        v.copy(s.world).sub(camera.position);
        ray.far = v.length() - 0.22;
        ray.set(camera.position, v.normalize());
        s.el.classList.toggle('behind', ray.intersectObjects(solid, false).length > 0);
      }
    },
  };
}
