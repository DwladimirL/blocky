// Cierre T1 (D-25): la física usa la forma real de las piezas del taller.
//  - ahusado → collider convexo (casco de los vértices del tronco), no el cubo que lo envuelve;
//  - escala → collider con las medidas escaladas;
//  - mismo `soldadura` → un solo cuerpo.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { Banco, def, ESCENARIO_PLANO, iniciarRapier } from '../carro/ayudas';

const bloque = (uid: string, pos: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion: pos, rotacion: [0, 0, 0], enGrilla: true, ...extra });
const grafo = (piezas: PiezaColocada[], uniones: GrafoVehiculo['uniones'] = []): GrafoVehiculo => ({ nombre: 'prueba', piezas, uniones, cables: [], controles: [] });

/** Los colliders del mundo que son del vehículo (el suelo del escenario es el primero). */
function colliders(sim: SimulacionVehiculo): RAPIER.Collider[] {
  const todos: RAPIER.Collider[] = [];
  sim.mundo.forEachCollider((c) => todos.push(c));
  return todos.slice(ESCENARIO_PLANO.geometria.length);
}

describe('colliders de las piezas del taller', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('una pieza ahusada tiene un collider convexo con los vértices del tronco, no un cubo', () => {
    const g = grafo([bloque('a', [0, 0.25, 0], { parametros: { escala: [1, 1, 1], ahusado: 0.5, densidadKgM3: 200 } })]);
    const sim = new SimulacionVehiculo(g, def, ESCENARIO_PLANO);
    const [c] = colliders(sim);
    expect(c!.shape.type).toBe(RAPIER.ShapeType.ConvexPolyhedron);
    // La cara de arriba mide la mitad (1 − 0,5): ningún vértice del casco pasa de ±0,125 en X o Z por arriba del centro.
    const pts = (c!.shape as unknown as { vertices: Float32Array }).vertices;
    let arriba = 0;
    for (let i = 0; i < pts.length; i += 3) if (pts[i + 1]! > 0) arriba = Math.max(arriba, Math.abs(pts[i]!), Math.abs(pts[i + 2]!));
    expect(arriba).toBeCloseTo(0.125, 4);
    sim.liberar();
  });

  it('sin ahusado sigue siendo un cubo, y con escala el cubo tiene las medidas escaladas', () => {
    const g = grafo([bloque('a', [0, 0.5, 0], { parametros: { escala: [2, 1, 3], ahusado: 0, densidadKgM3: 200 } })]);
    const sim = new SimulacionVehiculo(g, def, ESCENARIO_PLANO);
    const [c] = colliders(sim);
    expect(c!.shape.type).toBe(RAPIER.ShapeType.Cuboid);
    const h = c!.halfExtents()!;
    expect([h.x, h.y, h.z]).toEqual([0.5, 0.25, 0.75]);
    sim.liberar();
  });

  it('una caja ahusada al máximo apoyada sobre su punta cae y no queda flotando sobre un cubo invisible', () => {
    // Girada 180° en X con 15° de inclinación en Z: la cara angosta mira al suelo.
    const g = grafo([bloque('a', [0, 0.4, 0], { rotacion: [180, 0, 15], parametros: { escala: [1, 1, 1], ahusado: 0.9, densidadKgM3: 200 } })]);
    const b = new Banco(g, ESCENARIO_PLANO);
    const [c] = colliders(b.sim);
    const arribaY = () => {
      const q = c!.rotation();
      return 1 - 2 * (q.x * q.x + q.z * q.z); // el eje Y de la pieza, visto desde el mundo
    };
    expect(Math.abs(arribaY())).toBeGreaterThan(0.9); // al empezar, boca abajo y casi vertical
    b.correr(60 * 8, {});
    // Con un cubo invisible, la caja se quedaría boca abajo sobre su cara plana (|Y| ≈ 1). Con su forma real, vuelca de lado.
    expect(Math.abs(arribaY())).toBeLessThan(0.5);
    expect(Math.hypot(...b.chasis.velocidadLineal)).toBeLessThan(0.05);
    // Descansa sobre una cara lateral inclinada: su centro quedó más bajo que el del cubo (0,25 m).
    expect(c!.translation().y).toBeLessThan(0.25);
    b.liberar();
  });

  it('control: sin ahusado, la misma caja boca abajo se queda sobre su cara plana, con el centro a 0,25 m', () => {
    const g = grafo([bloque('a', [0, 0.4, 0], { rotacion: [180, 0, 15], parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 200 } })]);
    const b = new Banco(g, ESCENARIO_PLANO);
    const [c] = colliders(b.sim);
    b.correr(60 * 8, {});
    expect(c!.translation().y).toBeCloseTo(0.25, 1);
    b.liberar();
  });
});

describe('piezas soldadas', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('las piezas con el mismo grupo de soldadura son un solo cuerpo, aunque el plano no traiga la unión fija entre ellas', () => {
    const g = grafo([bloque('a', [0, 0.25, 0], { soldadura: 's1' }), bloque('b', [0.5, 0.25, 0], { soldadura: 's1' }), bloque('c', [3, 0.25, 0])]);
    const sim = new SimulacionVehiculo(g, def, ESCENARIO_PLANO);
    expect(sim.cuerpoDe('a')).toBe(sim.cuerpoDe('b'));
    expect(sim.cuerpoDe('c')).not.toBe(sim.cuerpoDe('a'));
    sim.liberar();
  });

  it('dos piezas soldadas se mueven juntas: al empujar una por la punta, la otra la sigue sin separarse', () => {
    const g = grafo([bloque('a', [0, 0.25, 0], { soldadura: 's1' }), bloque('b', [0.5, 0.25, 0], { soldadura: 's1' })]);
    const b = new Banco(g, ESCENARIO_PLANO);
    const [ca, cb] = colliders(b.sim);
    b.correr(5, {});
    const distancia = () => Math.hypot(ca!.translation().x - cb!.translation().x, ca!.translation().y - cb!.translation().y, ca!.translation().z - cb!.translation().z);
    const antes = ca!.translation().x;
    expect(distancia()).toBeCloseTo(0.5, 3);
    b.sim.mundo.bodies.getAll()[0]!.applyImpulseAtPoint(new RAPIER.Vector3(400, 0, 0), new RAPIER.Vector3(-0.25, 0.25, 0), true);
    const r = b.correr(60, {});
    expect(r.estado.cuerpos).toHaveLength(1);
    expect([...r.estado.cuerpos[0]!.piezas].sort()).toEqual(['a', 'b']);
    expect(Math.abs(ca!.translation().x - antes)).toBeGreaterThan(0.5); // se movió
    expect(distancia()).toBeCloseTo(0.5, 3); // y siguen a la misma distancia
    b.liberar();
  });
});
