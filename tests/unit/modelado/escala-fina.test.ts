// BL-MOD parte 4: escala fina. Bloques hasta 0,1× (5 cm), paso del imán al colocar libre (0,05 / 0,1 / 0,25 / 0,5 m) y piezas chicas
// apoyadas en cualquier lugar de la cara de un bloque (no solo en su punto de unión).
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { recortarParametros } from '../../../src/catalogo/parametricas/forma';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { aSubgrilla, candidataLibre } from '../../../src/editor/libre';
import { colliderEscalado, medidasLocales } from '../../../src/vehiculo/geometria';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo().obtener;
const bloque = (uid: string, posicion: Vec3, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
/** Una placa de 2 × 0,5 × 2 m (bloque escalado ×4 en X y Z). */
const placa = (): GrafoVehiculo => ({ ...grafoVacio('placa'), piezas: [bloque('a', [0, 0.25, 0], { parametros: { escala: [4, 1, 4], ahusado: 0, densidadKgM3: 200 } })] });
const chico = { parametros: { escala: [0.2, 0.2, 0.2] as Vec3, ahusado: 0, densidadKgM3: 200 } };
const arriba = (x: number, z: number) => ({ pieza: 'a', punto: new Vector3(x, 0.5, z), normal: new Vector3(0, 1, 0) });

describe('modelado · escala fina', () => {
  it('un bloque baja hasta 0,1× (5 cm de lado)', () => {
    const d = def('bloque')!;
    const r = recortarParametros(d, { escala: [0.1, 0.05, 1] });
    expect(r.parametros.escala).toEqual([0.1, 0.1, 1]);
    expect(medidasLocales(colliderEscalado(d, bloque('x', [0, 0, 0], { parametros: r.parametros })))[0]).toBeCloseTo(0.05, 9);
  });
  it('la sub-grilla lleva el punto a pasos de 0,1 m sobre la cara, sin tocar la altura', () => {
    const p = aSubgrilla(placa(), def, arriba(0.437, -0.262), new Vector3(0.437, 0.5, -0.262), 0.1);
    expect(p.x).toBeCloseTo(0.4, 9);
    expect(p.y).toBeCloseTo(0.5, 9);
    expect(p.z).toBeCloseTo(-0.3, 9);
    expect(aSubgrilla(placa(), def, arriba(0.437, -0.262), new Vector3(0.437, 0.5, -0.262), 0).x).toBe(0.437);
  });
  it('un bloque chico se apoya lejos del centro de la placa: queda en la sub-grilla y unido fijo a la cara de arriba', () => {
    const imp = arriba(0.62, 0.33);
    const c = candidataLibre(placa(), def, 'bloque', [0, 0, 0], imp, null, chico, { pasoM: 0.05 })!;
    expect(c.valida, c.motivo).toBe(true);
    expect(c.pieza.posicion).toEqual([0.6, 0.55, 0.35]);
    expect(c.uniones).toHaveLength(1);
    expect(c.uniones[0]).toMatchObject({ tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { punto: 'y-' } });
  });
  it('varias piezas chicas en la misma cara: cada una se une a ella; el plano las guarda y las vuelve a abrir', () => {
    let g = placa();
    for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0, 0.6]] as const) {
      const c = candidataLibre(g, def, 'bloque', [0, 0, 0], arriba(x, z), null, chico, { pasoM: 0.1 })!;
      expect(c.valida, c.motivo).toBe(true);
      g = { ...g, piezas: [...g.piezas, { ...c.pieza, uid: `c${g.piezas.length}` }], uniones: [...g.uniones, ...c.uniones.map((u, i) => ({ ...u, uid: `u${g.uniones.length + i}`, b: { ...u.b, pieza: `c${g.piezas.length}` } }))] };
    }
    expect(g.uniones.filter((u) => u.a.punto === 'y+')).toHaveLength(3);
    const r = leerGrafo(serializarGrafo(g), (t) => !!def(t));
    expect(r.ok && r.grafo.piezas.length).toBe(4);
    expect(r.ok && r.grafo.uniones.length).toBe(3);
  });
  it('fuera de una pieza de estructura (en el aire) no se une', () => {
    const c = candidataLibre(placa(), def, 'bloque', [0, 0, 0], { pieza: 'a', punto: new Vector3(0.6, 0.9, 0.3), normal: new Vector3(0, 1, 0) }, null, chico, { pasoM: 0.05 })!;
    expect(c.valida).toBe(false);
  });
});
