// BL-T8-AIRE · criterio 8 de F8 (blando): tiempo por paso de la física en Node, con el avión de ejemplo y un carro de 60 piezas.
// El área de frente del cuerpo se calcula una vez al armar el vehículo, no en cada paso: el paso no debe cambiar (± 5 %, medido antes y después
// en la entrega), en vuelo libre lejos del suelo para que los contactos no cuenten. La prueba solo falla si algo se dispara (más de 10 ms por paso), para no depender de la máquina del CI.
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { AVION_EJEMPLO, VELOCIDAD_AVION_MS } from '../../../src/contratos/ejemplos/vistas';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { ESCENARIO_PLANO, iniciarRapier } from '../tren/ayudas';
import { carroDe60, def } from '../vistas/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Mediana del tiempo por paso, en ms: el vehículo lanzado a 100 km/h y sin órdenes, tras calentar. */
function msPorPaso(grafo: GrafoVehiculo, pasos = 300): number {
  const sim = new SimulacionVehiculo(grafo, def, { ...ESCENARIO_PLANO, apariciones: [{ id: 'alto', posicion: [0, 1000, 0], rumboGrados: 0 }] });
  sim.fijarVelocidad(VELOCIDAD_AVION_MS);
  const t: number[] = [];
  for (let i = 0; i < pasos; i++) {
    const a = performance.now();
    sim.avanzar({ paso: i, ordenes: [], demandaTotalW: 0 }, { paso: i, fracciones: {}, sinEnergia: [] });
    if (i >= 30) t.push(performance.now() - a);
  }
  sim.liberar();
  return t.sort((x, y) => x - y)[Math.floor(t.length / 2)]!;
}

describe('criterio 8 · costo del paso de la física (Node)', () => {
  it('avión de ejemplo y carro de 60 piezas: mediana por paso, sin dispararse', () => {
    const filas = [
      ['avión (8 piezas)', msPorPaso(AVION_EJEMPLO)],
      ['carro de 60 piezas', msPorPaso(carroDe60())],
    ] as const;
    for (const [n, ms] of filas) {
      console.log(`[aire-f8 costo] ${n}: ${ms.toFixed(4)} ms por paso`);
      expect(ms).toBeLessThan(10);
    }
  });
});
