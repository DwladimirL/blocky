// BL-MOD parte 8: boceto y extrusión. Un polígono dibujado en una vista exacta se vuelve una pieza (bloques esculpidos soldados).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { cuadrilateros, ejeDeVista, extruirBoceto, problemaDeBoceto } from '../../../src/editor/boceto';
import { masaKg, volumenM3 } from '../../../src/vehiculo/geometria';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo().obtener;
const volumen = (g: GrafoVehiculo, uids: string[]) => uids.reduce((s, u) => s + volumenM3(def('bloque')!, g.piezas.find((p) => p.uid === u)!), 0);
/** Una L vista desde arriba (en X–Z): 0,6 × 0,6 m menos un cuadrado de 0,3. Área 0,27 m². */
const ele: Vec3[] = [[0, 0, 0], [0.6, 0, 0], [0.6, 0, 0.3], [0.3, 0, 0.3], [0.3, 0, 0.6], [0, 0, 0.6]];

describe('modelado · boceto y extruir', () => {
  it('reconoce lo que no sirve: pocos puntos, contorno cruzado, sin área', () => {
    expect(problemaDeBoceto([[0, 0], [1, 0]])).toMatch(/3 puntos/);
    expect(problemaDeBoceto([[0, 0], [1, 1], [1, 0], [0, 1]])).toMatch(/cruza/);
    expect(problemaDeBoceto([[0, 0], [0.5, 0], [1, 0]])).toMatch(/área/);
    expect(problemaDeBoceto([[0, 0], [1, 0], [0, 1]])).toBeNull();
  });
  it('parte una L en cuadriláteros convexos que cubren su área', () => {
    const q = cuadrilateros(ele.map((p) => [p[0], p[2]]))!;
    const area = q.reduce((s, c) => s + Math.abs(c.reduce((a, p, i) => a + p[0] * c[(i + 1) % 4]![1] - c[(i + 1) % 4]![0] * p[1], 0)) / 2, 0);
    expect(area).toBeCloseTo(0.27, 6);
  });
  it('la vista de arriba extruye hacia arriba desde el suelo: el volumen es área × alto y todo queda soldado y unido', () => {
    const r = extruirBoceto(grafoVacio('x'), def, ele, [0, 1, 0], 0.2);
    expect(r.ok, r.motivo).toBe(true);
    expect(volumen(r.grafo, r.piezas)).toBeCloseTo(0.054, 4);
    const ps = r.grafo.piezas;
    expect(new Set(ps.map((p) => p.soldadura)).size).toBe(1);
    for (const p of ps) expect(p.posicion[1]).toBeCloseTo(0.1, 6);
    expect(r.grafo.uniones.length).toBeGreaterThanOrEqual(ps.length - 1);
    expect(masaKg(def('bloque')!, ps[0]!)).toBeGreaterThan(0);
    const l = leerGrafo(serializarGrafo(r.grafo), (t) => !!def(t));
    expect(l.ok).toBe(true);
  });
  it('sobre un vehículo, desde el frente: se apoya en su cara de adelante y queda unida a ella', () => {
    const g: GrafoVehiculo = { ...grafoVacio('x'), piezas: [{ uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }] };
    const tri: Vec3[] = [[-0.2, 0.1, 0], [0.2, 0.1, 0], [0, 0.4, 0]];
    const r = extruirBoceto(g, def, tri, ejeDeVista([0, 0, 1]), 0.1);
    expect(r.ok, r.motivo).toBe(true);
    const nueva = r.grafo.piezas.find((p) => p.uid !== 'a')!;
    expect(nueva.posicion[2]).toBeCloseTo(0.3, 6);
    expect(volumen(r.grafo, r.piezas)).toBeCloseTo(0.006, 4);
    expect(r.grafo.uniones.some((u) => [u.a.pieza, u.b.pieza].includes('a'))).toBe(true);
    expect(r.avisos).toEqual([]);
  });
  it('un alto fuera de rango no se extruye', () => {
    expect(extruirBoceto(grafoVacio('x'), def, ele, [0, 1, 0], 5).ok).toBe(false);
  });
});
