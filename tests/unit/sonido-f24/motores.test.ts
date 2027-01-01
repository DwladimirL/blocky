// BL-T24-SONIDO · qué motor propio suena completo, cuándo calla y que no quede nada sonando al salir. Con un contexto de audio falso.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLA_S, SALE_S, SonidoDeMotores } from '../../../src/audio/motores';
import { llevaOtroMotor, rpmDeSiempre } from '../../../src/audio/registro';
import { Sonido } from '../../../src/audio/sonido';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO, ESTADO_ROTO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import type { EstadoMotorPropio, MotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CATALOGO_CON_CINTA, cargarCatalogo } from '../../../src/catalogo';
import * as taller from '../../../src/perezoso/sonido-motor';
import { ContextoFalso, GainFalso, OscFalso } from '../audio/falso-contexto';

const def = cargarCatalogo(CATALOGO_CON_CINTA).obtener;
const DT = 1 / 60;
type Mensaje = { config?: object; estado?: { rpm: number }; golpe?: { tipo: string }; fin?: true };

class Procesador {
  dice: Mensaje[] = [];
  va: unknown[] = [];
  port = { postMessage: (m: Mensaje) => void this.dice.push(m), onmessage: null };
  constructor() {
    procesadores.push(this);
  }
  connect<T>(n: T): T {
    this.va.push(n);
    return n;
  }
  disconnect(): void {
    this.va = [];
  }
  get vivo(): boolean {
    return !this.dice.some((m) => m.fin);
  }
}
let procesadores: Procesador[] = [];

/** El contexto falso de las pruebas de audio, con lo que pide el sintetizador. `sinHilo`: un navegador que no lo puede cargar. */
function contexto(sinHilo = false) {
  const ac = new ContextoFalso() as ContextoFalso & Record<string, unknown>;
  ac.state = 'running';
  ac.createConvolver = () => Object.assign(new GainFalso(), { buffer: null });
  ac.audioWorklet = { addModule: async () => (sinHilo ? Promise.reject(new Error('no se puede')) : undefined) };
  return ac;
}

const grafo = (motores: Record<string, MotorPropio>): GrafoVehiculo => ({ ...CARRO_MOTOR_PROPIO_EJEMPLO, uniones: [], giros: [], piezas: Object.entries(motores).map(([uid, motorPropio]) => ({ uid, tipo: 'motor-propio', posicion: [0, 0, 0], rotacion: [0, 0, 0], motorPropio })) }) as unknown as GrafoVehiculo;
const en = (pieza: string, mas: Partial<EstadoMotorPropio> = {}): EstadoMotorPropio => ({ ...ESTADO_EN_MARCHA_EJEMPLO, pieza, marcha: 0, haciaMarcha: 0, sucesos: [], ...mas });
const listo = { siEsta: () => taller, cargar: async () => taller };
const turno = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function monta(motores: Record<string, MotorPropio>, trozo: ConstructorParameters<typeof SonidoDeMotores>[0] = listo, ac = contexto()) {
  const destino = new GainFalso();
  const salida = { ac: ac as never, destino: destino as never };
  const s = new SonidoDeMotores(trozo);
  s.empezar({ grafo: grafo(motores), def });
  /** Lo que llega al volumen general: la voz simple junta y la del sintetizador. */
  const buses = () => ac.nodos.filter((n): n is GainFalso => n instanceof GainFalso && n.conectados.includes(destino));
  const cuadros = (n: number, estados: EstadoMotorPropio[], sueltas?: ReadonlySet<string>, sal: typeof salida | null = salida) => {
    for (let i = 0; i < n; i++) s.cuadro(DT, estados, sal, sueltas);
  };
  const osciladores = () => ac.nodos.filter((n): n is OscFalso => n instanceof OscFalso);
  /** Las voces simples que se oyen. */
  const simples = () => ac.nodos.filter((n): n is GainFalso => n instanceof GainFalso && n.conectados.includes(buses()[0]) && n.gain.value > 0).length;
  return { s, ac, salida, cuadros, buses, osciladores, simples };
}
const ultimo = (p: Procesador, k: keyof Mensaje) => p.dice.findLast((m) => k in m)?.[k];

beforeEach(() => {
  procesadores = [];
  vi.useFakeTimers();
  vi.stubGlobal('AudioWorkletNode', Procesador);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const M = MOTORES_PROPIOS_EJEMPLO;

describe('un motor propio', () => {
  it('mientras baja el sintetizador suena la voz simple; al llegar, el completo la reemplaza', async () => {
    let llega = () => {};
    let esta: typeof taller | null = null;
    const cargar = vi.fn(() => new Promise<typeof taller>((r) => (llega = () => r((esta = taller)))));
    const p = monta({ a: M.v8 }, { siEsta: () => esta, cargar });
    p.cuadros(5, [en('a')]);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(p.simples()).toBe(1);
    llega();
    await turno();
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(2, [en('a', { rpm: 4321 })]);
    expect(p.simples()).toBe(0);
    expect(p.buses()[1]!.gain.value).toBe(1);
    expect(procesadores).toHaveLength(1);
    expect(ultimo(procesadores[0]!, 'config')).toEqual(new taller.MotorQueSuena(M.v8).config);
    expect(ultimo(procesadores[0]!, 'estado')).toMatchObject({ rpm: 4321 });
  });

  it('sin red queda la voz simple y no se pide en cada cuadro', async () => {
    const cargar = vi.fn(() => Promise.reject(new Error('sin red')));
    const p = monta({ a: M.v8 }, { siEsta: () => null, cargar });
    p.cuadros(30, [en('a')]);
    await turno();
    p.cuadros(30, [en('a')]);
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(p.simples()).toBe(1);
  });

  it('si el navegador no puede con el sintetizador, queda la voz simple', async () => {
    const p = monta({ a: M.v8 }, listo, contexto(true));
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(2, [en('a')]);
    expect(p.simples()).toBe(1);
  });

  it('en silencio no baja nada ni suena, y al volver no salen juntos los sucesos de antes', async () => {
    const cargar = vi.fn(async () => taller);
    const callado = monta({ a: M.v8 }, { siEsta: () => null, cargar });
    callado.cuadros(10, [en('a')], undefined, null);
    expect(cargar).not.toHaveBeenCalled();
    expect(callado.ac.nodos).toHaveLength(0);

    const p = monta({ a: M.v8 });
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(5, [en('a')]);
    const antes = procesadores[0]!.dice.length;
    for (let i = 0; i < 40; i++) p.cuadros(1, [en('a', { sucesos: ['enciende', 'engrana'] })], undefined, null);
    p.cuadros(30, [en('a', { aire: 1, gas: 1 })], undefined, null);
    expect(procesadores[0]!.dice).toHaveLength(antes);
    p.cuadros(5, [en('a')]);
    expect(procesadores[0]!.dice.slice(antes).filter((m) => m.golpe)).toHaveLength(0);
  });

  it('en pausa calla y al volver sigue, con el mismo sintetizador', async () => {
    const p = monta({ a: M.v8 });
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(5, [en('a')]);
    p.s.callar();
    expect(p.buses().map((b) => b.gain.value)).toEqual([expect.any(Number), 0]);
    expect(p.simples()).toBe(0);
    p.cuadros(1, [en('a')]);
    expect(p.buses()[1]!.gain.value).toBe(1);
    expect(procesadores).toHaveLength(1);
  });

  it('roto: se oye el golpe y después calla, aunque siga girando', async () => {
    const p = monta({ a: M.v8 });
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(5, [en('a')]);
    p.cuadros(1, [{ ...ESTADO_ROTO_EJEMPLO, pieza: 'a' }]);
    expect(ultimo(procesadores[0]!, 'golpe')).toMatchObject({ tipo: 'revienta' });
    const roto = en('a', { estado: 'roto', rpm: 2400, chispa: false });
    p.cuadros(20, [roto]);
    expect(p.buses()[1]!.gain.value).toBe(1);
    p.cuadros(Math.ceil(COLA_S / DT), [roto]);
    expect(p.buses()[1]!.gain.value).toBe(0);
    expect(p.simples()).toBe(0);
  });

  it('apagado desde el principio no suena; al encenderlo, sí', async () => {
    const p = monta({ a: M.v8 });
    p.cuadros(1, [en('a', { estado: 'apagado', rpm: 0 })]);
    await turno();
    p.cuadros(5, [en('a', { estado: 'apagado', rpm: 0 })]);
    expect(p.buses()[1]!.gain.value).toBe(0);
    expect(p.simples()).toBe(0);
    p.cuadros(1, [en('a', { estado: 'arrancando', rpm: 200 })]);
    expect(p.buses()[1]!.gain.value).toBe(1);
  });

  it('separado del vehículo, calla', async () => {
    const p = monta({ a: M.v8 });
    p.cuadros(1, [en('a')]);
    await turno();
    p.cuadros(5, [en('a')]);
    p.cuadros(1, [en('a')], new Set(['a']));
    expect(p.buses()[1]!.gain.value).toBe(0);
    expect(p.simples()).toBe(0);
  });
});

describe('varios motores propios', () => {
  it('suena completo el encendido de más potencia y los demás con la voz simple; al cambiar, siempre se oye algo', async () => {
    const p = monta({ chico: M.dosTiempos, grande: M.v24, medio: M.v8 });
    const todos = [en('chico'), en('grande'), en('medio')];
    p.cuadros(1, todos);
    await turno();
    p.cuadros(5, todos);
    expect(procesadores).toHaveLength(1);
    expect(ultimo(procesadores[0]!, 'config')).toMatchObject({ cilindros: { length: 24 } });
    expect(p.simples()).toBe(2);

    // Se apaga el grande: termina de sonar y le deja el lugar al que sigue.
    const sinGrande = [en('chico'), en('grande', { estado: 'apagado', rpm: 0 }), en('medio')];
    for (let i = 0; i < (COLA_S + SALE_S) / DT + 5; i++) {
      p.cuadros(1, sinGrande);
      const entero = p.buses()[1]!.gain.value > 0;
      expect(p.simples()).toBe(entero && ultimo(procesadores[0]!, 'config') !== undefined && configDe(procesadores[0]!) === 8 ? 1 : 2);
    }
    expect(configDe(procesadores[0]!)).toBe(8);
    expect(p.buses()[1]!.gain.value).toBe(1);
    // Vuelve el grande: el de ahora sale antes de cambiar las piezas.
    p.cuadros(2, todos);
    expect(configDe(procesadores[0]!)).toBe(8);
    expect(p.buses()[1]!.gain.value).toBe(0);
    expect(p.simples()).toBe(3);
    p.cuadros(Math.ceil(SALE_S / DT) + 1, todos);
    expect(configDe(procesadores[0]!)).toBe(24);
    expect(procesadores).toHaveLength(1);
  });

  it('dos iguales no se turnan, y ocho simples no suman más que uno y pico', async () => {
    const p = monta({ a: M.v8, b: M.v8 });
    p.cuadros(1, [en('a'), en('b')]);
    await turno();
    p.cuadros(60, [en('a'), en('b')]);
    expect(procesadores[0]!.dice.filter((m) => m.config)).toHaveLength(1);
    const o = monta(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`m${i}`, M.v8])), { siEsta: () => null, cargar: () => new Promise(() => {}) });
    o.cuadros(1, Array.from({ length: 8 }, (_, i) => en(`m${i}`)));
    expect(o.buses()[0]!.gain.value).toBeCloseTo(1 / Math.sqrt(8), 6);
  });
});
const configDe = (p: Procesador) => (ultimo(p, 'config') as { cilindros: unknown[] }).cilindros.length;

describe('entrar y salir de la prueba', () => {
  it('20 veces: ni nodos ni procesadores vivos', async () => {
    const p = monta({ a: M.v8, b: M.v24 });
    for (let i = 0; i < 20; i++) {
      p.s.empezar({ grafo: grafo({ a: M.v8, b: M.v24 }), def });
      p.cuadros(1, [en('a'), en('b')]);
      // Unas salidas llegan antes de que el sintetizador termine de armarse.
      if (i % 3) await turno();
      p.cuadros(4, [en('a'), en('b')]);
      p.s.salir();
      if (i % 2) vi.advanceTimersByTime(1000);
    }
    await turno();
    vi.advanceTimersByTime(1000);
    await turno();
    expect(procesadores).toHaveLength(20);
    expect(procesadores.filter((x) => x.vivo || x.va.length)).toHaveLength(0);
    expect(p.osciladores().length).toBeGreaterThan(0);
    expect(p.osciladores().filter((o) => !o.parado)).toHaveLength(0);
    expect(p.buses()).toHaveLength(0);
  });
});

describe('los vehículos de antes', () => {
  it('sin motor propio, las vueltas de la telemetría pasan tal cual', () => {
    for (const rpm of [undefined, 0, 1234.5, NaN]) expect(rpmDeSiempre(rpm, [], false)).toBe(rpm);
  });
  it('con motor propio, la voz de siempre solo es de los otros motores', () => {
    expect(rpmDeSiempre(5200, [{ rpm: 5200 }], false)).toBeUndefined();
    expect(rpmDeSiempre(900, [{ rpm: 5200 }], false)).toBeUndefined();
    expect(rpmDeSiempre(900, [{ rpm: 300 }], true)).toBe(900);
    expect(rpmDeSiempre(5200, [{ rpm: 5200 }], true)).toBeUndefined();
  });
  it('sabe si hay otro motor', () => {
    expect(llevaOtroMotor(CARRO_MOTOR_PROPIO_EJEMPLO, def)).toBe(false);
    expect(llevaOtroMotor({ ...CARRO_MOTOR_PROPIO_EJEMPLO, piezas: [{ uid: 'x', tipo: 'motor-electrico', posicion: [0, 0, 0], rotacion: [0, 0, 0] }] as never }, def)).toBe(true);
  });
  it('no hay salida en silencio, antes del primer toque ni con el audio suspendido', () => {
    const ac = contexto();
    const s = new Sonido({ crearContexto: () => ac as never, almacen: { getItem: () => JSON.stringify({ volumen: 1, silencio: false }), setItem: () => {} } });
    expect(s.salida).toBeNull();
    s.desbloquear();
    expect(s.salida?.ac).toBe(ac);
    ac.state = 'suspended';
    expect(s.salida).toBeNull();
    ac.state = 'running';
    s.alternarSilencio();
    expect(s.salida).toBeNull();
  });
});
