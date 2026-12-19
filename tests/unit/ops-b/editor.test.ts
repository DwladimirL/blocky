// F11 · BL-T11-OPS-B: la entrada pura del editor (src/editor/malla/poligonal.ts): pasa a malla una vez, vista previa con masa y volumen antes y después,
// espejo en X = 0 dentro de la pieza y en la gemela, y selección limpia después de operar (D-101).
import { describe, expect, it } from 'vitest';
import { AVISO_PASO_A_MALLA } from '../../../src/catalogo/malla';
import { BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import type { SeleccionSubelemento } from '../../../src/contratos/seleccion';
import type { OperacionPoligonal } from '../../../src/editor/malla/poligonal';
import {
  aplicarPoligonal,
  AVISO_SIN_REFLEJO,
  bucleDePieza,
  mallaParaGemela,
  operarMalla,
  seleccionTrasOperacion,
  TIPOS_OPERACION_POLIGONAL,
  vistaPreviaPoligonal,
} from '../../../src/editor/malla/poligonal';
import { B, BLOQUE, pieza, valida, volumen } from './comun';

const V0 = 125_000_000;

describe('aplicar una operación poligonal a una pieza', () => {
  it('la primera la pasa a malla con el aviso; la pieza de entrada no cambia', () => {
    const p = pieza();
    const antes = structuredClone(p);
    const r = aplicarPoligonal(p, BLOQUE, { tipo: 'biselar', pedido: { aristas: ['2-3'], anchoMm: 50, segmentos: 1 } });
    expect(p).toEqual(antes);
    expect(r.ok && [r.pasoAMalla, r.avisos]).toEqual([true, [AVISO_PASO_A_MALLA]]);
    expect(r.ok && volumen(r.pieza.malla!)).toBe(V0 - 625_000);
  });
  it('las cinco operaciones pasan por la misma entrada y dejan una malla válida', () => {
    expect(TIPOS_OPERACION_POLIGONAL).toHaveLength(5);
    const p = pieza({ malla: structuredClone(BLOQUE_MALLA_EJEMPLO) });
    const ops = [
      { tipo: 'biselar', pedido: { aristas: ['2-3'], anchoMm: 20, segmentos: 3 } },
      { tipo: 'cortarBucle', pedido: { arista: '2-3' } },
      { tipo: 'subdividir', pedido: { caras: [10] } },
      { tipo: 'cuchilla', pedido: { puntos: [{ cara: 10, pMm: [0, 250, -250] }, { cara: 10, pMm: [0, 250, 250] }] } },
      { tipo: 'caraNueva', pedido: { vertices: [2, 6, 7] } },
    ] as OperacionPoligonal[];
    for (const op of ops) {
      const r = aplicarPoligonal(p, BLOQUE, op);
      expect(r.ok, op.tipo).toBe(true);
      if (r.ok) expect(r.pasoAMalla).toBe(false);
    }
  });
  it('un motivo deja la pieza igual (no cabe)', () => {
    const r = aplicarPoligonal(pieza(), BLOQUE, { tipo: 'biselar', pedido: { aristas: ['2-3', '3-7', '6-7', '2-6'], anchoMm: 300, segmentos: 1 } });
    expect(r).toMatchObject({ ok: false, codigo: 'no-cabe' });
  });
});

describe('vista previa: masa y volumen antes y después', () => {
  it('el bisel baja volumen y masa; los triángulos suben', () => {
    const v = vistaPreviaPoligonal(pieza(), BLOQUE, { tipo: 'biselar', pedido: { aristas: ['2-3'], anchoMm: 50, segmentos: 1 } });
    expect(v.antes!.cifras.volumenM3).toBeCloseTo(0.125, 9);
    expect(v.despues!.cifras.volumenM3).toBeCloseTo(0.124375, 9);
    expect(v.despues!.cifras.masaKg!).toBeLessThan(v.antes!.cifras.masaKg!);
    expect(v.despues!.cifras.masaKg! / v.antes!.cifras.masaKg!).toBeCloseTo(0.124375 / 0.125, 9);
    expect(v.despues!.cifras.triangulos).toBeGreaterThan(v.antes!.cifras.triangulos);
    expect(v.despues!.hoja.map((c) => c.unidad)).toEqual(['L', 'kg', 'triángulos', 'convexos']);
  });
  it('subdividir, cortar un bucle y la cuchilla no cambian masa ni volumen', () => {
    for (const op of [
      { tipo: 'subdividir', pedido: {} },
      { tipo: 'cortarBucle', pedido: { arista: '2-3', cortes: 2 } },
      { tipo: 'cuchilla', pedido: { puntos: [{ cara: 10, pMm: [0, 250, -250] }, { cara: 10, pMm: [0, 250, 250] }] } },
    ] as OperacionPoligonal[]) {
      const v = vistaPreviaPoligonal(pieza(), BLOQUE, op);
      expect(v.despues!.cifras.masaKg, op.tipo).toBeCloseTo(v.antes!.cifras.masaKg!, 9);
      expect(v.despues!.cifras.volumenM3, op.tipo).toBeCloseTo(v.antes!.cifras.volumenM3!, 12);
    }
  });
  it('si no se aplica, sin «después» y con el motivo', () => {
    const v = vistaPreviaPoligonal(pieza(), BLOQUE, { tipo: 'subdividir', pedido: { caras: [999] } });
    expect(v.resultado.ok).toBe(false);
    expect(v.despues).toBeUndefined();
    expect(v.antes).not.toBeNull();
  });
});

describe('espejo (D-92)', () => {
  it('en una pieza centrada en X = 0: biselar una arista de la derecha bisela también la de la izquierda', () => {
    const r = operarMalla(B, { tipo: 'biselar', pedido: { aristas: ['3-7'], anchoMm: 50, segmentos: 1 } }, { espejo: true });
    expect(volumen(valida(r))).toBe(V0 - 2 * 625_000);
    const sin = operarMalla(B, { tipo: 'biselar', pedido: { aristas: ['3-7'], anchoMm: 50, segmentos: 1 } });
    expect(volumen(valida(sin))).toBe(V0 - 625_000);
  });
  it('subdividir la cara derecha subdivide también la izquierda', () => {
    const m = valida(operarMalla(B, { tipo: 'subdividir', pedido: { caras: [8] } }, { espejo: true }));
    expect(m.caras).toHaveLength(6 - 2 + 8);
  });
  it('la cuchilla en x = 100 corta también en x = −100', () => {
    const m = valida(operarMalla(B, { tipo: 'cuchilla', pedido: { puntos: [{ cara: 10, pMm: [100, 250, -250] }, { cara: 10, pMm: [100, 250, 250] }] } }, { espejo: true }));
    expect(m.caras).toHaveLength(8);
    expect(m.vertices.filter((v) => Math.abs(v.p[0]) === 100)).toHaveLength(4);
  });
  it('un bucle que ya es simétrico se corta una sola vez', () => {
    const r = operarMalla(B, { tipo: 'cortarBucle', pedido: { arista: '3-7' } }, { espejo: true });
    expect(r.ok && r.nuevas?.vertices).toHaveLength(4);
  });
  it('si lo elegido no tiene reflejo, se aplica de un lado con aviso', () => {
    const asim = structuredClone(B);
    asim.vertices = asim.vertices.map((v) => (v.id === 3 ? { ...v, p: [250, 250, -240] } : v));
    const r2 = operarMalla(asim, { tipo: 'biselar', pedido: { aristas: ['3-7'], anchoMm: 20, segmentos: 1 } }, { espejo: true });
    expect(r2.ok && r2.avisos).toEqual([AVISO_SIN_REFLEJO]);
  });
  it('bucle de la pieza con espejo suma el bucle reflejado', () => {
    const p = pieza({ malla: valida(operarMalla(B, { tipo: 'cortarBucle', pedido: { arista: '2-3', dondePct: 80 } })) });
    const solo = bucleDePieza(p, '3-7');
    expect(bucleDePieza(p, '3-7', { espejo: true }).length).toBeGreaterThanOrEqual(solo.length);
    expect(bucleDePieza(pieza(), '2-3')).toEqual([]);
  });
  it('la gemela lleva la misma malla con los mismos ids (su marca espejada la refleja)', () => {
    const g = mallaParaGemela(B);
    expect(g).toEqual(B);
    expect(g).not.toBe(B);
  });
});

describe('selección limpia después de operar (D-101)', () => {
  const sel = (clase: SeleccionSubelemento['clase'], ids: SeleccionSubelemento['ids']): SeleccionSubelemento => ({ tipo: 'subelemento', pieza: 'a', clase, ids });
  it('las aristas biseladas ya no existen: queda elegida la cara nueva del bisel', () => {
    const r = operarMalla(B, { tipo: 'biselar', pedido: { aristas: ['2-3'], anchoMm: 50, segmentos: 1 } });
    if (!r.ok) throw new Error(r.motivo);
    expect(seleccionTrasOperacion(sel('arista', ['2-3']), r.malla, r.nuevas)).toEqual(sel('cara', r.nuevas!.caras!));
  });
  it('una cara subdividida sigue elegida por su id; lo que desapareció sin nada nuevo deja la selección vacía', () => {
    const r = operarMalla(B, { tipo: 'subdividir', pedido: { caras: [10] } });
    if (!r.ok) throw new Error(r.motivo);
    expect(seleccionTrasOperacion(sel('cara', [10, 999]), r.malla, r.nuevas)).toEqual(sel('cara', [10]));
    expect(seleccionTrasOperacion(sel('vertice', [999]), r.malla, {})).toBeNull();
    expect(seleccionTrasOperacion(sel('arista', ['0-1']), r.malla)).toEqual(sel('arista', ['0-1']));
  });
});
