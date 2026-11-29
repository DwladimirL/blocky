import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../src/catalogo';
import { BALANCE_EJEMPLO, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ORDENES_EJEMPLO, REPARTO_EJEMPLO } from '../../src/contratos/ejemplos';
import { cargasIniciales, repartirEnergia } from '../../src/energia/red';

const def = cargarCatalogo(CATALOGO_EJEMPLO).obtener;

describe('RepartoEnergia y BalanceEnergia (red-energia)', () => {
  it('con energía de sobra, el motor recibe todo y la batería baja en Wh', () => {
    const r = repartirEnergia(CARRO_EJEMPLO, def, ORDENES_EJEMPLO, cargasIniciales(CARRO_EJEMPLO, def), 1 / 60);
    expect(r.reparto.fracciones.m1).toBe(1);
    expect(r.reparto.sinEnergia).toEqual([]);
    expect(r.balance.produccionW).toBe(10000);
    expect(r.balance.consumoW).toBe(8000);
    expect(r.balance.faltanteW).toBe(0);
    expect(r.balance.cargaTotalWh).toBeCloseTo(500 - 8000 / 60 / 3600, 6);
    expect(Object.keys(REPARTO_EJEMPLO.fracciones)).toEqual(Object.keys(r.reparto.fracciones));
    expect(BALANCE_EJEMPLO.capacidadTotalWh).toBe(r.balance.capacidadTotalWh);
  });

  it('si la demanda supera la producción, el reparto es proporcional y dice cuánto falta', () => {
    const ordenes = { ...ORDENES_EJEMPLO, ordenes: [{ pieza: 'm1', tipo: 'acelerar' as const, intensidad: 1, demandaW: 20000 }] };
    const r = repartirEnergia(CARRO_EJEMPLO, def, ordenes, cargasIniciales(CARRO_EJEMPLO, def), 1);
    expect(r.reparto.fracciones.m1).toBeCloseTo(0.5, 6);
    expect(r.balance.faltanteW).toBe(10000);
  });

  it('un consumidor sin cable recibe 0 y se marca sin energía; una batería vacía no da nada', () => {
    const sinCable = { ...structuredClone(CARRO_EJEMPLO), cables: [] };
    const r = repartirEnergia(sinCable, def, ORDENES_EJEMPLO, cargasIniciales(sinCable, def), 1 / 60);
    expect(r.reparto.fracciones.m1).toBe(0);
    expect(r.reparto.sinEnergia).toEqual(['m1']);
    const vacia = repartirEnergia(CARRO_EJEMPLO, def, ORDENES_EJEMPLO, { e1: 0 }, 1 / 60);
    expect(vacia.reparto.fracciones.m1).toBe(0);
  });
});
