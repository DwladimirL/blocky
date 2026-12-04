// BL-MEC · parte 3: una leva excéntrica en el motor empuja a un seguidor en su guía: carrera 2·e por vuelta, siguiendo e·sen θ.
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unir } from '../../../src/editor/unir';
import { BANCO } from '../../../src/mundo/escenarios';
import { relacionAcople } from '../../../src/vehiculo/acoples';
import { def, iniciarRapier, Mesa } from '../actuadores/ayudas';
import { reloj } from './engranajes-ayudas';

/** El motor de `reloj` con una leva en su salida y un bloque chico encima, que desliza en vertical (corredera sobre la viga). */
export function levaConSeguidor(): GrafoVehiculo {
  let g = reloj({ ejes: 1 });
  g.piezas = g.piezas.map((p) => (p.uid === 'g1' ? { ...p, tipo: 'leva' } : p));
  g.piezas.push({ uid: 's1', tipo: 'bloque', posicion: [-0.7, 1.1 + 0.35, 0.35], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.3, 0.3, 0.3], ahusado: 0, densidadKgM3: 200 } });
  g.uniones.push({ uid: 'us', tipo: 'corredera', a: { pieza: 'v1', punto: 'z+' }, b: { pieza: 's1', punto: 'z-' }, ancla: [-0.7, 1.45, 0.35], eje: [0, 1, 0], recorrido: [-0.5, 0.5] });
  const r = unir(g, def, 'g1', 's1', { tipo: 'leva' });
  if (!r.ok) throw new Error(r.motivo);
  g = r.grafo;
  return g;
}

describe('leva excéntrica', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('«Unir» → Leva da la carrera; sin guía, o con la guía de través, explica por qué no', () => {
    const g = levaConSeguidor();
    const r = relacionAcople(g, def, 'g1', 's1', 'leva');
    expect(r.ok && r.texto).toContain('Carrera 0,16 m');
    const sinGuia = structuredClone(g);
    sinGuia.uniones = sinGuia.uniones.filter((u) => u.uid !== 'us');
    const a = relacionAcople(sinGuia, def, 'g1', 's1', 'leva');
    expect(!a.ok && a.motivo).toContain('no desliza');
    const deTraves = structuredClone(g);
    deTraves.uniones.find((u) => u.uid === 'us')!.eje = [1, 0, 0];
    const b = relacionAcople(deTraves, def, 'g1', 's1', 'leva');
    expect(!b.ok && b.motivo).toContain('debe apuntar a la leva');
  });

  it('en el banco el seguidor sube y baja 2·e = 0,16 m siguiendo e·sen θ', () => {
    const g = levaConSeguidor();
    const m = new Mesa(g, BANCO);
    m.correr(30);
    const y0 = m.cuerpoDe('s1').posicion[1]! - m.cuerpoDe('v1').posicion[1]!;
    let min = Infinity;
    let max = -Infinity;
    let errorMax = 0;
    m.correr(360, { m1: 0 }, 0, () => {
      const [e] = m.sim.estadosAcoples();
      const d = m.cuerpoDe('s1').posicion[1]! - m.cuerpoDe('v1').posicion[1]! - y0;
      min = Math.min(min, d);
      max = Math.max(max, d);
      errorMax = Math.max(errorMax, Math.abs(d - 0.08 * Math.sin(e!.posA)));
    });
    const [e] = m.sim.estadosAcoples();
    console.log(`[BL-MEC3] leva: ${(e!.posA / (2 * Math.PI)).toFixed(2)} vueltas, carrera ${(max - min).toFixed(4)} m (teórica 0,16), error máx ${(errorMax * 1000).toFixed(1)} mm`);
    expect(Math.abs(e!.posA / (2 * Math.PI))).toBeGreaterThan(1.2);
    expect(max - min).toBeCloseTo(0.16, 2);
    expect(errorMax).toBeLessThan(0.01);
    m.liberar();
  });
});
