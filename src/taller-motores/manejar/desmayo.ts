// Taller de motores (F21) · «Manejar»: la secuencia «Moriste», el reloj de un choque de frente o durísimo. Rechinan las llantas, pega, cruje un hueso; la vista se cierra en viñeta oscura (tunnel vision)
// mientras el centro se pone blanco (bleach-out) y los sonidos se alejan; negro total y el título con su golpe; y la imagen regresa como de un desmayo, con el carro puesto en la pista. Solo cuenta el
// tiempo y dice cuánto va de cada cosa: quien dibuja y quien suena lo leen de aquí. Puro.
import type { CarroEnPista, Choque } from './carro';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const suave = (a: number, b: number, x: number) => {
  const t = limita((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Qué golpe lo apaga: le cambia la velocidad en más de `deltaMs` de un solo golpe (50 km/h: un choque grave de verdad), o pega casi de frente a más de `ibaMs`. Un roce no llega nunca: a 120 km/h y 10°
 * son 7,5 m/s; a 100 km/h y 35°, 21.
 */
export const MORTAL = { deltaMs: 14, deFrente: Math.PI / 4, ibaMs: 50 / 3.6 } as const;
export const mata = ({ deltaMs, deFrente, ibaMs }: Pick<Choque, 'deltaMs' | 'deFrente' | 'ibaMs'>): boolean => deltaMs >= MORTAL.deltaMs || (deFrente >= MORTAL.deFrente && ibaMs > MORTAL.ibaMs);

/** Con cuántos segundos de ventaja rechinan las llantas antes de un golpe que ya no se salva. */
const ANTES_S = 0.4;
/** Lo que se va contra la baranda ahora mismo, si va a pegar en ese rato y lo apagaría. */
export function vaDerechoA(k: Pick<CarroEnPista, 'sM' | 'xM' | 'desvia' | 'ladoMs' | 'vMs' | 'rapidezMs'>, topeM: number): boolean {
  const hacia = Math.sign(k.xM) * (k.vMs * Math.sin(k.desvia) + k.ladoMs * Math.cos(k.desvia));
  if (hacia < 5 || topeM - Math.abs(k.xM) > hacia * ANTES_S) return false;
  // Lo que le quitaría la baranda: todo lo que lleva hacia ella, un rebote y la mitad a lo largo.
  return mata({ deltaMs: 1.32 * hacia, deFrente: Math.asin(limita(hacia / Math.max(1, k.rapidezMs), 0, 1)), ibaMs: k.rapidezMs });
}

/** Cuándo pasa cada cosa, en segundos desde el golpe. `maneja`: el carro ya es otra vez de quien juega, con la vista a medio abrir. */
export const TIEMPOS = { hueso: 0.3, negro: 2, coloca: 2.05, titulo: 2.3, sePuedeSaltar: 2.6, despierta: 4.3, maneja: 4.9, fin: 6 } as const;
export type Suceso = 'hueso' | 'coloca' | 'titulo' | 'despierta' | 'maneja' | 'fin';
const SUCESOS: readonly Suceso[] = ['hueso', 'coloca', 'titulo', 'despierta', 'maneja', 'fin'];

/** Cuánto va de cada cosa, de 0 a 1. */
export interface Vista {
  /** Lo que se cerró la vista; lo blanco y lo borroso de lo que aún se ve; lo que se juntan los párpados: al desmayarse se cierra en redondo y al despertar se abre como un ojo. */
  cierra: number;
  blanco: number;
  borra: number;
  parpado: number;
  /** Lo lejos que se oye todo. */
  lejos: number;
}
export const DESPIERTO: Vista = { cierra: 0, blanco: 0, borra: 0, parpado: 0, lejos: 0 };

export class Desmayo {
  /** Segundos desde el golpe; `null`: no pasa nada. */
  private t: number | null = null;

  get activo(): boolean {
    return this.t !== null;
  }
  /** ¿Es el cuadro del golpe? */
  get recien(): boolean {
    return this.t === 0;
  }
  /** ¿Le responde el carro a quien juega? */
  get maneja(): boolean {
    return this.t === null || this.t >= TIEMPOS.maneja;
  }
  /** Recién pegó: las llantas siguen trabadas. */
  get frena(): boolean {
    return this.t !== null && this.t < TIEMPOS.coloca;
  }
  get titulo(): boolean {
    return this.t !== null && this.t >= TIEMPOS.titulo && this.t < TIEMPOS.despierta;
  }

  /** Uno a la vez. */
  empieza(): boolean {
    if (this.t !== null) return false;
    this.t = 0;
    return true;
  }
  termina(): void {
    this.t = null;
  }
  /** Una tecla, un toque o un botón: con el título ya a la vista, despierta. */
  salta(): boolean {
    if (this.t === null || this.t < TIEMPOS.sePuedeSaltar || this.t > TIEMPOS.despierta - 1e-3) return false;
    this.t = TIEMPOS.despierta - 1e-6;
    return true;
  }

  /** Lo que tocó en este cuadro, en orden. */
  avanzar(dt: number): Suceso[] {
    if (this.t === null || dt <= 0) return [];
    const antes = this.t;
    const ahora = (this.t = antes + dt);
    const pasa = SUCESOS.filter((s) => TIEMPOS[s] > antes && TIEMPOS[s] <= ahora);
    if (pasa.includes('fin')) this.t = null;
    return pasa;
  }

  ve(): Vista {
    const { t } = this;
    if (t === null) return DESPIERTO;
    const { negro, despierta, fin } = TIEMPOS;
    if (t < despierta) return { cierra: suave(0.1, negro - 0.05, t), blanco: 0.92 * suave(0.25, 1.5, t), borra: suave(0.05, 1.4, t), parpado: 0, lejos: suave(0.25, negro, t) };
    // Los ojos abren, se cansan a la mitad y abren del todo: una sola vez, despacio, sin parpadear.
    const u = (t - despierta) / (fin - despierta);
    const abre = suave(0, 0.42, u) * (1 - 0.3 * suave(0.3, 0.5, u) * (1 - suave(0.5, 0.78, u)));
    return { cierra: 1 - Math.min(abre, 1) * (0.62 + 0.38 * suave(0.5, 0.85, u)), blanco: 0.6 * (1 - suave(0, 0.75, u)), borra: 1 - suave(0.1, 0.95, u), parpado: 1, lejos: 1 - suave(0.02, 0.9, u) };
  }
}
