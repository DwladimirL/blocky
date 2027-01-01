// «Manejar» (F21): los gatillos con resistencia. Sin mando de verdad: se comprueba byte por byte cada efecto.
import { describe, expect, it } from 'vitest';
import { Gatillos, SUELTO, duro, efectos, tiembla } from '../../../src/entrada/manejar-gatillos';

describe('los gatillos con resistencia', () => {
  it('los efectos van en once números: el tipo, qué tramos, su fuerza de tres en tres bits y cuántas veces por segundo', () => {
    // Del tramo 8 al fondo, con la fuerza mayor: tramos 8 y 9, y siete en cada uno.
    expect(duro([0, 0, 0, 0, 0, 0, 0, 0, 8, 8])).toEqual([0x21, 0, 3, 0, 0, 0, 0x3f, 0, 0, 0, 0]);
    expect(duro([1, 2, 0, 0, 0, 0, 0, 0, 0, 0])).toEqual([0x21, 3, 0, 0b001000, 0, 0, 0, 0, 0, 0, 0]);
    expect(tiembla(9, 1, 11)).toEqual([0x26, 0, 2, 0, 0, 0, 0, 0, 0, 11, 0]);
    expect([duro(Array(10).fill(0)), tiembla(0, 0, 20), tiembla(0, 5, 0)]).toEqual([SUELTO, SUELTO, SUELTO]);
    for (const e of [duro(Array(10).fill(8)), tiembla(0, 8, 40)]) {
      expect(e).toHaveLength(11);
      expect(e.every((b) => Number.isInteger(b) && b >= 0 && b < 256)).toBe(true);
    }
  });
  it('el freno es duro, más al fondo, y pulsa con el antibloqueo; el gas tiembla solo si las ruedas patinan y va pisado', () => {
    const parejo = efectos({ abs: false, patinaMs: 0, gas: 1 });
    expect([parejo.freno[0], parejo.gas[0]]).toEqual([0x21, 0x21]);
    const frena = efectos({ abs: true, patinaMs: 0, gas: 0 });
    expect([frena.freno[0], frena.freno[9], frena.gas]).toEqual([0x26, 11, parejo.gas]);
    expect(efectos({ abs: false, patinaMs: 6, gas: 1 }).gas[0]).toBe(0x26);
    expect(efectos({ abs: false, patinaMs: 6, gas: 0 }).gas).toEqual(parejo.gas);
  });
  it('un aviso ya ido aguanta un momento: el antibloqueo que entra y sale en cada cuadro no lo hace saltar', () => {
    const g = new Gatillos();
    for (let i = 0; i < 60; i++) {
      const q = g.avanzar(1 / 60, { abs: i % 3 === 0, patinaMs: i % 4 ? 0 : 5, gas: 1 });
      expect([q.freno[0], q.gas[0]]).toEqual([0x26, 0x26]);
    }
    let q = g.avanzar(0, { abs: false, patinaMs: 0, gas: 1 });
    for (let i = 0; i < 20; i++) q = g.avanzar(1 / 60, { abs: false, patinaMs: 0, gas: 1 });
    expect([q.freno[0], q.gas[0]]).toEqual([0x21, 0x21]);
  });
});
