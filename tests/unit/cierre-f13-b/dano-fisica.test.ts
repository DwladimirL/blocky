// BL-T13-CIERRE-B: el daño de BL-T13-DANO enganchado en `SimulacionVehiculo` con `f13` (D-116, medidas de D-118): golpes por los eventos de fuerza de contacto de
// Rapier, uniones que se cortan en la copia y lo que cuelga como cuerpo propio con la misma velocidad, sin saltos. Sin la bandera, nada cambia.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { Uid } from '../../../src/contratos/comunes';
import { accionesVacias, type AccionesEntrada } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ContactoPieza } from '../../../src/fisica/dano';
import { DanoEnPrueba } from '../../../src/fisica/dano';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;

const bloque = (uid: Uid, z: number, material: PiezaColocada['material']): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [0, 0.25, z], rotacion: [0, 0, 0], enGrilla: true, material });
const fija = (uid: Uid, a: Uid, b: Uid): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: 'z-' }, b: { pieza: b, punto: 'z+' } });

/** Núcleo de acero `n`; delante, `m1` de madera unido a él y `m2` de madera unido a `m1` (va de punta contra el muro). */
function trineo(): GrafoVehiculo {
  return { nombre: 'trineo', piezas: [bloque('n', 0, 'acero'), bloque('m1', 0.5, 'madera'), bloque('m2', 1, 'madera')], uniones: [fija('u1', 'm1', 'n'), fija('u2', 'm2', 'm1')], cables: [], controles: [] };
}

/** Suelo sin fricción (el trineo llega al muro con la velocidad que se le dio) y un muro a 4 m. */
const CHOQUE: EscenarioMundo = {
  ...ESCENARIO_EJEMPLO,
  id: 'choque',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [200, 1, 200], rotacion: [0, 0, 0], friccion: 0 },
    { id: 'muro', tipo: 'caja', posicion: [0, 1, 4], medidas: [10, 2, 1], rotacion: [0, 0, 0], friccion: 0 },
  ],
};

const quieto = (): AccionesEntrada => accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
function correr(sim: SimulacionVehiculo, g: GrafoVehiculo, pasos: number, acciones: AccionesEntrada = quieto(), cada?: (i: number) => void): void {
  let carga = cargasIniciales(g, def);
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(acciones, g, def, i);
    const r = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    sim.avanzar(o, r.reparto);
    cada?.(i);
  }
}

/** Arma el choque con `f13` y, si se da, unas capacidades propias (para fijar el umbral contra el golpe medido). Devuelve la simulación y el mayor golpe de `m2`. */
function choque(velMs: number, capacidadN?: number): { sim: SimulacionVehiculo; picoN: number } {
  const g = trineo();
  const sim = new SimulacionVehiculo(g, def, CHOQUE, { f13: true });
  const interno = sim as unknown as { dano: DanoEnPrueba };
  if (capacidadN !== undefined) interno.dano = new DanoEnPrueba(g, def, { capacidades: new Map([['u1', { union: 'u1', capacidadN: 1e12 }], ['u2', { union: 'u2', capacidadN }]]) });
  const original = interno.dano.paso.bind(interno.dano);
  let picoN = 0;
  interno.dano.paso = (contactos: readonly ContactoPieza[], aLocal, dt) => {
    for (const c of contactos) if (c.pieza === 'm2') picoN = Math.max(picoN, c.fuerzaN);
    return original(contactos, aLocal, dt);
  };
  sim.fijarVelocidad([0, 0, velMs]);
  return { sim, picoN: (correr(sim, g, 60), picoN) };
}

describe('F13 · daño en la física (BL-T13-CIERRE-B)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('suelta solo al pasar la capacidad (± 10 %): el mismo choque con la capacidad al 110 % del golpe no suelta; al 90 %, sí', () => {
    const medido = choque(8, 1e12);
    expect(medido.sim.cortesDeLaPrueba).toHaveLength(0);
    const pico = medido.picoN;
    expect(pico).toBeGreaterThan(1000);
    medido.sim.liberar();
    // Rapier es determinista: hasta el golpe, los dos choques son iguales al de la medida.
    const aguanta = choque(8, 1.1 * pico);
    expect(aguanta.sim.cortesDeLaPrueba).toHaveLength(0);
    expect(aguanta.sim.cuerpoDe('m2')).toBe(aguanta.sim.cuerpoDe('n'));
    aguanta.sim.liberar();
    const suelta = choque(8, 0.9 * pico);
    expect(suelta.sim.cortesDeLaPrueba).toHaveLength(1);
    const c = suelta.sim.cortesDeLaPrueba[0]!;
    expect(c.uniones).toEqual(['u2']);
    expect(c.cuelga).toEqual(['m2']);
    expect(c.fuerzaN).toBeGreaterThanOrEqual(c.capacidadN);
    // Lo que cuelga va en su propio cuerpo; el resto sigue junto.
    expect(suelta.sim.cuerpoDe('m2')).not.toBe(suelta.sim.cuerpoDe('n'));
    expect(suelta.sim.cuerpoDe('m1')).toBe(suelta.sim.cuerpoDe('n'));
    // El resumen y el daño para el taller lo dicen con su cifra.
    const r = suelta.sim.resumenDano();
    expect(r.lineas.find((l) => l.tipo === 'suelta')?.motivo).toMatch(/^Golpe de [\d\s ]+ N contra [\d\s ]+ N que aguanta la unión$/);
    expect(suelta.sim.danoDePrueba().unionesRotas).toEqual(['u2']);
    suelta.sim.liberar();
  });

  it('al partir no hay saltos: lo que cuelga sigue con la misma velocidad (± 10 %), en el mismo lugar y sin energía de más', () => {
    const g = trineo();
    const sim = new SimulacionVehiculo(g, def, CHOQUE, { f13: true });
    const interno = sim as unknown as { dano: DanoEnPrueba };
    // Una capacidad baja: suelta con el primer toque, cuando todo aún va a 8 m/s.
    interno.dano = new DanoEnPrueba(g, def, { capacidades: new Map([['u1', { union: 'u1', capacidadN: 1e12 }], ['u2', { union: 'u2', capacidadN: 50 }]]) });
    sim.fijarVelocidad([0, 0, 8]);
    let medida = sim.ultimoCorte;
    correr(sim, g, 60, quieto(), () => {
      medida ??= sim.ultimoCorte;
    });
    expect(medida).not.toBeNull();
    const m = medida!;
    expect(m.saltoPosicionM).toBeLessThan(0.001);
    expect(m.saltoVelocidadMs).toBeLessThan(0.1 * Math.max(0.5, m.velocidadAntesMs));
    expect(Math.abs(m.velocidadDespuesMs - m.velocidadAntesMs)).toBeLessThanOrEqual(0.1 * Math.max(0.5, m.velocidadAntesMs));
    // Partir no crea energía (el reparto de masa no cambia la energía de un cuerpo rígido: misma velocidad en cada punto).
    expect(m.energiaDespuesJ).toBeLessThanOrEqual(m.energiaAntesJ * 1.01 + 1);
    expect(m.energiaDespuesJ).toBeGreaterThanOrEqual(m.energiaAntesJ * 0.9);
    // Cifra para la entrega (criterio 12).
    console.info(`[cierre-f13-b] corte: v ${m.velocidadAntesMs.toFixed(3)} → ${m.velocidadDespuesMs.toFixed(3)} m/s · salto ${(m.saltoPosicionM * 1000).toFixed(3)} mm · energía ${m.energiaAntesJ.toFixed(1)} → ${m.energiaDespuesJ.toFixed(1)} J`);
    sim.liberar();
  });

  it('con las capacidades reales: un choque fuerte de madera suelta el frente y el diagnóstico lo lleva en la telemetría', () => {
    const g = trineo();
    const sim = new SimulacionVehiculo(g, def, CHOQUE, { f13: true });
    sim.fijarVelocidad([0, 0, 25]);
    let avisos: string[] = [];
    let carga = cargasIniciales(g, def);
    for (let i = 0; i < 60; i++) {
      const o = generarOrdenes(quieto(), g, def, i);
      const r = repartirEnergia(g, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      const res = sim.avanzar(o, r.reparto);
      avisos = avisos.concat(res.avisos);
      if (res.telemetria.soltadas) expect(res.telemetria.soltadas[0]!.fuerzaN).toBeGreaterThan(res.telemetria.soltadas[0]!.capacidadN);
    }
    expect(sim.cortesDeLaPrueba.length).toBeGreaterThan(0);
    expect(avisos.filter((a) => a === 'se-solto').length).toBe(sim.cortesDeLaPrueba.length);
    // El grafo de la prueba no cambia (D-11): el daño queda aparte.
    expect(g.uniones.every((u) => u.rota === undefined)).toBe(true);
    sim.liberar();
  });

  it('el par y la carga en marcha no rompen: el carro de ejemplo acelera 8 s y frena sin soltar nada', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, { f13: true });
    const a = quieto();
    correr(sim, CARRO_EJEMPLO, 480, { ...a, ejes: { ...a.ejes, acelerar: 1 } });
    correr(sim, CARRO_EJEMPLO, 180, { ...a, botones: { ...a.botones, frenar: true } });
    expect(sim.cortesDeLaPrueba).toHaveLength(0);
    sim.liberar();
  });

  it('el peso apoyado no rompe: el trineo quieto 5 s junto al muro no suelta nada', () => {
    const g = trineo();
    const quietoEnMuro: EscenarioMundo = { ...CHOQUE, apariciones: [{ id: 'muro', posicion: [0, 0, 2.2], rumboGrados: 0 }] };
    const sim = new SimulacionVehiculo(g, def, quietoEnMuro, { f13: true });
    correr(sim, g, 300);
    expect(sim.cortesDeLaPrueba).toHaveLength(0);
    sim.liberar();
  });

  it('una unión `rota` no une: lo que colgaba va en otro cuerpo desde el inicio; sin rota, un solo cuerpo', () => {
    const entera = new SimulacionVehiculo(trineo(), def, CHOQUE, { f13: true });
    expect(entera.cuerpoDe('m2')).toBe(entera.cuerpoDe('n'));
    entera.liberar();
    const g = trineo();
    g.uniones[1] = { ...g.uniones[1]!, rota: true };
    const rota = new SimulacionVehiculo(g, def, CHOQUE, { f13: true });
    expect(rota.cuerpoDe('m2')).not.toBe(rota.cuerpoDe('n'));
    expect(rota.cuerpoDe('m1')).toBe(rota.cuerpoDe('n'));
    // El grafo de entrada no se toca.
    expect(g.uniones[1]!.rota).toBe(true);
    rota.liberar();
  });

  it('sin f13 nada cambia: el mismo choque fuerte no suelta nada, no hay avisos ni telemetría de daño y los colliders no piden eventos', () => {
    const g = trineo();
    const sim = new SimulacionVehiculo(g, def, CHOQUE);
    sim.fijarVelocidad([0, 0, 25]);
    let soltadas = 0;
    correr(sim, g, 60);
    const res = sim.avanzar(generarOrdenes(quieto(), g, def, 61), repartirEnergia(g, def, generarOrdenes(quieto(), g, def, 61), cargasIniciales(g, def), 1 / 60).reparto);
    if (res.telemetria.soltadas) soltadas++;
    expect(soltadas).toBe(0);
    expect(sim.cortesDeLaPrueba).toHaveLength(0);
    expect(sim.resumenDano().lineas).toHaveLength(0);
    expect(sim.cuerpoDe('m2')).toBe(sim.cuerpoDe('n'));
    let conEventos = 0;
    sim.mundo.forEachCollider((c) => {
      if (c.activeEvents() !== 0) conEventos++;
    });
    expect(conEventos).toBe(0);
    sim.liberar();
  });

  it('reaparecer arma el vehículo entero y el daño empieza de cero', () => {
    const g = trineo();
    const sim = new SimulacionVehiculo(g, def, CHOQUE, { f13: true });
    sim.fijarVelocidad([0, 0, 25]);
    correr(sim, g, 60);
    expect(sim.cortesDeLaPrueba.length).toBeGreaterThan(0);
    sim.reaparecer();
    expect(sim.cortesDeLaPrueba).toHaveLength(0);
    expect(sim.cuerpoDe('m2')).toBe(sim.cuerpoDe('n'));
    correr(sim, g, 30);
    sim.liberar();
  });
});
