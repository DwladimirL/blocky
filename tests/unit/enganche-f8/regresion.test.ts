// BL-T8-ENGANCHE: lo que ya andaba no cambia. Carro, avión y cohete dan las mismas cifras que en develop 8567182, antes de este bloque (±0,5 %), con las mismas
// acciones y pasos; la locomotora sola sigue la vía igual; y un escenario con convoy pero sin vía no arma nada (el convoy solo va con vía).
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { AccionesEntrada as Acciones } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, CONVOY_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { AVION_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { PLATAFORMA_LANZAMIENTO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { cohete } from '../cohete/ayudas';
import { def, escenarioCon } from './ayudas';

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
  return { pos: c.posicion, kmh: r.telemetria.velocidadKmh, alt: r.telemetria.altitudM, r };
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

// Las cifras de BL-T8-VIA (develop 22e9455); se comprobó que develop 8567182, antes de BL-T8-ENGANCHE, las da igual con este mismo código de prueba.
const ANTES = {
  carro: { pos: [-14.581490516662598, 0.09999993443489075, 24.327484130859375], kmh: 0.22073809048915363 },
  avion: { pos: [0.003034728579223156, 1.9151633977890015, 34.928855895996094], kmh: 26.514595378457535 },
  cohete: { pos: [0.2059469372034073, 49.910682678222656, -0.4931861460208893], alt: 50.82848358154297, kmh: 86.96237792445535 },
};

describe('lo que ya andaba no cambia (± 0,5 %)', () => {
  it('carro de ejemplo en el suelo con rampa', () => {
    const r = correr(CARRO_EJEMPLO, SUELO_CON_RAMPA, 300, manejoCarro);
    r.pos.forEach((x, k) => igual(x, ANTES.carro.pos[k]!, 0.01));
    igual(r.kmh, ANTES.carro.kmh, 0.05);
  });

  it('avión de ejemplo lanzado a 100 km/h', () => {
    const r = correr(AVION_EJEMPLO, SUELO_CON_RAMPA, 120, () => {}, [0, 0, 100 / 3.6]);
    r.pos.forEach((x, k) => igual(x, ANTES.avion.pos[k]!, 0.01));
    igual(r.kmh, ANTES.avion.kmh, 0.05);
  });

  it('cohete en la plataforma a empuje lleno', () => {
    const r = correr(cohete(), PLATAFORMA_LANZAMIENTO, 240, (a) => {
      a.ejes.empuje = 1;
    });
    r.pos.forEach((x, k) => igual(x, ANTES.cohete.pos[k]!, 0.01));
    igual(r.alt, ANTES.cohete.alt, 0.01);
    igual(r.kmh, ANTES.cohete.kmh, 0.05);
  });

  it('un escenario con convoy pero sin las creaciones (`creacionDe`) prueba la creación sola, como antes: sin enganches en la telemetría', () => {
    const esc = { ...escenarioCon(OVALO_EJEMPLO), convoy: CONVOY_EJEMPLO };
    const { r } = correr(LOCOMOTORA_EJEMPLO, esc, 120, (a) => {
      a.ejes.acelerar = 1;
    });
    expect(r.telemetria.enganches).toBeUndefined();
    expect(r.telemetria.tren!.ruedasEnVia).toBe(4);
    expect(r.telemetria.tren!.masaTotalKg).toBeGreaterThan(0);
  });
});
