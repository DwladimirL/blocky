// Taller de motores (F21) · el sintetizador en el hilo de audio (AudioWorklet).
import { Sintetizador, calentar, type ConfigSonido, type EstadoSonido, type GolpeSonido } from './sintesis';
import { Pista } from './manejar/pista';
import { SonidoCamino, type EstadoCamino } from './manejar/sonido-camino';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(nombre: string, clase: new () => AudioWorkletProcessor): void;

export type MensajeMotor = { config: ConfigSonido } | { estado: EstadoSonido } | { golpe: GolpeSonido } | { mide: boolean } | { camino: EstadoCamino | null } | { fin: true };
/** Cada cuántos bloques de 128 muestras se manda lo que suena cada capa: unas 23 veces por segundo. */
const CADA = 16;

class ProcesadorMotor extends AudioWorkletProcessor {
  private readonly s = new Sintetizador(sampleRate);
  /** «Manejar»: el motor ya no suena en su banco, sino en la pista. */
  private camino: SonidoCamino | null = null;
  private manejando = false;
  private frio = true;
  private van = 0;
  private vive = true;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<MensajeMotor>) => {
      const m = e.data;
      if ('config' in m) {
        if (this.frio) calentar(sampleRate, m.config);
        this.frio = false;
        this.s.configurar(m.config);
      } else if ('estado' in m) this.s.fijar(m.estado);
      else if ('camino' in m) {
        this.manejando = m.camino !== null;
        if (m.camino) (this.camino ??= new SonidoCamino(sampleRate, new Pista())).fijar(m.camino);
      }
      else if ('mide' in m) this.s.mide = m.mide;
      else if ('fin' in m) this.vive = false;
      else this.s.golpe(m.golpe);
    };
  }
  process(_: Float32Array[][], salidas: Float32Array[][]): boolean {
    const [l, r] = salidas[0]!;
    if (l) {
      this.s.procesar(l, r ?? l);
      if (this.manejando && r) this.camino!.procesar(l, r);
    }
    if (this.s.mide && ++this.van % CADA === 0) this.port.postMessage(this.s.medidas);
    return this.vive;
  }
}
registerProcessor('motor-blocky', ProcesadorMotor);
