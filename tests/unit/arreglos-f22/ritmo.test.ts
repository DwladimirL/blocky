// BL-T22-ARREGLOS, criterio 14: 20 relaciones se resuelven en 8 ms o menos (p90), también con el sentido nuevo. Es la misma cuenta de la revisión de F22: once bloques en fila, cada uno pegado al
// anterior y a su altura.
import { expect, it } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { acomodar } from '../../../src/editor/relacionar';
import { resolverRelaciones } from '../../../src/relaciones/resolver';
import { ref } from '../relaciones/ayudas';
import { def, grafo, pieza } from './ayudas';

it('20 relaciones, en 8 ms o menos', () => {
  let g = grafo(Array.from({ length: 11 }, (_, i) => pieza(`b${i}`, 'bloque', [i * 0.8, 0.25 + (i % 3) * 0.1, 0])));
  const poner = (tipo: 'coincidente' | 'distancia', u: Uid, da: Vec3, v: Uid, db: Vec3) => {
    const r = acomodar(g, def, { tipo, a: ref(g, u, 'cara', da).ref, b: ref(g, v, 'cara', db).ref, ...(tipo === 'distancia' ? { distanciaM: 0 } : {}) });
    if (!r.ok) throw new Error(r.motivo);
    g = r.grafo;
  };
  for (let i = 1; i < 11; i++) {
    poner('coincidente', `b${i}`, [-1, 0, 0], `b${i - 1}`, [1, 0, 0]);
    poner('distancia', `b${i}`, [0, 1, 0], `b${i - 1}`, [0, 1, 0]);
  }
  expect(g.relaciones).toHaveLength(20);
  for (const mueve of [['b10'], g.piezas.slice(1).map((p) => p.uid)]) {
    const ms: number[] = [];
    for (let i = 0; i < 60; i++) {
      const h = { ...g, piezas: g.piezas.map((p) => (mueve.includes(p.uid) ? { ...p, posicion: p.posicion.map((x) => x + 0.05 * Math.sin(i + x)) as Vec3 } : p)) };
      const t = performance.now();
      resolverRelaciones(h, def, g.relaciones!, { mueve });
      ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    expect(ms[54]!).toBeLessThan(8);
  }
});
