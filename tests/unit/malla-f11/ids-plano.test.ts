// F11 · BL-T11-MALLA: ids estables al pasar a malla (vecindad y grilla del contrato, D-100, D-101) y una malla de F11 que vuelve igual del plano.
import { describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { aristasDeMalla, grillaEspacial, idArista, vecindadDeMalla } from '../../../src/contratos/malla';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { crearPlano } from '../../../src/planos/almacen';
import { BLOQUE, CATALOGO, ESCULPIDOS, pieza } from './comun';

const malla = (nombre: string): MallaPieza => {
  const r = aMalla(pieza({ esculpido: ESCULPIDOS[nombre]!() }), BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
};

describe('ids estables', () => {
  it('la misma pieza da siempre los mismos ids (pasar a malla es determinista)', () => {
    for (const nombre of Object.keys(ESCULPIDOS)) expect(malla(nombre)).toEqual(malla(nombre));
  });
  it('ids 0…n−1 para vértices, después las caras, y siguienteId justo después', () => {
    for (const nombre of Object.keys(ESCULPIDOS)) {
      const m = malla(nombre);
      expect(m.vertices.map((v) => v.id)).toEqual(m.vertices.map((_, i) => i));
      expect(m.caras.map((c) => c.id)).toEqual(m.caras.map((_, i) => m.vertices.length + i));
      expect(m.siguienteId).toBe(m.vertices.length + m.caras.length);
      // Cada cara empieza por su vértice de id menor.
      for (const c of m.caras) expect(c.v[0]).toBe(Math.min(...c.v));
    }
  });
  it('la vecindad cuadra: cada arista con dos caras, cada vértice con vecinos y caras', () => {
    const m = malla('seisPuntos');
    const vec = vecindadDeMalla(m);
    for (const ar of aristasDeMalla(m)) expect(vec.carasDeArista.get(ar.id)).toHaveLength(2);
    for (const v of m.vertices) {
      expect(vec.vecinosDeVertice.get(v.id)!.length).toBeGreaterThanOrEqual(3);
      expect(vec.carasDeVertice.get(v.id)!.length).toBeGreaterThanOrEqual(3);
    }
    for (const c of m.caras) expect(vec.aristasDeCara.get(c.id)).toEqual(c.v.map((a, i) => idArista(a, c.v[(i + 1) % c.v.length]!)));
  });
  it('la grilla espacial encuentra los vértices de un radio (lo que usará el pincel)', () => {
    const m = malla('huecoCilindro');
    const g = grillaEspacial(m);
    const centro: [number, number, number] = [0, 0, 270];
    const r = 100;
    const esperado = m.vertices.filter((v) => Math.hypot(v.p[0] - centro[0], v.p[1] - centro[1], v.p[2] - centro[2]) <= r).map((v) => v.id);
    expect(g.buscar(centro, r)).toEqual(esperado);
    expect(esperado.length).toBeGreaterThan(10);
  });
});

describe('una malla de F11 vuelve igual del plano', () => {
  it('guardar (JSON) y leer con leerVehiculoDePlano: misma malla, mismos ids, sin descartes', () => {
    const conMalla = Object.keys(ESCULPIDOS).map((nombre, i) => pieza({ uid: `m${i}`, posicion: [i, 0.25, 0], esculpido: ESCULPIDOS[nombre]!(), malla: malla(nombre) }));
    const grafo = { ...grafoVacio('mallas'), piezas: [...conMalla, pieza({ uid: 'b' })] };
    const plano = JSON.parse(JSON.stringify(crearPlano(grafo, 'mallas', null, 'p1')));
    const r = leerVehiculoDePlano(plano, (t) => CATALOGO.porId.has(t));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('mallasDescartadas' in r).toBe(false);
    for (const p of conMalla) expect(r.grafo.piezas.find((x) => x.uid === p.uid)!.malla).toEqual(p.malla);
    expect(r.grafo.piezas.find((x) => x.uid === 'b')!.malla).toBeUndefined();
  });
});
