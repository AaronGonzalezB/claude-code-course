import { lightMinutes, msToSol, solToMs } from './time.js';

const WAYPOINTS = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const MARATHON = 42.195;
const num = (v, digits = 0) => v.toLocaleString('es', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always' }).replace('-', '−');
const clock = (min) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const sol = { key: 'sol', name: 'Sol', hints: { domain: 1 } };
const objects = [
  {
    key: 'distancia', type: 'percy.manejo', name: 'Distancia recorrida',
    measure: { source: 'dist_total_m', scale: 0.001, unit: 'km', format: (v) => num(v, 2), zero: true },
    explain: ({ value, sol }) => {
      const years = num((sol * 1.02749) / 365.25, 1);
      return value >= MARATHON
        ? `Es más que una maratón completa (42,2 km), en ${years} años.`
        : `Es el ${num((value / MARATHON) * 100)} % de una maratón, en ${years} años.`;
    },
  },
  {
    key: 'altura', type: 'percy.manejo', name: 'Altura del terreno',
    measure: { source: 'elev_geoid', unit: 'm', format: (v) => num(v) },
    explain: ({ value }, first) => {
      const d = value - first.value;
      const where = Math.abs(d) < 1 ? 'a la altura de donde aterrizó' : `${num(Math.abs(d))} m más ${d > 0 ? 'arriba' : 'abajo'} de donde aterrizó`;
      return `Percy está ${where}. El cero es el «nivel del mar» de Marte.`;
    },
  },
  {
    key: 'inclinacion', type: 'percy.manejo', name: 'Inclinación',
    measure: { source: 'tilt', unit: '°', format: (v) => num(v, 1), zero: true },
    explain: ({ value }) => value < 2
      ? 'Está casi plano, como estacionado en una calle normal.'
      : `Está ladeado como en una rampa que sube ${num(Math.tan((value * Math.PI) / 180) * 100)} cm por cada metro.`,
  },
  {
    key: 'luz', type: 'percy.luz', name: 'Tiempo de luz a Marte', live: true,
    measure: { source: 'minutes', unit: 'min', format: clock, zero: true },
    explain: ({ value, sent }) => {
      if (sent === undefined) return 'Eso tardaba una orden en llegar a Percy, y otro tanto su respuesta.';
      const left = value - sent;
      if (left > 0) return `La orden que enviaste al abrir el juego le llega a Percy en ${clock(left)}.`;
      return left > -value
        ? `Tu orden ya llegó a Percy. Su respuesta llega a la Tierra en ${clock(left + value)}.`
        : 'Tu orden fue y volvió. Por eso Percy toma muchas decisiones solo.';
    },
  },
];

export function PercyPlugin() {
  return (telemetry) => {
    for (const { key, measure, ...rest } of objects) {
      telemetry.addObject({
        identifier: { namespace: 'percy', key }, ...rest,
        telemetry: { values: [sol, { key: 'value', name: rest.name, hints: { range: 1 }, ...measure }] },
      });
    }

    // Proveedor 1: historial de manejos de la NASA. Una sola descarga sirve a las tres medidas.
    let drives = null;
    const load = async () => {
      const res = await fetch(WAYPOINTS, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`La NASA respondió ${res.status}`);
      return (await res.json()).features.map((f) => f.properties).sort((a, b) => a.sol - b.sol);
    };
    telemetry.addProvider({
      supportsRequest: (o) => o.type === 'percy.manejo',
      async request(o) {
        drives ??= load().catch((e) => { drives = null; throw e; });
        const { source, scale = 1 } = telemetry.field(o, 'range');
        let top = 0;
        return (await drives)
          // -9999 es «sin dato». A mitad de un manejo la NASA deja el acumulado en 0: tampoco es una medida.
          .filter((p) => Number.isFinite(p[source]) && p[source] > -9999)
          .filter((p) => source !== 'dist_total_m' || (p[source] >= top && ((top = p[source]), true)))
          .map((p) => ({ sol: p.sol, value: p[source] * scale }));
      },
    });

    // Proveedor 2: tiempo de luz, calculado aquí mismo con las órbitas de los dos planetas.
    const opened = Date.now();
    telemetry.addProvider({
      supportsRequest: (o) => o.type === 'percy.luz',
      async request() {
        const end = msToSol(Date.now()), out = [];
        for (let s = 0; s < end; s += 5) out.push({ sol: s, value: lightMinutes(solToMs(s)) });
        return out;
      },
      supportsSubscribe: (o) => o.type === 'percy.luz',
      subscribe(o, callback) {
        const tick = () => {
          const now = Date.now();
          callback({ sol: msToSol(now), value: lightMinutes(now), sent: (now - opened) / 60000, stamp: now });
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
      },
    });
  };
}
