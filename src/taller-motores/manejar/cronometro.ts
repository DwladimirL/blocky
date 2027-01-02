// Taller de motores (F21) · «Manejar»: el cronómetro. Cuenta de raya a raya, guarda la mejor vuelta de cada motor y, en cada metro, dice cuánto le vas ganando o perdiendo. Puro: recibe el almacén.
import { type Almacen } from './ajustes';

/** La raya de salida y llegada, en metros desde donde empieza la pista: ya en la recta. */
export const META_M = 62;
/** De la mejor vuelta se guarda a qué segundo pasó por cada uno de estos metros. */
export const CADA_M = 50;
/** Y por dónde iba, para su fantasma, cada tantos. */
export const TRAZO_M = 10;
/** La vuelta se parte en tres. */
const PARCIALES = 3;
export const CLAVE_VUELTAS = 'blocky.motores.vueltas';
/** Los motores de los que se recuerda su vuelta: al pasar, se olvida la más lenta. */
const CUANTAS = 40;

export interface Mejor {
  s: number;
  /** El segundo en que pasó por los 50 m, los 100, los 150… */
  pasos: readonly number[];
  /** Cada 10 m, el segundo y los metros a la izquierda del eje, uno tras otro. Las vueltas guardadas antes no lo traen. */
  trazo?: readonly number[];
}
/** Un tercio de la vuelta. */
export interface Parcial {
  /** Cuál: 1 o 2; el tercero es la vuelta misma. */
  n: number;
  s: number;
  /** Contra ese mismo tercio de la mejor. */
  contraS: number | null;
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
  /** El tercio que se acaba de cerrar en este cuadro. */
  parcial: Parcial | null = null;
  private trazo: number[] = [];
  private cerrados = 0;
  private parcialS = 0;
  private desde = 0;
  private antes = 0;
  private pasos: number[] = [];

  constructor(private readonly largoM: number, public mejor: Mejor | null = null) {}

  /** Lo pusieron en otra parte: esta vuelta ya no cuenta. */
  poner(sM: number): void {
    this.antes = sM;
    this.vaS = this.contraS = null;
  }

  /** `sM`: los metros recorridos, sin volver a 0 en cada vuelta; `xM`: a la izquierda del eje. Devuelve la vuelta que se acaba de cerrar. */
  avanzar(dt: number, sM: number, xM = 0): Vuelta | null {
    const { antes, largoM } = this;
    this.parcial = null;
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
    for (let m = this.desde + TRAZO_M * (this.trazo.length / 2 + 1); m <= sM && m < this.desde + largoM; m += TRAZO_M) this.trazo.push(va + parte(m), xM);
    const corte = this.desde + (largoM * (this.cerrados + 1)) / PARCIALES;
    if (this.cerrados < PARCIALES - 1 && sM >= corte) {
      const t = va + parte(corte);
      const s = t - this.parcialS;
      this.cerrados++;
      this.parcialS = t;
      const suyo = this.mejor && this.iba(corte - this.desde) - (this.cerrados > 1 ? this.iba(corte - this.desde - largoM / PARCIALES) : 0);
      this.parcial = { n: this.cerrados, s, contraS: suyo && s - suyo };
    }
    const llega = this.desde + largoM;
    if (sM < llega) {
      this.contraS = this.mejor && this.vaS - this.iba(sM - this.desde);
      return null;
    }
    const s = va + parte(llega);
    const contraS = this.mejor && s - this.mejor.s;
    this.ultimaS = s;
    if (contraS === null || contraS < 0) this.mejor = { s, pasos: this.pasos, trazo: this.trazo };
    this.sale(llega, dt - parte(llega));
    return { s, contraS };
  }

  private sale(raya: number, lleva: number): void {
    this.desde = raya;
    this.vaS = lleva;
    this.pasos = [];
    this.trazo = [];
    this.cerrados = this.parcialS = 0;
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
  return `${m}:${(seg - 60 * m).toFixed(decimas).padStart(decimas ? 3 + decimas : 2, '0').replace('.', ',')}`;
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
        const { nombre, s, pasos, trazo } = (v ?? {}) as { nombre?: unknown; s?: unknown; pasos?: unknown; trazo?: unknown };
        if (typeof nombre === 'string' && numero(s) && s > 0 && Array.isArray(pasos) && pasos.every(numero))
          l.set(nombre, Array.isArray(trazo) && trazo.length % 2 === 0 && trazo.every((q) => typeof q === 'number' && Number.isFinite(q)) ? { s, pasos, trazo } : { s, pasos });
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
  // Si no cabe con el recorrido de todas, queda solo el de esta; y si ni así, los puros tiempos.
  for (const con of [() => true, (n: string) => n === nombre, () => false])
    try {
      a?.setItem(CLAVE_VUELTAS, JSON.stringify(l.map(([n, v]) => ({ nombre: n, s: corto(v.s), pasos: v.pasos.map(corto), ...(v.trazo && con(n) && { trazo: v.trazo.map((q, i) => (i & 1 ? Math.round(q * 10) / 10 : corto(q))) }) }))));
      return a !== null;
    } catch {
      /* no cabe, o el navegador no deja guardar */
    }
  return false;
}
