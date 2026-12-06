// BL-T9-VIA: lo que ya andaba no cambia. Carro, avión, cohete y el óvalo de F8 (la locomotora y el tren de tres cuerpos a fondo) dan las mismas cifras que en
// develop a1b756b, antes de este bloque (±0,5 %), con las mismas acciones y pasos. Lo único que cambia a propósito es el acelerador a medias (D21): el carro
// con el eje a 0,5 ahora lleva la mitad del par, no un cuarto (antes 9,27 km/h a los 5 s; ahora ≈ 20,4 km/h), y eso también lo fija esta prueba.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { AccionesEntrada as Acciones } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { AVION_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { PLATAFORMA_LANZAMIENTO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { cohete } from '../cohete/ayudas';
import { def, escenarioCon } from '../via-f8/ayudas';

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

// Medido en develop a1b756b (antes de BL-T9-VIA) con este mismo código de prueba.
const ANTES = {
  carro: { pos: [-14.581490516662598, 0.09999993443489075, 24.327484130859375], kmh: 0.22073809048915363 },
  avion: { pos: [0.003034728579223156, 1.9151633977890015, 34.928855895996094], kmh: 26.514595378457535 },
  cohete: { pos: [0.2059469372034073, 49.910682678222656, -0.4931861460208893], alt: 50.82848358154297, kmh: 86.96237792445535 },
  ovalo: { pos: [7.803653240203857, 0.5500024557113647, 7.310992240905762], kmh: 51.33246651601077 },
  ovaloTren: { pos: [0.08407824486494064, 0.07247844338417053, -0.7075657248497009], kmh: 29.068662416352648 },
  carroMedioKmh: 9.273092929263484,
};

describe('lo que ya andaba no cambia (± 0,5 %)', () => {
  it('carro de ejemplo en el suelo con rampa (a fondo, gira con el eje a 0,5 y frena)', () => {
    const r = correr(CARRO_EJEMPLO, SUELO_CON_RAMPA, 300, (a, i) => {
      a.ejes.acelerar = i < 200 ? 1 : 0;
      a.ejes.girar = i > 120 && i < 180 ? 0.5 : 0;
      a.botones.frenar = i >= 240;
    });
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

  it('el óvalo de F8: la locomotora y el tren de tres cuerpos a fondo, 10 s', () => {
    for (const [g, antes] of [
      [LOCOMOTORA_EJEMPLO, ANTES.ovalo],
      [TREN_ROTULA_EJEMPLO, ANTES.ovaloTren],
    ] as const) {
      const r = correr(g, escenarioCon(OVALO_EJEMPLO), 600, (a) => {
        a.ejes.acelerar = 1;
      });
      r.pos.forEach((x, k) => igual(x, antes.pos[k]!, 0.01));
      igual(r.kmh, antes.kmh, 0.05);
    }
  });

  it('a propósito (D21): con el eje a 0,5 el carro lleva la mitad del par, no un cuarto, y llega más rápido', () => {
    const r = correr(CARRO_EJEMPLO, SUELO_CON_RAMPA, 300, (a, i) => {
      a.ejes.acelerar = i < 200 ? 0.5 : 0;
    });
    expect(r.kmh).toBeGreaterThan(ANTES.carroMedioKmh * 1.8);
  });
});
