// Taller de motores (F21) · «Manejar»: lo que suenan las llantas. Ruedan más fuerte con la velocidad, chillan cuando van a resbalar y golpean en cada junta del piso. Puro.
import { Estado, paraEstado } from '../filtros';
import { BATALLA_M } from './peso';

/** Desde qué parte de su agarre chilla una llanta, y con cuánto ya grita entera. */
export const CHILLA_DESDE = 0.85;
const CHILLA_ENTERO = 1.12;
const suave = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};

/** Lo que chilla una llanta, de 0 a 1. Por debajo del 85 % de su agarre no chilla, y casi parada tampoco. */
export const chillido = (uso: number, velMs: number, patinaMs = 0): number => suave((uso - CHILLA_DESDE) / (CHILLA_ENTERO - CHILLA_DESDE)) * suave((Math.max(velMs, patinaMs) - 1) / 7);

/** Tono del chillido: la goma se pega y se suelta cientos de veces por segundo; cuanto más resbala, más grave y ronco. Supuesto. */
export const tonoChillidoHz = (uso: number): number => 980 - 330 * suave((uso - CHILLA_DESDE) / 0.6);

/** Rodar suena unos 30 dB más fuerte por cada diez veces más de velocidad, como en el método europeo de ruido de tránsito (CNOSSOS-EU, 1 kHz). 1 es a 70 km/h. */
export const rueda = (velMs: number): number => (Math.min(velMs, 90) / (70 / 3.6)) ** 1.5;

/** Contra el motor a fondo. El rodar va bajo a propósito: fuerte suena a viento. */
const NIVEL = { rueda: 0.011, chilla: 0.085, junta: 0.3, piano: 0.2, pasto: 0.16 };
/** Lo que hay entre un diente y otro del piano, en metros, y la nota de cada golpe. */
const DIENTE_M = 0.45;
const DIENTE_HZ = 125;

export interface EstadoLlantas {
  velMs: number;
  usoDelante: number;
  usoAtras: number;
  patinaMs: number;
  /** De −1 a 1: hacia qué lado cargan, y por dónde chillan. Positivo, el derecho. */
  carga: number;
  /** De 0 a 1: el piso hueco de un puente retumba. */
  hueco: number;
  /** Qué pisan las ruedas de un lado y cuál: −1 las de la izquierda, 1 las de la derecha. */
  piso?: 'asfalto' | 'piano' | 'pasto';
  pisoLado?: number;
}

/** Un par de llantas que chillan: la goma en diente de sierra redondeado, con el tono temblando. */
class Goma {
  private fase = 0;
  private hz = 900;
  /** Lo que se va del tono: rápido, el áspero de la goma; lento, el vaivén de quien corrige el volante. */
  private vaga = 0;
  private lento = 0;
  private sorteo = 0;
  private nivel = 0;
  private meta = 0;
  private hzMeta = 900;
  private readonly kVaga: number;
  constructor(private readonly fs: number, private readonly desafina: number) {
    this.kVaga = 190 / fs;
  }
  fijar(uso: number, velMs: number, patinaMs: number): void {
    this.meta = chillido(uso, velMs, patinaMs);
    this.hzMeta = tonoChillidoHz(uso) * this.desafina;
  }
  /** `r`: ruido de −1 a 1. */
  paso(r: number): number {
    this.nivel += (this.meta - this.nivel) * (this.meta > this.nivel ? 30 : 11) / this.fs;
    if (this.nivel < 1e-4) return 0;
    this.vaga += (r - this.vaga) * this.kVaga;
    if (Math.abs(r) < 5 / this.fs) this.sorteo = this.vaga > 0 ? 1 : -1;
    this.lento += ((this.sorteo - this.lento) * 5) / this.fs;
    this.hz += (this.hzMeta - this.hz) * 14 / this.fs;
    this.fase += (this.hz * (1 + 1.1 * this.vaga + 0.035 * this.lento)) / this.fs;
    this.fase -= Math.floor(this.fase);
    const w = 2 * Math.PI * this.fase;
    const onda = Math.sin(w) + 0.42 * Math.sin(2 * w + 0.6) + 0.2 * Math.sin(3 * w + 1.3) + 0.09 * Math.sin(4 * w);
    return onda * this.nivel * (0.8 + 4 * this.vaga + 0.2 * this.lento) + r * 0.16 * this.nivel;
  }
}

export class VozLlantas {
  /** Lo que suena ahora en cada lado. */
  izq = 0;
  der = 0;
  private semilla = 4711;
  private readonly delante: Goma;
  private readonly atras: Goma;
  private readonly medio = [new Estado(), new Estado()];
  private readonly grave = new Estado();
  private readonly fMedio: number;
  private readonly fGrave: number;
  private readonly fHueco: number;
  private e: EstadoLlantas = { velMs: 0, usoDelante: 0, usoAtras: 0, patinaMs: 0, carga: 0, hueco: 0 };
  private rodar = 0;
  private hueco = 0;
  private lado = 0;
  /** El golpe de una junta: cuánto queda y por dónde va su onda. */
  private golpe = 0;
  private fase = 0;
  private esperaAtras = -1;
  private fuerzaAtras = 0;
  private piano = 0;
  private pasto = 0;
  /** El piano: cuánto falta para el diente que sigue, y su golpe. */
  private diente = 0;
  private toca = 0;
  private readonly terron = new Estado();
  private readonly fTerron: number;

  constructor(private readonly fs: number) {
    this.delante = new Goma(fs, 1);
    this.atras = new Goma(fs, 0.87);
    this.fMedio = paraEstado(1000, fs);
    this.fGrave = paraEstado(85, fs);
    this.fHueco = paraEstado(190, fs);
    this.fTerron = paraEstado(230, fs);
  }

  fijar(e: EstadoLlantas): void {
    this.e = e;
    this.delante.fijar(e.usoDelante, e.velMs, 0);
    this.atras.fijar(e.usoAtras, e.velMs, e.patinaMs);
  }

  /** Las de adelante pisan una junta; las de atrás la pisan al recorrer lo que hay entre ejes: más rápido, más juntos los dos golpes. */
  junta(): void {
    const v = this.e.velMs;
    if (v < 1) return;
    this.pega(Math.min(1.3, v / 28));
    this.fuerzaAtras = Math.min(1.3, v / 28) * 0.9;
    this.esperaAtras = Math.round((BATALLA_M / v) * this.fs);
  }
  /** La suspensión recibe un bache, de 0 a 1. */
  bache(f: number): void {
    if (f > 0.05 && 0.55 * f > this.golpe) this.pega(0.55 * f);
  }
  private pega(f: number): void {
    this.golpe = f;
    this.fase = 0;
  }

  paso(): void {
    const { fs, e } = this;
    this.semilla = (Math.imul(this.semilla, 1664525) + 1013904223) | 0;
    const r = this.semilla / 2147483648;
    this.semilla = (Math.imul(this.semilla, 1664525) + 1013904223) | 0;
    const r2 = this.semilla / 2147483648;
    const k = 12 / fs;
    this.rodar += (rueda(e.velMs) - this.rodar) * k;
    this.hueco += (e.hueco - this.hueco) * k;
    this.lado += (e.carga - this.lado) * k;
    if (this.esperaAtras >= 0 && --this.esperaAtras < 0) this.pega(this.fuerzaAtras);
    // Rodar: la goma suena sobre todo cerca de 1 kHz, con un fondo grave que un piso hueco levanta.
    const [a, b] = this.medio as [Estado, Estado];
    a.paso(r, this.fMedio, 1.1);
    b.paso(r2, this.fMedio, 1.1);
    this.grave.paso(r + r2, this.fGrave + (this.fHueco - this.fGrave) * this.hueco, 1.2 - 0.75 * this.hueco);
    const fondo = this.grave.banda * (1.5 + 2.4 * this.hueco);
    const n = NIVEL.rueda * this.rodar;
    // El golpe: un puñetazo grave con un chasquido corto encima.
    let t = 0;
    if (this.golpe > 1e-4) {
      this.fase += (2 * Math.PI * (58 + 40 * this.golpe)) / fs;
      t = NIVEL.junta * this.golpe * (Math.sin(this.fase) + 0.35 * a.banda);
      this.golpe *= 1 - 26 / fs;
    }
    // El piano: un diente tras otro, tan seguidos que cantan. El pasto: terrones que revientan bajo la rueda.
    this.piano += ((e.piso === 'piano' ? 1 : 0) - this.piano) * 60 / fs;
    this.pasto += ((e.piso === 'pasto' ? 1 : 0) - this.pasto) * 25 / fs;
    let sucio = 0;
    if (this.piano > 1e-3 && e.velMs > 1) {
      this.diente += e.velMs / DIENTE_M / fs;
      if (this.diente >= 1) {
        this.diente -= 1;
        this.toca = 0;
      }
      const t2 = this.toca++ / fs;
      sucio += NIVEL.piano * this.piano * Math.min(1, e.velMs / 25) * Math.exp(-t2 * 90) * (Math.sin(2 * Math.PI * DIENTE_HZ * t2) + 0.3 * a.banda);
    }
    if (this.pasto > 1e-3) {
      this.terron.paso(r * r2 * r2 * 3, this.fTerron, 0.9);
      sucio += NIVEL.pasto * this.pasto * Math.min(1.2, e.velMs / 22) * (this.terron.banda + 0.6 * this.grave.banda);
    }
    const porAhi = 0.6 * (e.pisoLado ?? 0);
    const c = NIVEL.chilla * (this.delante.paso(r) + this.atras.paso(r2));
    this.izq = n * (a.banda + fondo) + t + sucio * (1 - porAhi) + c * (1 - 0.6 * this.lado);
    this.der = n * (b.banda + fondo) + t + sucio * (1 + porAhi) + c * (1 + 0.6 * this.lado);
  }
}
