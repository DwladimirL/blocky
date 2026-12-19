// F11 · BL-T11-MALLA, criterio 18: convexos de la malla por `convexDecomposition` de Rapier 0.21, guardados en la malla; por encima del tope, casco convexo y
// choque aproximado. `convexosDeMalla` es lo que llamará la física (sin enganchar todavía).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { aMalla, TOPE_CONVEXOS_MALLA } from '../../../src/catalogo/malla';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { choqueDeMalla, mallaBienFormada } from '../../../src/contratos/malla';
import { AVISO_CHOQUE_APROXIMADO, calcularConvexos, convexosDeMalla, mallaConConvexos, mallaEsConvexa } from '../../../src/vehiculo/colliders-malla';
import { BLOQUE, ESCULPIDOS, pieza } from './comun';

beforeAll(async () => {
  await RAPIER.init();
});

const malla = (nombre: string): MallaPieza => {
  const r = aMalla(pieza({ esculpido: ESCULPIDOS[nombre]!() }), BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
};

describe('convexos de la malla', () => {
  it('una malla convexa (Bloque, cortada) es un solo convexo, su casco, sin VHACD', () => {
    expect(mallaEsConvexa(BLOQUE_MALLA_EJEMPLO)).toBe(true);
    const c = calcularConvexos(BLOQUE_MALLA_EJEMPLO, TOPE_CONVEXOS_MALLA);
    expect(c.aproximado).toBe(false);
    expect(c.convexos).toHaveLength(1);
    expect(new Set(c.convexos[0]!.map((p) => p.join(',')))).toEqual(new Set(BLOQUE_MALLA_EJEMPLO.vertices.map((v) => v.p.join(','))));
    expect(mallaEsConvexa(malla('cortadaInclinada'))).toBe(true);
  });
  it('una forma cóncava (en L, hueco pasante) se parte en varios convexos dentro de la pieza', () => {
    for (const nombre of ['enL', 'huecoPasante']) {
      const m = malla(nombre);
      expect(mallaEsConvexa(m)).toBe(false);
      const c = calcularConvexos(m, TOPE_CONVEXOS_MALLA);
      expect(c.aproximado).toBe(false);
      expect(c.convexos.length).toBeGreaterThanOrEqual(2);
      expect(c.convexos.length).toBeLessThanOrEqual(TOPE_CONVEXOS_MALLA);
      for (const cv of c.convexos) {
        expect(cv.length).toBeGreaterThanOrEqual(4);
        // Dentro de la caja de la pieza (con 1 vóxel de margen: 500 mm / 64 ≈ 8 mm).
        for (const p of cv) for (const x of p) expect(Math.abs(x)).toBeLessThanOrEqual(258);
      }
    }
  });
  it('por encima del tope: el casco de toda la malla y choque aproximado', () => {
    const m = malla('huecoPasante');
    const c = calcularConvexos(m, 1);
    expect(c.aproximado).toBe(true);
    expect(c.convexos).toHaveLength(1);
  });
  it('mallaConConvexos los guarda en la malla, cabe en el plano y no cambia la de entrada', () => {
    const m = malla('enL');
    const antes = structuredClone(m);
    const con = mallaConConvexos(m);
    expect(m).toEqual(antes);
    expect(mallaBienFormada(con)).toBe(true);
    expect(choqueDeMalla(con)).toBe('exacto');
    const aprox = mallaConConvexos(m, 1);
    expect([choqueDeMalla(aprox), aprox.choqueAproximado]).toEqual(['aproximado', true]);
    // Volver a calcular sin pasar el tope quita la marca.
    expect(mallaConConvexos(aprox).choqueAproximado).toBeUndefined();
  });
  it('convexosDeMalla da lo que leerá la física: en m, con el aviso si es aproximado', () => {
    expect(convexosDeMalla(pieza())).toBeNull();
    const exacto = convexosDeMalla(pieza({ malla: BLOQUE_MALLA_EJEMPLO }))!;
    expect(exacto.modo).toBe('convexos');
    expect(exacto.aviso).toBeNull();
    expect(exacto.convexos[0]!.every((p) => p.every((x) => Math.abs(x) === 0.25))).toBe(true);
    const aprox = convexosDeMalla(pieza({ malla: mallaConConvexos(malla('huecoPasante'), 1) }))!;
    expect([aprox.modo, aprox.aproximado, aprox.aviso]).toEqual(['envolvente', true, AVISO_CHOQUE_APROXIMADO]);
  });
  it('los convexos guardados se usan tal cual (no recalcula)', () => {
    const fijo = { ...BLOQUE_MALLA_EJEMPLO, convexos: [[[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]]] as MallaPieza['convexos'] };
    expect(convexosDeMalla(pieza({ malla: fijo }))!.convexos).toEqual([[[0, 0, 0], [0.01, 0, 0], [0, 0.01, 0], [0, 0, 0.01]]]);
  });
});
