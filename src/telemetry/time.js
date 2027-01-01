// Soles de Perseverance y tiempo de luz entre la Tierra y Marte.
const SOL_MS = 88775244;
// Medianoche local del sol 0 en Jezero: aterrizó el 18-feb-2021 a las 20:55 UTC, 15:54 hora local.
const SOL0 = Date.UTC(2021, 1, 18, 20, 55) - (15.9 / 24) * SOL_MS;
export const solToMs = (sol) => SOL0 + sol * SOL_MS;
export const msToSol = (ms) => (ms - SOL0) / SOL_MS;

// Elementos orbitales aproximados de JPL (1800-2050): valor en J2000 y cambio por siglo.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
const EARTH = { a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], i: [-0.00001531, -0.01294668], L: [100.46457166, 35999.37244981], w: [102.93768193, 0.32327364], o: [0, 0] };
const MARS = { a: [1.52371034, 0.00001847], e: [0.0933941, 0.00007882], i: [1.84969142, -0.00813131], L: [-4.55343205, 19140.30268499], w: [-23.94362959, 0.44441088], o: [49.55953891, -0.29257343] };
const RAD = Math.PI / 180;
const AU_LIGHT_S = 499.004784;

function position(el, ms) {
  const T = (ms / 86400000 + 2440587.5 - 2451545) / 36525;
  const at = (k) => el[k][0] + el[k][1] * T;
  const a = at('a'), e = at('e'), i = at('i') * RAD, o = at('o') * RAD, w = at('w') * RAD - o;
  const M = (((at('L') - at('w')) % 360) + 360) % 360 * RAD;
  let E = M;
  for (let n = 0; n < 8; n++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(o), so = Math.sin(o), ci = Math.cos(i);
  return [(cw * co - sw * so * ci) * x + (-sw * co - cw * so * ci) * y, (cw * so + sw * co * ci) * x + (-sw * so + cw * co * ci) * y, sw * Math.sin(i) * x + cw * Math.sin(i) * y];
}

// Minutos que tarda en llegar a la Tierra la luz que sale de Marte.
export function lightMinutes(ms) {
  const earth = position(EARTH, ms);
  let s = 0;
  for (let n = 0; n < 3; n++) {
    const mars = position(MARS, ms - s * 1000);
    s = Math.hypot(mars[0] - earth[0], mars[1] - earth[1], mars[2] - earth[2]) * AU_LIGHT_S;
  }
  return s / 60;
}
