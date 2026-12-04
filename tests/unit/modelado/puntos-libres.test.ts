// BL-MOD parte 1: puntos propios donde se toca la pieza (en una arista o libres dentro de una cara) y «Vecinas quietas» al esculpir.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { construirEsculpido, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import { triangularCara } from '../../../src/catalogo/parametricas/triangular';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { Esculpido, GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { esculpidoBienFormado, grafoVacio } from '../../../src/contratos/vehiculo';
import { esculpidoActual, lugarEnPieza, mismoCuerpo, moverPunto, quitarPunto, sumarPuntoEn } from '../../../src/editor/esculpir';
import { puntosEnVehiculo } from '../../../src/vehiculo/geometria';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo().obtener;
const bloqueDef = def('bloque')!;
const bloque = (uid: string, posicion: Vec3): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true });
const torre = (): GrafoVehiculo => ({
  ...grafoVacio('torre'),
  piezas: [bloque('a', [0, 0.25, 0]), bloque('b', [0, 0.75, 0])],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } }],
});
const pieza = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;
const conLibre = (pos: Vec3, cara = 'y+'): Esculpido => {
  const e = esculpidoInicial(bloqueDef);
  return { ...e, puntos: [...e.puntos, { id: 'p1', posicion: pos, cara }] };
};
const area = (pts: [number, number][], [a, b, c]: [number, number, number]) =>
  ((pts[b]![0] - pts[a]![0]) * (pts[c]![1] - pts[a]![1]) - (pts[b]![1] - pts[a]![1]) * (pts[c]![0] - pts[a]![0])) / 2;

describe('modelado · triangular una cara con puntos libres', () => {
  const cuadrado: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  it('un punto adentro parte el cuadrado en triángulos que lo cubren entero, todos antihorarios', () => {
    const pts: [number, number][] = [...cuadrado, [0.3, 0.6]];
    const r = triangularCara(pts, [0, 1, 2, 3], [4]);
    if (!('tris' in r)) throw new Error('falló');
    expect(r.tris.every((t) => area(pts, t) > 0)).toBe(true);
    expect(r.tris.reduce((s, t) => s + area(pts, t), 0)).toBeCloseTo(1, 9);
    expect(r.tris.some((t) => t.includes(4))).toBe(true);
  });
  it('varios puntos, uno sobre una arista interna: sigue cubriendo y usa todos', () => {
    const pts: [number, number][] = [...cuadrado, [0.5, 0.5], [0.25, 0.25], [0.8, 0.3]];
    const r = triangularCara(pts, [0, 1, 2, 3], [4, 5, 6]);
    if (!('tris' in r)) throw new Error('falló');
    expect(r.tris.reduce((s, t) => s + area(pts, t), 0)).toBeCloseTo(1, 9);
    for (const q of [4, 5, 6]) expect(r.tris.some((t) => t.includes(q))).toBe(true);
    expect(r.tris.every((t) => area(pts, t) > 1e-6)).toBe(true);
  });
  it('un punto afuera de la cara es un error que lo nombra', () => {
    expect(triangularCara([...cuadrado, [1.4, 0.5]], [0, 1, 2, 3], [4])).toEqual({ error: 'fuera', punto: 4 });
  });
});

describe('modelado · forma con puntos libres', () => {
  it('un punto libre en la cara de arriba, subido 0,2 m, hace una pirámide: el volumen sube lo justo y la unión de arriba queda en la punta', () => {
    const p = construirEsculpido(bloqueDef, conLibre([0, 0.45, 0]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(0.125 + (0.25 * 0.2) / 3, 6);
    const arriba = p.puntosUnion.find((x) => x.id === 'y+')!;
    expect(arriba.posicion[1]).toBeCloseTo(0.45, 4);
  });
  it('sin moverlo, el punto libre no cambia nada: el mismo volumen y la misma unión', () => {
    const p = construirEsculpido(bloqueDef, conLibre([0.1, 0.25, -0.05]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(0.125, 9);
    expect(p.puntosUnion.find((x) => x.id === 'y+')!.posicion).toEqual([0, 0.25, 0]);
  });
  it('un punto libre llevado fuera de su cara se rechaza con su nombre', () => {
    const p = construirEsculpido(bloqueDef, conLibre([0.6, 0.3, 0]));
    expect(p.valido).toBe(false);
    expect(p.motivo).toMatch(/p1 se salió de la cara de arriba/);
  });
  it('un archivo con cara y arista a la vez no es una forma bien armada', () => {
    const e = conLibre([0, 0.25, 0]);
    expect(esculpidoBienFormado(e)).toBe(true);
    e.puntos[8]!.arista = ['v4', 'v5'];
    expect(esculpidoBienFormado(e)).toBe(false);
  });
  it('el plano guarda y vuelve a abrir el punto libre', () => {
    const g = torre();
    pieza(g, 'a').esculpido = conLibre([0, 0.35, 0]);
    const r = leerGrafo(serializarGrafo(g), (t) => !!def(t));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.esculpidosDescartados ?? []).toEqual([]);
    expect(pieza(r.grafo, 'a').esculpido!.puntos[8]).toEqual({ id: 'p1', posicion: [0, 0.35, 0], cara: 'y+' });
  });
});

describe('modelado · tocar la pieza para sumar un punto', () => {
  const p = construirEsculpido(bloqueDef, esculpidoInicial(bloqueDef));
  const e = esculpidoInicial(bloqueDef);
  const abajo: Vec3 = [0, -1, 0];
  it('en el medio de la cara de arriba: un lugar dentro de la cara', () => {
    expect(lugarEnPieza(p, e, [0.05, 3, -0.1], abajo)).toEqual({ tipo: 'cara', cara: 'y+', posicion: [0.05, 0.25, -0.1] });
  });
  it('cerca del borde: un lugar sobre la arista, donde se tocó (no en su medio)', () => {
    const l = lugarEnPieza(p, e, [0.23, 3, 0.1], abajo)!;
    expect(l.tipo).toBe('arista');
    expect(l.posicion[0]).toBeCloseTo(0.25, 6);
    expect(l.posicion[2]).toBeCloseTo(0.1, 6);
  });
  it('cerca de una esquina: esa esquina', () => {
    expect(lugarEnPieza(p, e, [0.24, 3, 0.24], abajo)).toMatchObject({ tipo: 'punto', id: 'v7' });
  });
  it('un rayo que no toca la pieza: nada', () => {
    expect(lugarEnPieza(p, e, [2, 3, 0], abajo)).toBeNull();
  });
});

describe('modelado · esculpir una pieza unida', () => {
  it('se suma un punto libre en la cara unida, se sube, y la de arriba se apoya en la punta (modo de siempre)', () => {
    const g = torre();
    const lugar = lugarEnPieza(construirEsculpido(bloqueDef, esculpidoInicial(bloqueDef)), esculpidoInicial(bloqueDef), [0.05, 3, 0.05], [0, -1, 0])!;
    const r1 = sumarPuntoEn(g, def, 'a', lugar);
    expect(r1.ok).toBe(true);
    expect(r1.id).toBe('p1');
    expect(pieza(r1.grafo, 'b').posicion).toEqual([0, 0.75, 0]);
    const r2 = moverPunto(r1.grafo, def, 'a', 'p1', [0.05, 0.4, 0.05]);
    expect(r2.ok).toBe(true);
    expect(pieza(r2.grafo, 'b').posicion[1]).toBeCloseTo(0.9, 4);
    expect(quitarPunto(r2.grafo, def, 'a', 'p1').ok).toBe(true);
  });
  it('con «Vecinas quietas» la de arriba no se mueve y la pieza queda encimada, con aviso', () => {
    const g = torre();
    const r = moverPunto(g, def, 'a', 'v7', [0.25, 0.5, 0.25], { vecinas: 'quietas' });
    expect(r.ok).toBe(true);
    expect(pieza(r.grafo, 'b').posicion).toEqual([0, 0.75, 0]);
    expect(r.avisos.join(' ')).toMatch(/encimada con 1 pieza/);
    // La unión sigue en el grafo: las dos piezas son un solo cuerpo.
    expect(r.grafo.uniones).toHaveLength(1);
  });
  it('con «Vecinas quietas» igual se rechaza meterse en una pieza que no es del mismo cuerpo', () => {
    const g = torre();
    g.piezas.push(bloque('c', [0.5, 0.25, 0]));
    const r = moverPunto(g, def, 'a', 'v7', [0.5, 0.25, 0.25], { vecinas: 'quietas' });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/choca con otra pieza/);
  });
  it('el mismo cuerpo sigue las uniones fijas y la soldadura, no las bisagras', () => {
    const g = torre();
    g.piezas.push(bloque('c', [0, 1.25, 0]), bloque('d', [0.5, 0.25, 0]));
    g.uniones.push({ uid: 'u2', tipo: 'fija', a: { pieza: 'b', punto: 'y+' }, b: { pieza: 'c', punto: 'y-' } });
    g.uniones.push({ uid: 'u3', tipo: 'bisagra', a: { pieza: 'a', punto: 'x+' }, b: { pieza: 'd', punto: 'x-' } });
    expect([...mismoCuerpo(g, 'a')].sort()).toEqual(['b', 'c']);
  });
  it('el punto de unión de la cara con el punto libre sigue en su superficie', () => {
    const g = torre();
    const r = moverPunto(sumarPuntoEn(g, def, 'a', { tipo: 'cara', cara: 'y+', posicion: [0, 0.25, 0] }).grafo, def, 'a', 'p1', [0, 0.35, 0], { vecinas: 'quietas' });
    expect(r.ok).toBe(true);
    const pu = puntosEnVehiculo(bloqueDef, pieza(r.grafo, 'a')).find((x) => x.id === 'y+')!;
    expect(pu.posicion.y).toBeCloseTo(0.6, 4);
    expect(esculpidoActual(r.grafo, def, 'a')!.puntos).toHaveLength(9);
  });
});
