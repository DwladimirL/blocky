// Taller de motores (F21) · «Manejar»: el cronómetro. Cuenta de raya a raya, guarda la mejor vuelta de cada motor y, en cada metro, dice cuánto le vas ganando o perdiendo. Puro: recibe el almacén.
import { type Almacen } from './ajustes';

/** La raya de salida y llegada, en metros desde donde empieza la pista: ya en la recta. */
export const META_M = 62;
/** De la mejor vuelta se guarda a qué segundo pasó por cada uno de estos metros. */
const CADA_M = 50;
export const CLAVE_VUELTAS = 'blocky.motores.vueltas';
/** Los motores de los que se recuerda su vuelta: al pasar, se olvida la más lenta. */
const CUANTAS = 40;

export interface Mejor {
  s: number;
  /** El segundo en que pasó por los 50 m, los 100, los 150… */
  pasos: readonly number[];
}
export interface Vuelta {
  s: number;
  /** Contra la mejor que había: negativo si la mejoró; `null`, la primera. */
  contraS: number | null;
}

export class Cronometro {
  /** Lo que va de esta vuelta; `null` hasta cruzar la raya. */
  vaS: number | null = null;
  ultimaS: number | null = null;
  /** Contra la mejor a esta misma altura de la pista: negativo, vas ganando. */
  contraS: number | null = null;
  private desde = 0;
  private antes = 0;
  private pasos: number[] = [];

  constructor(private readonly largoM: number, public mejor: Mejor | null = null) {}

  /** Lo pusieron en otra parte: esta vuelta ya no cuenta. */
  poner(sM: number): void {
    this.antes = sM;
    this.vaS = this.contraS = null;
  }

  /** `sM`: los metros recorridos, sin volver a 0 en cada vuelta. Devuelve la vuelta que se acaba de cerrar. */
  avanzar(dt: number, sM: number): Vuelta | null {
    const { antes, largoM } = this;
    this.antes = sM;
    /** Cuánto de este rato ya pasó al llegar a ese metro. */
    const parte = (m: number) => (dt * (m - antes)) / (sM - antes);
    if (this.vaS === null) {
      const raya = META_M + Math.ceil((antes - META_M) / largoM) * largoM;
      if (sM > antes && sM >= raya) this.sale(raya, dt - parte(raya));
      return null;
    }
    // De reversa hasta antes de la raya: no valió.
    if (sM < this.desde) return this.poner(sM), null;
    const va = this.vaS;
    this.vaS += dt;
    for (let m = this.desde + CADA_M * (this.pasos.length + 1); m <= sM && m < this.desde + largoM; m += CADA_M) this.pasos.push(va + parte(m));
    const llega = this.desde + largoM;
    if (sM < llega) {
      this.contraS = this.mejor && this.vaS - this.iba(sM - this.desde);
      return null;
    }
    const s = va + parte(llega);
    const contraS = this.mejor && s - this.mejor.s;
    this.ultimaS = s;
    if (contraS === null || contraS < 0) this.mejor = { s, pasos: this.pasos };
    this.sale(llega, dt - parte(llega));
    return { s, contraS };
  }

  private sale(raya: number, lleva: number): void {
    this.desde = raya;
    this.vaS = lleva;
    this.pasos = [];
    this.contraS = this.mejor && 0;
  }

  /** En qué segundo iba la mejor vuelta a esos metros de la raya. */
  private iba(m: number): number {
    const { s, pasos } = this.mejor!;
    const i = Math.floor(m / CADA_M);
    const [a, b] = [i ? (pasos[i - 1] ?? s) : 0, pasos[i] ?? s];
    const largo = i < pasos.length ? CADA_M : this.largoM - pasos.length * CADA_M;
    return a + (b - a) * Math.min(1, (m - i * CADA_M) / largo);
  }
}

/** «2:07,45». */
export function enReloj(s: number, decimas = 2): string {
  const todo = Math.round(s * 10 ** decimas);
  const seg = todo / 10 ** decimas;
  const m = Math.floor(seg / 60);
  return `${m}:${(seg - 60 * m).toFixed(decimas).padStart(3 + decimas, '0').replace('.', ',')}`;
}
/** «+0,42» o «−0,42». */
export const contra = (s: number): string => `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(2).replace('.', ',')}`;

const numero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

/** La mejor vuelta de cada motor, por su nombre. Lo que venga mal puesto se deja fuera. */
export function leerVueltas(a: Almacen | null): Map<string, Mejor> {
  const l = new Map<string, Mejor>();
  try {
    const x: unknown = JSON.parse(a?.getItem(CLAVE_VUELTAS) ?? 'null');
    if (Array.isArray(x))
      for (const v of x.slice(0, CUANTAS) as unknown[]) {
        const { nombre, s, pasos } = (v ?? {}) as { nombre?: unknown; s?: unknown; pasos?: unknown };
        if (typeof nombre === 'string' && numero(s) && s > 0 && Array.isArray(pasos) && pasos.every(numero)) l.set(nombre, { s, pasos });
      }
  } catch {
    /* dato roto: sin vueltas */
  }
  return l;
}

/** De la más rápida a la más lenta. */
export const enOrden = (l: ReadonlyMap<string, Mejor>): [string, Mejor][] => [...l].sort((a, b) => a[1].s - b[1].s);

export function guardarVuelta(a: Almacen | null, nombre: string, m: Mejor): boolean {
  const l = enOrden(leerVueltas(a).set(nombre, m));
  // La que se acaba de hacer se queda aunque sea la más lenta.
  if (l.length > CUANTAS) l.splice(l.findLastIndex(([n]) => n !== nombre), 1);
  const corto = (x: number) => Math.round(x * 1000) / 1000;
  try {
    a?.setItem(CLAVE_VUELTAS, JSON.stringify(l.map(([n, v]) => ({ nombre: n, s: corto(v.s), pasos: v.pasos.map(corto) }))));
    return a !== null;
  } catch {
    return false;
  }
}
