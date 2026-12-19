// BL-T11-NUCLEO2: cambios aditivos al contrato `malla.ts` (margenMm, atravesar, veces, PedidoCortarBucle, Atravesar de la cuchilla, centroide) y el motivo
// del hueco encerrado; y la entrada del catálogo exporta las operaciones.
import { describe, expect, it } from 'vitest';
import * as catalogoMalla from '../../../src/catalogo/malla';
import { BLOQUE_MALLA_EJEMPLO, mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza, OperacionCortarBucle, PedidoBoceto, PedidoCortarBucle, PedidoCuchilla, PedidoExtruir, PedidoSubdividir } from '../../../src/contratos/malla';
import { centroideMallaMm, MOTIVO_HUECO_ENCERRADO, MOTIVOS_MALLA, validarMalla } from '../../../src/contratos/malla';
import { mover } from './comun';

/** Dos mallas juntas en una (ids de la segunda corridos). */
function juntar(a: MallaPieza, b: MallaPieza, invertirB = false): MallaPieza {
  const d = a.siguienteId;
  return {
    ...a,
    vertices: [...a.vertices, ...b.vertices.map((v) => ({ id: v.id + d, p: v.p }))],
    caras: [...a.caras, ...b.caras.map((c) => ({ id: c.id + d, v: (invertirB ? [...c.v].reverse() : c.v).map((i) => i + d) }))],
    siguienteId: d + b.siguienteId,
  };
}

describe('contrato malla.ts (aditivo)', () => {
  it('los pedidos aceptan los campos nuevos y el catálogo los usa', () => {
    const extruir: PedidoExtruir = { caras: [10], distanciaMm: -100, margenMm: 50 };
    const boceto: PedidoBoceto = { vista: 'arriba', contornoMm: [[0, 0], [100, 0], [0, 100]], profundidadMm: 10, modo: 'cortar', atravesar: true };
    const sub: PedidoSubdividir = { veces: 2 };
    const bucle: PedidoCortarBucle = { arista: '8-9', cortes: 2 };
    const cuchilla: PedidoCuchilla = { puntos: [], atravesar: { direccion: [0, -1, 0] } };
    const op: OperacionCortarBucle = catalogoMalla.cortarBucle;
    expect(catalogoMalla.extruir(BLOQUE_MALLA_EJEMPLO, extruir).ok).toBe(true);
    expect(catalogoMalla.subdividir(BLOQUE_MALLA_EJEMPLO, sub).ok).toBe(true);
    expect([boceto.atravesar, bucle.cortes, cuchilla.atravesar?.direccion[1], typeof op]).toEqual([true, 2, -1, 'function']);
  });

  it('src/catalogo/malla exporta booleanas, extruir, boceto y poligonal', () => {
    for (const nombre of ['operarBooleana', 'booleanaConSolido', 'extruir', 'barrer', 'boceto', 'biselar', 'cortarBucle', 'subdividir', 'cuchilla', 'caraNueva', 'aMalla'])
      expect(typeof (catalogoMalla as Record<string, unknown>)[nombre], nombre).toBe('function');
  });

  it('una cavidad cerrada dentro de la pieza dice «el hueco quedaría encerrado dentro de la pieza», no «partida en trozos sueltos (2)»', () => {
    const conCavidad = juntar(BLOQUE_MALLA_EJEMPLO, mallaCaja(100, 100, 100), true);
    const v = validarMalla(conCavidad);
    expect(v.ok).toBe(false);
    if (!v.ok) expect([v.problema, v.motivo]).toEqual(['partida', MOTIVO_HUECO_ENCERRADO]);
    // La booleana que la deja (un hueco ciego que no toca ninguna cara).
    const r = catalogoMalla.operarBooleana(BLOQUE_MALLA_EJEMPLO, { tipo: 'restar', otra: mallaCaja(100, 100, 100) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain(MOTIVO_HUECO_ENCERRADO);
  });

  it('dos trozos de verdad sueltos siguen diciendo «partida en trozos sueltos (2)»', () => {
    const v = validarMalla(juntar(BLOQUE_MALLA_EJEMPLO, mover(mallaCaja(100, 100, 100), [1000, 0, 0])));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.motivo).toBe(`${MOTIVOS_MALLA.partida} (2)`);
  });

  it('centroideMallaMm: el centro de una caja corrida, y el de una L con más masa de un lado', () => {
    expect(centroideMallaMm(mover(mallaCaja(200, 100, 50), [150, -20, 10]))).toEqual([150, -20, 10]);
    const r = catalogoMalla.operarBooleana(BLOQUE_MALLA_EJEMPLO, { tipo: 'unir', otra: mover(mallaCaja(500, 500, 500), [500, 0, 0]) });
    if (!r.ok) throw new Error(r.motivo);
    const c = centroideMallaMm(r.malla)!;
    expect(c[0]).toBeCloseTo(250, 6);
    expect(c[1]).toBeCloseTo(0, 6);
    expect(centroideMallaMm({ vertices: [], caras: [] })).toBeNull();
  });
});
