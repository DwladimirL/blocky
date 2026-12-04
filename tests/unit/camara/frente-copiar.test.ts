// BL-VR-4 · elegir el frente del vehículo (girarlo 90°) y copiar/pegar piezas (editor-construccion, puro).
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { candidataEnPunto, candidataEnSuelo, puntosLibres } from '../../../src/editor/candidata';
import { candidataLibre } from '../../../src/editor/libre';
import { copiarPieza, extrasDe, textoCopia } from '../../../src/editor/copiar';
import { girarFrente } from '../../../src/editor/frente';
import { cajaVehiculo, masaKg } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;

describe('frente del vehículo', () => {
  /** Un bloque en el centro y otro a su izquierda (+X): girar «izquierda al frente» lo lleva adelante (+Z). */
  const conIzquierda: GrafoVehiculo = {
    ...grafoVacio('frente'),
    piezas: [
      { uid: 'b1', tipo: 'bloque', posicion: [0.25, 0.25, 0.25], rotacion: [0, 0, 0], enGrilla: true },
      { uid: 'b2', tipo: 'bloque', posicion: [0.75, 0.25, 0.25], rotacion: [0, 0, 0], enGrilla: true },
    ],
    uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'izq' }, b: { pieza: 'b2', punto: 'der' } }],
  };

  it('«izquierda al frente» lleva lo que estaba en +X a +Z, sin cambiar la altura ni las uniones', () => {
    const r = girarFrente(conIzquierda, def, -90);
    if (!r.ok) throw new Error(r.motivo);
    const [b1, b2] = r.grafo.piezas as [PiezaColocada, PiezaColocada];
    expect(b2.posicion[2] - b1.posicion[2]).toBeCloseTo(0.5, 6);
    expect(b2.posicion[0] - b1.posicion[0]).toBeCloseTo(0, 6);
    expect(b1.posicion[1]).toBe(0.25);
    expect(r.grafo.uniones).toEqual(conIzquierda.uniones);
    expect(b1.rotacion).toEqual([0, -90, 0]);
  });

  it('«derecha al frente» lleva lo que estaba en +X atrás (−Z)', () => {
    const r = girarFrente(conIzquierda, def, 90);
    if (!r.ok) throw new Error(r.motivo);
    const [b1, b2] = r.grafo.piezas as [PiezaColocada, PiezaColocada];
    expect(b2.posicion[2] - b1.posicion[2]).toBeCloseTo(-0.5, 6);
  });

  it('cuatro giros dejan el carro de ejemplo como estaba, y en cada giro sigue bien formado y en su lugar', () => {
    const centro = cajaVehiculo(CARRO_EJEMPLO, def).getCenter(new Vector3());
    let g = structuredClone(CARRO_EJEMPLO);
    for (let i = 0; i < 4; i++) {
      const r = girarFrente(g, def, -90);
      if (!r.ok) throw new Error(r.motivo);
      g = r.grafo;
      expect(leerGrafo(serializarGrafo(g), (t) => !!def(t)).ok).toBe(true);
      const c = cajaVehiculo(g, def).getCenter(new Vector3());
      expect(Math.hypot(c.x - centro.x, c.z - centro.z)).toBeLessThan(1e-3);
    }
    for (const [i, p] of g.piezas.entries()) {
      const antes = CARRO_EJEMPLO.piezas[i]!;
      expect(new Vector3(...p.posicion).distanceTo(new Vector3(...antes.posicion))).toBeLessThan(1e-6);
    }
  });

  it('el largo y el ancho se cambian, la masa no', () => {
    const r = girarFrente(CARRO_EJEMPLO, def, -90);
    if (!r.ok) throw new Error(r.motivo);
    const a = cajaVehiculo(CARRO_EJEMPLO, def).getSize(new Vector3());
    const b = cajaVehiculo(r.grafo, def).getSize(new Vector3());
    expect(b.x).toBeCloseTo(a.z, 5);
    expect(b.z).toBeCloseTo(a.x, 5);
    const masa = (g: GrafoVehiculo) => g.piezas.reduce((s, p) => s + masaKg(def(p.tipo)!, p), 0);
    expect(masa(r.grafo)).toBeCloseTo(masa(CARRO_EJEMPLO), 6);
  });

  it('un vehículo vacío no se gira', () => {
    expect(girarFrente(grafoVacio('nada'), def, 90).ok).toBe(false);
  });
});

describe('copiar y pegar', () => {
  const largo: PiezaColocada = {
    uid: 'b1',
    tipo: 'bloque',
    posicion: [0, 0.25, 0],
    rotacion: [0, 0, 0],
    enGrilla: true,
    parametros: { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 900 },
    material: 'acero',
    soldadura: 's1',
    nombre: 'viga',
  };
  const g: GrafoVehiculo = { ...grafoVacio('copiar'), piezas: [largo] };

  it('la copia se lleva forma y material, no uid, lugar, nombre ni soldadura', () => {
    const e = extrasDe(largo);
    expect(e).toEqual({ parametros: largo.parametros, material: 'acero' });
    expect('soldadura' in e || 'nombre' in e || 'uid' in e).toBe(false);
  });

  it('copiar sin pieza dice por qué', () => {
    const r = copiarPieza(g, def, null);
    expect(r.ok).toBe(false);
  });

  it('el aviso dice qué se lleva la copia', () => {
    const r = copiarPieza(g, def, 'b1');
    if (!r.ok) throw new Error(r.motivo);
    expect(textoCopia(r.copia)).toBe('Bloque copiado (escala 2 × 1 × 1, acero)');
  });

  it('pegada en un punto de unión, la copia sale con su escala: el doble de largo, a la distancia justa', () => {
    const r = copiarPieza(g, def, 'b1');
    if (!r.ok) throw new Error(r.motivo);
    // El punto de la cara de arriba del bloque largo.
    const arriba = puntosLibres(g, def).find((p) => p.normal.y > 0.9)!;
    const c = candidataEnPunto(g, def, 'bloque', arriba, 0, r.copia.extras)!;
    expect(c.valida).toBe(true);
    expect(c.pieza.parametros).toEqual(largo.parametros);
    expect(c.pieza.material).toBe('acero');
    expect(c.pieza.uid).not.toBe('b1');
    expect(c.pieza.soldadura).toBeUndefined();
    // Encima, apoyada: 0,5 m más arriba (la escala es solo en X, así que no se cruza con la de abajo).
    expect(c.pieza.posicion[1]).toBeCloseTo(0.75, 4);
    const masaCopia = masaKg(def('bloque')!, c.pieza);
    expect(masaCopia).toBeCloseTo(masaKg(def('bloque')!, largo), 6);
  });

  it('una copia más grande que el lugar choca (no se mete dentro de otra pieza)', () => {
    const r = copiarPieza(g, def, 'b1');
    if (!r.ok) throw new Error(r.motivo);
    const conVecino: GrafoVehiculo = { ...g, piezas: [largo, { uid: 'b2', tipo: 'bloque', posicion: [0.5, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true }] };
    const arriba = puntosLibres(conVecino, def).find((p) => p.pieza === 'b1' && p.normal.y > 0.9)!;
    // La copia de 1 m de largo, sobre b1, se cruza con b2 que está arriba a la derecha.
    expect(candidataEnPunto(conVecino, def, 'bloque', arriba, 0, r.copia.extras)!.valida).toBe(false);
    // Sin la escala, el bloque normal sí cabe.
    expect(candidataEnPunto(conVecino, def, 'bloque', arriba, 0)!.valida).toBe(true);
  });

  it('en el suelo y libre, la copia también lleva su escala', () => {
    const r = copiarPieza(g, def, 'b1');
    if (!r.ok) throw new Error(r.motivo);
    const s = candidataEnSuelo(grafoVacio('x'), def, 'bloque', new Vector3(0, 0, 0), [0, 0, 0], r.copia.extras)!;
    expect(s.pieza.parametros?.escala).toEqual([2, 1, 1]);
    const l = candidataLibre(grafoVacio('x'), def, 'bloque', [0, 0, 0], null, new Vector3(0, 0, 0), r.copia.extras)!;
    expect(l.pieza.material).toBe('acero');
  });
});
