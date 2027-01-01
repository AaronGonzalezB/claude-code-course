import './panel.css';
import { msToSol, solToMs } from './time.js';

const RETRY_S = 30;
const date = (sol) => new Date(solToMs(Math.floor(sol) + 0.5)).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const solName = (sol) => `sol ${Math.floor(sol).toLocaleString('es', { useGrouping: 'always' })}`;
const tag = (name, cls, parent) => { const e = document.createElement(name); if (cls) e.className = cls; parent?.append(e); return e; };

// Dibuja cualquier objeto registrado en la API; no sabe nada de Percy ni de la NASA.
export function createPanel(telemetry, hint) {
  const root = tag('aside', '', document.body);
  root.id = 'mission';
  root.setAttribute('aria-label', 'Control de misión');
  root.innerHTML = '<header><h2>Control de misión</h2><span class="key"><kbd>T</kbd>oculta</span></header><div class="when">Esperando señal…</div>';
  const when = root.querySelector('.when');
  const end = msToSol(Date.now());
  const years = [];
  for (let y = 2022; msToSol(Date.UTC(y, 0, 1)) < end; y++) years.push([y, msToSol(Date.UTC(y, 0, 1)) / end]);
  let cursor = null;

  const rows = telemetry.objects.map((object) => {
    const range = telemetry.field(object, 'range');
    const el = tag('section', 'loading', root);
    el.dataset.key = object.identifier.key;
    const top = tag('div', 'top', el), h3 = tag('h3', '', top), out = tag('output', '', top);
    h3.textContent = object.name;
    if (object.live) tag('span', 'live', h3).textContent = 'en vivo';
    out.setAttribute('aria-live', 'off');
    out.textContent = '…';
    const chart = tag('div', 'chart', el), ends = tag('div', 'ends', chart), plot = tag('div', 'plot', chart);
    const text = tag('p', '', el);
    const row = { object, el, data: null, latest: null, lo: 0, hi: 1 };
    let dot, cross;

    const draw = () => {
      const d = row.data, v = d.map((p) => p.value);
      row.hi = Math.max(...v);
      row.lo = range.zero ? 0 : Math.min(...v);
      const x = (p) => ((p.sol / end) * 1000).toFixed(1), y = (p) => (100 - ((p.value - row.lo) / (row.hi - row.lo)) * 100).toFixed(2);
      const line = d.map((p) => `${x(p)} ${y(p)}`).join('L');
      ends.innerHTML = `<span>${range.format(row.hi)}</span><span>${range.format(row.lo)}</span>`;
      plot.innerHTML = `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="${object.name} durante toda la misión: entre ${range.format(Math.min(...v))} y ${range.format(row.hi)} ${range.unit}">
        ${years.map(([, f]) => `<path class="grid" d="M${f * 1000} 0V100"/>`).join('')}<path class="grid" d="M0 100H1000"/>
        <path class="area" d="M${x(d[0])} 100L${line}L${x(d.at(-1))} 100Z"/><path class="curve" d="M${line}"/></svg>`;
      cross = tag('i', 'cross', plot); dot = tag('i', 'dot', plot);
    };
    row.render = () => {
      if (!row.data) return;
      // Al pasar el cursor se muestra el último dato conocido en esa fecha.
      const p = cursor === null ? row.latest : row.data.findLast((q) => q.sol <= cursor) ?? row.data[0];
      out.innerHTML = `${range.format(p.value)} <small>${range.unit}</small>`;
      const phrase = object.explain(p, row.data[0]);
      if (text.textContent !== phrase) text.textContent = phrase;
      dot.style.left = `${(p.sol / end) * 100}%`;
      dot.style.top = `${100 - ((p.value - row.lo) / (row.hi - row.lo)) * 100}%`;
      cross.style.display = cursor === null ? 'none' : '';
      cross.style.left = `${((cursor ?? 0) / end) * 100}%`;
      el.dataset.value = p.value;
      el.dataset.stamp = p.stamp ?? p.sol;
    };
    row.load = async () => {
      try {
        const data = await telemetry.request(object);
        if (!data.length) throw new Error('la respuesta llegó vacía');
        row.data = data;
        row.latest = data.at(-1);
        draw();
        el.className = 'ok';
        telemetry.subscribe(object, (p) => { row.latest = p; row.render(); });
        render();
      } catch (e) {
        el.className = 'error';
        out.textContent = 'Sin señal';
        text.textContent = `No llegaron los datos. Nuevo intento en ${RETRY_S} segundos.`;
        console.error(`Control de misión, ${object.name}: ${e.message}`);
        setTimeout(row.load, RETRY_S * 1000);
      }
    };
    return row;
  });

  const axis = tag('div', 'years', root);
  axis.innerHTML = years.filter(([, f]) => f < 0.95).map(([y, f]) => `<span style="left:${f * 100}%">${y}</span>`).join('');

  function render() {
    rows.forEach((r) => r.render());
    const drive = rows.find((r) => r.data && !r.object.live);
    if (cursor !== null) when.textContent = `${solName(cursor)} · ${date(cursor)}`;
    else if (drive) when.textContent = `Último dato de la NASA: ${solName(drive.latest.sol)}, ${date(drive.latest.sol)}`;
  }

  // Una sola línea de tiempo: señalar una gráfica mueve el cursor en las cuatro.
  const point = (e) => {
    const plot = e.target.closest?.('.plot');
    const box = plot?.getBoundingClientRect();
    const next = box ? Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1) * end : null;
    if (next !== cursor) { cursor = next; render(); }
  };
  root.addEventListener('pointermove', point);
  root.addEventListener('pointerleave', () => { cursor = null; render(); });

  let open = true, fade;
  function toggle() {
    open = !open;
    root.classList.toggle('off', !open);
    root.inert = !open;
    clearTimeout(fade);
    hint.textContent = open ? '' : 'T muestra el control de misión';
    hint.classList.toggle('off', open);
    if (!open) fade = setTimeout(() => hint.classList.add('off'), 3500);
  }
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyT' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) toggle();
  });

  rows.forEach((r) => r.load());
  return {
    // Píxeles que conviene correr la escena para que el rover quede centrado en el espacio libre.
    inset: () => (open && innerWidth >= 900 ? (root.offsetLeft + root.offsetWidth) / 2 : 0),
  };
}
