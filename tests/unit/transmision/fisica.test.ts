// La transmisión armada dentro de la prueba de verdad, con Rapier (F19, D-111, D-172, D-179): arrancar, cambiar, quedarse quieto, perder una rueda, tirar de vagones y repetir igual.
import { beforeAll, describe, expect, it } from 'vitest';
import { CONVOY_EJEMPLO, ESCENARIO_CONVOY_EJEMPLO, PLANOS_CONVOY_EJEMPLO, VAGON_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CASOS_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import { REVERSA, type TipoDiferencial } from '../../../src/contratos/transmision';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { DanoEnPrueba } from '../../../src/fisica/dano';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { EscenaAnotada, escenaMuda } from '../repeticion/ayudas';
import { carroPesado, def, DT, U } from './ayudas';

beforeAll(iniciarRapier);

const GRADOS = 14;
/** Ocho metros de llano y después una cuesta larga de 14°. */
const CUESTA: EscenarioMundo = (() => {
  const a = (GRADOS * Math.PI) / 180;
  const largo = 80;
  return {
    ...SUELO_CON_RAMPA,
    geometria: [
      SUELO_CON_RAMPA.geometria[0]!,
      { id: 'cuesta', tipo: 'rampa', posicion: [0, (largo / 2) * Math.sin(a) - 0.2 * Math.cos(a), 8 + (largo / 2) * Math.cos(a) + 0.2 * Math.sin(a)], medidas: [20, 0.4, largo], rotacion: [-GRADOS, 0, 0], friccion: 1 },
    ],
  };
})();

interface Mando {
  acelerar?: number;
  frenar?: boolean;
  girar?: number;
}
class Prueba {
  readonly s: SesionPrueba;
  constructor(readonly grafo: GrafoVehiculo, escenario: EscenarioMundo = SUELO_CON_RAMPA) {
    this.s = new SesionPrueba(grafo, def, escenario, escenaMuda, () => {}, { f12: true, f13: true });
  }
  correr(segundos: number, m: Mando, cada?: () => void): this {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = m.acelerar ?? 0;
    a.ejes.girar = m.girar ?? 0;
    a.botones.frenar = m.frenar ?? false;
    this.s.fijarAcciones(a);
    for (let i = 0; i < Math.round(segundos / DT); i++) {
      this.s.avanzar(DT);
      cada?.();
    }
    return this;
  }
  get tel() {
    return this.s.telemetria;
  }
  get t() {
    return this.tel.transmisiones![0]!;
  }
  get pos() {
    return this.s.sim.poseInterpolada(0, 1)!.posicion;
  }
}

/** Un golpe que ninguna unión aguanta, en esa pieza, en el próximo paso. */
function soltar(p: Prueba, pieza: string): void {
  const { dano } = p.s.sim as unknown as { dano: DanoEnPrueba };
  const paso = dano.paso.bind(dano);
  dano.paso = (contactos, aLocal, dtS) => {
    dano.paso = paso;
    return paso([...contactos, { pieza, fuerzaN: 1e8, punto: [0, 0, 0] }], aLocal, dtS);
  };
  p.correr(DT, { acelerar: 1 });
  expect(p.tel.soltadas?.map((x) => x.pieza)).toContain(pieza);
}

describe('manejar con la transmisión armada', () => {
  it('arranca en automático, sube de marcha, frena con S y después sale en reversa', () => {
    const p = new Prueba(carroPesado()).correr(1, {});
    expect(Math.hypot(p.pos.x, p.pos.z)).toBeLessThan(0.05);
    p.correr(6, { acelerar: 1 });
    expect(p.t.modo).toBe('automatico');
    expect(p.t.puesta).toBeGreaterThanOrEqual(3);
    expect(p.tel.velocidadKmh).toBeGreaterThan(20);
    const z = p.pos.z;
    expect(z).toBeGreaterThan(10);
    p.correr(5, { acelerar: -1 });
    expect(p.t.puesta).toBe(REVERSA);
    expect(p.pos.z).toBeLessThan(z);
    p.s.salir();
  });

  it('una orden de marcha pasa a Manual y pone esa marcha; en neutro no empuja', () => {
    const p = new Prueba(carroPesado()).correr(0.5, {});
    p.s.sim.fijarMarcha({ modo: 'manual', pedida: 0 });
    p.correr(2, { acelerar: 1 });
    expect(p.t).toMatchObject({ modo: 'manual', puesta: 0 });
    expect(p.pos.z).toBeLessThan(0.1);
    p.s.sim.fijarMarcha({ modo: 'manual', pedida: 2 });
    p.correr(5, { acelerar: 1 });
    expect(p.t.puesta).toBe(2);
    expect(p.pos.z).toBeGreaterThan(5);
    p.s.salir();
  });

  it('frenado en la cuesta no baja, con ningún diferencial, y después arranca hacia arriba sin apagarse', () => {
    for (const diferencial of ['abierto', 'autoblocante', 'bloqueado'] as TipoDiferencial[]) {
      const p = new Prueba(carroPesado({ diferencial: { diferencial } }), CUESTA).correr(0.5, {}).correr(6, { acelerar: 1 });
      expect(p.pos.y, diferencial).toBeGreaterThan(1.5);
      p.correr(2, { frenar: true });
      const { x, y, z } = p.pos;
      const antes = { x, y, z };
      p.correr(10, { frenar: true });
      expect(Math.hypot(p.pos.x - antes.x, p.pos.y - antes.y, p.pos.z - antes.z), `${diferencial}: lo que baja en 10 s`).toBeLessThan(0.02);
      p.correr(4, { acelerar: 1 });
      expect(p.pos.z, diferencial).toBeGreaterThan(antes.z + 2);
      p.s.salir();
    }
  });

  it('sin una pieza no hay fuerza en las ruedas, y dice cuál falta', () => {
    for (const caso of CASOS_TRANSMISION_EJEMPLO.filter((c) => c.arbol.falta)) {
      // Sin tocar nada, un carro tan liviano ya se corre unos centímetros: a fondo tiene que quedar en el mismo sitio.
      const quieto = new Prueba(caso.grafo).correr(3, {});
      const p = new Prueba(caso.grafo).correr(3, { acelerar: 1 });
      expect(Math.abs(p.pos.z - quieto.pos.z), caso.nombre).toBeLessThan(0.01);
      quieto.s.salir();
      expect(p.t.falta, caso.nombre).toEqual(caso.arbol.falta);
      p.s.salir();
    }
  });
});

describe('una rueda motriz que se suelta en marcha (D-111)', () => {
  /** Corre 3 s, suelta la rueda de atrás a la izquierda y sigue 3 s a fondo. Devuelve cuánto cambió la velocidad. */
  const perder = (diferencial: TipoDiferencial) => {
    const p = new Prueba(carroPesado({ diferencial: { diferencial } })).correr(0.5, {}).correr(3, { acelerar: 1 });
    const antes = p.tel.velocidadKmh;
    soltar(p, U.atrasIzq);
    p.correr(3, { acelerar: 1 });
    const r = { antes, despues: p.tel.velocidadKmh, falta: p.t.falta };
    p.s.salir();
    return r;
  };
  it('el camino sigue entero: con el abierto se pierde la fuerza y con el bloqueado la otra rueda sigue empujando', () => {
    const abierto = perder('abierto');
    const bloqueado = perder('bloqueado');
    expect(abierto.falta).toBeNull();
    expect(bloqueado.falta).toBeNull();
    expect(bloqueado.despues).toBeGreaterThan(abierto.despues + 3);
  });

  it('si lo que se suelta es otra pieza del camino, ya no pasa fuerza y se dice cuál', () => {
    const p = new Prueba(carroPesado()).correr(0.5, {}).correr(2, { acelerar: 1 });
    soltar(p, U.caja);
    p.correr(1, { acelerar: 1 });
    expect(p.t.falta).toMatchObject({ codigo: 'rota' });
    expect([U.caja, U.cardan]).toContain(p.t.falta!.pieza);
    p.s.salir();
  });
});

describe('convoy y repetición', () => {
  /** El vagón de ejemplo con el motor, el acople, la caja, el cardán y el diferencial del carro encima: mueve sus ruedas de tren de atrás. */
  function locomotora(): GrafoVehiculo {
    const suya: readonly string[] = [U.motor, U.acople, U.caja, U.cardan, U.diferencial];
    const g = carroPesado();
    const v = structuredClone(VAGON_EJEMPLO);
    const fija = (uid: string, a: string, b: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: 'y+' }, b: { pieza: b, punto: 'base' } });
    return {
      ...v,
      nombre: 'Locomotora con caja',
      piezas: [...v.piezas.map((x) => (x.tipo === 'bloque' ? { ...x, parametros: { escala: [1, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3: 900 } } : x)), ...g.piezas.filter((x) => suya.includes(x.uid))],
      uniones: [...v.uniones, ...g.uniones.filter((x) => suya.includes(x.a.pieza) && suya.includes(x.b.pieza)).map((x) => ({ ...x, uid: `t${x.uid}` })), fija('tm', 'b1', U.motor), fija('td', 'b5', U.diferencial)],
      giros: g.giros!,
      controles: [...v.controles, { pieza: U.motor, accion: 'acelerar', invertir: false }],
    };
  }

  it('una locomotora con transmisión armada tira de sus vagones', () => {
    const loco = locomotora();
    const armado = armarGrafoConvoy({ ...CONVOY_EJEMPLO, creaciones: CONVOY_EJEMPLO.creaciones.map((c, i) => (i === 0 ? { ...c, plano: null } : c)) }, loco, (id) => PLANOS_CONVOY_EJEMPLO.find((p) => p.id === id)?.vehiculo.grafo ?? null);
    // `armarGrafoConvoy` todavía no copia los giros (es de `rieles`, pedido en la entrega): los de la primera creación no llevan prefijo.
    const grafo: GrafoVehiculo = { ...armado.grafo, giros: loco.giros! };
    const sim = new SimulacionVehiculo(grafo, def, ESCENARIO_CONVOY_EJEMPLO, { creacionDe: armado.creacionDe });
    const vagon = sim.cuerpoDe(armado.piezasDe.get('vagon-2')![0]!)!;
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    let recorrido = 0;
    let antes = sim.poseInterpolada(vagon, 1)!.posicion;
    let r!: ReturnType<SimulacionVehiculo['avanzar']>;
    let cargas = cargasIniciales(grafo, def);
    for (let i = 0; i < 600; i++) {
      const o = generarOrdenes(a, grafo, def, i);
      const e = repartirEnergia(grafo, def, o, cargas, DT);
      cargas = e.cargaWh;
      r = sim.avanzar(o, e.reparto);
      const p = sim.poseInterpolada(vagon, 1)!.posicion;
      recorrido += Math.hypot(p.x - antes.x, p.z - antes.z);
      antes = { ...p } as typeof antes;
    }
    expect(r.telemetria.transmisiones![0]).toMatchObject({ falta: null });
    expect(r.telemetria.enganches!.every((x) => x.estado === 'enganchado')).toBe(true);
    expect(recorrido).toBeGreaterThan(10);
    sim.liberar();
  });

  const vuelta = () => {
    const p = new Prueba(carroPesado({ acople: { acople: 'convertidor' }, diferencial: { diferencial: 'autoblocante' } }));
    const vistas: unknown[] = [];
    const anota = () => vistas.push({ t: p.t, pos: { ...p.pos }, kmh: p.tel.velocidadKmh });
    p.correr(1, {}).correr(4, { acelerar: 1, girar: 0.4 }, anota).correr(3, { acelerar: -1 }, anota).correr(1, { frenar: true }, anota);
    return { p, vistas };
  };
  it('la misma prueba dos veces da lo mismo paso por paso: sin nada al azar', () => {
    const una = vuelta();
    const otra = vuelta();
    expect(otra.vistas).toEqual(una.vistas);
    una.p.s.salir();
    otra.p.s.salir();
  });

  it('lo grabado se ve igual que lo manejado', () => {
    const { p } = vuelta();
    const e = new EscenaAnotada();
    const r = new ReproductorRepeticion(p.s.grabacion, { escena: e });
    const ahora = Array.from({ length: p.s.sim.cantidadCuerpos }, (_, id) => ({ ...p.s.sim.poseInterpolada(id, 1)!.posicion }));
    r.ordenar({ orden: 'abrir', desde: 'prueba' });
    r.ordenar({ orden: 'ir-a', instanteS: 99 });
    ahora.forEach((x, id) => [x.x, x.y, x.z].forEach((v, i) => expect(e.poses.get(id)!.posicion[i]!).toBeCloseTo(v, 6)));
    p.s.salir();
  });
});
