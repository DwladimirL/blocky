// Taller de motores (F21) · el sintetizador en el hilo de audio (AudioWorklet).
import { Sintetizador, calentar, type ConfigSonido, type EstadoSonido, type GolpeSonido } from './sintesis';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(nombre: string, clase: new () => AudioWorkletProcessor): void;

export type MensajeMotor = { config: ConfigSonido } | { estado: EstadoSonido } | { golpe: GolpeSonido } | { mide: boolean };
/** Cada cuántos bloques de 128 muestras se manda lo que suena cada capa: unas 23 veces por segundo. */
const CADA = 16;

class ProcesadorMotor extends AudioWorkletProcessor {
  private readonly s = new Sintetizador(sampleRate);
  private frio = true;
  private van = 0;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<MensajeMotor>) => {
      const m = e.data;
      if ('config' in m) {
        if (this.frio) calentar(sampleRate, m.config);
        this.frio = false;
        this.s.configurar(m.config);
      } else if ('estado' in m) this.s.fijar(m.estado);
      else if ('mide' in m) this.s.mide = m.mide;
      else this.s.golpe(m.golpe);
    };
  }
  process(_: Float32Array[][], salidas: Float32Array[][]): boolean {
    const [l, r] = salidas[0]!;
    if (l) this.s.procesar(l, r ?? l);
    if (this.s.mide && ++this.van % CADA === 0) this.port.postMessage(this.s.medidas);
    return true;
  }
}
registerProcessor('motor-blocky', ProcesadorMotor);
