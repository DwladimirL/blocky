// BL-T15-GRABAR (D-131): los sucesos. Ir atrás los deshace, lo que sale de los 10 s queda en el estado base, y las marcas de la barra.
import { describe, expect, it } from 'vitest';
import { SESION_CLIMA_INICIAL } from '../../../src/contratos/clima';
import { CursorSucesos, Sucesos } from '../../../src/manejo/repeticion/eventos';

const nuevos = () => new Sucesos(new Map([['a', 0], ['b', 0], ['c', 1]]), SESION_CLIMA_INICIAL);
const NADA = { cuerpos: [], abolladuras: [], clima: null };

describe('los sucesos de la repetición', () => {
  it('un suceso se deshace al ir atrás y se rehace al ir adelante', () => {
    const s = nuevos();
    s.cuerpo(2, 'b', 2);
    s.seSolto(2, ['b']);
    s.abolladura(3, 'a', 0.4, [0, 0, 0.25]);
    const otro = { ...SESION_CLIMA_INICIAL };
    s.clima(4, otro);
    const c = new CursorSucesos(s);
    expect(c.irA(5)).toEqual(NADA);
    const atras = c.irA(1);
    expect(atras.cuerpos).toEqual([['b', 0]]);
    expect(atras.abolladuras).toEqual([['a', null]]);
    expect(atras.clima).toBe(SESION_CLIMA_INICIAL);
    expect(c.irA(1.5)).toEqual(NADA);
    expect(c.irA(2).cuerpos).toEqual([['b', 2]]);
    expect(c.irA(3).abolladuras).toEqual([['a', { abolladura: 0.4, punto: [0, 0, 0.25] }]]);
    expect(c.irA(4).clima).toBe(otro);
  });

  it('saltar por encima de varios golpes da solo el último estado, y pasar por uno que se anula no da nada', () => {
    const s = nuevos();
    for (let i = 1; i <= 5; i++) s.abolladura(i, 'a', i / 10, [0, 0, 0]);
    s.cuerpo(2, 'b', 2);
    s.reaparicion(6, (p) => (p === 'c' ? 1 : 0));
    const c = new CursorSucesos(s);
    expect(c.irA(0)).toEqual(NADA);
    expect(c.irA(5).abolladuras).toEqual([['a', { abolladura: 0.5, punto: [0, 0, 0] }]]);
    const alFinal = c.irA(7);
    expect(alFinal.abolladuras).toEqual([['a', null]]);
    expect(alFinal.cuerpos).toEqual([['b', 0]]);
  });

  it('lo que sale de los 10 s se suma al estado base: la repetición empieza con lo que ya estaba roto', () => {
    const s = nuevos();
    s.cuerpo(1, 'b', 2);
    s.abolladura(1, 'b', 0.3, [0, 0, 0]);
    s.abolladura(8, 'b', 0.6, [0, 0, 0]);
    s.podar(5);
    expect(s.lista).toHaveLength(1);
    const c = new CursorSucesos(s);
    const r = c.irA(5);
    expect(r.cuerpos).toEqual([]);
    expect(r.abolladuras).toEqual([['b', { abolladura: 0.3, punto: [0, 0, 0] }]]);
    expect(s.estadoActual().cuerpoDe.get('b')).toBe(2);
  });

  it('un roce seguido no llena la lista: los golpes de una pieza a menos de 0,1 s se juntan', () => {
    const s = nuevos();
    for (let i = 0; i < 600; i++) s.abolladura(i / 60, 'a', (i + 1) / 600, [0, 0, 0]);
    expect(s.lista.length).toBeLessThanOrEqual(101);
    expect(s.estadoActual().abolladuras.get('a')!.abolladura).toBe(1);
  });

  it('las marcas van en orden, desde el principio de lo grabado; las casi juntas son una; reaparecer no cuenta como abollarse', () => {
    const s = nuevos();
    s.seSolto(12, ['a']);
    s.seSolto(12.1, ['b']);
    s.abolladura(13, 'c', 0.2, [0, 0, 0]);
    s.reaparicion(14, () => 0);
    expect(s.marcas(10, 5)).toEqual([
      { tipo: 'se-solto', instanteS: 2, piezas: ['a', 'b'] },
      { tipo: 'se-abollo', instanteS: 3, piezas: ['c'] },
      { tipo: 'reaparicion', instanteS: 4, piezas: [] },
    ]);
  });
});
