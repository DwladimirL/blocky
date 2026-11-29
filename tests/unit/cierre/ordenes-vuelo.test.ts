// Cierre F2 (D-27): cabeceo y guiñada viajan como las demás órdenes, dentro de `OrdenesPiezas`, sin tercer parámetro en `avanzar`.
import { describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { TipoOrden } from '../../../src/contratos/ordenes';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import * as manejo from '../../../src/manejo/ordenes';
import { cohete, def } from '../cohete/ayudas';

describe('órdenes de vuelo en el contrato `ordenes`', () => {
  it('TipoOrden acepta cabeceo y guinada, y generarOrdenes las trae junto a empujar', () => {
    const tipos: TipoOrden[] = ['cabeceo', 'guinada'];
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'cohete' });
    a.ejes.acelerar = 1;
    a.ejes.cabeceo = 0.5;
    a.ejes.guinada = -1;
    const o = generarOrdenes(a, cohete(), def, 3);
    expect(o.ordenes.map((x) => x.tipo).sort()).toEqual(['cabeceo', 'empujar', 'guinada']);
    for (const t of tipos) expect(o.ordenes.find((x) => x.tipo === t)!.demandaW).toBe(0);
    expect(o.ordenes.find((x) => x.tipo === 'cabeceo')!.intensidad).toBe(0.5);
    expect(o.ordenes.find((x) => x.tipo === 'guinada')!.intensidad).toBe(-1);
    // Las órdenes de vuelo no piden energía: la demanda total es solo la del empuje.
    expect(o.demandaTotalW).toBe(20000);
  });

  it('no queda el generador aparte, y avanzar recibe solo órdenes y reparto', () => {
    expect('generarOrdenesVuelo' in manejo).toBe(false);
    expect(SimulacionVehiculo.prototype.avanzar.length).toBe(2);
  });
});
