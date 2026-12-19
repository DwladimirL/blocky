// F12 (BL-T12-CINTA): el dibujo de la cinta (`src/render/cinta.ts`, contrato visual `Cinta.md`): chevrones que corren con la lona, al revés con «Atrás»,
// quietos sin `?f12`, y los atributos de `.bl-cinta`.
import { describe, expect, it } from 'vitest';
import { atributosCinta, DIBUJO_CINTA, DibujoCinta, posicionesChevrones } from '../../../../src/render/cinta';
import { MEDIDAS_CINTA_M } from '../../../../src/catalogo';

describe('chevrones', () => {
  it('uno cada ≈ 1 celda, todos dentro de la lona, y se desplazan con vuelta por el otro extremo', () => {
    const z0 = posicionesChevrones(2, 0);
    expect(z0).toEqual([-0.75, -0.25, 0.25, 0.75]);
    const z1 = posicionesChevrones(2, 0.1);
    expect(z1.map((z) => +z.toFixed(6))).toEqual([-0.65, -0.15, 0.35, 0.85]);
    const vuelta = posicionesChevrones(2, 0.4);
    expect(vuelta.map((z) => +z.toFixed(6))).toEqual([-0.85, -0.35, 0.15, 0.65]);
    for (const d of [-3.3, -0.01, 0, 0.26, 7.9]) for (const z of posicionesChevrones(2, d)) expect(Math.abs(z)).toBeLessThanOrEqual(1);
    expect(posicionesChevrones(0, 0)).toEqual([]);
    expect(posicionesChevrones(0.3, 0)).toHaveLength(1);
  });

  it('DibujoCinta corre a la velocidad de la lona, gira los chevrones con «Atrás» y no se mueve quieta', () => {
    const d = new DibujoCinta(MEDIDAS_CINTA_M, 1);
    expect(d.estado.zs).toEqual(posicionesChevrones(2, 0));
    d.avanzar(0.1);
    expect(d.estado.zs.map((z) => +z.toFixed(6))).toEqual([-0.65, -0.15, 0.35, 0.85]);
    d.ponerVelocidad(-1);
    expect(d.sentido).toBe('atras');
    expect(d.estado.giroY).toBeCloseTo(Math.PI, 12);
    d.avanzar(0.1);
    expect(d.estado.zs.map((z) => +z.toFixed(6))).toEqual([-0.75, -0.25, 0.25, 0.75]);
    d.ponerQuieta(true);
    const antes = d.estado.zs;
    d.avanzar(1);
    expect(d.estado.zs).toEqual(antes);
    expect(d.estado.quieta).toBe(true);
    d.reiniciar();
    expect(d.estado.zs).toEqual(posicionesChevrones(2, 0));
    expect(d.estado.yLonaM).toBeCloseTo(MEDIDAS_CINTA_M[1] / 2 - DIBUJO_CINTA.espesorLonaM / 2, 12);
    d.liberar();
  });

  it('atributosCinta: data-corre probando con ?f12, data-quieta sin ella, y el sentido', () => {
    expect(atributosCinta(1, { quieta: false, probando: true })).toEqual({ 'data-sentido': 'adelante', 'data-corre': '' });
    expect(atributosCinta(-1, { quieta: false, probando: true })).toEqual({ 'data-sentido': 'atras', 'data-corre': '' });
    expect(atributosCinta(1, { quieta: false, probando: false })).toEqual({ 'data-sentido': 'adelante' });
    expect(atributosCinta(1, { quieta: true, probando: true })).toEqual({ 'data-sentido': 'adelante', 'data-quieta': '' });
  });
});
