// Taller de motores (F21) · «Manejar»: lo que cuentan las manos con un mando. El motor fuerte lleva los golpes: baches, piano, baranda y cada cambio; el suave lleva las
// llantas: las de adelante pesan en la curva y se aflojan cuando ya no dan más, como el volante; las de atrás avisan antes de soltarse y crecen si ya se fueron; y el antibloqueo pulsa como el pedal.
// Puro: dice qué mandar y cuándo.
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const suave = (a: number, b: number, x: number) => {
  const t = limita((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Cada cuánto se le habla al mando, en segundos, y cuánto más dura cada orden: así no se corta entre una y otra. */
const CADA_S = 0.08;
const DURA = 1.6;
/** El pulso del antibloqueo, en veces por segundo: el mismo del carro. */
const ABS_HZ = 11;
/** Lo que tarda en apagarse un golpe. Supuesto, como todas las fuerzas de abajo, de 0 a 1: sin probar en la mano. */
const GOLPE_S = 0.07;
const FUERZA = { piano: 0.35, pasto: 0.28, baranda: 0.75, cambio: 0.6, abs: 0.55, avisa: 0.4, suelta: 0.5, pesa: 0.24, pasada: 0.12 };
/** «Moriste»: un solo golpe a fondo, y silencio hasta despertar. Uno, porque por Bluetooth cada orden cuenta. */
export const AL_MORIR: Orden = { fuerte: 1, suave: 0.7, ms: 380 };

export interface LoQuePasa {
  /** Cuánto resbala la llanta de atrás que más: 1 es donde más agarra. Y lo rápido que raspa. */
  resbala: number;
  arrastraMs: number;
  /** Las de adelante: lo que pesa el volante y cuánto se aflojó porque ya no dan más, de 0 a 1. */
  pesa: number;
  flojo: number;
  abs: boolean;
  /** Los golpes de este cuadro, de 0 a 1: la suspensión y el empujón del cambio. */
  golpe: number;
  patada: number;
  piso: 'asfalto' | 'piano' | 'pasto';
  baranda: boolean;
  kmh: number;
}
export interface Orden {
  fuerte: number;
  suave: number;
  ms: number;
}

export class Vibra {
  private golpe = 0;
  private falta = 0;
  private fase = 0;
  private callado = true;

  /** Lo que hay que mandarle al mando ahora, o `null` si no toca. */
  avanzar(dt: number, e: LoQuePasa): Orden | null {
    const nuevo = Math.max(e.golpe > 0.15 ? e.golpe : 0, FUERZA.cambio * e.patada);
    // Un golpe no espera su turno.
    const ya = nuevo > this.golpe + 0.1;
    this.golpe = Math.max(nuevo, this.golpe * Math.exp(-dt / GOLPE_S));
    this.fase = e.abs ? (this.fase + dt * ABS_HZ) % 1 : 0;
    if ((this.falta -= dt) > 0 && !ya) return null;
    const anda = Math.min(1, e.kmh / 30);
    const piso = anda * (e.baranda ? FUERZA.baranda : e.piso === 'piano' ? FUERZA.piano : e.piso === 'pasto' ? FUERZA.pasto : 0);
    const pulsa = e.abs && this.fase < 0.5 ? FUERZA.abs : 0;
    const fuerte = limita(Math.max(this.golpe, piso, pulsa), 0, 1);
    const atras = FUERZA.avisa * suave(0.75, 1.05, e.resbala) + FUERZA.suelta * (e.resbala > 1 ? suave(1, 9, e.arrastraMs) : 0);
    const delante = FUERZA.pesa * suave(0.45, 1, e.pesa) * (1 - e.flojo) + FUERZA.pasada * e.flojo;
    const canta = e.abs ? 0 : limita(Math.max(atras, delante), 0, 1) * anda;
    const cada = e.abs ? 0.5 / ABS_HZ : CADA_S;
    this.falta = cada;
    const calla = fuerte < 0.03 && canta < 0.03;
    // Callarse se dice una vez: así no queda temblando la orden de antes.
    if (calla && this.callado) return null;
    this.callado = calla;
    return { fuerte: calla ? 0 : fuerte, suave: calla ? 0 : canta, ms: Math.round(1000 * cada * (e.abs ? 1 : DURA)) };
  }
}
