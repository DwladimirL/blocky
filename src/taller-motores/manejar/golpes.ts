// Taller de motores (F21) · «Manejar»: lo que suena cuando el carro le pega a la baranda: la lámina que raspa contra ella, el impacto y, en la secuencia «Moriste», un hueso, el sonido que se aleja y el
// golpe del título. Todo se sintetiza aquí (modal synthesis): piezas que timbran cada una en sus notas al golpearlas o rasparlas. Nada es una grabación ni copia la de otro juego. Puro.
import { Ecualizador, Estado, SUSURRO, paraEstado, type Banda } from '../filtros';
import { Ruido } from './adentro';
import { SalaEco } from './sala';

const suave = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};

/** Contra el motor a fondo. */
const NIVEL = { raspa: 0.032, ronca: 0.075, poste: 0.12, truena: 1, lamina: 0.15, vidrio: 0.09, hueso: 0.045, pega: 0.075, zumba: 0.66 };

/** Una nota de una pieza: a cuánto, lo que tarda en callarse (−60 dB), en segundos, y qué tan fuerte. */
type Nota = readonly [hz: number, duraS: number, fuerza: number];
/** Las notas de cada pieza, sin relación entre sí, como las de una lámina o un vidrio. Supuestas: afinadas por espectro, no a oído. */
const PIEZA = {
  baranda: [[430, 0.09, 0.9], [985, 0.11, 1], [1730, 0.09, 0.8], [2910, 0.07, 0.6], [4380, 0.05, 0.35]],
  carroceria: [[163, 0.34, 1], [291, 0.28, 0.9], [452, 0.22, 0.7], [797, 0.16, 0.55], [1290, 0.11, 0.4], [2170, 0.08, 0.25]],
  vidrio: [[3370, 0.05, 1], [5230, 0.04, 0.8], [6890, 0.03, 0.5]],
  hueso: [[620, 0.022, 1], [1480, 0.016, 0.8], [2650, 0.011, 0.6], [4100, 0.008, 0.35]],
  titulo: [[1174, 0.95, 0.8], [1833, 0.72, 1], [2761, 0.5, 0.75], [3922, 0.34, 0.5], [5387, 0.2, 0.3]],
} as const satisfies Record<string, readonly Nota[]>;

/** Un juego de resonadores: cada uno timbra en su nota con lo que le entre. */
class Timbre {
  private readonly n: number;
  private readonly a: Float64Array;
  private readonly b: Float64Array;
  private readonly g: Float64Array;
  private readonly y1: Float64Array;
  private readonly y2: Float64Array;
  constructor(fs: number, notas: readonly Nota[], afina = 1) {
    this.n = notas.length;
    const w = notas.map(([hz]) => (2 * Math.PI * Math.min(hz * afina, 0.45 * fs)) / fs);
    const r = notas.map(([, s]) => 10 ** (-3 / (s * fs)));
    this.a = Float64Array.from(w, (x, i) => 2 * r[i]! * Math.cos(x));
    this.b = Float64Array.from(r, (x) => x * x);
    this.g = Float64Array.from(notas, ([, , f], i) => f * Math.sin(w[i]!));
    this.y1 = new Float64Array(this.n);
    this.y2 = new Float64Array(this.n);
  }
  paso(x: number): number {
    const { n, a, b, g, y1, y2 } = this;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const y = g[i]! * x + a[i]! * y1[i]! - b[i]! * y2[i]!;
      y2[i] = y1[i]!;
      y1[i] = y;
      s += y;
    }
    return s;
  }
}

/** La lámina: se pega y se suelta a tirones; `cadaM`, lo que avanza entre uno y otro. Y un poste cada tantos metros, como los de la pista. */
const TIRON = { cadaM: 0.21, minHz: 24, maxHz: 210 };
const POSTE_M = 4;
/** Lo que oye de la baranda el oído de su lado y el del otro. */
const CERCA = 1.35;
const LEJOS = 0.6;
/** Cuándo cruje el hueso, contado desde el golpe, y cada uno de sus chasquidos, en segundos, con su fuerza: corto y leve. */
const HUESO = [[0, 0.75], [0.034, 0.5], [0.058, 1], [0.097, 0.4]] as const;
const RONCA: readonly Banda[] = [['alto', 60, 0.7], ['campana', 120, 1.1, 6], ['campana', 260, 1.2, 3], ['bajo', 520, 0.7]];

const PITO = { nivel: 0.13, cuenta: { hz: 740, s: 0.13 }, ya: { hz: 1480, s: 0.42 } } as const;

export class VozGolpes {
  /** Lo que raspa y pega, en cada oído; y lo que solo está en la cabeza de quien maneja: el hueso y el título. */
  izq = 0;
  der = 0;
  dentroIzq = 0;
  dentroDer = 0;
  /** Cuánto tapa ahora el impacto a todo lo demás, de 0 a 1. */
  tapa = 0;
  private readonly r = new Ruido(31337);
  private readonly baranda: Timbre;
  private readonly carroceria: Timbre;
  private readonly vidrio: Timbre;
  private readonly hueso: Timbre;
  private readonly titulo: readonly [Timbre, Timbre];
  private readonly ronca: Ecualizador;
  /** La baranda: cuánto raspa ahora, a cuánto, de qué lado, y por dónde va el tirón y el poste. */
  private roza = 0;
  private rozaMeta = 0;
  private velMs = 0;
  private muro = 0;
  private lado = 0;
  private tiron = 0;
  private jala = 0;
  private poste = 0;
  private toca = 0;
  private tocaFase = 0;
  private queda = 0;
  /** El impacto: qué tan fuerte, hace cuántas muestras y por dónde va su onda. */
  private golpe = 0;
  private t = 0;
  private fase = 0;
  private ladoGolpe = 0;
  private tHueso = -1;
  /** El título: hace cuántas muestras, por dónde van sus dos zumbidos y el filtro que se les cierra. */
  private tTitulo = -1;
  private z1 = 0;
  private z2 = 0;
  private z3 = 0;
  private readonly cierra = [new Estado(), new Estado()] as const;

  constructor(private readonly fs: number) {
    this.baranda = new Timbre(fs, PIEZA.baranda);
    this.carroceria = new Timbre(fs, PIEZA.carroceria);
    this.vidrio = new Timbre(fs, PIEZA.vidrio);
    this.hueso = new Timbre(fs, PIEZA.hueso);
    this.titulo = [new Timbre(fs, PIEZA.titulo), new Timbre(fs, PIEZA.titulo, 1.004)];
    this.ronca = new Ecualizador(fs, RONCA);
  }

  /** `raspa`: el lado que va contra la baranda (1 izquierdo, −1 derecho, 0 ninguno); `muro`: es de concreto y no de lámina, de 0 a 1. */
  raspa(raspa: number, velMs: number, muro = 0): void {
    this.rozaMeta = raspa ? Math.min(1.25, (Math.abs(velMs) / 28) ** 0.8) : 0;
    this.velMs = Math.abs(velMs);
    this.muro = muro;
    if (raspa) this.lado = Math.sign(raspa);
  }

  /** Un golpe contra la baranda, de 0 a 1, de ese lado. */
  pega(fuerza: number, lado: number): void {
    if (fuerza < 0.02 || fuerza < 0.6 * this.golpe * Math.exp(-this.t / (0.12 * this.fs))) return;
    this.golpe = Math.min(1, fuerza);
    this.t = this.fase = 0;
    this.ladoGolpe = lado;
  }
  cruje(): void {
    this.tHueso = 0;
  }
  /** El golpe del título: un metal agudo y, debajo, un zumbido grave desafinado que se va apagando. Propio. */
  anuncia(): void {
    this.tTitulo = 0;
  }
  /** La cuenta de la salida: tres pitos iguales, y al soltar, uno más agudo y más largo. */
  pita(ya: boolean): void {
    this.tPito = 0;
    this.pito = ya ? PITO.ya : PITO.cuenta;
  }
  private tPito = -1;
  private pito: { hz: number; s: number } = PITO.cuenta;
  private pitar(): void {
    const t = this.tPito++ / this.fs;
    const { hz, s } = this.pito;
    if (t > s) return void (this.tPito = -1);
    const w = 2 * Math.PI * hz * t;
    const y = PITO.nivel * Math.min(1, t * 250, (s - t) * 40) * (Math.sin(w) + 0.25 * Math.sin(3 * w));
    this.dentroIzq += y;
    this.dentroDer += y;
  }

  paso(): void {
    const { fs } = this;
    this.izq = this.der = this.dentroIzq = this.dentroDer = 0;
    const pide = this.rozaMeta;
    this.roza += ((pide - this.roza) * (pide > this.roza ? 70 : 16)) / fs;
    if (this.roza < 1e-3 && !pide) this.roza = 0;
    if (this.roza || this.golpe) this.queda = 0.5 * fs;
    if (this.queda > 0) {
      this.queda--;
      this.lamina();
    }
    if (this.tHueso >= 0) this.crujir();
    if (this.tTitulo >= 0) this.zumbar();
    if (this.tPito >= 0) this.pitar();
  }

  private lamina(): void {
    const { fs, roza } = this;
    const r = this.r.da();
    const r2 = this.r.da();
    let s = 0;
    if (roza) {
      const hz = Math.min(TIRON.maxHz, TIRON.minHz + this.velMs / TIRON.cadaM);
      this.tiron += (hz * (1 + 0.35 * this.jala)) / fs;
      if (this.tiron >= 1) {
        this.tiron -= 1;
        this.jala = this.r.da();
      }
      // Entre tirón y tirón la lámina se tensa; al soltarse, timbra.
      const suelta = (0.35 + 0.65 * (1 - this.tiron) ** 2) * (0.75 + 0.5 * Math.abs(this.jala));
      this.poste += this.velMs / POSTE_M / fs;
      if (this.poste >= 1) {
        this.poste -= 1;
        if (!this.muro) [this.toca, this.tocaFase] = [1, 0];
      }
      const metal = 1 - 0.75 * this.muro;
      const entra = 0.36 * r * suelta * roza + (this.toca === 1 ? 0.9 * roza : 0);
      s += NIVEL.raspa * (metal * this.baranda.paso(entra) + 0.5 * r2 * suelta * roza * (1 + 4 * this.muro));
      s += NIVEL.ronca * roza * this.ronca.paso(r2) * suelta;
      if (this.toca > 1e-3) {
        this.tocaFase += (2 * Math.PI * 92) / fs;
        s += NIVEL.poste * this.toca * Math.min(1, roza) * Math.sin(this.tocaFase);
        this.toca *= 1 - 38 / fs;
      }
    } else s += NIVEL.raspa * this.baranda.paso(SUSURRO * r);
    const l = this.lado;
    this.izq = s * (l > 0 ? CERCA : LEJOS);
    this.der = s * (l > 0 ? LEJOS : CERCA);
    this.tapa = 0;
    if (!this.golpe) return;
    // Un roce apenas se oye; el doble de golpe suena mucho más que el doble.
    const f = this.golpe ** 1.6;
    const t = this.t++ / fs;
    // El puñetazo cae de nota; la lámina se arruga a tirones cada vez más separados; los vidrios y plásticos siguen saltando.
    this.fase += (2 * Math.PI * (36 + 70 * f * Math.exp(-t * 24))) / fs;
    const grano = Math.abs(r) < (260 * Math.exp(-t * 7)) / fs ? 5 * r2 : 0;
    const arruga = (Math.exp(-t / 0.055) * r + 1.6 * grano * Math.exp(-t / 0.16)) * f;
    const salta = f > 0.3 && Math.abs(r2) < (90 * Math.exp(-t * 4)) / fs ? f * f * 3 * this.r.da() * Math.exp(-t / 0.3) : 0;
    const x = NIVEL.truena * f * Math.sin(this.fase) * Math.exp(-t / (0.07 + 0.09 * f)) + NIVEL.lamina * this.carroceria.paso(arruga) + NIVEL.vidrio * this.vidrio.paso(salta + 0.3 * arruga * f);
    // Tan fuerte que el oído se satura.
    const y = Math.tanh(1.5 * x) / 1.15;
    const q = 0.22 * this.ladoGolpe;
    this.izq += y * (1 + q);
    this.der += y * (1 - q);
    this.tapa = f * Math.exp(-t / 0.22);
    if (t > 1.2) this.golpe = this.tapa = 0;
  }

  private crujir(): void {
    const t = this.tHueso++ / this.fs;
    let x = 0;
    for (const [cuando, f] of HUESO) {
      const u = t - cuando;
      if (u >= 0 && u < 0.004) x += f * this.r.da() * (1 - u / 0.004);
    }
    const y = NIVEL.hueso * this.hueso.paso(x);
    this.dentroIzq += y;
    this.dentroDer += 0.9 * y;
    if (t > 0.3) this.tHueso = -1;
  }

  private zumbar(): void {
    const { fs } = this;
    const t = this.tTitulo++ / fs;
    const r = this.r.da();
    const pica = t < 0.003 ? 1.4 * (1 - t / 0.003) * (0.6 + 0.4 * r) : 0;
    const agudo = [this.titulo[0].paso(pica), this.titulo[1].paso(pica)] as const;
    // El zumbido entra detrás, baja apenas de nota y se cierra: dos sierras casi iguales que baten, y una tercera más abajo.
    const entra = suave(t / 0.09) * Math.exp(-t / 0.62);
    const baja = 1 - 0.05 * suave(t / 1.6);
    this.z1 = (this.z1 + (61.5 * baja) / fs) % 1;
    this.z2 = (this.z2 + (63.1 * baja) / fs) % 1;
    this.z3 = (this.z3 + (30.9 * baja) / fs) % 1;
    const zumba = 0.72 + 0.28 * Math.sin(2 * Math.PI * (23 * t + 2.5 * t * t));
    const corte = paraEstado(360 + 2400 * Math.exp(-t / 0.42), fs);
    const grave = 0.7 * Math.sin(2 * Math.PI * this.z3);
    const lado = [1.1 * this.z1 + 0.8 * this.z2 - 0.95 + grave, 0.8 * this.z1 + 1.1 * this.z2 - 0.95 + grave] as const;
    const fin = suave((2.6 - t) / 0.5);
    const sale = lado.map((x, i) => {
      this.cierra[i]!.paso(Math.tanh(1.7 * x) * entra * zumba + SUSURRO * r, corte, 0.7);
      return fin * (NIVEL.pega * agudo[i]! + NIVEL.zumba * this.cierra[i]!.bajo);
    });
    this.dentroIzq += sale[0]!;
    this.dentroDer += sale[1]!;
    if (t > 2.6) this.tTitulo = -1;
  }
}

/** Lo lejos que se oye todo al desmayarse: los agudos se van primero (low-pass sweep), luego la fuerza, y queda el eco de un lugar grande. En 0 no toca el sonido. */
export class SeAleja {
  izq = 0;
  der = 0;
  private va = 0;
  private readonly f = [0, 0, 0, 0];
  private readonly sala: SalaEco;
  private k = 1;
  private cuenta = 0;
  constructor(private readonly fs: number) {
    this.sala = new SalaEco(fs);
    this.sala.fijar(2.8, 1400);
  }
  /** `lejos`: de 0, aquí, a 1, del todo ido. */
  paso(x: number, y: number, lejos: number): void {
    this.va += ((lejos - this.va) * 14) / this.fs;
    this.izq = x;
    this.der = y;
    if (this.va < 1e-3) {
      if (!lejos) this.va = 0;
      return;
    }
    const l = Math.min(1, this.va);
    if (this.cuenta++ % 32 === 0) this.k = 1 - Math.exp((-2 * Math.PI * 16000 * (190 / 16000) ** l ** 0.6) / this.fs);
    const { f, k, sala } = this;
    f[0]! += (x - f[0]!) * k;
    f[1]! += (f[0]! - f[1]!) * k;
    f[2]! += (y - f[2]!) * k;
    f[3]! += (f[2]! - f[3]!) * k;
    const seco = (1 - l) ** 1.5;
    sala.paso(f[1]! * 1.3 * l * seco, f[3]! * 1.3 * l * seco);
    const eco = Math.min(1, 2.2 * (1 - l));
    this.izq = f[1]! * seco + sala.izq * eco;
    this.der = f[3]! * seco + sala.der * eco;
  }
}
