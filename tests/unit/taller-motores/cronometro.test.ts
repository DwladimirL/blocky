// «Manejar» (F21): el cronómetro de raya a raya, la mejor vuelta de cada motor y cuánto se le va ganando.
import { describe, expect, it } from 'vitest';
import { CLAVE_VUELTAS, Cronometro, META_M, contra, enOrden, enReloj, guardarVuelta, leerVueltas, type Vuelta } from '../../../src/taller-motores/manejar/cronometro';

const LARGO = 1000;
const DT = 1 / 60;
/** Anda a una velocidad (o a la que diga cada metro) hasta un metro, desde donde iba. */
function anda(k: Cronometro, de: number, a: number, v: number | ((s: number) => number)): { vueltas: Vuelta[]; s: number } {
  const vueltas: Vuelta[] = [];
  let s = de;
  while (s < a) {
    s += (typeof v === 'number' ? v : v(s)) * DT;
    const x = k.avanzar(DT, s);
    if (x) vueltas.push(x);
  }
  return { vueltas, s };
}
const almacen = (x: string | null = null) => ({ getItem: () => x, setItem: (_: string, v: string) => void (x = v), ver: () => x });

describe('el cronómetro', () => {
  it('no corre hasta cruzar la raya, y cierra la vuelta al milésimo aunque la raya caiga en medio de un cuadro', () => {
    const k = new Cronometro(LARGO);
    k.poner(30);
    expect(anda(k, 30, META_M - 1, 37).vueltas).toEqual([]);
    expect(k.vaS).toBeNull();
    k.poner(30);
    const { vueltas } = anda(k, 30, META_M + 2 * LARGO + 5, 37);
    expect(vueltas).toHaveLength(2);
    for (const v of vueltas) expect(v.s).toBeCloseTo(LARGO / 37, 6);
    expect(vueltas[0]!.contraS).toBeNull();
    expect(vueltas[1]!.contraS).toBeCloseTo(0, 6);
    expect(k.ultimaS).toBe(vueltas[1]!.s);
  });
  it('a media vuelta dice cuánto le gana a la mejor, y solo la cambia si es más rápida', () => {
    const k = new Cronometro(LARGO);
    k.poner(0);
    let { s } = anda(k, 0, META_M + LARGO, 40);
    // Más rápido la primera mitad y más lento la segunda.
    s = anda(k, s, META_M + LARGO + 500, 50).s;
    expect(k.contraS).toBeCloseTo(500 / 50 - 500 / 40, 1);
    const lenta = anda(k, s, META_M + 2 * LARGO, 25).vueltas[0]!;
    expect(lenta.contraS).toBeCloseTo(10 + 20 - 25, 1);
    expect(k.mejor!.s).toBeCloseTo(25, 5);
    const rapida = anda(k, META_M + 2 * LARGO, META_M + 3 * LARGO, 50).vueltas[0]!;
    expect(rapida.contraS!).toBeLessThan(-4.9);
    expect(k.mejor!.s).toBe(rapida.s);
  });
  it('salir de la raya para atrás, o que lo pongan en otra parte, no cuenta', () => {
    const k = new Cronometro(LARGO);
    k.poner(0);
    anda(k, 0, META_M + 20, 20);
    expect(k.vaS).toBeGreaterThan(0.9);
    k.avanzar(DT, META_M - 1);
    expect(k.vaS).toBeNull();
    anda(k, META_M - 1, META_M + 300, 20);
    k.poner(0);
    expect(k.vaS).toBeNull();
  });
});

describe('las mejores vueltas guardadas', () => {
  it('vuelven iguales, una por motor y de la más rápida a la más lenta', () => {
    const a = almacen();
    expect(guardarVuelta(a, 'Uno', { s: 130.12345, pasos: [1, 2] })).toBe(true);
    guardarVuelta(a, 'Dos', { s: 120, pasos: [1] });
    guardarVuelta(a, 'Uno', { s: 125, pasos: [3] });
    expect(enOrden(leerVueltas(a))).toEqual([['Dos', { s: 120, pasos: [1] }], ['Uno', { s: 125, pasos: [3] }]]);
  });
  it('con 41 motores olvida la más lenta, nunca la que se acaba de hacer', () => {
    const a = almacen();
    for (let i = 0; i < 40; i++) guardarVuelta(a, `m${i}`, { s: 100 + i, pasos: [] });
    guardarVuelta(a, 'lento', { s: 999, pasos: [] });
    const l = leerVueltas(a);
    expect(l.size).toBe(40);
    expect([l.has('lento'), l.has('m39'), l.has('m0')]).toEqual([true, false, true]);
  });
  it('sin almacén, con basura o con el almacén lleno, no truena', () => {
    expect(leerVueltas(null).size).toBe(0);
    for (const x of ['{', '7', '[null,{"nombre":"a"},{"nombre":"b","s":-1,"pasos":[]},{"nombre":"c","s":9,"pasos":["x"]}]']) expect(leerVueltas(almacen(x)).size).toBe(0);
    const lleno = { getItem: () => null, setItem: () => { throw new Error(CLAVE_VUELTAS); } };
    expect(guardarVuelta(lleno, 'a', { s: 1, pasos: [] })).toBe(false);
  });
  it('se leen como en un reloj', () => {
    expect(enReloj(127.449)).toBe('2:07,45');
    expect(enReloj(59.996)).toBe('1:00,00');
    expect(enReloj(5.04, 1)).toBe('0:05,0');
    expect([contra(0.421), contra(-1.2)]).toEqual(['+0,42', '−1,20']);
  });
});
