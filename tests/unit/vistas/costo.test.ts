// BL-T7-DATOS · criterio 13 de F7 (blando): tiempo por llamada de cada capa en Node, con el avión de ejemplo y un carro de 60 piezas, y las tres juntas.
// La meta (< 1 ms por paso con las tres encendidas) es del aparato y está sin medir: aquí se mide en Node y se deja en la entrega.
// La prueba solo falla si algo se dispara (más de 10 ms por llamada), para no depender de la máquina del CI.
import { beforeAll, describe, expect, it } from 'vitest';
import { LINEAS_AIRE_POR_DEFECTO } from '../../../src/contratos/vistas';
import type { DatosFlujo } from '../../../src/contratos/vistas';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { EstadoFisico, Telemetria } from '../../../src/contratos/fisica';
import { AVION_EJEMPLO, VELOCIDAD_AVION_MS } from '../../../src/contratos/ejemplos/vistas';
import { accionesVacias } from '../../../src/contratos/entrada';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { calcularAire, calcularEsfuerzo, calcularFlujo } from '../../../src/vistas';
import { iniciarRapier } from '../tren/ayudas';
import { carroDe60, def, pasoA } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Mediana del tiempo por llamada, en ms, tras calentar. */
function medir(f: () => unknown, veces = 200): number {
  for (let i = 0; i < 30; i++) f();
  const t: number[] = [];
  for (let i = 0; i < veces; i++) {
    const a = performance.now();
    f();
    t.push(performance.now() - a);
  }
  return t.sort((x, y) => x - y)[Math.floor(t.length / 2)]!;
}

interface Caso {
  nombre: string;
  grafo: GrafoVehiculo;
  estado: EstadoFisico;
  telemetria: Telemetria;
  datos: DatosFlujo;
}

function caso(nombre: string, grafo: GrafoVehiculo): Caso {
  const r = pasoA(grafo, VELOCIDAD_AVION_MS);
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 0);
  a.ejes.acelerar = 1;
  const ordenes = generarOrdenes(a, grafo, def, 0);
  const e = repartirEnergia(grafo, def, ordenes, cargasIniciales(grafo, def), 1 / 60);
  return { nombre, grafo, estado: r.estado, telemetria: r.telemetria, datos: { reparto: e.reparto, ordenes, balance: e.balance, combustible: null } };
}

describe('criterio 13 · costo por llamada (Node)', () => {
  it('cada capa y las tres juntas, en el taller y en la prueba, con el avión y con un carro de 60 piezas', () => {
    const casos = [caso('avión (8 piezas)', AVION_EJEMPLO), caso('carro de 60 piezas', carroDe60())];
    const filas: string[] = [];
    for (const c of casos) {
      const prueba = {
        esfuerzo: () => calcularEsfuerzo(c.grafo, def, c.telemetria),
        aire: () => calcularAire(c.grafo, def, c.estado, 100, LINEAS_AIRE_POR_DEFECTO),
        flujo: () => calcularFlujo(c.grafo, def, c.datos),
      };
      const taller = {
        esfuerzo: () => calcularEsfuerzo(c.grafo, def, null),
        aire: () => calcularAire(c.grafo, def, null, 100, LINEAS_AIRE_POR_DEFECTO),
        flujo: () => calcularFlujo(c.grafo, def, { reparto: null, ordenes: null, balance: null, combustible: null }),
      };
      for (const [modo, capas] of [['prueba', prueba], ['taller', taller]] as const) {
        const ms = { esfuerzo: medir(capas.esfuerzo), aire: medir(capas.aire), flujo: medir(capas.flujo), juntas: medir(() => (capas.esfuerzo(), capas.aire(), capas.flujo())) };
        filas.push(`${c.nombre} · ${modo}: esfuerzo ${ms.esfuerzo.toFixed(3)} ms · aire ${ms.aire.toFixed(3)} ms · flujo ${ms.flujo.toFixed(3)} ms · las tres ${ms.juntas.toFixed(3)} ms`);
        for (const v of Object.values(ms)) expect(v).toBeLessThan(10);
      }
    }
    console.info(`[BL-T7-DATOS] costo por llamada (mediana de 200, Node):\n${filas.join('\n')}`);
  });
});
