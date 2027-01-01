// Taller de motores (F21): la gráfica de lo que suena pone cada nota en su sitio.
import { expect, it } from 'vitest';
import { Adelgaza, columna, notaHz, ordenes, seVe, techo, topeHz, trazo } from '../../../src/taller-motores/notas';

const FS = 48000;
const TOPE_HZ = 1000;
/** Lo que daría el analizador con un solo tono: 4096 frecuencias hasta 24 000 Hz. */
function tono(hz: number, db = -20): Float32Array {
  const x = new Float32Array(4096).fill(-120);
  x[Math.round((hz * 4096) / (FS / 2))] = db;
  return x;
}
const masFuerte = (c: Uint8ClampedArray) => ((c.indexOf(Math.max(...c)) + 0.5) / c.length) * TOPE_HZ;

it('un V8 a 6000 vueltas explota 400 veces por segundo, y ahí sale su raya', () => {
  expect(notaHz(6000, 4)).toBe(400);
  for (const alto of [60, 200, 400]) expect(Math.abs(masFuerte(columna(tono(notaHz(6000, 4)), FS, alto, -20, TOPE_HZ)) - 400), String(alto)).toBeLessThan(TOPE_HZ / alto + 6);
});

it('lo más fuerte llega arriba, lo que está muy por debajo no se dibuja y el silencio no da valores raros', () => {
  expect(Math.max(...columna(tono(200), FS, 100, -20, TOPE_HZ))).toBe(255);
  expect(Math.max(...columna(tono(200, -80), FS, 100, -20, TOPE_HZ))).toBe(0);
  expect([...columna(new Float32Array(4096).fill(-Infinity), FS, 50, -20, TOPE_HZ)].every((v) => v === 0)).toBe(true);
});

it('el techo sube de golpe y baja despacio', () => {
  expect(techo(-60, tono(100, -10), 0.016)).toBe(-10);
  expect(techo(-10, tono(100, -60), 1)).toBeCloseTo(-13);
  expect(techo(-Infinity, new Float32Array(8).fill(-Infinity), 1)).toBe(-90);
});

/** Un motor que sube `sube` vueltas por segundo cada segundo, con una nota de cada fuerza en su media vuelta; como lo vería el analizador. */
function motor(giroHz: number, sube: number, notas: Record<number, number>, n = 8192): Float32Array {
  return Float32Array.from({ length: n }, (_, i) => {
    const t = (i - (n - 1) / 2) / FS;
    return Object.entries(notas).reduce((s, [m, v]) => s + v * Math.sin(2 * Math.PI * (Number(m) / 2) * (giroHz * t + 0.5 * sube * t * t) + Number(m)), 0);
  });
}

it('cada nota sale en su línea con su fuerza, también mientras el motor sube a fondo', () => {
  const a = new Adelgaza(FS, 1000);
  for (const [giro, sube] of [[75, 0], [75, 23], [30, 23]] as const) {
    const v = ordenes(a.pasa(motor(giro, sube, { 3: 0.2, 8: 0.5, 13: 0.1 })), a.fs, giro, sube, 20);
    [...v].forEach((x, i) => expect(Math.abs(x - ({ 3: 0.2, 8: 0.5, 13: 0.1 }[i + 1] ?? 0)), `${giro} Hz, media vuelta ${i + 1}`).toBeLessThan(0.02));
  }
});

it('lo agudo no se cuela disfrazado de grave', () => {
  for (const tope of [250, 1000, 2000]) {
    const a = new Adelgaza(FS, tope);
    for (const hz of [2.1 * tope, 3 * tope - 100, 5000]) {
      const y = a.pasa(Float32Array.from({ length: 8192 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / FS)));
      expect(Math.max(...y.map(Math.abs)), `${hz} Hz con tope ${tope}`).toBeLessThan(0.01);
    }
  }
});

it('la gráfica deja sitio a las explosiones y a su armónico, y solo dibuja las notas que se pueden separar', () => {
  expect(topeHz(notaHz(7200, 4))).toBe(1000);
  expect(topeHz(notaHz(2500, 4.5))).toBe(500);
  expect(topeHz(5000)).toBe(2000);
  const dura = 8192 / FS;
  // Un V8 en ralentí: solo las explosiones y las vueltas enteras; a 3000, también las medias.
  expect([1, 2, 3, 8].map((m) => seVe(m, 12, dura, 8))).toEqual([false, true, false, true]);
  expect([1, 2, 3, 8].map((m) => seVe(m, 50, dura, 8))).toEqual([true, true, true, true]);
  expect([trazo(1, 1), trazo(0, 1), trazo(0.001, 1), trazo(1, 0)]).toEqual([1, 0, 0, 0]);
  expect(trazo(0.5, 1)).toBeGreaterThan(trazo(0.25, 1));
});
