// Taller de motores (F21) · la muestra: ralentí, subida a fondo y soltar, siempre igual, para comparar dos sonidos sin tocar el pedal. Mueve la misma `Marcha` que se ve. Puro.
import type { Marcha } from './marcha';

export type TramoMuestra = 'ralenti' | 'sube' | 'suelta';
/** Lo que dura cada tramo, en segundos. */
export const DURA_S: Record<TramoMuestra, number> = { ralenti: 1.4, sube: 4.2, suelta: 2 };
export const TRAMOS: readonly TramoMuestra[] = ['ralenti', 'sube', 'suelta'];
export const MUESTRA_S = TRAMOS.reduce((s, t) => s + DURA_S[t], 0);
/** Cerca del corte sin tocarlo: el limitador ensucia la comparación. */
const HASTA = 0.97;
/** Lo que se espera después del último ajuste antes de sonar sola: arrastrar un deslizador no la dispara a cada paso. */
const CALMA_S = 0.35;

export type MotorDeMuestra = Pick<Marcha, 'estado' | 'gas' | 'rpm' | 'encender' | 'fijar'>;

export class Muestra {
  /** Segundos desde que empezó; `null` si no suena. */
  t: number | null = null;
  private espera: number | null = null;

  constructor(private readonly motor: () => { m: MotorDeMuestra; ralenti: number; corte: number }) {}

  empezar(): void {
    this.espera = null;
    this.t = 0;
    const { m } = this.motor();
    m.gas = 0;
    m.fijar(null);
    if (m.estado === 'apagado') m.encender();
  }

  /** Hubo un ajuste: empieza de nuevo en cuanto las manos paran. */
  pedir(): void {
    this.espera = CALMA_S;
  }

  /** La corta y deja el motor suelto. */
  parar(): void {
    this.espera = null;
    if (this.t === null) return;
    this.t = null;
    this.motor().m.fijar(null);
  }

  /** Dónde va: el tramo y cuánto lleva de él, de 0 a 1. */
  get donde(): { tramo: TramoMuestra; parte: number } | null {
    let t = this.t;
    if (t === null) return null;
    for (const tramo of TRAMOS) {
      if (t < DURA_S[tramo]) return { tramo, parte: t / DURA_S[tramo] };
      t -= DURA_S[tramo];
    }
    return null;
  }

  avanzar(dt: number): void {
    if (this.espera !== null && (this.espera -= dt) <= 0) this.empezar();
    if (this.t === null) return;
    const { m, ralenti, corte } = this.motor();
    if (m.estado === 'roto' || m.estado === 'apagado') return this.parar();
    // Mientras arranca no corre el tiempo: el ralentí se oye completo.
    if (m.estado !== 'encendido') return;
    const antes = this.donde?.tramo;
    this.t += dt;
    const d = this.donde;
    if (!d) return this.parar();
    if (d.tramo === 'sube') m.fijar(ralenti + (corte * HASTA - ralenti) * d.parte);
    else if (d.tramo === 'suelta' && antes === 'sube') m.fijar(null);
  }
}
