// BL-T7-DATOS · capa de flujo (criterio 5 de F7): un tramo por cable con su caudal en W o L/h; en cada fuente, lo que sale es lo que entrega (±1 %);
// un consumidor sin energía sale quieto y dice por qué; en el taller, el consumo nominal, dicho en el motivo.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { erroresCapaFlujo, erroresCuadreFlujo, salidaPorFuente } from '../../../src/contratos/vistas';
import {
  BALANCE_FLUJO_EJEMPLO,
  CAPA_FLUJO_BATERIA_VACIA_EJEMPLO,
  CAPA_FLUJO_EJEMPLO,
  COMBUSTIBLE_FLUJO_EJEMPLO,
  RED_FLUJO_EJEMPLO,
  REPARTO_FLUJO_EJEMPLO,
  SALIDA_FUENTES_FLUJO_EJEMPLO,
} from '../../../src/contratos/ejemplos/vistas';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { litrosIniciales, repartirCombustible } from '../../../src/energia/combustible';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { calcularFlujo, calcularFlujoConSentido, erroresCuadreRed, MOTIVO_TALLER } from '../../../src/vistas';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { cerca, def } from './ayudas';

const datosEjemplo = { reparto: REPARTO_FLUJO_EJEMPLO, ordenes: null, balance: BALANCE_FLUJO_EJEMPLO, combustible: COMBUSTIBLE_FLUJO_EJEMPLO };

describe('criterio 5 · la red de ejemplo (batería con dos motores y tanque con su motor)', () => {
  it('da los caudales del contrato (±1 %), en su unidad, y cada fuente cuadra con lo que entrega', () => {
    const capa = calcularFlujo(RED_FLUJO_EJEMPLO, def, datosEjemplo);
    expect(erroresCapaFlujo(capa, RED_FLUJO_EJEMPLO)).toEqual([]);
    expect(capa.tramos.map((t) => t.cable)).toEqual(RED_FLUJO_EJEMPLO.cables.map((c) => c.uid));
    for (const e of CAPA_FLUJO_EJEMPLO.tramos) {
      const t = capa.tramos.find((x) => x.cable === e.cable)!;
      expect(t.unidad).toBe(e.unidad);
      expect(cerca(t.caudal, e.caudal)).toBe(true);
    }
    expect(erroresCuadreFlujo(capa, SALIDA_FUENTES_FLUJO_EJEMPLO)).toEqual([]);
    // Lo que pide cada motor eléctrico: su consumo de 8 000 W (recibe 5 000 de 8 000 W).
    expect(capa.tramos.find((t) => t.cable === 'c1')!.pedido).toBe(8000);
  });

  it('con la batería vacía, los motores eléctricos salen quietos y dicen por qué; el tanque sigue', () => {
    const capa = calcularFlujo(RED_FLUJO_EJEMPLO, def, {
      ...datosEjemplo,
      reparto: { ...REPARTO_FLUJO_EJEMPLO, fracciones: { m1: 0, m2: 0 }, sinEnergia: ['m1', 'm2'] },
      balance: { ...BALANCE_FLUJO_EJEMPLO, produccionW: 0, consumoW: 0, faltanteW: 16000, cargaWh: { e1: 0 }, cargaTotalWh: 0 },
    });
    expect(erroresCapaFlujo(capa, RED_FLUJO_EJEMPLO)).toEqual([]);
    for (const e of CAPA_FLUJO_BATERIA_VACIA_EJEMPLO.tramos) {
      const t = capa.tramos.find((x) => x.cable === e.cable)!;
      expect(cerca(t.caudal, e.caudal)).toBe(true);
      if (e.caudal === 0) expect(t.motivo).toMatch(/vacía/);
    }
  });

  it('con el tanque vacío, el conducto del motor de cilindros sale quieto con su motivo', () => {
    const capa = calcularFlujo(RED_FLUJO_EJEMPLO, def, {
      ...datosEjemplo,
      reparto: { ...REPARTO_FLUJO_EJEMPLO, fraccionesCombustible: { mc1: 0 } },
      combustible: { ...COMBUSTIBLE_FLUJO_EJEMPLO, consumoLh: 0, faltanteLh: 12, litros: { t1: 0 }, litrosTotal: 0, sinCombustible: ['mc1'] },
    });
    const c3 = capa.tramos.find((t) => t.cable === 'c3')!;
    expect(c3.caudal).toBe(0);
    expect(c3.motivo).toMatch(/tanque está vacío/);
    expect(erroresCapaFlujo(capa, RED_FLUJO_EJEMPLO)).toEqual([]);
  });

  it('en el taller (sin paso): cada consumidor a su consumo nominal, cuadra y lo dice en cada tramo', () => {
    const r = calcularFlujoConSentido(RED_FLUJO_EJEMPLO, def, { reparto: null, ordenes: null, balance: null, combustible: null });
    expect(erroresCapaFlujo(r.capa, RED_FLUJO_EJEMPLO)).toEqual([]);
    for (const t of r.capa.tramos) expect(t.motivo).toBe(MOTIVO_TALLER);
    // Dos motores de 8 000 W con una batería de 10 000 W: reparto proporcional, 5 000 W cada uno.
    expect(cerca(r.capa.tramos.find((t) => t.cable === 'c1')!.caudal, 5000)).toBe(true);
    expect(erroresCuadreFlujo(r.capa, r.salidas)).toEqual([]);
    expect(r.salidas.t1!.caudal).toBeGreaterThan(0);
  });
});

describe('redes que no son una estrella: cadena, anillo y cables al revés', () => {
  const base = (cables: [string, string][]): GrafoVehiculo => ({ ...RED_FLUJO_EJEMPLO, cables: cables.map(([desde, hasta], i) => ({ uid: `k${i}`, desde, hasta })) });
  const datos = { reparto: { paso: 1, fracciones: { m1: 0.625, m2: 0.625 }, sinEnergia: [] }, ordenes: null, balance: BALANCE_FLUJO_EJEMPLO, combustible: null };

  it('en cadena (batería → motor 1 → motor 2), por el primer cable pasa todo y por el segundo lo del motor 2; cuadra', () => {
    const r = calcularFlujoConSentido(base([['e1', 'm1'], ['m1', 'm2']]), def, datos);
    expect(cerca(r.capa.tramos[0]!.caudal, 10000)).toBe(true);
    expect(cerca(r.capa.tramos[1]!.caudal, 5000)).toBe(true);
    expect(erroresCuadreRed(r)).toEqual([]);
    expect(r.sentido).toEqual({ k0: 1, k1: 1 });
  });

  it('con un cable dibujado al revés (motor → batería), el caudal es el mismo y el sentido lo dice', () => {
    const r = calcularFlujoConSentido(base([['m1', 'e1'], ['e1', 'm2']]), def, datos);
    expect(cerca(r.capa.tramos[0]!.caudal, 5000)).toBe(true);
    expect(r.sentido.k0).toBe(-1);
    expect(erroresCuadreRed(r)).toEqual([]);
  });

  it('en anillo (batería, motor 1 y motor 2 unidos en triángulo) se reparte por los dos caminos y cuadra', () => {
    const r = calcularFlujoConSentido(base([['e1', 'm1'], ['m1', 'm2'], ['m2', 'e1']]), def, datos);
    expect(erroresCuadreRed(r)).toEqual([]);
    expect(erroresCapaFlujo(r.capa)).toEqual([]);
    // Simétrico: de la batería salen 5 000 W por cada lado y por el cable entre los motores no pasa nada (con su motivo).
    expect(cerca(r.capa.tramos[0]!.caudal, 5000)).toBe(true);
    expect(cerca(r.capa.tramos[2]!.caudal, 5000)).toBe(true);
    expect(r.capa.tramos[1]!.caudal).toBe(0);
    expect(r.capa.tramos[1]!.motivo).toBeTruthy();
  });

  it('un cable a un consumidor sin fuente en su grupo sale quieto: «sin fuente»', () => {
    const g: GrafoVehiculo = { ...RED_FLUJO_EJEMPLO, cables: [{ uid: 'k0', desde: 'b1', hasta: 'm1' }] };
    const capa = calcularFlujo(g, def, { reparto: { paso: 1, fracciones: { m1: 0, m2: 0 }, sinEnergia: ['m1', 'm2'] }, ordenes: null, balance: null, combustible: null });
    expect(capa.tramos[0]!.caudal).toBe(0);
    expect(capa.tramos[0]!.motivo).toMatch(/Sin fuente/);
  });
});

describe('criterio 5 en un vehículo simulado: lo que sale de cada fuente es lo que reparte red-energia', () => {
  it('el carro eléctrico a fondo: los W de la batería son el consumo del balance (±1 %) en 30 pasos seguidos', () => {
    let carga = cargasIniciales(CARRO_EJEMPLO, def);
    for (let i = 0; i < 30; i++) {
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, i);
      a.ejes.acelerar = 1;
      const ordenes = generarOrdenes(a, CARRO_EJEMPLO, def, i);
      const r = repartirEnergia(CARRO_EJEMPLO, def, ordenes, carga, 1 / 60);
      carga = r.cargaWh;
      const f = calcularFlujoConSentido(CARRO_EJEMPLO, def, { reparto: r.reparto, ordenes, balance: r.balance, combustible: null });
      expect(erroresCapaFlujo(f.capa, CARRO_EJEMPLO)).toEqual([]);
      expect(cerca(salidaPorFuente(f.capa).e1!.caudal, r.balance.consumoW)).toBe(true);
      expect(r.balance.consumoW).toBeGreaterThan(0);
    }
  });

  it('el camión de dos motores de cilindros a fondo: los L/h del tanque son el gasto del balance (±1 %), aunque el tanque alimente a los dos', () => {
    const grafo = camionDeReferencia();
    // El reparto de un paso a fondo, como lo hace la sesión de prueba (src/manejo/prueba.ts).
    const cargas: Record<string, number> = {};
    for (const p of grafo.piezas) if (def(p.tipo)?.categoria === 'motor-cilindros') cargas[p.uid] = 1;
    const c = repartirCombustible(grafo, def, litrosIniciales(grafo, def), 1 / 60, { cargas });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 0);
    a.ejes.acelerar = 1;
    const ordenes = generarOrdenes(a, grafo, def, 0);
    const f = calcularFlujoConSentido(grafo, def, { reparto: { paso: 0, fracciones: {}, sinEnergia: [], fraccionesCombustible: c.fracciones }, ordenes, balance: null, combustible: c.balance });
    expect(erroresCapaFlujo(f.capa, grafo)).toEqual([]);
    expect(erroresCuadreRed(f)).toEqual([]);
    const tanque = grafo.piezas.find((p) => def(p.tipo)?.categoria === 'tanque')!.uid;
    expect(cerca(f.salidas[tanque]!.caudal, c.balance.consumoLh)).toBe(true);
    expect(f.capa.tramos.every((t) => t.unidad === 'L/h' && t.caudal > 0)).toBe(true);
  });
});
