// BL-MOD parte 2: esculpir piezas soldadas en conjunto: el mismo punto en las piezas del grupo se mueve junto, sin grietas.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { esculpidoActual, motivoNoEsculpible, moverPuntoEnConjunto, puntosEnConjunto } from '../../../src/editor/esculpir';

const def = cargarCatalogo().obtener;
const bloque = (uid: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0]): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion, enGrilla: true });
const pieza = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;
const punto = (g: GrafoVehiculo, uid: string, id: string) => esculpidoActual(g, def, uid)!.puntos.find((p) => p.id === id)!.posicion;

/** Dos bloques soldados, uno encima del otro; opcionalmente un tercero, unido fijo pero sin soldar, encima. */
const soldados = (conTercero = false): GrafoVehiculo => {
  const g: GrafoVehiculo = {
    ...grafoVacio('soldados'),
    piezas: [{ ...bloque('a', [0, 0.25, 0]), soldadura: 's1' }, { ...bloque('b', [0, 0.75, 0]), soldadura: 's1' }],
    uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } }],
  };
  if (conTercero) {
    g.piezas.push(bloque('c', [0, 1.25, 0]));
    g.uniones.push({ uid: 'u2', tipo: 'fija', a: { pieza: 'b', punto: 'y+' }, b: { pieza: 'c', punto: 'y-' } });
  }
  return g;
};

describe('modelado · esculpir fusionadas en conjunto', () => {
  it('una pieza soldada ya se puede esculpir', () => {
    expect(motivoNoEsculpible(soldados(), def, 'a')).toBeNull();
  });
  it('la esquina de arriba de la de abajo es la misma que la de abajo de la de arriba', () => {
    expect(puntosEnConjunto(soldados(), def, 'a', 'v7')).toEqual([{ uid: 'a', id: 'v7' }, { uid: 'b', id: 'v3' }]);
    expect(puntosEnConjunto(soldados(), def, 'a', 'v0')).toEqual([{ uid: 'a', id: 'v0' }]);
  });
  it('mover esa esquina hacia afuera la mueve en las dos piezas: no queda grieta y nadie se corre', () => {
    const r = moverPuntoEnConjunto(soldados(), def, 'a', 'v7', [0.375, 0.25, 0.25]);
    expect(r.ok).toBe(true);
    expect(r.movidos).toBe(2);
    expect(punto(r.grafo, 'a', 'v7')).toEqual([0.375, 0.25, 0.25]);
    expect(punto(r.grafo, 'b', 'v3')).toEqual([0.375, -0.25, 0.25]);
    expect(pieza(r.grafo, 'a').posicion).toEqual([0, 0.25, 0]);
    expect(pieza(r.grafo, 'b').posicion).toEqual([0, 0.75, 0]);
    expect(r.avisos.join(' ')).toMatch(/junto con 1 punto/);
  });
  it('subir la cara compartida no empuja a la soldada de arriba (se deforman las dos); la de afuera, unida encima, sigue apoyada', () => {
    let g = soldados(true);
    for (const id of ['v4', 'v5', 'v6', 'v7']) {
      const p = punto(g, 'a', id);
      const r = moverPuntoEnConjunto(g, def, 'a', id, [p[0], 0.375, p[2]]);
      expect(r.ok, r.motivo).toBe(true);
      g = r.grafo;
    }
    expect(pieza(g, 'b').posicion).toEqual([0, 0.75, 0]);
    expect(punto(g, 'b', 'v0')[1]).toBeCloseTo(-0.125, 6);
    expect(pieza(g, 'c').posicion).toEqual([0, 1.25, 0]);
  });
  it('funciona con piezas giradas: el punto compartido se encuentra en el marco del vehículo', () => {
    const g = soldados();
    pieza(g, 'b').rotacion = [0, 90, 0];
    const juntos = puntosEnConjunto(g, def, 'a', 'v7');
    expect(juntos).toHaveLength(2);
    const r = moverPuntoEnConjunto(g, def, 'a', 'v7', [0.375, 0.25, 0.25]);
    expect(r.ok).toBe(true);
    expect(puntosEnConjunto(r.grafo, def, 'a', 'v7')).toHaveLength(2);
  });
  it('sin soldadura, solo se mueve el propio', () => {
    const g = soldados();
    for (const p of g.piezas) delete p.soldadura;
    const r = moverPuntoEnConjunto(g, def, 'a', 'v7', [0.375, 0.25, 0.25]);
    expect(r.movidos).toBe(1);
    expect(punto(r.grafo, 'b', 'v3')).toEqual([0.25, -0.25, 0.25]);
  });
});
