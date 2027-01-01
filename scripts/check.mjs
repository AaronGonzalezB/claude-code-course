// Abre la escena en Chrome invisible, revisa el control de misión, maneja el rover,
// guarda capturas y lista los errores.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const url = 'http://localhost:5173/';
const out = 'captures/mars.png';
const WAYPOINTS = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const errors = [], warnings = [];
let server, browser;

const isUp = async () => {
  try { return (await (await fetch(url)).text()).includes('/src/main.js'); } catch { return false; }
};

// La NASA rechaza (403) a los navegadores automáticos como el de esta prueba, aunque no a los
// normales. En vez de disfrazarlo, Node descarga el archivo real y se lo entrega a la página.
async function nasaFile(page) {
  const res = await fetch(WAYPOINTS, { headers: { Origin: 'http://localhost:5173' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`la NASA respondió ${res.status} al pedir el historial de manejos`);
  const cors = res.headers.get('access-control-allow-origin');
  if (cors !== '*') errors.push(`misión: la NASA ya no permite leer el historial desde el navegador (${cors})`);
  const body = await res.text();
  await page.route(WAYPOINTS, (r) => r.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }));
  const list = JSON.parse(body).features.map((f) => f.properties).sort((p, q) => p.sol - q.sol);
  console.log(`NASA: ${list.length} registros, hasta el sol ${list.at(-1).sol} (modificado ${res.headers.get('last-modified')})`);
  return list;
}

// Los 4 datos del control de misión: que carguen, que coincidan con la fuente y que T los oculte.
async function mission(page, last) {
  const KEYS = ['distancia', 'altura', 'inclinacion', 'luz'];
  try {
    await page.waitForFunction((n) => document.querySelectorAll('#mission section.ok').length === n, KEYS.length, { timeout: 25000 });
  } catch { /* abajo se informa cuál falta */ }
  const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#mission section')].map((s) => [s.dataset.key, {
    ok: s.className === 'ok', value: Number(s.dataset.value ?? NaN), stamp: Number(s.dataset.stamp), name: s.querySelector('h3').firstChild.textContent,
    shown: s.querySelector('output').textContent, text: s.querySelector('p').textContent,
    points: (s.querySelector('.curve')?.getAttribute('d').match(/L/g) ?? []).length + 1,
  }])));
  const a = await read();
  for (const k of KEYS) {
    const d = a[k];
    if (!d?.ok || !Number.isFinite(d.value) || !/\d/.test(d.shown)) { errors.push(`misión: «${k}» no cargó`); continue; }
    if (d.points < 100) errors.push(`misión: la gráfica de «${k}» solo tiene ${d.points} puntos`);
    if (d.text.length < 20) errors.push(`misión: «${k}» no explica qué significa`);
    console.log(`Misión: ${d.name} = ${d.shown} (${d.points} puntos). ${d.text}`);
  }
  // Compara lo que se ve con el archivo de la NASA, calculado aparte.
  const expect = {
    distancia: Math.max(...last.map((p) => p.dist_total_m)) / 1000,
    altura: last.findLast((p) => p.elev_geoid > -9999).elev_geoid,
    inclinacion: last.findLast((p) => p.tilt > -9999).tilt,
  };
  for (const [k, v] of Object.entries(expect)) if (!(Math.abs(a[k]?.value - v) < 0.001)) errors.push(`misión: «${k}» muestra ${a[k]?.value} y la NASA dice ${v}`);
  // La luz tarda entre 3 y 22,5 minutos según dónde estén los planetas.
  if (!(a.luz?.value > 3 && a.luz.value < 22.5)) errors.push(`misión: tiempo de luz imposible (${a.luz?.value} min)`);
  await page.waitForTimeout(1300);
  if (!((await read()).luz?.stamp > a.luz?.stamp)) errors.push('misión: el tiempo de luz no se actualiza en vivo');

  const panel = page.locator('#mission');
  await page.screenshot({ path: out });
  console.log(`Captura: ${out}`);
  await page.keyboard.press('t');
  await page.waitForTimeout(900);
  const hidden = !(await panel.isVisible());
  await page.screenshot({ path: 'captures/sin-panel.png' });
  await page.keyboard.press('t');
  await page.waitForTimeout(600);
  const back = await panel.isVisible();
  if (!hidden) errors.push('misión: T no oculta el panel');
  if (!back) errors.push('misión: T no lo vuelve a mostrar');
  if (hidden && back) console.log('Misión: T oculta y vuelve a mostrar el panel');
}

// Clic real en cada cámara del rover: debe abrir una foto de la NASA con sus datos.
async function photos(page) {
  const CAMS = { Mastcam_Z_cams: 'Mastcam-Z', NavCams: 'NavCam', hazcams_front: 'Hazcam delantera', WATSON: 'WATSON' };
  const state = () => page.evaluate(() => {
    const root = document.querySelector('#photo'), img = root.querySelector('img');
    return { open: root.classList.contains('open'), big: root.classList.contains('big'), src: img.currentSrc, w: img.complete ? img.naturalWidth : 0, shown: Math.round(img.getBoundingClientRect().width), title: root.querySelector('h2').textContent };
  });
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 6000 }).then(() => true, () => false);
  let first = true;
  for (const [part, name] of Object.entries(CAMS)) {
    const at = await page.evaluate((p) => {
      const el = document.querySelector(`.spot[data-part="${p}"]`), r = el?.getBoundingClientRect();
      if (!r || el.classList.contains('gone')) return null;
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      return { x, y, hit: document.elementFromPoint(x, y)?.closest('.spot') === el };
    }, part);
    if (!at?.hit) { errors.push(`fotos: el punto de ${name} no se puede tocar`); continue; }
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(250);
    if (!(await page.evaluate((p) => Number(getComputedStyle(document.querySelector(`.spot[data-part="${p}"] b`)).opacity) > 0.9, part))) errors.push(`fotos: ${name} no muestra su nombre al pasar el mouse`);
    if (first) await page.screenshot({ path: 'captures/puntos.png' });
    await page.mouse.click(at.x, at.y);
    if (!(await until(() => document.querySelector('#photo.open img')?.naturalWidth > 1000))) { errors.push(`fotos: ${name} no abrió ninguna foto`); await page.keyboard.press('Escape'); continue; }
    await page.waitForTimeout(first ? 3700 : 500);
    const a = await state();
    if (!new RegExp(`^${name} · sol [\\d.]+ · (hoy|hace \\d+ días?)$`).test(a.title)) errors.push(`fotos: datos incompletos en ${name}: «${a.title}»`);
    console.log(`Foto: ${a.title} (${a.w} px)`);
    if (first) {
      await page.screenshot({ path: 'captures/foto.png' });
      console.log('Captura: captures/foto.png');
      await page.keyboard.press('ArrowRight');
      if (!(await until((src) => document.querySelector('#photo img').currentSrc !== src, a.src))) errors.push('fotos: la flecha no cambia de foto');
      await page.waitForTimeout(500);
      const b = await state();
      await page.mouse.click(800, 400);
      await page.waitForTimeout(200);
      const c = await state();
      if (!c.big || c.shown <= b.shown) errors.push('fotos: el clic no amplía la foto');
      first = false;
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
    if ((await state()).open) errors.push(`fotos: Esc no cierra la foto de ${name}`);
  }
}

// Maneja con el teclado de verdad y comprueba que avance, gire, retroceda y deje huellas.
async function drive(page) {
  const read = () => page.evaluate(() => {
    const { rover, tracks, frames } = window.__mars, s = rover.state;
    return { x: s.pos.x, z: s.pos.z, h: s.heading, v: s.v, tracks: tracks.count, frames, t: performance.now() };
  });
  const hold = async (keys, ms) => {
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(ms);
    const r = await read();
    for (const k of keys) await page.keyboard.up(k);
    return r;
  };
  const a = await read();
  const b = await hold(['w'], 2000);
  const c = await hold(['w', 'a'], 2000);
  await page.screenshot({ path: 'captures/drive.png' });
  console.log('Captura: captures/drive.png');
  const d = await hold(['w', 'd'], 1800);
  const e = await hold(['s'], 2000);
  const moved = Math.hypot(b.x - a.x, b.z - a.z);
  if (moved < 2) errors.push(`manejo: W solo avanzó ${moved.toFixed(2)} m`);
  if (c.h - b.h < 0.2) errors.push('manejo: A no gira a la izquierda');
  if (d.h - c.h > -0.05) errors.push('manejo: D no gira a la derecha');
  if (e.v > -0.5) errors.push('manejo: S no retrocede');
  if (e.tracks <= a.tracks) errors.push('manejo: no quedaron huellas nuevas');
  console.log(`Manejo: avanzó ${moved.toFixed(1)} m con W; ${e.tracks - a.tracks} tramos de huella nuevos`);
  console.log(`Ritmo: ${(((b.frames - a.frames) * 1000) / (b.t - a.t)).toFixed(0)} cuadros por segundo`);
}

try {
  if (!(await isUp())) {
    server = await createServer({ server: { port: 5173, strictPort: true }, logLevel: 'error' });
    await server.listen();
  }
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`consola: ${m.text()}`);
    if (m.type() === 'log') console.log(m.text());
    if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`excepción: ${e.message}`));
  page.on('requestfailed', (r) => errors.push(`petición fallida: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });

  const drives = await nasaFile(page);
  await page.goto(url);
  try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 45000 });
    await page.waitForTimeout(1500);
  } catch { errors.push('la escena no terminó de cargar en 45 s'); }
  await mkdir('captures', { recursive: true });
  if (await page.evaluate(() => window.__ready === true)) {
    await mission(page, drives);
    await photos(page);
    await drive(page);
  }
} catch (e) {
  errors.push(`check: ${e.message}`);
} finally {
  await browser?.close();
  await server?.close();
}

console.log(`Advertencias: ${warnings.length}`);
warnings.forEach((w) => console.log(`  - ${w}`));
console.log(`Errores: ${errors.length}`);
errors.forEach((e) => console.log(`  - ${e}`));
process.exit(errors.length ? 1 : 0);
