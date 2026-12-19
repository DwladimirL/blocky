// BL-VR-9: «Tamaño ×½ / ×2» (`escalarGrupo` de `src/editor/grupo.ts`) escala la malla de una pieza moldeada respecto del centro del grupo; la masa y el
// volumen siguen a la malla; si la malla escalada no sirve, devuelve el motivo y no cambia nada.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { aMalla } from '../../../src/catalogo/malla';
import { cortarPorPlano, planoPorEje } from '../../../src/catalogo/malla/operaciones/plano';
import type { Vec3 } from '../../../src/contratos/comunes';
import { validarMalla } from '../../../src/contratos/malla';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { escalarGrupo } from '../../../src/editor/grupo';
import { masaKg, volumenM3 } from '../../../src/vehiculo/geometria';
import { esfera } from './comun';

const def = cargarCatalogo().obtener;
const bloque = (uid: string, posicion: Vec3, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });

/** Un Bloque moldeado (cortado por la mitad en X: 250 × 500 × 500 mm, 0,0625 m³), con sus convexos de mentira para ver que también escalan. */
function moldeado(uid: string, posicion: Vec3): PiezaColocada {
  const p = bloque(uid, posicion);
  const r = aMalla(p, def('bloque'));
  if (!r.ok) throw new Error(r.motivo);
  const c = cortarPorPlano(r.malla, planoPorEje(r.malla, 'x', 0, 0));
  if (!c.ok) throw new Error(c.motivo);
  return { ...p, malla: { ...c.malla, convexos: [c.malla.vertices.map((v) => v.p)] } };
}

const grafo = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio('prueba'), piezas, uniones: [] });
const pz = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;

describe('escalar una pieza moldeada', () => {
  it.each([
    [0.5, 0.0625 / 8],
    [2, 0.0625 * 8],
  ])('×%s escala los vértices (mm enteros) y el volumen y la masa la siguen', (f, vol) => {
    const g = grafo(moldeado('m', [0, 0.25, 0]));
    const antes = pz(g, 'm');
    const r = escalarGrupo(g, def, ['m'], f);
    expect(r.ok, r.motivo).toBe(true);
    const p = pz(r.grafo, 'm');
    for (const v of p.malla!.vertices) {
      const v0 = antes.malla!.vertices.find((x) => x.id === v.id)!;
      expect(v.p).toEqual(v0.p.map((x) => Math.round(x * f) || 0));
      for (const x of v.p) expect(Number.isInteger(x)).toBe(true);
    }
    expect(validarMalla(p.malla).ok).toBe(true);
    expect(volumenM3(def('bloque')!, p)).toBeCloseTo(vol, 6);
    expect(masaKg(def('bloque')!, p) / masaKg(def('bloque')!, antes)).toBeCloseTo(f ** 3, 4);
    // Los convexos de la física escalan con la malla (no hay que volver a calcularlos).
    expect(p.malla!.convexos![0]![0]).toEqual(antes.malla!.convexos![0]![0]!.map((x) => Math.round(x * f) || 0));
    // La entrada no cambia.
    expect(pz(g, 'm').malla).toEqual(antes.malla);
  });
  it('un grupo mixto (moldeada + Bloque de fábrica) escala cada una a su modo respecto del centro del grupo', () => {
    const g = grafo(moldeado('m', [0, 0.25, 0]), bloque('b', [1, 0.25, 0]));
    const r = escalarGrupo(g, def, ['m', 'b'], 2);
    expect(r.ok, r.motivo).toBe(true);
    const m = pz(r.grafo, 'm');
    const b = pz(r.grafo, 'b');
    expect(b.parametros!.escala).toEqual([2, 2, 2]);
    expect(b.malla).toBeUndefined();
    expect(volumenM3(def('bloque')!, m)).toBeCloseTo(0.0625 * 8, 6);
    // Las dos se alejan del centro del grupo: la distancia entre ellas se duplica.
    expect(b.posicion[0] - m.posicion[0]).toBeCloseTo(2, 4);
  });
  it('×½ que aplasta una malla fina al redondear al mm: dice el motivo y no cambia nada', () => {
    // Un tetraedro de 1 mm de alto: a la mitad, la punta (Y = −1 → −0,5) cae en Y = 0, sobre la base, y se aplasta.
    const vertices = [[0, 0, 0], [400, 0, 0], [0, 0, 400], [0, -1, 0]].map((p, id) => ({ id, p: p as Vec3 }));
    let caras = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].map((v, i) => ({ id: 4 + i, v }));
    const tetra = () => ({ version: 1 as const, vertices, caras, siguienteId: 8 });
    if (!validarMalla(tetra()).ok) caras = caras.map((c) => ({ ...c, v: [...c.v].reverse() }));
    const p = { ...bloque('e', [0, 0.25, 0]), malla: tetra() };
    expect(validarMalla(p.malla).ok).toBe(true);
    const g = grafo(p);
    const r = escalarGrupo(g, def, ['e'], 0.5);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/^la malla de Bloque no se puede achicar así: /);
    expect(r.grafo).toBe(g);
  });
  it('×2 que pasaría el límite de coordenadas de la malla: motivo', () => {
    const p = { ...bloque('e', [0, 0.25, 0]), malla: esfera(60_000, 4, 6) };
    const r = escalarGrupo(grafo(p), def, ['e'], 2);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/agrandar así: pasaría el límite de 100 m de la malla/);
  });
});
