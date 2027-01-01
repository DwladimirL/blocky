// Taller de motores (F21) · «Manejar»: cómo se acomodan los sonidos entre sí. El motor le hace sitio a la llanta que avisa (ecualizador dinámico con cadena lateral, dynamic EQ con sidechain) y lo que
// se oye adentro rebota en los vidrios, el techo y los asientos (respuesta al impulso de la cabina, por el método de las imágenes). Afinado por espectro, no a oído. Puro.
import { Biquad, SUSURRO } from '../filtros';
import type { GolpeSonido } from '../sintesis';

/** Lo que sube o baja el motor según sus vueltas, contra su tope, en dB. Sin esto, a fondo sonaba igual de fuerte a media vuelta que arriba: el grito no llegaba. */
const SUBE_DB = [[0.3, 0], [0.5, -2.2], [0.62, -1.4], [0.75, 0.6], [0.9, 2.8], [1, 3.8]] as const;
/** Sin gas solo retiene: sube la mitad. */
const SIN_GAS = 0.45;
/** Cuántas veces más fuerte va el motor. `vueltas`: contra las de su tope; `gas`, de 0 a 1. */
export function subeConVueltas(vueltas: number, gas: number): number {
  let i = 1;
  while (i < SUBE_DB.length - 1 && vueltas > SUBE_DB[i]![0]) i++;
  const [[a, x], [b, y]] = [SUBE_DB[i - 1]!, SUBE_DB[i]!];
  const db = x + (y - x) * Math.min(1, Math.max(0, (vueltas - a) / (b - a)));
  return 10 ** ((db * (SIN_GAS + (1 - SIN_GAS) * gas)) / 20);
}

/** Lo más que cede el motor en esas notas, en dB, y en qué notas: donde cantan las llantas de adelante y las de atrás. */
export const CEDE_DB = 7;
const CEDE_HZ = [[760, 1.15], [1480, 1.25]] as const;
/** Con este chillido, de 0 a 1, ya cede entero: un aviso a medias también tiene que oírse. */
const CEDE_CON = 0.3;
/** Tarda poco en hacerse a un lado y más en volver: si no, el motor respiraría con cada pulso del antibloqueo. */
const CEDE_S = { entra: 0.03, sale: 0.4 };

/** El motor, en los dos oídos. Sin chillido sale tal cual entró. */
export class CedeSitio {
  izq = 0;
  der = 0;
  /** Cuánto cede ahora, de 0 a 1. */
  cede = 0;
  private readonly f: readonly (readonly [Biquad, Biquad])[];
  private readonly entra: number;
  private readonly sale: number;
  private readonly quita: number;
  constructor(fs: number) {
    this.f = CEDE_HZ.map(([hz, q]) => {
      const par = [new Biquad(fs), new Biquad(fs)] as const;
      for (const b of par) b.fijar('banda', hz, q);
      return par;
    });
    this.entra = 1 - Math.exp(-1 / (fs * CEDE_S.entra));
    this.sale = 1 - Math.exp(-1 / (fs * CEDE_S.sale));
    this.quita = 1 - 10 ** (-CEDE_DB / 20);
  }
  /** `x`, `y`: el motor en cada oído. `chilla`: lo que grita la llanta más apurada en este instante, de 0 a 1. */
  paso(x: number, y: number, chilla: number): void {
    const meta = Math.min(1, chilla / CEDE_CON);
    this.cede += (meta - this.cede) * (meta > this.cede ? this.entra : this.sale);
    this.izq = x;
    this.der = y;
    if (this.cede < 1e-3) {
      if (meta === 0) this.cede = 0;
      return;
    }
    const k = this.cede * this.quita;
    // Se resta una parte de esas notas: con la resta en cero no queda ni rastro del filtro.
    for (const [a, b] of this.f) {
      this.izq -= k * a.paso(this.izq + SUSURRO);
      this.der -= k * b.paso(this.der + SUSURRO);
    }
  }
}

/** La cabina por dentro, en metros, y dónde va la cabeza de quien maneja, medida desde el parabrisas, la puerta izquierda y el piso. Medidas corrientes de un cupé. */
const CABINA = { largoM: 1.9, anchoM: 1.42, altoM: 1.12 };
const CABEZA = { zM: 0.95, xM: 0.4, yM: 0.88, orejaM: 0.085 };
/** Por dónde entra el ruido: por delante y abajo, a cada lado. */
const ENTRA = { zM: 0.12, yM: 0.35, separaM: 0.38 };
/** Lo que devuelve cada pared: el vidrio casi todo; el techo forrado, la alfombra y los asientos, poco. */
const DEVUELVE = { parabrisas: 0.72, atras: 0.42, puerta: 0.68, techo: 0.46, piso: 0.3 };
/** Lo que tarda en callarse entera (−60 dB), y las vueltas de la cola, en ms, sin divisores comunes. */
export const CABINA_S = 0.07;
/** Los asientos también la apagan en cada vuelta: sin ellos tardaría esto. */
const COLA_S = 0.125;
const COLA_MS = [5.3, 7.1, 8.9, 11.3];
/** Los rebotes que cuentan por cada oído. */
const CUANTOS = 7;
const C_MS = 343;

/** Un rebote de la cabina: cuánto después del sonido directo llega, en segundos, y cuánto trae de él. */
interface Rebote {
  s: number;
  g: number;
}
/** Los rebotes más fuertes que le llegan a una oreja: cada pared hace de espejo (image source method), hasta dos espejos por lado. */
export function rebotesCabina(oreja: -1 | 1): Rebote[] {
  const { largoM: L, anchoM: W, altoM: H } = CABINA;
  const o = [CABEZA.xM - oreja * CABEZA.orejaM, CABEZA.yM, CABEZA.zM] as const;
  const f = [W / 2 - oreja * ENTRA.separaM, ENTRA.yM, ENTRA.zM] as const;
  const d0 = Math.hypot(f[0] - o[0], f[1] - o[1], f[2] - o[2]);
  /** Los espejos de un eje: dónde queda la imagen y cuánto perdió en sus paredes. */
  const eje = (x: number, largo: number, a: number, b: number) => [[x, 1], [-x, a], [2 * largo - x, b], [x + 2 * largo, a * b], [x - 2 * largo, a * b]] as const;
  const salen: Rebote[] = [];
  for (const [x, gx] of eje(f[0], W, DEVUELVE.puerta, DEVUELVE.puerta))
    for (const [y, gy] of eje(f[1], H, DEVUELVE.piso, DEVUELVE.techo))
      for (const [z, gz] of eje(f[2], L, DEVUELVE.parabrisas, DEVUELVE.atras)) {
        const d = Math.hypot(x - o[0], y - o[1], z - o[2]);
        if (gx * gy * gz < 1) salen.push({ s: (d - d0) / C_MS, g: (gx * gy * gz * d0) / d });
      }
  return salen.sort((a, b) => b.g - a.g).slice(0, CUANTOS);
}

/** Lo que la cabina le suma a lo que se oye adentro, contra lo que llega derecho, en potencia; y qué parte de eso es la cola. Más, y el motor cambiaría de voz. */
const SUMA = 0.3;
const COLA = 0.3;
/** Debajo de aquí la cabina no rebota: se infla entera, y eso ya lo hacen los vidrios. */
const DESDE_HZ = 340;

/** Dura menos de una décima de segundo: no es un eco, es el tamaño del lugar. */
export class RespuestaCabina {
  izq = 0;
  der = 0;
  private readonly n: number;
  private readonly a: Float64Array;
  private readonly b: Float64Array;
  private i = 0;
  private readonly cuando: readonly Int32Array[];
  private readonly cuanto: readonly Float64Array[];
  private readonly cola: readonly Float64Array[];
  /** Por dónde va cada vuelta de la cola, cuánto pierde en ella y lo que le quitan los asientos. */
  private readonly va = [0, 0, 0, 0];
  private readonly vuelve: readonly number[];
  private readonly lp = [0, 0, 0, 0];
  private readonly kCola: number;
  private readonly kOido: number;
  private readonly kBajo: number;
  /** Los graves que se quedan afuera, dos veces por oído. */
  private readonly bajo = [0, 0, 0, 0];
  private l1 = 0;
  private l2 = 0;
  private vivo = 0;
  constructor(fs: number) {
    const lados = [rebotesCabina(1), rebotesCabina(-1)];
    this.cuando = lados.map((l) => Int32Array.from(l, (r) => Math.max(1, Math.round(r.s * fs))));
    this.cuanto = lados.map((l) => {
      const e = Math.sqrt((SUMA * (1 - COLA)) / l.reduce((s, r) => s + r.g * r.g, 0));
      return Float64Array.from(l, (r) => r.g * e);
    });
    this.n = 2 ** Math.ceil(Math.log2(Math.max(...this.cuando[0]!, ...this.cuando[1]!) + 2));
    this.a = new Float64Array(this.n);
    this.b = new Float64Array(this.n);
    this.cola = COLA_MS.map((ms) => new Float64Array(Math.round((ms / 1000) * fs)));
    this.vuelve = this.cola.map((c) => 10 ** ((-3 * c.length) / fs / COLA_S));
    const k = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / fs);
    // Los asientos y la alfombra se comen los agudos en cada vuelta.
    [this.kCola, this.kOido, this.kBajo] = [k(2200), k(5200), k(DESDE_HZ)];
  }
  /** Con cuánta cabina se pide, por cuánto hay que bajar el conjunto para que no suene más fuerte que sin ella. */
  parejo(cuanto: number): number {
    return 1 / Math.sqrt(1 + cuanto * cuanto * SUMA * 0.6);
  }
  paso(x: number, y: number): void {
    const { a, b, bajo, lp, cola, va, vuelve, kBajo, kCola } = this;
    if (Math.abs(x) + Math.abs(y) > 1e-6) this.vivo = 12000;
    else if (this.vivo <= 0) {
      this.izq = this.der = 0;
      return;
    }
    this.vivo--;
    const m = this.n - 1;
    const i = (this.i = (this.i + 1) & m);
    bajo[0]! += (x - bajo[0]!) * kBajo;
    bajo[1]! += (x - bajo[0]! - bajo[1]!) * kBajo;
    bajo[2]! += (y - bajo[2]!) * kBajo;
    bajo[3]! += (y - bajo[2]! - bajo[3]!) * kBajo;
    a[i] = x - bajo[0]! - bajo[1]!;
    b[i] = y - bajo[2]! - bajo[3]!;
    let l = SUSURRO;
    let r = SUSURRO;
    const ti = this.cuando[0]!;
    const td = this.cuando[1]!;
    const gi = this.cuanto[0]!;
    const gd = this.cuanto[1]!;
    for (let j = 0; j < CUANTOS; j++) {
      l += a[(i - ti[j]!) & m]! * gi[j]!;
      r += b[(i - td[j]!) & m]! * gd[j]!;
    }
    this.l1 += (l - this.l1) * this.kOido;
    this.l2 += (r - this.l2) * this.kOido;
    // La cola: cuatro vueltas que se cruzan (feedback delay network).
    let suma = 0;
    for (let j = 0; j < 4; j++) {
      lp[j]! += (cola[j]![va[j]!]! * vuelve[j]! - lp[j]!) * kCola;
      suma += lp[j]!;
    }
    suma *= 0.5;
    for (let j = 0; j < 4; j++) {
      const c = cola[j]!;
      const q = va[j]!;
      c[q] = lp[j]! - suma + (j & 1 ? this.l2 : this.l1);
      va[j] = q + 1 === c.length ? 0 : q + 1;
    }
    this.izq = this.l1 + COLA * (lp[0]! - lp[2]!);
    this.der = this.l2 + COLA * (lp[1]! - lp[3]!);
  }
}

/** Lo más que espera el golpe del embrague al empujón, en segundos; más despacio que esto el carro casi no empuja y suena al momento. */
const AGARRA_S = 0.09;
const ANDANDO_MS = 3;
/** El embrague suena cuando el empujón llega a las ruedas, y no cuando la caja termina: así el golpe del cambio se oye y se siente a la vez. */
export class AgarreATiempo {
  private golpe: GolpeSonido | null = null;
  private falta = 0;
  /** `golpes`: los que tocan ahora. `patada`: la del carro en este cuadro. */
  pasa(golpes: GolpeSonido[], patada: number, velMs: number, dt: number): GolpeSonido[] {
    const sale: GolpeSonido[] = [];
    for (const g of golpes) {
      if (g.tipo !== 'acople' || velMs < ANDANDO_MS) sale.push(g);
      else [this.golpe, this.falta] = [g, AGARRA_S + dt];
    }
    if (this.golpe && (patada > 0 || (this.falta -= dt) <= 0)) {
      sale.push(this.golpe);
      this.golpe = null;
    }
    return sale;
  }
}
