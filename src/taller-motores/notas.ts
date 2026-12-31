// Taller de motores (F21) · la gráfica de «Lo que suena»: una columna por instante, de grave a aguda, y las líneas que siguen a las vueltas. Puro.

/** Hasta dónde llega la gráfica: ahí están el cuerpo y el grito de casi todos los motores. */
export const TOPE_HZ = 1000;
/** Lo más flojo que se dibuja, en decibeles por debajo de lo más fuerte. */
const ALCANCE_DB = 48;

/**
 * Una columna de `alto` puntos, de 0 (nada) a 255 (lo más fuerte), con lo grave en el 0. `db` son los decibeles de cada frecuencia del analizador, que reparte `fs / 2` entre todas;
 * `techoDb` es lo más fuerte que se ha oído en esta muestra.
 */
export function columna(db: Float32Array, fs: number, alto: number, techoDb: number, sale = new Uint8ClampedArray(alto)): Uint8ClampedArray {
  const porHz = db.length / (fs / 2);
  for (let j = 0; j < alto; j++) {
    const [a, b] = [(j / alto) * TOPE_HZ * porHz, ((j + 1) / alto) * TOPE_HZ * porHz];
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
