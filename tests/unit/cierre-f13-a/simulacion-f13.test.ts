// BL-T13-CIERRE-A: agua, clima y hélice en `SimulacionVehiculo` detrás de la opción `f13`. Sin la bandera, la física queda como antes.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias, type AccionesEntrada } from '../../../src/contratos/entrada';
import { BARCO_MADERA_EJEMPLO, CARRO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { CLIMA_SECO, type SesionClima, OLEAJE_CALMA } from '../../../src/contratos/clima';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { LAGO, MAR, OLEAJE_MAR_POR_DEFECTO, escenarioPorId } from '../../../src/mundo/escenarios';
import { multiplicadoresClima } from '../../../src/clima/factores';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;

/** Pone la aparición en el agua (z = 20 m del Lago o del Mar), con el fondo del casco en la superficie. */
const enElAgua = (e: EscenarioMundo, z = 20): EscenarioMundo => ({ ...e, apariciones: [{ id: 'agua', posicion: [0, e.geometria.find((g) => g.tipo === 'agua')!.agua!.nivelM, z], rumboGrados: 0 }] });

const pieza = (uid: string, tipo: string, posicion: [number, number, number]): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false });
const union = (uid: string, tipo: Union['tipo'], a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

/** El barco de madera con motor eléctrico, batería y una hélice atrás, bajo la línea de agua, unida al motor con una bisagra. */
const BARCO_HELICE: GrafoVehiculo = {
  ...BARCO_MADERA_EJEMPLO,
  nombre: 'Barco con hélice',
  piezas: [...BARCO_MADERA_EJEMPLO.piezas, pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('e1', 'bateria', [-0.25, 0.625, -0.75]), pieza('h1', 'helice', [0, 0.12, -1.1])],
  uniones: [...BARCO_MADERA_EJEMPLO.uniones, union('f1', 'fija', 'c7', 'y+', 'm1', 'base'), union('f2', 'fija', 'c8', 'y+', 'e1', 'base'), union('f3', 'bisagra', 'h1', 'eje', 'm1', 'base')],
  cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
  controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
};

/** El carro de ejemplo con una hélice atrás, unida al motor: baja por la rampa con sus ruedas y en el agua lo lleva la hélice (botar). */
const CARRO_ANFIBIO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro anfibio',
  piezas: [...CARRO_EJEMPLO.piezas, pieza('h1', 'helice', [0, 0.15, -0.9])],
  uniones: [...CARRO_EJEMPLO.uniones, union('f9', 'bisagra', 'h1', 'eje', 'm1', 'base')],
};

function correr(sim: SimulacionVehiculo, g: GrafoVehiculo, pasos: number, acciones: AccionesEntrada = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }), cada?: (i: number) => void): void {
  let carga = cargasIniciales(g, def);
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(acciones, g, def, i);
    const r = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    sim.avanzar(o, r.reparto);
    cada?.(i);
  }
}
const acelerando = (): AccionesEntrada => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  return { ...a, ejes: { ...a.ejes, acelerar: 1 } };
};
const frenando = (): AccionesEntrada => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  return { ...a, botones: { ...a.botones, frenar: true } };
};
const posChasis = (sim: SimulacionVehiculo) => sim.poseInterpolada(sim.idChasis, 1)!.posicion;

describe('F13 en la física (BL-T13-CIERRE-A)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('sin f13: el Lago no existe por id y el agua sigue siendo una caja (la física de antes)', () => {
    expect(escenarioPorId('lago').id).not.toBe('lago');
    expect(escenarioPorId('lago', { f13: true }).id).toBe('lago');
    expect(escenarioPorId('mar', { f13: true }).id).toBe('mar');
    const sin = new SimulacionVehiculo(CARRO_EJEMPLO, def, LAGO);
    const con = new SimulacionVehiculo(CARRO_EJEMPLO, def, LAGO, { f13: true });
    // Con f13 el agua no tiene collider: uno menos.
    expect(con.mundo.colliders.len()).toBe(sin.mundo.colliders.len() - 1);
    sin.liberar();
    con.liberar();
  });

  it('con f13 en seco y sin agua, el carro anda igual que sin la bandera (mismo recorrido al milímetro)', () => {
    const a = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    const b = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, { f13: true });
    correr(a, CARRO_EJEMPLO, 240, acelerando());
    correr(b, CARRO_EJEMPLO, 240, acelerando());
    const pa = posChasis(a);
    const pb = posChasis(b);
    expect(pa.z).toBeGreaterThan(2);
    expect(pb.distanceTo(pa)).toBeLessThan(1e-3);
    a.liberar();
    b.liberar();
  });

  it('el barco de madera flota en el Lago: queda quieto con su calado (≈ 0,30 m) y no se hunde', () => {
    const sim = new SimulacionVehiculo(BARCO_MADERA_EJEMPLO, def, enElAgua(LAGO), { f13: true });
    correr(sim, BARCO_MADERA_EJEMPLO, 60 * 15);
    const c = posChasis(sim);
    // El origen del cuerpo es el del vehículo: el fondo del casco (las piezas van de y = 0 a 0,5 m en su marco).
    const fondo = c.y;
    const calado = LAGO.geometria.find((g) => g.tipo === 'agua')!.agua!.nivelM - fondo;
    console.info(`[BL-T13-CIERRE-A] barco de madera en el Lago: calado ${calado.toFixed(3)} m a los 15 s`);
    expect(calado).toBeGreaterThan(0.25);
    expect(calado).toBeLessThan(0.35);
    expect(sim.fraccionSumergida).toBeGreaterThan(0.4);
    expect(sim.fraccionSumergida).toBeLessThan(0.8);
    sim.liberar();
  });

  it('en el Mar con su oleaje de abrir (0,8 m), el barco sube y baja con las olas sin hundirse', () => {
    const clima: SesionClima = { clima: CLIMA_SECO, oleaje: OLEAJE_MAR_POR_DEFECTO };
    const sim = new SimulacionVehiculo(BARCO_MADERA_EJEMPLO, def, enElAgua(MAR, 30), { f13: true, clima });
    let min = Infinity;
    let max = -Infinity;
    correr(sim, BARCO_MADERA_EJEMPLO, 60 * 30, undefined, (i) => {
      if (i < 60 * 5) return;
      const y = posChasis(sim).y;
      min = Math.min(min, y);
      max = Math.max(max, y);
    });
    console.info(`[BL-T13-CIERRE-A] barco en el Mar (ola 0,8 m / 25 m): sube y baja ${(max - min).toFixed(2)} m`);
    expect(max - min).toBeGreaterThan(0.4);
    expect(min).toBeGreaterThan(-2);
    // En calma, quieto (± 2 cm).
    const calma = new SimulacionVehiculo(BARCO_MADERA_EJEMPLO, def, enElAgua(MAR, 30), { f13: true, clima: { clima: CLIMA_SECO, oleaje: OLEAJE_CALMA } });
    let cMin = Infinity;
    let cMax = -Infinity;
    correr(calma, BARCO_MADERA_EJEMPLO, 60 * 20, undefined, (i) => {
      if (i < 60 * 10) return;
      const y = posChasis(calma).y;
      cMin = Math.min(cMin, y);
      cMax = Math.max(cMax, y);
    });
    expect(cMax - cMin).toBeLessThan(0.02);
    sim.liberar();
    calma.liberar();
  });

  it('un vehículo que no flota da «Se hunde» al entrar al agua', () => {
    const acero: GrafoVehiculo = { ...BARCO_MADERA_EJEMPLO, piezas: BARCO_MADERA_EJEMPLO.piezas.map((p) => ({ ...p, material: 'acero' })) };
    const sim = new SimulacionVehiculo(acero, def, enElAgua(LAGO), { f13: true });
    expect(sim.faltaEmpujeKg).toBeGreaterThan(0);
    const avisos: string[] = [];
    let carga = cargasIniciales(acero, def);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    for (let i = 0; i < 180; i++) {
      const o = generarOrdenes(a, acero, def, i);
      const r = repartirEnergia(acero, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      avisos.push(...sim.avanzar(o, r.reparto).avisos);
    }
    expect(avisos.filter((x) => x === 'se-hunde')).toHaveLength(1);
    expect(posChasis(sim).y).toBeLessThan(-1);
    sim.liberar();
    // El de madera no avisa.
    const madera = new SimulacionVehiculo(BARCO_MADERA_EJEMPLO, def, enElAgua(LAGO), { f13: true });
    expect(madera.faltaEmpujeKg).toBeNull();
    madera.liberar();
  });

  it('la frenada en lluvia se alarga según el factor de agarre del clima', () => {
    const lluvia: SesionClima = { clima: { tipo: 'lluvia', intensidad: 1 }, oleaje: OLEAJE_CALMA };
    const frenada = (clima?: SesionClima) => {
      const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, { f13: true, ...(clima ? { clima } : {}) });
      correr(sim, CARRO_EJEMPLO, 30);
      sim.fijarVelocidad([0, 0, 15]);
      const z0 = posChasis(sim).z;
      correr(sim, CARRO_EJEMPLO, 60 * 8, frenando());
      const d = posChasis(sim).z - z0;
      sim.liberar();
      return d;
    };
    const seco = frenada();
    const mojado = frenada(lluvia);
    const k = multiplicadoresClima(lluvia.clima).agarre;
    console.info(`[BL-T13-CIERRE-A] frenada desde 54 km/h: seco ${seco.toFixed(2)} m, lluvia ${mojado.toFixed(2)} m (agarre ×${k.toFixed(2)})`);
    expect(mojado).toBeGreaterThan(seco);
    // A lo más 1/k veces (si todo lo limita el agarre) y al menos algo más larga.
    expect(mojado / seco).toBeLessThanOrEqual(1 / k + 0.05);
    expect(mojado / seco).toBeGreaterThan(1.05);
  });

  it('la hélice empuja solo en el agua: el barco avanza en el Lago; en tierra no empuja y avisa', () => {
    const sim = new SimulacionVehiculo(BARCO_HELICE, def, enElAgua(LAGO, 30), { f13: true });
    // Asentarse sin motor.
    correr(sim, BARCO_HELICE, 120);
    const z0 = posChasis(sim).z;
    correr(sim, BARCO_HELICE, 60 * 10, acelerando());
    const h = sim.estadosHelices()[0]!;
    const avance = posChasis(sim).z - z0;
    console.info(`[BL-T13-CIERRE-A] barco con hélice en el Lago: ${avance.toFixed(1)} m en 10 s, ${h.rpm.toFixed(0)} rpm, empuje ${h.empujeN.toFixed(0)} N`);
    expect(h.empujeN).toBeGreaterThan(50);
    expect(avance).toBeGreaterThan(5);
    sim.liberar();

    const tierra = new SimulacionVehiculo(BARCO_HELICE, def, ESCENARIO_EJEMPLO, { f13: true });
    const avisos: string[] = [];
    let carga = cargasIniciales(BARCO_HELICE, def);
    for (let i = 0; i < 120; i++) {
      const o = generarOrdenes(acelerando(), BARCO_HELICE, def, i);
      const r = repartirEnergia(BARCO_HELICE, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      avisos.push(...tierra.avanzar(o, r.reparto).avisos);
    }
    const ht = tierra.estadosHelices()[0]!;
    expect(ht.empujeN).toBe(0);
    expect(ht.motivo).toBe('la hélice no está en el agua');
    expect(avisos.filter((x) => x === 'helice-fuera-del-agua')).toHaveLength(1);
    expect(Math.abs(posChasis(tierra).z)).toBeLessThan(0.5);
    tierra.liberar();
  });

  it('la telemetría trae la potencia de los motores (par × ω)', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, { f13: true });
    let kw = 0;
    let carga = cargasIniciales(CARRO_EJEMPLO, def);
    for (let i = 0; i < 120; i++) {
      const o = generarOrdenes(acelerando(), CARRO_EJEMPLO, def, i);
      const r = repartirEnergia(CARRO_EJEMPLO, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      kw = sim.avanzar(o, r.reparto).telemetria.potenciaMotorKW ?? -1;
    }
    expect(kw).toBeGreaterThan(0.5);
    expect(kw).toBeLessThan(8.5);
    sim.liberar();
  });

  it('botar: el carro anfibio baja por la rampa del Lago, flota y la hélice lo lleva mar adentro', () => {
    const sim = new SimulacionVehiculo(CARRO_ANFIBIO, def, LAGO, { f13: true });
    let maxSumergida = 0;
    correr(sim, CARRO_ANFIBIO, 60 * 25, acelerando(), () => (maxSumergida = Math.max(maxSumergida, sim.fraccionSumergida)));
    const p = posChasis(sim);
    const h = sim.estadosHelices()[0]!;
    console.info(`[BL-T13-CIERRE-A] carro anfibio en el Lago: z ${p.z.toFixed(1)} m, y ${p.y.toFixed(2)} m, empuje ${h.empujeN.toFixed(0)} N, sumergida ${sim.fraccionSumergida.toFixed(2)}`);
    // Pasó la rampa (entra 2,5 m de hondo a z ≈ 14 m; sale de z = −8 m) y sigue a flote, empujado por la hélice.
    expect(p.z).toBeGreaterThan(15);
    expect(p.y).toBeGreaterThan(-1.5);
    expect(h.empujeN).toBeGreaterThan(50);
    sim.liberar();
  });
});
