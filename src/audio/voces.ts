// Audio · las voces sintetizadas (BL-MJ-3): sin archivos, solo osciladores y ruido filtrado de Web Audio. Cada voz recibe un `BaseAudioContext`
// (el de la página o un `OfflineAudioContext` en las pruebas) y el nodo al que se conecta.
import { frecuenciaMotorHz, ruidoPorCarga, ritmoCintaHz, tonoGolpeHz, tonoVientoHz, volumenCinta, volumenGolpe, volumenMotor, volumenViento } from './curvas';

/** Lo que tarda una voz continua en seguir un cambio (constante de tiempo de `setTargetAtTime`), en s: suave pero sin retraso que se note. */
const SEGUIR_S = 0.06;

/** Ganancia máxima de cada voz antes del volumen general (para que todas juntas no saturen). */
const GANANCIA = { motor: 0.32, golpe: 0.9, viento: 0.28, cinta: 0.18, clic: 0.12, encaje: 0.4 } as const;

/** Un búfer de 1 s de ruido blanco, compartido por las voces de un mismo contexto. */
const ruidos = new WeakMap<BaseAudioContext, AudioBuffer>();
export function bufferRuido(ac: BaseAudioContext): AudioBuffer {
  let b = ruidos.get(ac);
  if (!b) {
    b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = b.getChannelData(0);
    // Generador fijo (LCG) en vez de Math.random: el mismo ruido en cada corrida, así las pruebas offline dan siempre lo mismo.
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      d[i] = (s / 0xffffffff) * 2 - 1;
    }
    ruidos.set(ac, b);
  }
  return b;
}

function fuenteRuido(ac: BaseAudioContext): AudioBufferSourceNode {
  const f = ac.createBufferSource();
  f.buffer = bufferRuido(ac);
  f.loop = true;
  return f;
}

function seguir(p: AudioParam, valor: number, ac: BaseAudioContext): void {
  p.setTargetAtTime(valor, ac.currentTime, SEGUIR_S);
}

/**
 * El motor: un diente de sierra en la frecuencia de encendido (`frecuenciaMotorHz`), su segundo armónico y un subarmónico (el «golpeteo» de los
 * cilindros), todo por un paso bajo que abre con las rpm, más ruido filtrado que sube con la carga. Arranca callado: `fijar` lo pone en marcha.
 */
export class MotorSonoro {
  private readonly base: OscillatorNode;
  private readonly armonico: OscillatorNode;
  private readonly sub: OscillatorNode;
  private readonly ruido: AudioBufferSourceNode;
  private readonly filtro: BiquadFilterNode;
  private readonly filtroRuido: BiquadFilterNode;
  private readonly tono: GainNode;
  private readonly gananciaRuido: GainNode;
  readonly salida: GainNode;
  private cilindros = 4;

  constructor(private readonly ac: BaseAudioContext, destino: AudioNode) {
    this.salida = ac.createGain();
    this.salida.gain.value = 0;
    this.salida.connect(destino);
    this.filtro = ac.createBiquadFilter();
    this.filtro.type = 'lowpass';
    this.filtro.frequency.value = 600;
    this.filtro.Q.value = 2;
    this.tono = ac.createGain();
    this.tono.gain.value = 1;
    this.filtro.connect(this.tono).connect(this.salida);
    this.base = ac.createOscillator();
    this.base.type = 'sawtooth';
    this.armonico = ac.createOscillator();
    this.armonico.type = 'square';
    this.sub = ac.createOscillator();
    this.sub.type = 'triangle';
    const gArm = ac.createGain();
    gArm.gain.value = 0.25;
    const gSub = ac.createGain();
    gSub.gain.value = 0.5;
    this.base.connect(this.filtro);
    this.armonico.connect(gArm).connect(this.filtro);
    this.sub.connect(gSub).connect(this.filtro);
    this.ruido = fuenteRuido(ac);
    this.filtroRuido = ac.createBiquadFilter();
    this.filtroRuido.type = 'bandpass';
    this.filtroRuido.Q.value = 0.8;
    this.gananciaRuido = ac.createGain();
    this.gananciaRuido.gain.value = 0;
    this.ruido.connect(this.filtroRuido).connect(this.gananciaRuido).connect(this.salida);
    this.ponerFrecuencias(frecuenciaMotorHz(0, this.cilindros), true);
    for (const o of [this.base, this.armonico, this.sub, this.ruido]) o.start();
  }

  private ponerFrecuencias(f: number, ya = false): void {
    const fijar = (p: AudioParam, v: number) => (ya ? (p.value = v) : seguir(p, v, this.ac));
    fijar(this.base.frequency, f);
    fijar(this.armonico.frequency, f * 2);
    fijar(this.sub.frequency, f / 2);
    fijar(this.filtro.frequency, Math.min(8000, 300 + f * 6));
    fijar(this.filtroRuido.frequency, Math.min(6000, 200 + f * 4));
  }

  /** Pone el motor a `rpm` con `carga` (acelerador, 0 a 1) y `cilindros` (0 = eléctrico). */
  fijar(rpm: number, carga: number, cilindros: number): void {
    this.cilindros = cilindros;
    this.ponerFrecuencias(frecuenciaMotorHz(rpm, cilindros));
    // El eléctrico casi no tiene combustión: ruido mínimo.
    const ruido = cilindros > 0 ? ruidoPorCarga(carga, rpm) : 0.05;
    seguir(this.gananciaRuido.gain, ruido * 0.6, this.ac);
    seguir(this.tono.gain, cilindros > 0 ? 1 : 0.45, this.ac);
    seguir(this.salida.gain, volumenMotor(rpm, carga) * GANANCIA.motor, this.ac);
  }

  /** Lo baja a silencio (sin parar los osciladores: volver a sonar no crea nodos). */
  callar(): void {
    seguir(this.salida.gain, 0, this.ac);
  }

  /** Para y suelta los nodos. Después no se puede volver a usar. */
  parar(): void {
    for (const o of [this.base, this.armonico, this.sub, this.ruido]) o.stop();
    this.salida.disconnect();
  }
}

/** Un sonido continuo de ruido filtrado (viento, cinta) que sigue un volumen y un tono. */
class VozRuido {
  private readonly fuente: AudioBufferSourceNode;
  private readonly filtro: BiquadFilterNode;
  readonly salida: GainNode;
  /** Modulador del volumen (traqueteo de la cinta); null si la voz no tiene. */
  private readonly lfo: OscillatorNode | null;

  constructor(private readonly ac: BaseAudioContext, destino: AudioNode, tipo: BiquadFilterType, q: number, traqueteo: boolean) {
    this.salida = ac.createGain();
    this.salida.gain.value = 0;
    this.salida.connect(destino);
    this.filtro = ac.createBiquadFilter();
    this.filtro.type = tipo;
    this.filtro.Q.value = q;
    this.fuente = fuenteRuido(ac);
    const mod = ac.createGain();
    mod.gain.value = traqueteo ? 0.6 : 1;
    this.fuente.connect(this.filtro).connect(mod).connect(this.salida);
    if (traqueteo) {
      this.lfo = ac.createOscillator();
      this.lfo.type = 'square';
      const prof = ac.createGain();
      prof.gain.value = 0.4;
      this.lfo.connect(prof).connect(mod.gain);
      this.lfo.start();
    } else this.lfo = null;
    this.fuente.start();
  }

  fijar(volumen: number, frecuenciaHz: number, ritmoHz?: number): void {
    seguir(this.salida.gain, volumen, this.ac);
    seguir(this.filtro.frequency, frecuenciaHz, this.ac);
    if (this.lfo && ritmoHz !== undefined) seguir(this.lfo.frequency, ritmoHz, this.ac);
  }

  parar(): void {
    this.fuente.stop();
    this.lfo?.stop();
    this.salida.disconnect();
  }
}

/** El viento a alta velocidad: ruido por un paso banda que sube de tono y volumen con la velocidad (`volumenViento`, `tonoVientoHz`). */
export class VozViento {
  private readonly voz: VozRuido;
  constructor(ac: BaseAudioContext, destino: AudioNode) {
    this.voz = new VozRuido(ac, destino, 'bandpass', 0.7, false);
  }
  fijar(velocidadMs: number): void {
    this.voz.fijar(volumenViento(velocidadMs) * GANANCIA.viento, tonoVientoHz(velocidadMs));
  }
  parar(): void {
    this.voz.parar();
  }
}

/** La cinta: un rumor grave con traqueteo de rodillos al ritmo de su lona (`volumenCinta`, `ritmoCintaHz`). */
export class VozCinta {
  private readonly voz: VozRuido;
  constructor(ac: BaseAudioContext, destino: AudioNode) {
    this.voz = new VozRuido(ac, destino, 'lowpass', 1.2, true);
  }
  fijar(velocidadMs: number): void {
    this.voz.fijar(volumenCinta(velocidadMs) * GANANCIA.cinta, 260 + 120 * volumenCinta(velocidadMs), ritmoCintaHz(velocidadMs));
  }
  parar(): void {
    this.voz.parar();
  }
}

/** Desde dónde del búfer de ruido arranca cada golpe (rota para que dos seguidos no suenen idénticos, sin azar). */
let desfaseGolpe = 0;

/** Un golpe: un estallido de ruido por un paso bajo (más grave cuanto más fuerte) y un tono corto que cae, con caída exponencial. Se suelta solo. */
export function golpe(ac: BaseAudioContext, destino: AudioNode, impulsoNs: number): boolean {
  const vol = volumenGolpe(impulsoNs);
  if (vol <= 0) return false;
  const t = ac.currentTime;
  const dur = 0.12 + 0.35 * vol;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol * GANANCIA.golpe, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(destino);
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = tonoGolpeHz(impulsoNs);
  const r = fuenteRuido(ac);
  r.connect(f).connect(g);
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(tonoGolpeHz(impulsoNs) / 2, t);
  o.frequency.exponentialRampToValueAtTime(40, t + dur);
  const go = ac.createGain();
  go.gain.value = 0.6;
  o.connect(go).connect(g);
  desfaseGolpe = (desfaseGolpe + 0.37) % 0.5;
  r.start(t, desfaseGolpe);
  o.start(t);
  r.stop(t + dur);
  o.stop(t + dur);
  o.onended = () => g.disconnect();
  return true;
}

/** Un clic suave de la interfaz: un seno de 1,2 kHz de 30 ms con caída rápida. */
export function clic(ac: BaseAudioContext, destino: AudioNode): void {
  const t = ac.currentTime;
  const g = ac.createGain();
  g.gain.setValueAtTime(GANANCIA.clic, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  g.connect(destino);
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(1200, t);
  o.frequency.exponentialRampToValueAtTime(700, t + 0.03);
  o.connect(g);
  o.start(t);
  o.stop(t + 0.035);
  o.onended = () => g.disconnect();
}

/**
 * Dos piezas que encajan (F16): un golpe seco de plástico, dos chasquidos muy juntos sobre un cuerpo corto y grave. Al separarlas, uno solo y al revés: el tono
 * sube. Dura menos de 0,1 s y se suelta solo.
 */
export function encaje(ac: BaseAudioContext, destino: AudioNode, tipo: 'encaja' | 'separa'): void {
  const t = ac.currentTime;
  const dur = 0.09;
  const g = ac.createGain();
  g.gain.value = GANANCIA.encaje;
  g.connect(destino);
  const chasquido = (cuando: number, hz: number, vol: number) => {
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hz;
    f.Q.value = 2.5;
    const v = ac.createGain();
    v.gain.setValueAtTime(vol, cuando);
    v.gain.exponentialRampToValueAtTime(0.0001, cuando + 0.022);
    const r = fuenteRuido(ac);
    r.connect(f).connect(v).connect(g);
    r.start(cuando, 0.11);
    r.stop(cuando + 0.025);
  };
  const [de, a] = tipo === 'encaja' ? [420, 190] : [230, 480];
  if (tipo === 'encaja') chasquido(t, 3200, 0.7);
  chasquido(tipo === 'encaja' ? t + 0.028 : t, tipo === 'encaja' ? 1900 : 2600, 1);
  const o = ac.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(de, t);
  o.frequency.exponentialRampToValueAtTime(a, t + dur);
  const cuerpo = ac.createGain();
  cuerpo.gain.setValueAtTime(0.5, t);
  cuerpo.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(cuerpo).connect(g);
  o.start(t);
  o.stop(t + dur);
  o.onended = () => g.disconnect();
}
