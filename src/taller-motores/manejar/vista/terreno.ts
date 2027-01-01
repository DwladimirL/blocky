// Taller de motores (F21) · «Manejar»: el terreno alrededor de la pista. Una cuadrícula de alturas que pasa por la pista y de ahí se vuelve loma: sube del lado del cerro, baja bajo el puente
// y se levanta junto al túnel. Puro: no dibuja nada.
import type { Pista, PuntoPista } from '../pista';
import { semilla } from './texturas';

const CELDA_M = 8;
const MARGEN_M = 260;
/** Hasta aquí, de lado, llega la orilla que se dibuja pegada a la pista; el terreno se hunde un poco debajo para que no asome. */
export const ORILLA_M = 14.5;
const HUNDE_M = 1.5;
/** Lo que baja el suelo bajo el puente. */
export const BARRANCO_M = 13;

const suave = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ruido de dos dimensiones, de −1 a 1. */
function nubes(s: number): (x: number, z: number) => number {
  const r = semilla(s);
  const g = Float32Array.from({ length: 4096 }, () => r() * 2 - 1);
  const en = (i: number, j: number) => g[(i & 63) + (j & 63) * 64]!;
  return (x, z) => {
    const [i, j] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [suave(0, 1, x - i), suave(0, 1, z - j)];
    return (en(i, j) * (1 - u) + en(i + 1, j) * u) * (1 - v) + (en(i, j + 1) * (1 - u) + en(i + 1, j + 1) * u) * v;
  };
}

/** Cuánto está uno dentro de cada lugar, de 0 a 1, entrando poco a poco. */
export interface Dentro {
  cerro: number;
  puente: number;
  tunel: number;
}

export class Terreno {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly celdaM = CELDA_M;
  /** La altura del suelo en cada cruce, la que se dibuja (hundida bajo la orilla) y lo lejos que queda la pista. */
  readonly alto: Float32Array;
  readonly malla: Float32Array;
  readonly lejos: Float32Array;
  private readonly p = {} as PuntoPista;

  constructor(readonly pista: Pista) {
    const CADA = 8;
    const m = Math.floor(pista.largoM / CADA);
    const eje = Array.from({ length: m }, (_, i) => ({ s: i * CADA, ...pista.punto(i * CADA) }));
    const xs = eje.map((q) => q.x);
    const zs = eje.map((q) => q.z);
    this.x0 = Math.min(...xs) - MARGEN_M;
    this.z0 = Math.min(...zs) - MARGEN_M;
    this.nx = Math.ceil((Math.max(...xs) + MARGEN_M - this.x0) / CELDA_M) + 1;
    this.nz = Math.ceil((Math.max(...zs) + MARGEN_M - this.z0) / CELDA_M) + 1;
    const n = this.nx * this.nz;
    this.alto = new Float32Array(n);
    this.malla = new Float32Array(n);
    this.lejos = new Float32Array(n);
    const dentro = eje.map((q) => this.dentro(q.s));
    const ruido = nubes(17);
    for (let k = 0; k < n; k++) {
      const x = this.x0 + (k % this.nx) * CELDA_M;
      const z = this.z0 + Math.floor(k / this.nx) * CELDA_M;
      let [suma, pesa, d2, cerca] = [0, 0, Infinity, 0];
      for (let i = 0; i < m; i++) {
        const q = (x - xs[i]!) ** 2 + (z - zs[i]!) ** 2;
        if (q < d2) [d2, cerca] = [q, i];
        const w = 1 / ((q + 6) * Math.sqrt(q + 6));
        suma += w * eje[i]!.y;
        pesa += w;
      }
      const q = eje[cerca]!;
      const d = Math.sqrt(d2);
      const lado = (x - q.x) * Math.cos(q.rumbo) - (z - q.z) * Math.sin(q.rumbo) > 0 ? 1 : -1;
      const D = dentro[cerca]!;
      const a = Math.max(0, d - 11);
      // Cerca manda la pista; de ahí a unos 60 m, la ladera de cada lado; más allá, las lomas.
      const ladera = a * Math.exp(-((a / 24) ** 2)) * (0.34 * Math.sin(q.s * 0.011 + lado * 1.7) + 0.12 * ruido(x / 23, z / 23));
      const cerro = lado > 0 ? D.cerro * 17 * suave(10, 27, d) * Math.exp(-((Math.max(0, d - 27) / 40) ** 2)) : -D.cerro * 7 * suave(9, 34, d) * Math.exp(-((Math.max(0, d - 34) / 50) ** 2));
      const lomas = 15 * suave(30, 120, d) * (ruido(x / 95 + 5, z / 95) + 0.4 * ruido(x / 41, z / 41 + 9)) + 46 * suave(130, 330, d) * (0.55 + 0.45 * ruido(x / 170, z / 170 + 3));
      const baja = D.puente * BARRANCO_M * (1 - suave(70, 150, d));
      const monte = D.tunel * 3.5 * suave(10, 17, d) * (1 - suave(30, 70, d));
      this.lejos[k] = d;
      this.alto[k] = suma / pesa + ladera * (1 - D.cerro) * (1 - D.puente) + cerro + lomas * (1 - D.puente) - baja + monte;
      this.malla[k] = this.alto[k]! - HUNDE_M * (1 - suave(12, 19, d));
    }
  }

  dentro(sM: number): Dentro {
    const l = this.pista.en(sM);
    const entra = (k: string, m: number) => (l.lugar === k ? suave(0, m, l.dentroM) : 0);
    return { cerro: entra('cerro', 45), puente: entra('puente', 20), tunel: entra('tunel', 12) };
  }

  /** Lo que mide una de las tablas en un punto cualquiera, sobre los mismos triángulos que se dibujan. */
  en(t: Float32Array, x: number, z: number): number {
    const fx = Math.min(this.nx - 1.001, Math.max(0, (x - this.x0) / CELDA_M));
    const fz = Math.min(this.nz - 1.001, Math.max(0, (z - this.z0) / CELDA_M));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [u, v] = [fx - i, fz - j];
    const k = j * this.nx + i;
    const [a, b, c, d] = [t[k]!, t[k + 1]!, t[k + this.nx]!, t[k + this.nx + 1]!];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  /** La orilla de la pista a `l` metros a la izquierda del eje: junto al asfalto va a su altura y de ahí se acomoda al suelo. Devuelve dónde queda. */
  orilla(sM: number, l: number, sale: [number, number, number] = [0, 0, 0]): [number, number, number] {
    const q = this.pista.punto(sM, this.p);
    const x = q.x + Math.cos(q.rumbo) * l;
    const z = q.z - Math.sin(q.rumbo) * l;
    const a = Math.abs(l);
    const pegada = enPista(q, l) - 0.03 + 0.03 * Math.sin(sM * 0.5 + l * 2) * suave(4.6, 6, a);
    const hondo = this.dentro(sM).puente;
    const k = Math.max(suave(5.4, 11.5, a), suave(0, 0.25, hondo));
    sale[0] = x;
    sale[1] = a > ORILLA_M - 0.1 ? this.en(this.malla, x, z) - 0.06 : pegada + (this.en(this.alto, x, z) - pegada) * k;
    sale[2] = z;
    return sale;
  }
}

/** La altura del asfalto a `l` metros a la izquierda del eje: inclinado en las curvas y un poco más alto al centro, para que escurra. */
export function enPista(q: PuntoPista, l: number): number {
  const c = Math.min(5.4, Math.max(-5.4, l));
  return q.y - Math.sin(q.peralte) * c - 0.0014 * c * c;
}
