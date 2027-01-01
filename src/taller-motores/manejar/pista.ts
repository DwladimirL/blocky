// Taller de motores (F21) · «Manejar»: la pista. Una vuelta de unos 4 km por el bosque, con bajadas, subidas, crestas donde el carro se aligera, un valle donde pesa más, una horquilla de
// losas con mucho peralte y el asfalto con sus baches. Se dibuja con esquinas: entre dos va una recta, y cada una se redondea con su radio. Inventada: no copia ninguna de verdad. Puro.
import { Camino, type ClaveLugar, type TramoCamino } from './lugares';

export const ANCHO_M = 9;
/** Las curvas entran poco a poco (clotoide): en estos metros el volante pasa de recto a doblado. */
const ENTRA_M = 36;
/** Cada cambio de cuesta se redondea en estos metros. */
const LOMA_M = 34;
const RAD = Math.PI / 180;

export interface Esquina {
  /** En el plano, en metros: hacia la derecha y hacia arriba, como en un mapa; y su altura. */
  derM: number;
  arribaM: number;
  altoM: number;
  radioM: number;
  /** Lo que se inclina el piso hacia adentro de la curva, en grados. */
  peralte: number;
  lugar: ClaveLugar;
  /** Lugar de la recta que llega a ella, si es otro, y su altura a la mitad, si no va pareja. */
  recta?: ClaveLugar;
  medioM?: number;
  /** Qué tan gastado está el asfalto: 1 es nuevo y cada punto más duplica la altura de los baches. */
  gastado: number;
}

const q = (derM: number, arribaM: number, altoM: number, radioM: number, peralte: number, gastado: number, lugar: ClaveLugar, mas: Partial<Esquina> = {}): Esquina => ({ derM, arribaM, altoM, radioM, peralte, gastado, lugar, ...mas });

/** En el sentido del reloj. La vuelta empieza a la mitad del redondeo de la última y sigue por la recta larga. */
export const ESQUINAS: readonly Esquina[] = [
  q(0, 560, 30, 230, 3, 1.6, 'abierto', { medioM: 17 }),
  q(95, 760, 41, 150, 3, 2, 'bosque'),
  q(300, 850, 30, 170, 4, 2, 'bosque', { medioM: 40 }),
  q(520, 790, 5, 320, 2, 2.3, 'bosque'),
  q(655, 815, 13, 62, 3, 2, 'bosque'),
  q(722, 725, 10, 40, 2, 2, 'bosque'),
  q(812, 712, 5, 52, 4, 1.8, 'bosque'),
  q(835, 560, -8, 85, 3, 1.6, 'cerro', { recta: 'puente', medioM: -6 }),
  q(955, 470, 2, 130, 4, 1.8, 'cerro'),
  q(985, 262, 26, 43, 15, 2.4, 'losas', { recta: 'cerro', medioM: 16 }),
  q(1059, 258, 31, 43, 15, 2.4, 'losas'),
  q(1092, 400, 43, 60, 3, 2, 'bosque'),
  q(1205, 412, 48, 62, 2, 2, 'bosque'),
  q(1245, 240, 46, 150, 2, 2.2, 'bosque', { medioM: 53 }),
  q(1172, 70, 33, 110, 4, 2.2, 'bosque', { medioM: 41 }),
  q(1205, -60, 24, 42, 8, 2, 'cerro', { recta: 'bosque' }),
  q(1110, -85, 21, 120, 2, 2, 'bosque'),
  q(930, -60, 24, 140, 3, 1.8, 'bosque', { medioM: 18 }),
  q(720, -130, 12, 200, 3, 1.6, 'bosque', { medioM: 21 }),
  q(480, -95, 11, 190, 3, 1.4, 'abierto', { recta: 'tunel' }),
  q(240, -190, 20, 120, 4, 1.6, 'abierto', { medioM: 12 }),
  q(0, -120, 14, 75, 4, 1.6, 'abierto', { medioM: 21 }),
];

export interface PuntoPista {
  /** En el mundo del juego: X a la izquierda de quien mira hacia Z, Y arriba. */
  x: number;
  y: number;
  z: number;
  /** Hacia dónde va, en radianes desde Z; crece al doblar a la izquierda. */
  rumbo: number;
  /** Uno sobre el radio, en 1/m: positiva a la izquierda. */
  curva: number;
  /** Metros que sube por metro. */
  cuesta: number;
  /** Cuánto cambia la cuesta por metro: positiva en un valle, negativa en una cresta. */
  valle: number;
  /** En radianes: positivo si el lado derecho va más alto, que ayuda a doblar a la izquierda. */
  peralte: number;
  gastado: number;
}

type Campo = keyof PuntoPista;
const CAMPOS: readonly Campo[] = ['x', 'y', 'z', 'rumbo', 'curva', 'cuesta', 'valle', 'peralte', 'gastado'];

/** El promedio de cada punto con los de alrededor, a lo largo de una vuelta que se cierra. */
function suaviza(v: Float64Array, ancho: number): Float64Array {
  const n = v.length;
  const m = Math.round(ancho / 2);
  const s = new Float64Array(n);
  let a = 0;
  for (let i = -m; i <= m; i++) a += v[(i + n) % n]!;
  for (let i = 0; i < n; i++) {
    s[i] = a / (2 * m + 1);
    a += v[(i + m + 1) % n]! - v[(i - m + n) % n]!;
    // La resta deja migajas donde ya no queda nada.
    if (Math.abs(a) < 1e-12) a = 0;
  }
  return s;
}

interface Doblez {
  e: Esquina;
  /** La recta que llega, lo que gira en radianes (positivo a la izquierda) y lo que mide su arco. */
  rectaM: number;
  gira: number;
  arcoM: number;
}

/** De esquinas a rectas y arcos. */
function doblar(esquinas: readonly Esquina[]): Doblez[] {
  const n = esquinas.length;
  const hacia = (a: Esquina, b: Esquina) => Math.atan2(a.derM - b.derM, b.arribaM - a.arribaM);
  const giros = esquinas.map((e, i) => {
    const g = hacia(e, esquinas[(i + 1) % n]!) - hacia(esquinas[(i + n - 1) % n]!, e);
    return Math.atan2(Math.sin(g), Math.cos(g));
  });
  const come = esquinas.map((e, i) => e.radioM * Math.tan(Math.abs(giros[i]!) / 2));
  return esquinas.map((e, i) => {
    const a = (i + n - 1) % n;
    const p = esquinas[a]!;
    const rectaM = Math.hypot(e.derM - p.derM, e.arribaM - p.arribaM) - come[i]! - come[a]!;
    if (rectaM < 0) throw new Error(`La esquina ${i} no cabe: le faltan ${(-rectaM).toFixed(1)} m.`);
    return { e, rectaM, gira: giros[i]!, arcoM: e.radioM * Math.abs(giros[i]!) };
  });
}

const enTramos = (d: readonly Doblez[]): TramoCamino[] =>
  d.flatMap(({ e, rectaM, gira, arcoM }) => [
    { lugar: e.recta ?? e.lugar, largoM: rectaM, radioM: null },
    { lugar: e.lugar, largoM: arcoM, radioM: Math.sign(gira) * e.radioM },
  ]);

/** Las ondas del asfalto: cuánto miden, y su altura en milímetros con asfalto nuevo. Salen de la norma ISO 8608, que da a cada largo su altura; clase A es la 1. */
const ONDAS_M = [24, 12.4, 6.3, 3.1, 1.6];
const ONDA_MM = ONDAS_M.map((l) => 1000 * Math.sqrt(2 * 16e-6 * 0.01 * (l / 2)));

/** A cuántos metros del eje está lo que para al carro: la baranda, y en estos lugares el barandal del puente o la pared. */
const BARANDA_M = 6.9;
const PARED_M: Partial<Record<ClaveLugar, number>> = { puente: 5.5, tunel: 6.05 };

export class Pista extends Camino {
  readonly anchoM: number = ANCHO_M;
  private readonly pared: Float64Array;
  /** Cuántos puntos guarda y a cuántos metros va uno de otro. */
  readonly puntos: number;
  readonly cadaM: number;
  private readonly t: Record<Campo, Float64Array>;
  private readonly ondas: number[];

  constructor(esquinas: readonly Esquina[] = ESQUINAS) {
    const dobleces = doblar(esquinas);
    super(enTramos(dobleces));
    const n = (this.puntos = Math.round(this.largoM));
    const h = (this.cadaM = this.largoM / n);
    this.ondas = ONDAS_M.map((l) => (2 * Math.PI * Math.round(this.largoM / l)) / this.largoM);
    const [curva, peralte, gastado] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    /** Alturas conocidas: a la mitad de cada arco y, si se pide, de la recta que llega a él. */
    const alturas: [number, number][] = [];
    let s = 0;
    for (const { e, rectaM, gira, arcoM } of dobleces) {
      if (e.medioM !== undefined) alturas.push([s + rectaM / 2, e.medioM]);
      alturas.push([s + rectaM + arcoM / 2, e.altoM]);
      const fin = s + rectaM + arcoM;
      for (let i = Math.ceil(s / h); i < n && i * h < fin; i++) {
        gastado[i] = e.gastado;
        if (i * h < s + rectaM) continue;
        curva[i] = Math.sign(gira) / e.radioM;
        peralte[i] = Math.sign(gira) * e.peralte * RAD;
      }
      s = fin;
    }
    const alto = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = alturas.findIndex(([m]) => m > i * h);
      const [b, a] = [alturas[Math.max(0, j)]!, alturas.at(j < 0 ? -1 : j - 1)!];
      const desde = j === 0 ? a[0] - this.largoM : a[0];
      const hasta = j < 0 ? b[0] + this.largoM : b[0];
      alto[i] = a[1] + ((b[1] - a[1]) * (i * h - desde)) / (hasta - desde);
    }
    const y = suaviza(suaviza(suaviza(alto, LOMA_M), LOMA_M), LOMA_M);
    const pasa = (v: Float64Array) => v.map((_, i) => (v[(i + 1) % n]! - v[(i + n - 1) % n]!) / (2 * h));
    const cuesta = pasa(y);
    const k = suaviza(curva, ENTRA_M / h);
    // Redondear la entrada de cada curva la mueve unos centímetros: lo que no cierra se reparte en toda la vuelta.
    const [x, z, rumbo] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    let [px, pz, r] = [0, 0, Math.atan2(esquinas.at(-1)!.derM - esquinas[0]!.derM, esquinas[0]!.arribaM - esquinas.at(-1)!.arribaM)];
    const sobra = (Math.sign(k.reduce((a, b) => a + b, 0)) * 2 * Math.PI - k.reduce((a, b) => a + b * h, 0)) / n;
    for (let i = 0; i < n; i++) {
      [x[i], z[i], rumbo[i]] = [px, pz, r];
      const g = k[i]! * h + sobra;
      px += Math.sin(r + g / 2) * h;
      pz += Math.cos(r + g / 2) * h;
      r += g;
    }
    this.noCierraM = Math.hypot(px, pz);
    for (let i = 0; i < n; i++) {
      x[i]! -= (px * i) / n;
      z[i]! -= (pz * i) / n;
    }
    this.t = { x, y, z, rumbo, curva: k, cuesta, valle: pasa(cuesta), peralte: suaviza(peralte, ENTRA_M / h), gastado: suaviza(gastado, 12) };
    // La baranda se cierra poco a poco: a la boca ya llega angosta.
    const cierra = Float64Array.from({ length: n }, (_, i) => Math.min(...[-8, 0, 8].map((d) => PARED_M[this.en((((i * h + d) % this.largoM) + this.largoM) % this.largoM).lugar] ?? BARANDA_M)));
    this.pared = suaviza(cierra, 14);
  }
  /** Lo que hubo que repartir para que la vuelta cierre, en metros. */
  readonly noCierraM: number;

  /** `p`: dónde dejarlo, para no estrenar uno en cada paso. */
  punto(sM: number, p = {} as PuntoPista): PuntoPista {
    const n = this.puntos;
    const f = (((sM / this.cadaM) % n) + n) % n;
    const i = Math.min(n - 1, Math.floor(f));
    const j = (i + 1) % n;
    for (const c of CAMPOS) p[c] = this.t[c][i]! + (this.t[c][j]! - this.t[c][i]!) * (f - i);
    // El rumbo no da la vuelta: el último y el primero son el mismo, a una vuelta de distancia.
    if (j === 0) p.rumbo = this.t.rumbo[i]!;
    return p;
  }

  /** Hasta dónde se puede salir ahí, en metros desde el eje, a los dos lados. */
  paredM(sM: number): number {
    const n = this.puntos;
    return this.pared[((Math.round(sM / this.cadaM) % n) + n) % n]!;
  }

  /** Lo que sube o baja el asfalto bajo una rueda, en metros. Las ondas largas mueven los dos lados a la vez; las cortas, cada uno por su cuenta. */
  bacheM(sM: number, xM: number, gastado = this.punto(sM).gastado): number {
    let y = 0;
    for (let i = 0; i < ONDAS_M.length; i++) y += ONDA_MM[i]! * Math.sin(this.ondas[i]! * sM + 1.7 * i + ((xM * 9) / ONDAS_M[i]!) * (1 + 0.3 * i));
    return (y * 2 ** (gastado - 1)) / 1000;
  }
}
