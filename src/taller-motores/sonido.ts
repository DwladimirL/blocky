// Taller de motores (F21) · Web Audio: pone el sintetizador a sonar, con el lugar (al aire, garaje, túnel) y el volumen. Se arma callado al abrir la página y suena desde el primer gesto,
// como piden Safari y Chrome.
import urlProcesador from './procesador.worklet.ts?worker&url';
import { CLAVES_CAPA } from './capas';
import { Pista } from './manejar/pista';
import { SonidoCamino, type EstadoCamino } from './manejar/sonido-camino';
import { Sintetizador, type ConfigSonido, type EstadoSonido, type GolpeSonido } from './sintesis';

export type Lugar = 'aire' | 'garaje' | 'tunel';
export type ModoSonido = 'apagado' | 'hilo-de-audio' | 'respaldo';

interface Motor {
  config(c: ConfigSonido): void;
  estado(e: EstadoSonido): void;
  golpe(g: GolpeSonido): void;
  camino(e: EstadoCamino | null): void;
  /** Pide, o deja de pedir, lo fuerte que suena cada capa. */
  mide(si: boolean, aqui: (v: Float32Array) => void): void;
  fin(): void;
}

/** El sintetizador en el hilo de audio de cada contexto: se carga una vez aunque suenen varios motores. Da el nodo de uno; `null`, si este navegador no puede. */
const cargados = new WeakMap<BaseAudioContext, Promise<(() => AudioWorkletNode) | null>>();
async function cargar(ac: BaseAudioContext): Promise<(() => AudioWorkletNode) | null> {
  if (!ac.audioWorklet) return null;
  const intentos = [
    () => ac.audioWorklet.addModule(urlProcesador),
    // Dentro de un marco aislado el módulo no se deja pedir directo: se baja y se carga desde la memoria.
    async () => {
      const texto = await (await fetch(urlProcesador)).text();
      const url = URL.createObjectURL(new Blob([texto], { type: 'text/javascript' }));
      await ac.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    },
  ];
  const nodo = () => new AudioWorkletNode(ac, 'motor-blocky', { numberOfInputs: 0, outputChannelCount: [2] });
  for (const intento of intentos) {
    try {
      await intento();
      // El primero se hace aquí para saber si de verdad cargó.
      let primero: AudioWorkletNode | null = nodo();
      return () => {
        const n = primero ?? nodo();
        primero = null;
        return n;
      };
    } catch {
      /* se prueba el siguiente */
    }
  }
  return null;
}

const LUGARES: Record<Lugar, { s: number; caida: number; mezcla: number; corte: number }> = {
  aire: { s: 0.25, caida: 14, mezcla: 0.1, corte: 0.5 },
  garaje: { s: 0.9, caida: 6, mezcla: 0.45, corte: 0.35 },
  tunel: { s: 2.6, caida: 2.2, mezcla: 0.75, corte: 0.22 },
};

/** Un eco inventado: ruido que se apaga, sin agudos. No es la grabación de ningún lugar. */
function eco(ac: BaseAudioContext, l: (typeof LUGARES)[Lugar]): AudioBuffer {
  const n = Math.floor(ac.sampleRate * l.s);
  const b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    let s = 7919 * (c + 1);
    for (let i = 0; i < n; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      lp += ((s / 0xffffffff) * 2 - 1 - lp) * l.corte;
      d[i] = lp * Math.exp((-l.caida * i) / ac.sampleRate) * Math.min(1, i / 200);
    }
  }
  return b;
}

export class SonidoMotor {
  modo: ModoSonido = 'apagado';
  private ac: BaseAudioContext | null = null;
  /** El contexto, si es suyo. El de otro no lo despierta ni lo duerme. */
  private propio: AudioContext | null = null;
  private motor: Motor | null = null;
  private volumen: GainNode | null = null;
  private seco: GainNode | null = null;
  private mojado: GainNode | null = null;
  private conv: ConvolverNode | null = null;
  private ultima: ConfigSonido | null = null;
  private vol = 0.8;
  private lugar: Lugar = 'aire';
  private analiza: AnalyserNode | null = null;
  private db = new Float32Array(0);
  private onda = new Float32Array(0);
  private naciendo: Promise<void> | null = null;

  /** Lo arma todo sin sonar. Abrir la salida de audio y calentar el sintetizador toma unas décimas: hecho aquí, no se corta el arranque. */
  preparar(): void {
    this.naciendo ??= this.nacer();
  }

  /** Llamar dentro de un toque o una tecla. Se puede llamar las veces que sea. */
  despertar(): Promise<void> {
    this.preparar();
    // Ya hay contexto: `nacer` lo crea antes de su primera espera.
    if (this.propio && this.propio.state !== 'running') void this.propio.resume();
    return this.naciendo!;
  }

  /** Cuántas veces se quedó sin muestras la salida, si el navegador lo cuenta. */
  get huecos(): number | null {
    const ac = this.ac as (BaseAudioContext & { playbackStats?: { underrunEvents?: number }; playoutStats?: { fallbackFramesEvents?: number } }) | null;
    return ac?.playbackStats?.underrunEvents ?? ac?.playoutStats?.fallbackFramesEvents ?? null;
  }

  /** Para sonar dentro de otro sonido: con su contexto y saliendo por `salida`, que es de quien llama, igual que despertarlo y dormirlo. Se llama en lugar de `preparar`, una sola vez. */
  montar(ac: BaseAudioContext, salida: AudioNode): Promise<void> {
    return (this.naciendo ??= this.armar(ac, salida));
  }

  /** Lo quita de donde sonaba y suelta su sintetizador. Después ya no suena más. */
  desmontar(): void {
    this.fuera = true;
    this.volumen?.disconnect();
    this.motor?.fin();
    this.motor = null;
  }
  private fuera = false;

  private async nacer(): Promise<void> {
    const Clase = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Clase) return;
    // En iPad, que suene aunque el interruptor de silencio esté puesto (Safari 16.4 en adelante).
    const sesion = (navigator as { audioSession?: { type: string } }).audioSession;
    if (sesion) sesion.type = 'playback';
    // Con 35 ms de reserva un bloque caro no se oye; con el mínimo, cualquier tropiezo de la máquina cortaba el sonido.
    const ac = new Clase({ latencyHint: 0.035 });
    this.propio = ac;
    await this.armar(ac, ac.destination);
  }

  private async armar(ac: BaseAudioContext, salida: AudioNode): Promise<void> {
    this.ac = ac;
    const entrada = ac.createGain();
    this.volumen = ac.createGain();
    this.volumen.gain.value = this.vol;
    this.seco = ac.createGain();
    this.mojado = ac.createGain();
    this.conv = ac.createConvolver();
    entrada.connect(this.seco).connect(this.volumen);
    entrada.connect(this.conv).connect(this.mojado).connect(this.volumen);
    // Sin compresor aquí: el del navegador sube el volumen por su cuenta y muerde los golpes. El limitador va dentro del sintetizador.
    this.volumen.connect(salida);
    this.ponerLugar(this.lugar);
    const motor = (await this.enHiloDeAudio(ac, entrada)) ?? this.respaldo(ac, entrada);
    if (this.fuera) return motor.fin();
    this.motor = motor;
    if (this.ultima) this.motor.config(this.ultima);
    if (this.midiendo) this.medirCapas(true);
  }

  private async enHiloDeAudio(ac: BaseAudioContext, destino: AudioNode): Promise<Motor | null> {
    let carga = cargados.get(ac);
    if (!carga) cargados.set(ac, (carga = cargar(ac)));
    const nodo = (await carga)?.();
    if (!nodo) return null;
    nodo.connect(destino);
    this.modo = 'hilo-de-audio';
    return {
      config: (config) => nodo.port.postMessage({ config }),
      estado: (estado) => nodo.port.postMessage({ estado }),
      golpe: (golpe) => nodo.port.postMessage({ golpe }),
      camino: (camino) => nodo.port.postMessage({ camino }),
      mide: (mide, aqui) => {
        nodo.port.onmessage = (e: MessageEvent<Float32Array>) => aqui(e.data);
        nodo.port.postMessage({ mide });
      },
      fin: () => {
        nodo.port.postMessage({ fin: true });
        nodo.disconnect();
      },
    };
  }

  private respaldo(ac: BaseAudioContext, destino: AudioNode): Motor {
    const s = new Sintetizador(ac.sampleRate);
    const nodo = ac.createScriptProcessor(1024, 0, 2);
    let camino: SonidoCamino | null = null;
    let manejando = false;
    nodo.onaudioprocess = (e) => {
      const [l, r] = [e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1)];
      s.procesar(l, r);
      if (manejando) camino!.procesar(l, r);
    };
    const poner = (e: EstadoCamino | null) => {
      manejando = e !== null;
      if (e) (camino ??= new SonidoCamino(ac.sampleRate, new Pista())).fijar(e);
    };
    nodo.connect(destino);
    this.modo = 'respaldo';
    const fin = () => {
      nodo.onaudioprocess = null;
      nodo.disconnect();
    };
    return { config: (c) => s.configurar(c), estado: (e) => s.fijar(e), golpe: (g) => s.golpe(g), camino: poner, mide: (si, aqui) => ((s.mide = si), aqui(s.medidas)), fin };
  }

  configurar(c: ConfigSonido): void {
    this.ultima = c;
    this.motor?.config(c);
  }

  fijar(e: EstadoSonido): void {
    this.motor?.estado(e);
  }

  golpe(g: GolpeSonido): void {
    this.motor?.golpe(g);
  }

  private enPista = false;
  /** En la pista el eco lo pone cada lugar por donde pasa: el del taller se quita. `null`: de vuelta al banco. */
  manejar(e: EstadoCamino | null): void {
    this.motor?.camino(e);
    if (this.enPista === (e !== null)) return;
    this.enPista = e !== null;
    this.ponerLugar(this.lugar);
  }

  /** Lo fuerte que suena cada capa, en energía y en el orden de `CLAVES_CAPA`. */
  capas: Float32Array = new Float32Array(CLAVES_CAPA.length);
  private midiendo = false;
  medirCapas(si: boolean): void {
    this.midiendo = si;
    this.motor?.mide(si, (v) => (this.capas = v));
  }

  ponerVolumen(v: number): void {
    this.vol = Math.min(1, Math.max(0, v));
    if (this.ac && this.volumen) this.volumen.gain.setTargetAtTime(this.vol, this.ac.currentTime, 0.03);
  }

  ponerLugar(l: Lugar): void {
    this.lugar = l;
    if (!this.ac || !this.conv || !this.mojado || !this.seco) return;
    this.conv.buffer = eco(this.ac, LUGARES[l]);
    const mezcla = this.enPista ? 0 : LUGARES[l].mezcla;
    this.mojado.gain.value = mezcla;
    this.seco.gain.value = 1 - 0.35 * mezcla;
  }

  /** Lo que suena ahora: los decibeles de cada frecuencia y la onda de donde salen; `null` si aún no hay salida. El analizador nace la primera vez que alguien lo pide. */
  oir(): { db: Float32Array<ArrayBuffer>; onda: Float32Array<ArrayBuffer>; fs: number } | null {
    if (!this.ac || !this.volumen) return null;
    if (!this.analiza) {
      this.analiza = this.ac.createAnalyser();
      this.analiza.fftSize = 8192;
      this.analiza.smoothingTimeConstant = 0;
      this.volumen.connect(this.analiza);
      this.db = new Float32Array(this.analiza.frequencyBinCount);
      this.onda = new Float32Array(this.analiza.fftSize);
    }
    this.analiza.getFloatFrequencyData(this.db);
    this.analiza.getFloatTimeDomainData(this.onda);
    return { db: this.db, onda: this.onda, fs: this.ac.sampleRate };
  }

  /** Con la página escondida no suena. */
  dormir(si: boolean): void {
    if (!this.propio) return;
    void (si ? this.propio.suspend() : this.propio.resume());
  }
}
