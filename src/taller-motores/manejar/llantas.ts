// Taller de motores (F21) · «Manejar»: lo que suenan las llantas, cada cosa con su ecualizador. Ruedan más fuerte con la velocidad; al acercarse a su límite crujen; pasadas de él, chillan; y si el
// carro se va de largo, la goma se arrastra con un rugido ancho. También golpean en cada junta del piso. Puro.
import { Ecualizador, Estado, SUSURRO, paraEstado, type Banda } from '../filtros';
import { BATALLA_M } from './peso';

const suave = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};
/** Desde cuánto resbala una llanta (1 es donde agarra más) empieza a chillar, y con cuánto ya grita entera. Antes solo cruje. */
export const CHILLA_DESDE = 0.92;
const CHILLA_ENTERO = 1.4;
/** A cuántos metros por segundo se tiene que arrastrar la goma para cantar entera. */
const CANTA_MS = 3;

/** Lo que chilla una llanta, de 0 a 1: `resbala`, contra donde agarra más; `arrastraMs`, lo rápido que se arrastra su goma. Un volantazo que la llanta aguanta no suena. */
export const chillido = (resbala: number, arrastraMs: number): number => suave((resbala - CHILLA_DESDE) / (CHILLA_ENTERO - CHILLA_DESDE)) * suave(0.35 + arrastraMs / CANTA_MS);

/** Tono del chillido: la goma se pega y se suelta cientos de veces por segundo; cuanto más rápido se arrastra, más grave y ronco. Supuesto. */
export const tonoChillidoHz = (arrastraMs: number): number => 1040 - 420 * suave(arrastraMs / 14);

/** Rodar suena unos 30 dB más fuerte por cada diez veces más de velocidad, como en el método europeo de ruido de tránsito (CNOSSOS-EU, 1 kHz). 1 es a 70 km/h. */
export const rueda = (velMs: number): number => (Math.min(velMs, 90) / (70 / 3.6)) ** 1.5;

/** Lo que cruje una llanta cargada que todavía agarra, de 0 a 1: avisa antes de soltarse. */
export const crujido = (resbala: number): number => suave((resbala - 0.66) / 0.42);
/** Lo que ruge la goma cuando el carro se va de largo, de 0 a 1. */
export const arrastre = (arrastraMs: number): number => suave((arrastraMs - 2.5) / 9);

/** Contra el motor a fondo. El rodar va bajo a propósito: fuerte suena a viento. */
const NIVEL = { rueda: 0.011, cruje: 0.09, chilla: 0.07, arrastra: 0.11, junta: 0.3, piano: 0.2, pasto: 0.16 };
/** Lo que hay entre un diente y otro del piano, en metros, y la nota de cada golpe. */
const DIENTE_M = 0.45;
const DIENTE_HZ = 125;
/**
 * El ecualizador de cada voz. El chillido pierde los graves que no tiene una goma y el filo de arriba, que cansa, y canta donde resuenan el hule y el aire de la llanta; el crujido y el arrastre son
 * anchos, con cuerpo abajo. Afinado por espectro, no a oído.
 */
const ECUALIZA: Record<'chilla' | 'cruje' | 'arrastra', readonly Banda[]> = {
  chilla: [['alto', 420, 0.7], ['campana', 760, 1.6, 5], ['campana', 1350, 2, -3], ['campana', 2100, 1.2, 5], ['repisa-agudos', 4200, 0.7, -9]],
  cruje: [['alto', 110, 0.7], ['campana', 270, 1.1, 7], ['campana', 620, 1.2, 3], ['bajo', 1500, 0.6]],
  arrastra: [['alto', 160, 0.7], ['campana', 430, 0.9, 5], ['campana', 1150, 1, 4], ['repisa-agudos', 2600, 0.7, -9]],
};

export interface EstadoLlantas {
  velMs: number;
  /** Cuánto resbala cada eje contra donde agarra más, y a cuántos m/s se arrastra su goma. */
  resbalaDelante: number;
  resbalaAtras: number;
  arrastraDelanteMs: number;
  arrastraAtrasMs: number;
  /** De −1 a 1: hacia qué lado cargan, y por dónde chillan. Positivo, el derecho. */
  carga: number;
  /** De 0 a 1: el piso hueco de un puente retumba. */
  hueco: number;
  /** ¿Pulsa el antibloqueo? La llanta chilla a ratitos. */
  abs?: boolean;
  /** Qué pisan las ruedas de un lado y cuál: −1 las de la izquierda, 1 las de la derecha. */
  piso?: 'asfalto' | 'piano' | 'pasto';
  pisoLado?: number;
}

/** Lo que tarda en callarse su ecualizador, en segundos. */
const CALLA_S = 0.2;
/** Un ciclo de la goma: se pega despacio y se suelta de golpe. Escrito una vez, cantar cuesta una lectura y no tres senos por muestra. */
const CICLO = Float64Array.from({ length: 1025 }, (_, i) => {
  const w = (2 * Math.PI * i) / 1024;
  return Math.sin(w) + 0.42 * Math.sin(2 * w + 0.6) + 0.2 * Math.sin(3 * w + 1.3);
});
/** Las cuatro: qué eje y qué lado (1 el izquierdo, −1 el derecho), y cuánto se aparta su nota. Ninguna canta la misma, así que entre ellas baten. */
const RUEDAS = [[0, 1, 1], [0, -1, 1.041], [1, 1, 0.87], [1, -1, 0.906]] as const;
/** Lo que oye de cada llanta el oído de su lado y el del otro. */
const CERCA = 1.7;
const LEJOS = 0.52;
/** Lo que canta la llanta de un lado, según lo que carga: en la curva la de afuera lleva casi todo el peso y la de adentro apenas roza. Parejas, 1 cada una. `carga`: de −1 a 1; positiva, a la derecha. */
export const cantaLado = (lado: 1 | -1, carga: number): number => Math.sqrt(1 - 0.9 * lado * Math.min(1, Math.max(-1, carga)));

/** Una llanta: la goma en diente de sierra redondeado, con el tono temblando. */
class Goma {
  private fase = 0;
  private hz = 900;
  /** Lo que se va del tono: rápido, el áspero de la goma; lento, el vaivén de quien corrige el volante. */
  private vaga = 0;
  private lento = 0;
  private sorteo = 0;
  nivel = 0;
  private meta = 0;
  private hzMeta = 900;
  private readonly kVaga: number;
  constructor(private readonly fs: number, private readonly desafina: number) {
    this.kVaga = 190 / fs;
  }
  fijar(resbala: number, arrastraMs: number, deja: number): void {
    this.meta = chillido(resbala, arrastraMs) * deja;
    this.hzMeta = tonoChillidoHz(arrastraMs) * this.desafina;
  }
  /** `r`: ruido de −1 a 1. Tarda en arrancar: la goma tiene que calentarse y empezar a pegar y soltar, y un toque al volante no le da tiempo. */
  paso(r: number, pulso: number): number {
    const meta = this.meta * pulso;
    this.nivel += ((meta - this.nivel) * (meta > this.nivel ? 11 : 9)) / this.fs;
    if (this.nivel < 1e-4) {
      if (meta === 0) this.nivel = 0;
      return 0;
    }
    this.vaga += (r - this.vaga) * this.kVaga;
    if (Math.abs(r) < 5 / this.fs) this.sorteo = this.vaga > 0 ? 1 : -1;
    this.lento += ((this.sorteo - this.lento) * 5) / this.fs;
    this.hz += ((this.hzMeta - this.hz) * 14) / this.fs;
    const paso = (this.hz * (1 + 1.1 * this.vaga + 0.035 * this.lento)) / this.fs;
    this.fase = (this.fase + paso) % 1;
    const x = this.fase * 1024;
    const i = x | 0;
    const onda = CICLO[i]! + (CICLO[i + 1]! - CICLO[i]!) * (x - i);
    return onda * this.nivel * (0.72 + 4 * this.vaga + 0.2 * this.lento) + r * 0.15 * this.nivel;
  }
}

export class VozLlantas {
  /** Lo que suena ahora en cada lado. */
  izq = 0;
  der = 0;
  private semilla = 4711;
  /** Lo que grita la más apurada, de 0 a 1. */
  grita = 0;
  private readonly gomas: readonly Goma[];
  /** Lo que canta cada lado según lo que carga, ahora y hacia dónde va. */
  private readonly canta = [1, 1];
  private readonly cantaMeta = [1, 1];
  private queda = 0;
  private readonly medio = [new Estado(), new Estado()];
  private readonly grave = new Estado();
  private readonly eq: Record<keyof typeof ECUALIZA | 'chillaDer', Ecualizador>;
  private readonly fMedio: number;
  private readonly fGrave: number;
  private readonly fHueco: number;
  private e: EstadoLlantas = { velMs: 0, resbalaDelante: 0, resbalaAtras: 0, arrastraDelanteMs: 0, arrastraAtrasMs: 0, carga: 0, hueco: 0 };
  private rodar = 0;
  private hueco = 0;
  private lado = 0;
  /** Lo que cruje y lo que se arrastra ahora, y lo áspero de cada uno. */
  private cruje = 0;
  private arrastra = 0;
  private aspero = 0;
  private asperoFase = 0;
  /** El pulso del antibloqueo. */
  private pulso = 0;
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
    this.gomas = RUEDAS.map(([, , desafina]) => new Goma(fs, desafina));
    this.eq = { chilla: new Ecualizador(fs, ECUALIZA.chilla), chillaDer: new Ecualizador(fs, ECUALIZA.chilla), cruje: new Ecualizador(fs, ECUALIZA.cruje), arrastra: new Ecualizador(fs, ECUALIZA.arrastra) };
    this.fMedio = paraEstado(1000, fs);
    this.fGrave = paraEstado(85, fs);
    this.fHueco = paraEstado(190, fs);
    this.fTerron = paraEstado(230, fs);
  }

  fijar(e: EstadoLlantas): void {
    this.e = e;
    // En el pasto la goma no chilla: escarba.
    const deja = e.piso === 'pasto' ? 0.04 : 1;
    this.cantaMeta[0] = cantaLado(1, e.carga);
    this.cantaMeta[1] = cantaLado(-1, e.carga);
    this.gomas.forEach((g, i) => (RUEDAS[i]![0] ? g.fijar(e.resbalaAtras, e.arrastraAtrasMs, deja) : g.fijar(e.resbalaDelante, e.arrastraDelanteMs, deja)));
  }

  /** Las de adelante pisan una junta; las de atrás la pisan al recorrer lo que hay entre ejes: más rápido, más juntos los dos golpes. */
  junta(cuanto = 1): void {
    const v = this.e.velMs;
    if (v < 1) return;
    const f = cuanto * Math.min(1.3, v / 28);
    this.pega(f);
    this.fuerzaAtras = f * 0.9;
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
    this.canta[0]! += (this.cantaMeta[0]! - this.canta[0]!) * k;
    this.canta[1]! += (this.cantaMeta[1]! - this.canta[1]!) * k;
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
    // La goma al límite: cruje antes de soltarse, chilla al soltarse y ruge cuando se va de largo.
    const seco = e.piso === 'pasto' ? 0 : 1;
    const anda = Math.min(1, e.velMs / 8);
    this.cruje += ((seco * anda * Math.max(crujido(e.resbalaDelante), crujido(e.resbalaAtras)) - this.cruje) * 14) / fs;
    this.arrastra += ((seco * Math.max(arrastre(e.arrastraDelanteMs), arrastre(e.arrastraAtrasMs)) - this.arrastra) * 9) / fs;
    this.pulso = e.abs ? (this.pulso + 11 / fs) % 1 : 0;
    const pulso = e.abs ? (this.pulso < 0.55 ? 1 : 0.15) : 1;
    let ci = 0;
    let cd = 0;
    this.grita = 0;
    for (let i = 0; i < 4; i++) {
      const g = this.gomas[i]!;
      const x = g.paso(i & 1 ? r2 : r, pulso) * NIVEL.chilla * (i & 1 ? this.canta[1]! : this.canta[0]!);
      ci += x * (i & 1 ? LEJOS : CERCA);
      cd += x * (i & 1 ? CERCA : LEJOS);
      if (g.nivel > this.grita) this.grita = g.nivel;
    }
    // Calladas, su ecualizador descansa en cuanto termina de sonar.
    if (this.grita > 0) this.queda = CALLA_S * fs;
    if (this.queda > 0) {
      this.queda--;
      ci = this.eq.chilla.paso(ci + SUSURRO * r);
      cd = this.eq.chillaDer.paso(cd + SUSURRO * r2);
    }
    let c = 0;
    if (this.cruje + this.arrastra > 1e-3) {
      this.asperoFase = (this.asperoFase + (34 + 9 * this.aspero) / fs) % 1;
      this.aspero += ((r2 - this.aspero) * 60) / fs;
      const raspa = 0.72 + 0.28 * Math.sin(2 * Math.PI * this.asperoFase) + 1.5 * this.aspero;
      c += NIVEL.cruje * this.cruje * this.eq.cruje.paso(r) * raspa + NIVEL.arrastra * this.arrastra * this.eq.arrastra.paso(r2) * raspa;
    }
    this.izq = n * (a.banda + fondo) + t + sucio * (1 - porAhi) + c * (1 - 0.6 * this.lado) + ci;
    this.der = n * (b.banda + fondo) + t + sucio * (1 + porAhi) + c * (1 + 0.6 * this.lado) + cd;
  }
}
