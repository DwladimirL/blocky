// Nodo `vista-explotada` (F22, D-196): orden, dirección y que nada se encime con todo afuera.
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { avanceDePaso, explotar, pasoEn, posesEn, type Explosion } from '../../../src/editor/explotar';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { cajaPieza } from '../../../src/vehiculo/geometria';
import { conVolante, motorAMano, UIDS } from '../motor-chico/ayudas';
import { def, fija, grafo, pieza } from '../relaciones/ayudas';

const kit = (id: string) => KITS_DE_FABRICA.find((x) => x.id === id)!.crear();
/** Las cajas de lo que sale por separado, con todo afuera. Lo soldado es una sola cosa. */
function encimadas(g: GrafoVehiculo, e: Explosion): string[] {
  const poses = posesEn(e, g, 1);
  const cajas = g.piezas.map((p) => ({ p, c: cajaPieza(def(p.tipo)!, { ...p, posicion: (poses.get(p.uid)?.posicion ?? p.posicion) }) }));
  const r: string[] = [];
  cajas.forEach((a, i) => cajas.slice(i + 1).forEach((b) => {
    if (a.p.soldadura && a.p.soldadura === b.p.soldadura) return;
    const x = new Box3().copy(a.c).intersect(b.c);
    if (!x.isEmpty() && Math.min(...x.getSize(new Vector3()).toArray()) > 3e-4) r.push(`${a.p.uid}-${b.p.uid}`);
  }));
  return r;
}

describe('vista explotada', () => {
  it('motor de un cilindro: al revés de como se arma, por el eje de cada unión, sin encimarse', () => {
    const g = conVolante(motorAMano());
    const solo = { ...g, piezas: g.piezas.filter((p) => p.tipo.startsWith('motor-')) };
    solo.uniones = g.uniones.filter((u) => [u.a.pieza, u.b.pieza].every((x) => solo.piezas.some((p) => p.uid === x)));
    const e = explotar(solo, def);
    expect(e.pasos.map((p) => p.nombre)).toEqual(['Volante', 'Culata', 'Pistón', 'Biela', 'Cigüeñal']);
    expect(encimadas(solo, e)).toEqual([]);
    const hacia = (u: string) => e.tramos.get(u)![0]!.corre.clone().normalize();
    expect(hacia(UIDS.piston).y).toBeCloseTo(1);
    expect(hacia(UIDS.culata).y).toBeCloseTo(1);
    expect(Math.abs(hacia(UIDS.ciguenal).x)).toBeCloseTo(1);
    expect(e.tramos.has(UIDS.bloque)).toBe(false);
    expect(e.pasos.at(-1)!.nota).toBe('El cigüeñal sale atravesando el bloque');
    expect(e.pasos[2]!.nota).toBeNull();
  });

  it('en 0 no mueve nada; el vehículo no cambia', () => {
    const g = kit('kit-motor');
    const antes = JSON.stringify(g);
    const e = explotar(g, def);
    expect(posesEn(e, g, 0).size).toBe(0);
    posesEn(e, g, 0.4);
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('nada se encima en los ejemplos y los kits', () => {
    const ej = ejemplosDelTaller(def) as unknown as Record<string, () => GrafoVehiculo>;
    for (const [id, g] of [...['primera-biela', 'primer-motor', 'carro', 'brazo', 'tren', 'primer-reloj'].map((x) => [x, ej[x]!()] as const), ...['kit-motor', 'kit-caja', 'kit-carro'].map((x) => [x, kit(x)] as const)]) {
      const e = explotar(g, def);
      expect(encimadas(g, e), id).toEqual([]);
    }
  });

  it('las iguales salen juntas y un conjunto sale entero antes de abrirse', () => {
    const g = grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('r1', 'rueda', [0.4, 0.25, 0]), pieza('r2', 'rueda', [-0.4, 0.25, 0])], [fija('u1', 'b', 'r1'), fija('u2', 'b', 'r2')]);
    expect(explotar(g, def).pasos).toMatchObject([{ piezas: ['r1', 'r2'], cuantas: 2 }]);
    const c = grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('m', 'bloque', [0, 0.75, 0], { conjunto: 'c' }), pieza('n', 'rueda', [0, 1.25, 0], { conjunto: 'c' })], [fija('u1', 'b', 'm'), fija('u2', 'm', 'n')]);
    const e = explotar(c, def);
    expect(e.pasos.map((p) => p.piezas)).toEqual([['m', 'n'], ['n']]);
    expect(encimadas(c, e)).toEqual([]);
    expect(explotar(c, def, 'c').pasos.map((p) => p.piezas)).toEqual([['n']]);
  });

  it('pasos: el título y las flechas', () => {
    const e = { pasos: Array.from({ length: 5 }, () => ({ piezas: [], nombre: '', cuantas: 1, nota: null })) };
    expect([0, 0.01, 0.2, 0.21, 1].map((a) => pasoEn(e, a))).toEqual([0, 1, 1, 2, 5]);
    expect(avanceDePaso(e, 0, 1)).toBeCloseTo(0.2);
    expect(avanceDePaso(e, 0.3, 1)).toBeCloseTo(0.4);
    expect(avanceDePaso(e, 0.3, -1)).toBeCloseTo(0.2);
    expect(avanceDePaso(e, 0, -1)).toBe(0);
    expect(avanceDePaso(e, 1, 1)).toBe(1);
  });

  it('una sola pieza no tiene pasos', () => {
    expect(explotar(grafo([pieza('b', 'bloque', [0, 0.25, 0])]), def).pasos).toEqual([]);
  });
});
