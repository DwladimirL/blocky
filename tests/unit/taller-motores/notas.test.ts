// Taller de motores (F21): la gráfica de lo que suena pone cada nota en su sitio.
import { expect, it } from 'vitest';
import { TOPE_HZ, columna, notaHz, techo } from '../../../src/taller-motores/notas';

const FS = 48000;
/** Lo que daría el analizador con un solo tono: 4096 frecuencias hasta 24 000 Hz. */
function tono(hz: number, db = -20): Float32Array {
  const x = new Float32Array(4096).fill(-120);
  x[Math.round((hz * 4096) / (FS / 2))] = db;
  return x;
}
const masFuerte = (c: Uint8ClampedArray) => ((c.indexOf(Math.max(...c)) + 0.5) / c.length) * TOPE_HZ;

it('un V8 a 6000 vueltas explota 400 veces por segundo, y ahí sale su raya', () => {
  expect(notaHz(6000, 4)).toBe(400);
  for (const alto of [60, 200, 400]) expect(Math.abs(masFuerte(columna(tono(notaHz(6000, 4)), FS, alto, -20)) - 400), String(alto)).toBeLessThan(TOPE_HZ / alto + 6);
});

it('lo más fuerte llega arriba, lo que está muy por debajo no se dibuja y el silencio no da valores raros', () => {
  expect(Math.max(...columna(tono(200), FS, 100, -20))).toBe(255);
  expect(Math.max(...columna(tono(200, -80), FS, 100, -20))).toBe(0);
  expect([...columna(new Float32Array(4096).fill(-Infinity), FS, 50, -20)].every((v) => v === 0)).toBe(true);
});

it('el techo sube de golpe y baja despacio', () => {
  expect(techo(-60, tono(100, -10), 0.016)).toBe(-10);
  expect(techo(-10, tono(100, -60), 1)).toBeCloseTo(-13);
  expect(techo(-Infinity, new Float32Array(8).fill(-Infinity), 1)).toBe(-90);
});
