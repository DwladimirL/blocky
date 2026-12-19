// F11 · BL-T11-OPS-B: cuchilla libre entre puntos de la superficie (en una cara, de cara a cara y cerrada) y cara nueva entre vértices.
import { describe, expect, it } from 'vitest';
import { caraNueva, cuchilla, MOTIVOS_POLIGONAL } from '../../../src/catalogo/malla/operaciones/poligonal';
import { CARA_ARRIBA_CAJA, MALLA_ABIERTA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { normalDeCara } from '../../../src/contratos/malla';
import { B, pos, valida, volumen } from './comun';

describe('cuchilla', () => {
  it('de una arista a la de enfrente en la cara de arriba: la parte en dos, mismo volumen, la cara conserva su id', () => {
    const r = cuchilla(B, { puntos: [{ cara: 10, pMm: [0, 250, -250] }, { cara: 10, pMm: [0, 250, 250] }] });
    const m = valida(r);
    expect(m.caras).toHaveLength(7);
    expect(m.caras.some((c) => c.id === CARA_ARRIBA_CAJA)).toBe(true);
    expect(r.ok && r.nuevas?.vertices?.map((v) => pos(m, v))).toEqual([
      [0, 250, -250],
      [0, 250, 250],
    ]);
    expect(volumen(m)).toBe(125_000_000);
  });
  it('dos puntos dentro de la cara: el corte sigue derecho hasta el borde (aquí, la diagonal: se pega a las esquinas) y los puntos quedan en el corte', () => {
    const m = valida(cuchilla(B, { puntos: [{ cara: 10, pMm: [-100, 250, -100] }, { cara: 10, pMm: [100, 250, 100] }] }));
    expect(m.caras).toHaveLength(7);
    expect(m.vertices).toHaveLength(10);
    expect(m.vertices.filter((v) => v.p[0] === v.p[2] && v.p[1] === 250).map((v) => v.p[0]).sort((a, b) => a - b)).toEqual([-250, -100, 100, 250]);
  });
  it('de la cara de arriba a la de adelante por la arista que las une, y a la de abajo: parte tres caras', () => {
    const m1 = valida(cuchilla(B, { puntos: [{ cara: 10, pMm: [0, 250, 0] }, { cara: 12, pMm: [0, 0, 250] }] }));
    expect(m1.caras).toHaveLength(8);
    const m2 = valida(cuchilla(B, { puntos: [{ cara: 10, pMm: [30, 250, 0] }, { cara: 12, pMm: [0, 0, 250] }, { cara: 11, pMm: [0, -250, 0] }] }));
    expect(m2.caras).toHaveLength(9);
    expect(volumen(m2)).toBe(125_000_000);
  });
  it('cerrada (el último punto es el primero): una vuelta entera alrededor del Bloque en y = 0', () => {
    const r = cuchilla(B, {
      puntos: [
        { cara: 12, pMm: [0, 0, 250] },
        { cara: 8, pMm: [250, 0, 0] },
        { cara: 13, pMm: [0, 0, -250] },
        { cara: 9, pMm: [-250, 0, 0] },
        { cara: 12, pMm: [0, 0, 250] },
      ],
    });
    const m = valida(r);
    expect(m.caras).toHaveLength(10);
    expect(m.vertices.filter((v) => v.p[1] === 0)).toHaveLength(8);
  });
  it('lo que no vale: un punto, un punto fuera de su cara, una cara que no existe', () => {
    expect(cuchilla(B, { puntos: [{ cara: 10, pMm: [0, 250, 0] }] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.cuchillaPocos });
    expect(cuchilla(B, { puntos: [{ cara: 10, pMm: [0, 100, 0] }, { cara: 10, pMm: [0, 250, 100] }] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.cuchillaFuera });
    expect(cuchilla(B, { puntos: [{ cara: 99, pMm: [0, 250, 0] }, { cara: 10, pMm: [0, 250, 100] }] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraNoExiste });
  });
});

describe('cara nueva entre vértices', () => {
  it('tapa un hueco abierto en cualquiera de los dos sentidos, mirando hacia afuera', () => {
    for (const vs of [
      [2, 6, 7, 3],
      [3, 7, 6, 2],
    ]) {
      const r = caraNueva(MALLA_ABIERTA_EJEMPLO, { vertices: vs });
      const m = valida(r);
      const nueva = r.ok ? r.nuevas!.caras![0]! : -1;
      expect(normalDeCara(m, nueva)).toEqual([0, 1, 0]);
      expect(volumen(m)).toBe(125_000_000);
    }
  });
  it('tres vértices de una cara la parten: el triángulo nuevo y el resto con el id de la cara', () => {
    const r = caraNueva(B, { vertices: [2, 6, 7] });
    const m = valida(r);
    expect(m.caras).toHaveLength(7);
    expect(m.caras.find((c) => c.id === CARA_ARRIBA_CAJA)!.v).toHaveLength(3);
    expect(r.ok && r.nuevas?.caras).toHaveLength(1);
  });
  it('lo que no vale: menos de 3, repetidos, un vértice que no existe, una cara que ya está, vértices de caras distintas, fuera de orden', () => {
    expect(caraNueva(B, { vertices: [2, 6] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraPocos });
    expect(caraNueva(B, { vertices: [2, 6, 2] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraPocos });
    expect(caraNueva(B, { vertices: [2, 6, 99] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraVertice });
    expect(caraNueva(B, { vertices: [2, 6, 7, 3] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraYaExiste });
    expect(caraNueva(B, { vertices: [0, 7, 3] })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.caraAtraviesa });
  });
});
