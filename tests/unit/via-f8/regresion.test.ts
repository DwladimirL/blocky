// BL-T8-VIA: carro, avión y cohete dan las mismas cifras que antes de la vía (±0,5 %). Las cifras de referencia se midieron en develop 22e9455, antes de este bloque,
// con las mismas acciones y pasos; y un carro en un escenario con vía (sin ruedas de tren) se mueve igual que sin ella.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { AccionesEntrada as Acciones } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { AVION_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { PLATAFORMA_LANZAMIENTO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { cohete } from '../cohete/ayudas';

const def = cargarCatalogo().obtener;

beforeAll(async () => {
  await iniciarRapier();
});

function correr(g: GrafoVehiculo, esc: EscenarioMundo, pasos: number, ej: (a: Acciones, i: number) => void, vel?: [number, number, number]) {
  const sim = new SimulacionVehiculo(g, def, esc);
  if (vel) sim.fijarVelocidad(vel);
  let carga = cargasIniciales(g, def);
  let r!: ReturnType<SimulacionVehiculo['avanzar']>;
  for (let i = 0; i < pasos; i++) {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, i);
    ej(a, i);
    const o = generarOrdenes(a, g, def, i);
    const e = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = e.cargaWh;
    r = sim.avanzar(o, e.reparto);
  }
  const c = r.estado.cuerpos.find((x) => x.id === sim.idChasis)!;
  sim.liberar();
  return { pos: c.posicion, kmh: r.telemetria.velocidadKmh, alt: r.telemetria.altitudM };
}

/** Igual a ±0,5 % (o 1 cm / 0,05 km/h cuando la cifra es casi cero). */
function igual(medido: number, antes: number, minimo: number) {
  expect(Math.abs(medido - antes)).toBeLessThanOrEqual(Math.max(Math.abs(antes) * 0.005, minimo));
}

const manejoCarro = (a: Acciones, i: number) => {
  a.ejes.acelerar = i < 200 ? 1 : 0;
  a.ejes.girar = i > 120 && i < 180 ? 0.5 : 0;
  a.botones.frenar = i >= 240;
};

describe('lo que ya andaba no cambia', () => {
  it('carro de ejemplo en el suelo con rampa: misma posición y velocidad', () => {
    const r = correr(CARRO_EJEMPLO, SUELO_CON_RAMPA, 300, manejoCarro);
    const antes = { pos: [-14.581490516662598, 0.09999993443489075, 24.327484130859375], kmh: 0.22073809048915363 };
    r.pos.forEach((x, k) => igual(x, antes.pos[k]!, 0.01));
    igual(r.kmh, antes.kmh, 0.05);
  });

  it('avión de ejemplo lanzado a 100 km/h: misma posición y velocidad', () => {
    const r = correr(AVION_EJEMPLO, SUELO_CON_RAMPA, 120, () => {}, [0, 0, 100 / 3.6]);
    const antes = { pos: [0.003034728579223156, 1.9151633977890015, 34.928855895996094], kmh: 26.514595378457535 };
    r.pos.forEach((x, k) => igual(x, antes.pos[k]!, 0.01));
    igual(r.kmh, antes.kmh, 0.05);
  });

  it('cohete en la plataforma a empuje lleno: misma altitud y velocidad', () => {
    const r = correr(cohete(), PLATAFORMA_LANZAMIENTO, 240, (a) => {
      a.ejes.empuje = 1;
    });
    const antes = { pos: [0.2059469372034073, 49.910682678222656, -0.4931861460208893], alt: 50.82848358154297, kmh: 86.96237792445535 };
    r.pos.forEach((x, k) => igual(x, antes.pos[k]!, 0.01));
    igual(r.alt, antes.alt, 0.01);
    igual(r.kmh, antes.kmh, 0.05);
  });

  it('un carro (ruedas comunes) en un escenario con vía rueda igual que sin ella: la vía solo guía ruedas de tren', () => {
    const conVia: EscenarioMundo = { ...SUELO_CON_RAMPA, via: { ...OVALO_EJEMPLO, tramos: OVALO_EJEMPLO.tramos.map((t) => ({ ...t, posicion: [t.posicion[0] + 60, t.posicion[1], t.posicion[2] + 60] as [number, number, number] })) } };
    const sin = correr(CARRO_EJEMPLO, SUELO_CON_RAMPA, 300, manejoCarro);
    const con = correr(CARRO_EJEMPLO, conVia, 300, manejoCarro);
    con.pos.forEach((x, k) => expect(x).toBeCloseTo(sin.pos[k]!, 6));
    expect(con.kmh).toBeCloseTo(sin.kmh, 6);
  });
});
