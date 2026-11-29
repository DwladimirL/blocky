import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../src/catalogo';
import { accionesVacias } from '../../src/contratos/entrada';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO, ESCENARIO_EJEMPLO, ESTADO_FISICO_EJEMPLO, TELEMETRIA_EJEMPLO } from '../../src/contratos/ejemplos';
import type { EstadoFisico, Telemetria } from '../../src/contratos/fisica';
import { cargasIniciales, repartirEnergia } from '../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../src/fisica/simulacion';
import { generarOrdenes } from '../../src/manejo/ordenes';
import { aTexto } from '../../src/vehiculo/serializacion';
import { SUELO_CON_RAMPA } from '../../src/mundo/escenarios';

const cat = cargarCatalogo(CATALOGO_EJEMPLO);
const def = cat.obtener;

function manejar(sim: SimulacionVehiculo, pasos: number, acel: number, girar: number, cargaInicial = cargasIniciales(CARRO_EJEMPLO, def)) {
  let carga = cargaInicial;
  let ultimo: { estado: EstadoFisico; telemetria: Telemetria } | null = null;
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = acel;
  a.ejes.girar = girar;
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(a, CARRO_EJEMPLO, def, i);
    const r = repartirEnergia(CARRO_EJEMPLO, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    ultimo = sim.avanzar(o, r.reparto);
  }
  return { ...ultimo!, carga };
}

describe('EstadoFisico y Telemetria (simulacion-fisica)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('los datos de ejemplo cumplen la forma del contrato', () => {
    expect(ESTADO_FISICO_EJEMPLO.cuerpos[0]!.rotacion).toHaveLength(4);
    expect(TELEMETRIA_EJEMPLO.tiempoPasoMs).toBeGreaterThan(0);
  });

  it('arma un cuerpo compuesto para el chasis y uno por rueda (D-5)', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    const { estado } = manejar(sim, 1, 0, 0);
    expect(estado.cuerpos).toHaveLength(5);
    const chasis = estado.cuerpos.find((c) => c.piezas.includes('b1'))!;
    expect(chasis.piezas).toEqual(expect.arrayContaining(['b1', 'b6', 'm1', 'e1']));
    sim.liberar();
  });

  it('acelera hacia +Z, mide km/h y el tiempo del paso, y gasta Wh', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    manejar(sim, 60, 0, 0); // asentarse
    const r = manejar(sim, 180, 1, 0);
    const chasis = r.estado.cuerpos.find((c) => c.piezas.includes('b1'))!;
    console.log('velocidad tras 3 s', r.telemetria.velocidadKmh.toFixed(1), 'km/h; z', chasis.posicion[2].toFixed(1), 'm; carga', r.carga.e1!.toFixed(1));
    expect(r.telemetria.velocidadKmh).toBeGreaterThan(20);
    expect(chasis.posicion[2]).toBeGreaterThan(5);
    expect(Math.abs(chasis.posicion[0])).toBeLessThan(2);
    expect(r.telemetria.tiempoPasoMs).toBeGreaterThanOrEqual(0);
    expect(r.telemetria.inclinacionGrados).toBeLessThan(20);
    expect(r.carga.e1!).toBeLessThan(500);
    sim.liberar();
  });

  it('gira a la derecha (hacia −X) con girar = +1', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    manejar(sim, 30, 0, 0);
    const r = manejar(sim, 180, 0.6, 1);
    const chasis = r.estado.cuerpos.find((c) => c.piezas.includes('b1'))!;
    console.log('giro: x', chasis.posicion[0].toFixed(2), 'z', chasis.posicion[2].toFixed(2), 'v', r.telemetria.velocidadKmh.toFixed(1));
    expect(chasis.posicion[0]).toBeLessThan(-0.5);
    sim.liberar();
  });

  it('sube la rampa, cruza la meseta y baja sin volcar', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, cargarCatalogo().obtener, SUELO_CON_RAMPA);
    let alto = 0;
    let carga = cargasIniciales(CARRO_EJEMPLO, def);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    let ultimo: { estado: EstadoFisico; telemetria: Telemetria } | null = null;
    for (let i = 0; i < 600; i++) {
      const o = generarOrdenes(a, CARRO_EJEMPLO, def, i);
      const r = repartirEnergia(CARRO_EJEMPLO, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      ultimo = sim.avanzar(o, r.reparto);
      alto = Math.max(alto, ultimo.telemetria.altitudM);
    }
    const chasis = ultimo!.estado.cuerpos.find((c) => c.piezas.includes('b1'))!;
    expect(alto).toBeGreaterThan(2);
    expect(chasis.posicion[2]).toBeGreaterThan(60);
    expect(ultimo!.telemetria.inclinacionGrados).toBeLessThan(15);
    sim.liberar();
  });

  it('probar no modifica el grafo (D-11)', () => {
    const antes = aTexto(CARRO_EJEMPLO);
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    manejar(sim, 120, 1, 0.5);
    sim.liberar();
    expect(aTexto(CARRO_EJEMPLO)).toBe(antes);
  });
});
