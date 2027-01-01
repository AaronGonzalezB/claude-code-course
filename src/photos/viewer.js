import './photos.css';

const BASE = `${import.meta.env.BASE_URL}photos/`;
const DAY = 86400000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function age(taken, now = Date.now()) {
  const days = Math.floor((now - Date.parse(taken)) / DAY);
  return days < 1 ? 'hoy' : `hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

// Diafragma de ocho láminas. open = 1 deja ver todo; open = 0 lo cierra.
function drawIris(canvas, open) {
  const w = (canvas.width = innerWidth), h = (canvas.height = innerHeight), g = canvas.getContext('2d');
  if (open >= 1) return;
  const N = 8, far = Math.hypot(w, h), r = (far / 2) * 1.09 * open, turn = (1 - open) * 1.1;
  const v = Array.from({ length: N }, (_, i) => { const a = turn + (i / N) * Math.PI * 2; return [w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, a]; });
  for (let i = 0; i < N; i++) {
    const [x, y, a] = v[i], [x2, y2, a2] = v[(i + 1) % N];
    // Cada lámina sale del borde del hueco y se prolonga hasta fuera de la pantalla.
    const t = a + Math.PI / 2 + Math.PI / N, t2 = a2 + Math.PI / 2 + Math.PI / N;
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x + Math.cos(t) * far, y + Math.sin(t) * far);
    g.lineTo(x2 + Math.cos(t2) * far, y2 + Math.sin(t2) * far); g.lineTo(x2, y2);
    g.closePath();
    const s = 20 + 9 * Math.cos(a - 2.2);
    g.fillStyle = `rgb(${s + 7},${s},${s - 4})`; g.fill();
    g.strokeStyle = '#4b382c'; g.lineWidth = 1.5; g.stroke();
  }
}
const sweep = (canvas, from, to, ms) => new Promise((done) => {
  const t0 = performance.now();
  const step = () => {
    const k = Math.min((performance.now() - t0) / ms, 1);
    drawIris(canvas, from + (to - from) * (k * k * (3 - 2 * k)));
    if (k < 1) requestAnimationFrame(step); else done();
  };
  step();
});

// Clic mecánico: dos golpes cortos de ruido, sin archivos de sonido.
let audio;
function click() {
  try {
    audio ??= new AudioContext();
    for (const [at, gain, freq] of [[0, 0.16, 2600], [0.085, 0.11, 1700]]) {
      const n = audio.sampleRate * 0.035, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-7 * i) / n);
      const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = gain;
      src.connect(f).connect(g).connect(audio.destination); src.start(audio.currentTime + at);
    }
  } catch { /* sin sonido, la foto igual se toma */ }
}

export function createViewer({ onOpen, onClose }) {
  const root = document.createElement('div');
  root.id = 'photo';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Foto de Perseverance');
  root.innerHTML = `<div class="room"><div class="frame"><img alt=""></div><div class="info"><div><h2></h2><p class="text"></p></div><div class="how"></div></div>
    <button class="prev" aria-label="Foto anterior"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="next" aria-label="Foto siguiente"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    <button class="close" aria-label="Volver al juego"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <canvas></canvas><div class="flash"></div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const iris = $('canvas'), flash = $('.flash'), h2 = $('h2'), text = $('.text'), how = $('.how');
  let img = $('img'), cam = null, at = 0, active = false, busy = false, run = 0;

  const cache = new Map();
  const load = (p) => {
    if (!cache.has(p.file)) {
      const i = new Image();
      i.src = BASE + p.file;
      cache.set(p.file, i.decode().then(() => i).catch(() => { cache.delete(p.file); return null; }));
    }
    return cache.get(p.file);
  };

  function zoom(on, e) {
    root.classList.toggle('big', on);
    img.style.transform = img.style.width = '';
    if (on) pan(e);
  }
  // Ampliada, la foto llena la pantalla y se recorre moviendo el mouse.
  function pan(e) {
    const k = Math.max(innerWidth / img.naturalWidth, innerHeight / img.naturalHeight, 1) * 1.25;
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    img.style.width = `${w}px`;
    img.style.transform = `translate(${(innerWidth - w) * (e.clientX / innerWidth)}px, ${(innerHeight - h) * (e.clientY / innerHeight)}px)`;
  }

  async function shoot(first) {
    const id = ++run, p = cam.photos[at];
    busy = true;
    click();
    if (!calm.matches) await sweep(iris, 1, 0, first ? 230 : 130);
    const [picture] = await Promise.all([load(p), wait(50)]);
    if (id !== run) return;
    zoom(false);
    const fresh = picture ? picture.cloneNode() : new Image();
    fresh.alt = p.text;
    fresh.className = 'reveal';
    fresh.style.setProperty('--dev', first ? '3.2s' : '1.7s');
    img.replaceWith(fresh);
    img = fresh;
    h2.innerHTML = `${cam.name} <span>· sol ${p.sol.toLocaleString('es', { useGrouping: 'always' })} · ${age(p.taken)}</span>`;
    text.textContent = picture ? p.text : 'Esta foto no llegó. Prueba con otra.';
    how.innerHTML = `Foto ${at + 1} de ${cam.photos.length} · ← → más fotos · clic para ampliar · Esc vuelve al juego<br>${p.credit}`;
    root.classList.add('open');
    if (!calm.matches) {
      flash.animate([{ opacity: 1 }, { opacity: 0.85, offset: 0.15 }, { opacity: 0 }], { duration: first ? 900 : 450, easing: 'ease-out' });
      await sweep(iris, 0, 1, first ? 260 : 150);
    }
    if (id !== run) return;
    busy = false;
    for (const d of [1, -1]) load(cam.photos[(at + d + cam.photos.length) % cam.photos.length]);
  }
  function open(camera) {
    if (active) return;
    active = true; cam = camera; at = 0;
    root.classList.add('on');
    onOpen();
    shoot(true);
  }
  function close() {
    run++;
    active = busy = false;
    drawIris(iris, 1);
    zoom(false);
    root.classList.remove('open', 'on');
    onClose();
  }
  const step = (d) => { if (!busy) { at = (at + d + cam.photos.length) % cam.photos.length; shoot(false); } };

  root.addEventListener('click', (e) => {
    if (e.target === img && img.naturalWidth) zoom(!root.classList.contains('big'), e);
    else if (e.target.closest('.prev')) step(-1);
    else if (e.target.closest('.next')) step(1);
    else if (e.target.closest('.close')) close();
  });
  root.addEventListener('pointermove', (e) => { if (root.classList.contains('big')) pan(e); });
  // Mientras hay una foto abierta, el teclado es de la foto y no del rover.
  addEventListener('keydown', (e) => {
    if (!active) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
  }, true);

  return { open, preload: (photos) => load(photos[0]), get active() { return active; }, get covering() { return root.classList.contains('open') && !busy; } };
}
