// BL-T3-MOTOR · `red-energia` con combustible (D-32): tanques en litros que alimentan motores de cilindros por paso.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_BASE } from '../../../src/catalogo';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE, PIEZA_MOTOR_CILINDROS, salidaMotor } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { litrosIniciales, repartirCombustible } from '../../../src/energia/combustible';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';

const def = cargarCatalogo({ ...CATALOGO_BASE, piezas: [...CATALOGO_BASE.piezas, PIEZA_MOTOR_CILINDROS] }).obtener;

const pieza = (uid: string, tipo: string, x: number): PiezaColocada => ({ uid, tipo, posicion: [x, 0, 0], rotacion: [0, 0, 0], enGrilla: true });
/** Un grafo con motores de cilindros (m1…), tanques (t1…) y los cables dados «desde → hasta». */
function grafo(motores: string[], tanques: string[], cables: Array<[string, string]>): GrafoVehiculo {
  return {
    nombre: 'prueba',
    piezas: [...motores.map((u, i) => pieza(u, 'motor-cilindros', i)), ...tanques.map((u, i) => pieza(u, 'tanque-combustible', 10 + i))],
    uniones: [],
    cables: cables.map(([desde, hasta], i) => ({ uid: `c${i}`, desde, hasta })),
    controles: [],
  };
}
const motor = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);

describe('el tanque de combustible', () => {
  it('es una pieza nueva con capacidad en L, masa, puntos de unión y un solo stat con unidad', () => {
    const t = def('tanque-combustible')!;
    expect(t.combustible?.capacidadL).toBe(60);
    expect(t.categoria).toBe('tanque');
    expect(t.masa).toMatchObject({ modo: 'fija' });
    expect(t.puntosUnion.length).toBeGreaterThan(0);
    expect(t.stats).toHaveLength(1);
    expect(t.stats[0]!.unidad).toBe('L');
    expect(t.energia).toEqual({ produccionW: 0, consumoW: 0, capacidadWh: 0 });
  });

  it('empieza lleno', () => {
    const g = grafo(['m1'], ['t1', 't2'], []);
    expect(litrosIniciales(g, def)).toEqual({ t1: 60, t2: 60 });
  });
});

describe('repartirCombustible: por paso', () => {
  it('con combustible de sobra el motor recibe todo y el tanque baja en litros: ralentí un segundo', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const r = repartirCombustible(g, def, litrosIniciales(g, def), 1, { cargas: { m1: 1 } });
    expect(r.fracciones.m1).toBe(1);
    expect(r.balance.consumoLh).toBeCloseTo(motor.consumoLh, 6);
    expect(r.litros.t1).toBeCloseTo(60 - motor.consumoLh / 3600, 6);
    expect(r.balance.faltanteLh).toBe(0);
    expect(r.balance.sinCombustible).toEqual([]);
    expect(r.balance.litrosTotal).toBeCloseTo(r.litros.t1!, 9);
    expect(r.balance.capacidadTotalL).toBe(60);
  });

  it('gasta más a más carga: a pleno consume más litros por paso que al ralentí', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const L0 = litrosIniciales(g, def);
    const pleno = repartirCombustible(g, def, L0, 60, { cargas: { m1: 1 } });
    const ralenti = repartirCombustible(g, def, L0, 60, { cargas: { m1: 0 } });
    expect(60 - pleno.litros.t1!).toBeGreaterThan(60 - ralenti.litros.t1!);
    expect(60 - ralenti.litros.t1!).toBeCloseTo(motor.consumoRalentiLh / 60, 6);
  });

  it('sin combustible el motor da 0: tanque vacío → fracción 0, el motor se marca sin combustible y su salida es 0', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const r = repartirCombustible(g, def, { t1: 0 }, 1, { cargas: { m1: 1 } });
    expect(r.fracciones.m1).toBe(0);
    expect(r.balance.sinCombustible).toEqual(['m1']);
    expect(r.balance.faltanteLh).toBeCloseTo(motor.consumoLh, 6);
    expect(salidaMotor(motor, 1, r.fracciones.m1!)).toEqual({ parNm: 0, potenciaKW: 0, consumoLh: 0 });
  });

  it('sin cable al tanque, el motor da 0 aunque el tanque esté lleno', () => {
    const g = grafo(['m1'], ['t1'], []);
    const r = repartirCombustible(g, def, litrosIniciales(g, def), 1, { cargas: { m1: 1 } });
    expect(r.fracciones.m1).toBe(0);
    expect(r.balance.sinCombustible).toEqual(['m1']);
    expect(r.litros.t1).toBe(60);
  });

  it('un motor sin ningún tanque en el vehículo también da 0', () => {
    const g = grafo(['m1'], [], []);
    const r = repartirCombustible(g, def, {}, 1, { cargas: { m1: 1 } });
    expect(r.fracciones.m1).toBe(0);
    expect(r.balance.capacidadTotalL).toBe(0);
  });

  it('con menos combustible del que pide el paso, el motor recibe la fracción que alcanza y el tanque queda en 0', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    // El motor pide motor.consumoLh/3600 L por segundo; con un paso de 10 min pide más de lo que hay en el tanque.
    const pedidoL = (motor.consumoLh * 600) / 3600;
    const r = repartirCombustible(g, def, { t1: 1 }, 600, { cargas: { m1: 1 } });
    expect(pedidoL).toBeGreaterThan(1);
    expect(r.fracciones.m1).toBeCloseTo(1 / pedidoL, 9);
    expect(r.litros.t1).toBeCloseTo(0, 9);
    expect(r.balance.faltanteLh).toBeGreaterThan(0);
  });

  it('dos motores en un mismo tanque reparten proporcional cuando no alcanza y gastan el doble', () => {
    const g = grafo(['m1', 'm2'], ['t1'], [['t1', 'm1'], ['t1', 'm2']]);
    const pedidoL = (2 * motor.consumoLh * 600) / 3600;
    const r = repartirCombustible(g, def, { t1: 1 }, 600, { cargas: { m1: 1, m2: 1 } });
    expect(r.fracciones.m1).toBeCloseTo(1 / pedidoL, 9);
    expect(r.fracciones.m2).toBeCloseTo(r.fracciones.m1!, 9);
    const una = repartirCombustible(grafo(['m1'], ['t1'], [['t1', 'm1']]), def, { t1: 60 }, 1, { cargas: { m1: 1 } });
    const dos = repartirCombustible(g, def, { t1: 60 }, 1, { cargas: { m1: 1, m2: 1 } });
    expect(dos.balance.consumoLh).toBeCloseTo(2 * una.balance.consumoLh, 9);
  });

  it('dos tanques bajan en proporción a lo que tenían', () => {
    const g = grafo(['m1'], ['t1', 't2'], [['t1', 'm1'], ['t2', 'm1']]);
    const r = repartirCombustible(g, def, { t1: 40, t2: 20 }, 3600, { cargas: { m1: 1 } });
    const gastado = (40 - r.litros.t1!) + (20 - r.litros.t2!);
    expect(gastado).toBeCloseTo(motor.consumoLh, 6);
    expect((40 - r.litros.t1!) / gastado).toBeCloseTo(40 / 60, 6);
  });

  it('un motor con una configuración de más cilindrada gasta más del mismo tanque', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const grande: ConfiguracionMotorCilindros = { cilindros: Array.from({ length: 8 }, (_, i) => ({ posicionMm: 60 + (i >> 1) * 100, anguloBancadaGrados: i % 2 ? 45 : -45, diametroMm: 90, carreraMm: 90 })) };
    const base = repartirCombustible(g, def, { t1: 60 }, 1, { cargas: { m1: 1 } });
    const mas = repartirCombustible(g, def, { t1: 60 }, 1, { cargas: { m1: 1 }, configs: { m1: grande } });
    expect(mas.balance.consumoLh).toBeGreaterThan(base.balance.consumoLh);
    expect(mas.litros.t1!).toBeLessThan(base.litros.t1!);
  });

  it('un motor sin cilindros no gasta y no marca falta aunque el tanque esté lleno', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const r = repartirCombustible(g, def, { t1: 60 }, 1, { cargas: { m1: 1 }, configs: { m1: { cilindros: [] } } });
    expect(r.balance.consumoLh).toBe(0);
    expect(r.litros.t1).toBe(60);
  });

  it('el combustible no toca la energía eléctrica: el reparto de D-7 sigue igual con tanques y motores de cilindros', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const r = repartirEnergia(g, def, { paso: 0, ordenes: [], demandaTotalW: 0 }, cargasIniciales(g, def), 1);
    expect(r.reparto.fracciones).toEqual({});
    expect(r.balance.consumoW).toBe(0);
    expect(r.balance.capacidadTotalWh).toBe(0);
  });
});
