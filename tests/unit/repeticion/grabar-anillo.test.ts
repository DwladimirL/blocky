// BL-T15-GRABAR (D-130): el anillo de poses. Da la vuelta sin perder el orden, devuelve lo que se escribió, baja a 30 muestras por segundo sin reservar más y,
// si tampoco cabe, deja de grabar.
import { describe, expect, it } from 'vitest';
import { DURACION_REPETICION_S, TOPE_REPETICION_BYTES } from '../../../src/contratos/repeticion';
import { Anillo, desenrollar, MUESTRAS_A_60, ranurasQueCaben, type MedidasAnillo } from '../../../src/manejo/repeticion/grabadora';

const anillo = (m: Partial<MedidasAnillo> = {}) => new Anillo({ objetos: 0, cuerpos: 1, cuerposMax: 1, canales: 1, ...m });

/** Graba un paso: cada pose y el canal llevan el número del paso. */
function grabar(a: Anillo, paso: number, cuerpos = 1, corte = false): boolean {
  if (!a.empezar(cuerpos, corte)) return false;
  for (let i = 0; i < cuerpos; i++) {
    const p = a.desdeCuerpos + i;
    a.posiciones.set([paso, i, 0.1], p * 3);
    a.rotaciones.set([0, 0, 0, 1], p * 4);
  }
  a.canales[a.desdeCanales] = paso;
  return true;
}
const pasos = (a: Anillo) => Array.from({ length: a.cuantas }, (_, k) => Math.round(a.tiempo(k) * 60));
/** Cada muestra trae lo que se escribió en su paso, en la pose y en el canal. */
function sinMezclas(a: Anillo): void {
  pasos(a).forEach((p, k) => {
    expect(a.canal(k, 0)).toBe(p);
    for (let i = 0; i < a.cuerposEn(k); i++) {
      const d = (a.desde(k) + a.nObjetos + i) * 3;
      expect([a.posiciones[d], a.posiciones[d + 1]]).toEqual([p, i]);
    }
  });
}

describe('el anillo de poses', () => {
  it('da la vuelta sin perder el orden: quedan los últimos 10 s, seguidos', () => {
    const a = anillo();
    for (let i = 0; i < 2000; i++) grabar(a, i);
    expect(a.cuantas).toBe(MUESTRAS_A_60);
    expect(pasos(a)).toEqual(Array.from({ length: MUESTRAS_A_60 }, (_, k) => 2000 - MUESTRAS_A_60 + k));
    sinMezclas(a);
    expect(a.finS - a.inicioS).toBeCloseTo(DURACION_REPETICION_S, 9);
    expect(a.finS).toBeCloseTo(1999 / 60, 9);
  });

  it('ida y vuelta de una pose: la posición exacta (también a 100 km) y el giro a la precisión de un Float32', () => {
    const a = anillo({ objetos: 1, cuerpos: 2, cuerposMax: 2 });
    a.empezar(2);
    const pos = [100_000.123456789, 1 / 3, -7.25];
    const giro = [0.1, -0.2, 0.3, Math.sqrt(1 - 0.14)];
    a.posiciones.set(pos, (a.desdeCuerpos + 1) * 3);
    a.rotaciones.set(giro, (a.desdeCuerpos + 1) * 4);
    const p = a.desde(0) + a.nObjetos + 1;
    expect([...a.posiciones.subarray(p * 3, p * 3 + 3)]).toEqual(pos);
    a.rotaciones.subarray(p * 4, p * 4 + 4).forEach((x, i) => expect(x).toBeCloseTo(giro[i]!, 6));
  });

  it('busca un instante entre dos muestras; en un corte no interpola', () => {
    const a = anillo();
    for (let i = 0; i < 10; i++) grabar(a, i, 1, i === 5);
    expect(a.buscar(2.25 / 60)).toEqual({ k: 2, alfa: expect.closeTo(0.25, 9) });
    expect(a.buscar(4.9 / 60)).toEqual({ k: 4, alfa: 0 });
    expect(a.buscar(5 / 60).k).toBe(5);
    expect(a.buscar(99)).toEqual({ k: 9, alfa: 0 });
    expect(a.buscar(-1)).toEqual({ k: 0, alfa: 0 });
  });

  it('baja a 30 por segundo cuando se suelta más de lo que cabe, en la misma memoria y sin perder el orden; antes y después de dar la vuelta', () => {
    const canales = 1;
    const tope = 1_000_000;
    const caben = ranurasQueCaben(MUESTRAS_A_60, canales, tope);
    // En un paso par y en uno impar, y con el anillo a medias y lleno.
    for (const cuando of [100, 101, 1500, 1501]) {
      const a = anillo({ canales, topeBytes: tope, cuerpos: 2, cuerposMax: 10 * caben });
      expect(a.cadaPasos).toBe(1);
      const bytes = a.bytes;
      const memoria = a.posiciones;
      for (let i = 0; i < cuando; i++) grabar(a, i, 2, i === cuando - 1);
      for (let i = cuando; i < cuando + 41; i++) {
        expect(grabar(a, i, caben + 5)).toBe(true);
        // El último paso siempre está, aunque se grabe uno de cada dos.
        expect(pasos(a).at(-1)).toBe(i);
      }
      expect(a.cadaPasos).toBe(2);
      expect(a.bytes).toBe(bytes);
      expect(a.posiciones).toBe(memoria);
      sinMezclas(a);
      const p = pasos(a);
      for (let k = 1; k < p.length; k++) expect(p[k]! - p[k - 1]!).toBeGreaterThan(0);
      for (let k = 1; k < p.length; k++) expect(p[k]! - p[k - 1]!).toBeLessThanOrEqual(3);
      // El corte no se pierde aunque su muestra se vaya: hay uno, en ella o en la que le sigue.
      const cortes = p.filter((_, k) => a.esCorte(k));
      expect(cortes).toHaveLength(1);
      expect(cortes[0]! - (cuando - 1)).toBeLessThanOrEqual(2);
      for (let i = cuando + 41; i < cuando + 2000; i++) grabar(a, i, caben + 5);
      sinMezclas(a);
      expect(a.finS - a.inicioS).toBeCloseTo(DURACION_REPETICION_S, 9);
    }
  });

  it('nunca reserva más de 8 MB: 60 por segundo hasta 300 cuerpos o más, 30 hasta el doble, y con más no graba', () => {
    const uno = anillo({ cuerpos: 300, cuerposMax: 1500 });
    expect([uno.cabe, uno.cadaPasos]).toEqual([true, 1]);
    const dos = anillo({ cuerpos: 600, cuerposMax: 1500 });
    expect([dos.cabe, dos.cadaPasos]).toEqual([true, 2]);
    const no = anillo({ cuerpos: 700, cuerposMax: 1500 });
    expect([no.cabe, no.empezar(700), no.cuantas]).toEqual([false, false, 0]);
    for (const a of [uno, dos, no]) expect(a.bytes).toBeLessThanOrEqual(TOPE_REPETICION_BYTES);
  });

  it('si en plena prueba deja de caber también a 30, para de grabar', () => {
    const a = anillo({ topeBytes: 200_000, cuerpos: 1, cuerposMax: 1000 });
    for (let i = 0; i < 100; i++) grabar(a, i);
    expect(grabar(a, 100, 1000)).toBe(false);
    expect([a.cabe, a.cuantas, a.finS]).toEqual([false, 0, 0]);
    expect(grabar(a, 101)).toBe(false);
  });

  it('desenrolla el ángulo de un motor que da más de una vuelta por paso', () => {
    // 6 000 rpm: 600° por paso; el ciclo es de 720°.
    let a = 0;
    for (let i = 1; i <= 50; i++) a = desenrollar(a, 590, (i * 600) % 720, 720);
    expect(a).toBeCloseTo(30_000, 6);
  });
});
