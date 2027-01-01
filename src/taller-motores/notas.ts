// Taller de motores (F21) · la gráfica de «Lo que suena»: las notas que siguen a las vueltas, una línea cada una (order tracking), y el velo de lo demás. Puro.

/** Lo más flojo que se dibuja del velo, en decibeles por debajo de lo más fuerte. */
const ALCANCE_DB = 48;
/** Hasta cuánto por debajo de la nota más fuerte se dibuja una línea. */
export const ALCANCE_LINEAS_DB = 36;
/** Hasta dónde puede llegar la gráfica. */
const TOPES = [250, 500, 750, 1000, 1500, 2000] as const;

/** Hasta qué nota se dibuja: que quepan las explosiones de este motor en el corte y su primer armónico. */
export const topeHz = (explosionHz: number): number => TOPES.find((t) => t >= explosionHz * 2.05) ?? TOPES.at(-1)!;

/**
 * Una columna de `alto` puntos, de 0 (nada) a 255 (lo más fuerte), con lo grave en el 0. `db` son los decibeles de cada frecuencia del analizador, que reparte `fs / 2` entre todas;
 * `techoDb` es lo más fuerte que se ha oído en esta muestra.
 */
export function columna(db: Float32Array, fs: number, alto: number, techoDb: number, tope: number, sale = new Uint8ClampedArray(alto)): Uint8ClampedArray {
  const porHz = db.length / (fs / 2);
  for (let j = 0; j < alto; j++) {
    const [a, b] = [(j / alto) * tope * porHz, ((j + 1) / alto) * tope * porHz];
    let v = -Infinity;
    // Angosta: entre dos frecuencias se toma lo que habría en medio. Ancha: la más fuerte, para no perder una raya.
    if (b - a < 1) {
      const i = Math.min(db.length - 2, Math.floor(a));
      v = db[i]! + (db[i + 1]! - db[i]!) * (a - i);
    } else for (let i = Math.floor(a); i < Math.min(db.length, b); i++) v = Math.max(v, db[i]!);
    sale[j] = Number.isFinite(v) ? 255 * Math.min(1, Math.max(0, (v - techoDb + ALCANCE_DB) / ALCANCE_DB)) : 0;
  }
  return sale;
}

/** El techo sube de golpe y baja despacio (3 dB por segundo), para que un petardo no apague la gráfica para siempre. */
export const techo = (antes: number, db: Float32Array, dt: number): number => db.reduce((m, v) => Math.max(m, v), Math.max(-90, antes - 3 * dt));

/** La nota de algo que pasa `veces` en cada vuelta del cigüeñal. */
export const notaHz = (rpm: number, veces: number): number => (rpm / 60) * veces;

/** Se queda con una de cada `k` muestras, quitando antes lo que está arriba de `tope`: lo agudo no se disfraza de grave. */
export class Adelgaza {
  readonly k: number;
  readonly fs: number;
  private readonly taps: Float32Array;
  constructor(fs: number, tope: number) {
    this.k = Math.max(1, Math.floor(fs / (3 * tope)));
    this.fs = fs / this.k;
    const n = 2 * Math.ceil((1.7 * fs) / (0.6 * tope)) + 1;
    const corte = (1.45 * tope) / fs;
    const h = (n - 1) / 2;
    this.taps = Float32Array.from({ length: n }, (_, i) => (i === h ? 2 * corte : Math.sin(2 * Math.PI * corte * (i - h)) / (Math.PI * (i - h))) * (0.54 + 0.46 * Math.cos((Math.PI * (i - h)) / h)));
  }
  /** El centro de lo que sale es el centro de lo que entra. */
  pasa(x: Float32Array): Float32Array {
    const { taps, k } = this;
    const n = Math.max(0, Math.floor((x.length - taps.length) / k) + 1);
    const y = new Float32Array(n);
    const desde = Math.floor((x.length - taps.length - (n - 1) * k) / 2);
    for (let j = 0; j < n; j++) {
      let s = 0;
      const o = desde + j * k;
      for (let i = 0; i < taps.length; i++) s += x[o + i]! * taps[i]!;
      y[j] = s;
    }
    return y;
  }
}

/**
 * Cuánto suena cada media vuelta y sus múltiplos: la entrada 0 es lo que pasa cada dos vueltas, la 1 cada vuelta, la 2 tres veces cada dos… Sigue el giro dentro del propio trozo (`giroHz` vueltas por
 * segundo en el centro, que cambian `sube` por segundo), así una nota que va subiendo sale en su raya y no embarrada entre dos.
 */
export function ordenes(y: Float32Array, fs: number, giroHz: number, sube: number, cuantas: number): Float32Array {
  const n = y.length;
  const sale = new Float32Array(cuantas);
  const [cr, ci, pr, pi] = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  let peso = 0;
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) / fs;
    const a = -Math.PI * (giroHz * t + 0.5 * sube * t * t);
    cr[i] = Math.cos(a);
    ci[i] = Math.sin(a);
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n);
    peso += w;
    pr[i] = y[i]! * w;
  }
  for (let m = 0; m < cuantas; m++) {
    let [sr, si] = [0, 0];
    for (let i = 0; i < n; i++) {
      const [r, q, c, s] = [pr[i]!, pi[i]!, cr[i]!, ci[i]!];
      const x = r * c - q * s;
      const z = r * s + q * c;
      pr[i] = x;
      pi[i] = z;
      sr += x;
      si += z;
    }
    sale[m] = (2 * Math.hypot(sr, si)) / Math.max(1e-9, peso);
  }
  return sale;
}

/** Dos notas más juntas que esto no se distinguen en un trozo de `dura` segundos. */
const seDistinguen = (hz: number, dura: number): boolean => hz >= 2 / dura;

/** ¿Se dibuja la media vuelta número `m` (1, 2, 3…)? A pocas vueltas las notas quedan pegadas: solo van las que se pueden separar. `golpes`: explosiones cada dos vueltas. */
export function seVe(m: number, giroHz: number, dura: number, golpes: number): boolean {
  if (seDistinguen(giroHz / 2, dura)) return true;
  if (seDistinguen(giroHz, dura) && m % 2 === 0) return true;
  return m % golpes === 0;
}

/** De la fuerza de una nota a su trazo, de 0 (no se dibuja) a 1 (la más fuerte). */
export const trazo = (v: number, masFuerte: number): number => (v <= 0 || masFuerte <= 0 ? 0 : Math.max(0, 1 + (20 * Math.log10(v / masFuerte)) / ALCANCE_LINEAS_DB));
