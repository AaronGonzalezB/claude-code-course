// Abre la escena en Chrome invisible, guarda una captura y lista los errores.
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
