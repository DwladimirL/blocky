import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import {
  collidersConvexos,
  construirParametrica,
  geometriaForma,
  masaForma,
  parametrosEfectivos,
  puntosUnionForma,
  recortarParametros,
  volumenForma,
} from '../../../src/catalogo/parametricas/forma';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { masaKg, puntosEnVehiculo, volumenM3 } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;
const bloque = def('bloque')!;
const pieza = (parametros?: PiezaColocada['parametros']): PiezaColocada => ({ uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...(parametros ? { parametros } : {}) });

describe('piezas-parametricas: volumen y masa contra su fórmula', () => {
  it('un bloque de fábrica: 0,5³ m³ × 200 kg/m³', () => {
    const v = 0.5 ** 3;
    expect(volumenM3(bloque, pieza())).toBeCloseTo(v, 9);
    expect(masaKg(bloque, pieza())).toBeCloseTo(v * 200, 9);
  });

  it('una caja escalada: V = (0,5·sx)(0,5·sy)(0,5·sz) y masa = V × densidad', () => {
    const par = { escala: [2, 1.5, 0.5] as [number, number, number], ahusado: 0, densidadKgM3: 500 };
    const v = 0.5 * 2 * (0.5 * 1.5) * (0.5 * 0.5);
    expect(volumenForma(bloque, par)).toBeCloseTo(v, 9);
    expect(masaForma(bloque, par)).toBeCloseTo(v * 500, 9);
    // El mismo número sale por el camino del grafo (lo que usan los stats y la física).
    expect(volumenM3(bloque, pieza(par))).toBeCloseTo(v, 9);
    expect(masaKg(bloque, pieza(par))).toBeCloseTo(v * 500, 9);
  });

  it('una caja ahusada es un tronco de pirámide: V = h/3 · (A₁ + A₂ + √(A₁A₂))', () => {
    const par = { escala: [2, 1, 1] as [number, number, number], ahusado: 0.5, densidadKgM3: 200 };
    const [x, y, z] = [1, 0.5, 0.5];
    const a1 = x * z;
    const a2 = (x * 0.5) * (z * 0.5);
    const v = (y / 3) * (a1 + a2 + Math.sqrt(a1 * a2));
    expect(volumenForma(bloque, par)).toBeCloseTo(v, 9);
    expect(masaKg(bloque, pieza(par))).toBeCloseTo(v * 200, 9);
    // Con ahusado 0,5 la masa baja respecto de la caja del mismo tamaño: (1 + 0,25 + 0,5)/3 = 7/12.
    expect(volumenForma(bloque, par) / volumenForma(bloque, { ...par, ahusado: 0 })).toBeCloseTo(7 / 12, 9);
  });

  it('la malla ocupa el mismo volumen que dice la fórmula (descomposición del tronco en tetraedros)', () => {
    const par = { escala: [1, 2, 1.5] as [number, number, number], ahusado: 0.4, densidadKgM3: 200 };
    const g = geometriaForma(bloque, par);
    const pos = g.getAttribute('position');
    const idx = g.getIndex()!;
    // Volumen con signo de una malla cerrada: Σ (a · (b × c)) / 6 sobre cada triángulo.
    let vol = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const t = [0, 1, 2].map((k) => [pos.getX(idx.getX(i + k)), pos.getY(idx.getX(i + k)), pos.getZ(idx.getX(i + k))]);
      const [a, b, c] = t as [number[], number[], number[]];
      vol += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
    }
    expect(Math.abs(vol)).toBeCloseTo(volumenForma(bloque, par), 6);
  });

  it('el collider es un solo casco convexo de 8 vértices; el tope achica 1 − ahusado', () => {
    const par = { escala: [1, 1, 1] as [number, number, number], ahusado: 0.5, densidadKgM3: 200 };
    const [c] = collidersConvexos(bloque, par);
    expect(collidersConvexos(bloque, par)).toHaveLength(1);
    expect(c!.vertices).toHaveLength(8);
    const arriba = c!.vertices.filter((v) => v[1] > 0);
    expect(arriba.every((v) => Math.abs(v[0]) === 0.125 && Math.abs(v[2]) === 0.125)).toBe(true);
    const abajo = c!.vertices.filter((v) => v[1] < 0);
    expect(abajo.every((v) => Math.abs(v[0]) === 0.25)).toBe(true);
  });
});

describe('piezas-parametricas: recorte al rango', () => {
  it('un valor fuera de rango se recorta al límite y se avisa', () => {
    // BL-MOD parte 4: el bloque baja hasta 0,1× (5 cm).
    const r = recortarParametros(bloque, { escala: [10, 0.01, 1], ahusado: 0.95, densidadKgM3: 20 });
    expect(r.parametros.escala).toEqual([4, 0.1, 1]);
    expect(r.parametros.ahusado).toBe(0.9);
    expect(r.parametros.densidadKgM3).toBe(50);
    expect(r.recortes.map((x) => x.clave)).toEqual(['escalaX', 'escalaY', 'ahusado', 'densidadKgM3']);
    expect(r.recortes[0]!.limite).toBe('maximo');
    expect(r.recortes[1]!.limite).toBe('minimo');
    expect(r.recortes[0]!.texto).toContain('4 ×');
    expect(r.recortes[3]!.texto).toContain('kg/m³');
  });

  it('un valor dentro de rango no se toca; lo que no se nombra se queda', () => {
    const base = { escala: [2, 1, 1] as [number, number, number], ahusado: 0.2, densidadKgM3: 300 };
    const r = recortarParametros(bloque, { ahusado: 0.3 }, base);
    expect(r.recortes).toEqual([]);
    expect(r.parametros).toEqual({ ...base, ahusado: 0.3 });
  });

  it('un archivo con valores fuera de rango o NaN nunca da una forma degenerada', () => {
    const p = parametrosEfectivos(bloque, { escala: [0, 99, Number.NaN], ahusado: 5, densidadKgM3: -1 });
    expect(p).toEqual({ escala: [0.1, 4, 1], ahusado: 0.9, densidadKgM3: 50 });
    expect(masaKg(bloque, pieza({ escala: [0, 0, 0], ahusado: 0, densidadKgM3: 200 }))).toBeGreaterThan(0);
  });

  it('una pieza que no es de estructura no tiene forma ajustable', () => {
    const rueda = def('rueda')!;
    expect(recortarParametros(rueda, { ahusado: 0.5 }).recortes).toEqual([]);
    expect(masaKg(rueda, { ...pieza(), tipo: 'rueda' })).toBe(15);
  });
});

describe('piezas-parametricas: puntos de unión recalculados', () => {
  it('con escala, cada punto sigue en el centro de su cara', () => {
    const pts = puntosUnionForma(bloque, { escala: [2, 1, 3], ahusado: 0, densidadKgM3: 200 });
    const por = Object.fromEntries(pts.map((p) => [p.id, p.posicion]));
    expect(por['x+']).toEqual([0.5, 0, 0]);
    expect(por['y+']).toEqual([0, 0.25, 0]);
    expect(por['z-']).toEqual([0, 0, -0.75]);
  });

  it('con ahusado los puntos siguen sobre la caja envolvente: lo ya unido no se despega de la base', () => {
    const par = { escala: [2, 1, 1] as [number, number, number], ahusado: 0.5, densidadKgM3: 200 };
    const pts = puntosUnionForma(bloque, par);
    const sin = puntosUnionForma(bloque, { ...par, ahusado: 0 });
    expect(pts).toEqual(sin);
    // Y llegan al marco del vehículo por la misma vía que usa el editor, también girados.
    const p = { ...pieza(par), rotacion: [0, 90, 0] as [number, number, number] };
    const x = puntosEnVehiculo(bloque, p).find((q) => q.id === 'x+')!;
    expect(x.posicion.z).toBeCloseTo(-0.5, 6);
    expect(x.normal.z).toBeCloseTo(-1, 6);
  });

  it('construirParametrica entrega malla, colliders, volumen, masa y puntos juntos', () => {
    const r = construirParametrica(bloque, { escala: [2, 2, 2], ahusado: 0, densidadKgM3: 100 });
    expect(r.volumenM3).toBeCloseTo(1, 9);
    expect(r.masaKg).toBeCloseTo(100, 9);
    expect(r.colliders).toHaveLength(1);
    expect(r.puntosUnion).toHaveLength(6);
    expect(r.malla.getAttribute('position').count).toBeGreaterThan(0);
  });
});
