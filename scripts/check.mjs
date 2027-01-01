// Abre la escena en Chrome invisible, maneja el rover, guarda capturas y lista los errores.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const url = 'http://localhost:5173/';
const out = 'captures/mars.png';
const errors = [], warnings = [];
let server, browser;

const isUp = async () => {
  try { return (await (await fetch(url)).text()).includes('/src/main.js'); } catch { return false; }
};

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

  await page.goto(url);
  try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 45000 });
    await page.waitForTimeout(1500);
  } catch { errors.push('la escena no terminó de cargar en 45 s'); }
  await mkdir('captures', { recursive: true });
  await page.screenshot({ path: out });
  console.log(`Captura: ${out}`);
  if (await page.evaluate(() => window.__ready === true)) await drive(page);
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
