// BL-T24-F21 · el sonido del motor dentro de otro sonido: con el contexto y la salida de quien llama. Y el tono guardado, leído por otros.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tonoDe } from '../../../src/taller-motores/guardados';
import { SonidoMotor } from '../../../src/taller-motores/sonido';
import { EN_SILENCIO } from '../../../src/taller-motores/sintesis';

class Nodo {
  va: unknown[] = [];
  gain = { value: 1, setTargetAtTime: () => {} };
  buffer: unknown = null;
  connect<T>(a: T): T {
    this.va.push(a);
    return a;
  }
  disconnect(): void {
    this.va = [];
  }
}
const nodos: (Nodo & { port: { dice: object[] } })[] = [];
function contexto() {
  const ac = {
    sampleRate: 8000,
    currentTime: 0,
    state: 'running',
    destination: new Nodo(),
    modulos: 0,
    dormido: 0,
    createGain: () => new Nodo(),
    createConvolver: () => new Nodo(),
    createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    suspend: () => void ac.dormido++,
    resume: () => void ac.dormido++,
    audioWorklet: { addModule: async () => void ac.modulos++ },
  };
  return ac;
}

describe('sonar por la salida de otro', () => {
  const abiertos = vi.fn();
  beforeEach(() => {
    nodos.length = 0;
    abiertos.mockClear();
    vi.stubGlobal('AudioContext', abiertos);
    vi.stubGlobal(
      'AudioWorkletNode',
      class extends Nodo {
        port = { dice: [] as object[], postMessage: (m: object) => void this.port.dice.push(m), onmessage: null };
        constructor() {
          super();
          nodos.push(this as never);
        }
      },
    );
    return () => vi.unstubAllGlobals();
  });

  it('dos motores en el mismo contexto: cada uno con su nodo, cargando el sintetizador una vez y sin abrir otro audio', async () => {
    const ac = contexto();
    const salida = new Nodo();
    const [a, b] = [new SonidoMotor(), new SonidoMotor()];
    await Promise.all([a.montar(ac as never, salida as never), b.montar(ac as never, salida as never)]);
    expect(ac.modulos).toBe(1);
    expect(nodos).toHaveLength(2);
    expect(abiertos).not.toHaveBeenCalled();
    expect(salida.va).toHaveLength(0);
    expect(ac.destination.va).toHaveLength(0);
    a.fijar(EN_SILENCIO);
    expect(nodos.map((n) => n.port.dice.length)).toEqual([1, 0]);
  });

  it('no despierta ni duerme el audio ajeno, y al quitarlo suelta su sintetizador', async () => {
    const ac = contexto();
    const s = new SonidoMotor();
    await s.montar(ac as never, new Nodo() as never);
    await s.despertar();
    s.dormir(true);
    s.dormir(false);
    expect(ac.dormido).toBe(0);
    s.desmontar();
    expect(nodos[0]!.port.dice.at(-1)).toEqual({ fin: true });
    s.fijar(EN_SILENCIO);
    expect(nodos[0]!.port.dice).toHaveLength(1);
  });

  it('quitarlo mientras carga no lo deja sonando', async () => {
    const s = new SonidoMotor();
    const carga = s.montar(contexto() as never, new Nodo() as never);
    s.desmontar();
    await carga;
    expect(nodos[0]!.port.dice).toEqual([{ fin: true }]);
  });
});

describe('leer el tono de un motor guardado', () => {
  it('lo que falta o viene mal puesto queda en normal', () => {
    const normal = tonoDe(null);
    expect(tonoDe('nada')).toEqual(normal);
    expect(tonoDe({ mezcla: 'inventada', perillas: { [Object.keys(normal.perillas)[0]!]: Infinity }, apagadas: ['otra'] })).toEqual(normal);
    expect(tonoDe({ ...normal, perillas: { ...normal.perillas, [Object.keys(normal.perillas)[0]!]: 99 } }).perillas).toMatchObject({ [Object.keys(normal.perillas)[0]!]: 2 });
  });
});
