// Taller de motores (F21) · el motor eléctrico de ayuda: va pegado al cigüeñal, entre el motor y el embrague, y se alimenta de una batería. Empuja desde cero vueltas y, al soltar el gas,
// frena el carro y la recarga. Puro.
import type { ConfigMotor } from './modelo';

/** `rellena`: pone solo lo que le falta al motor para llegar a su mejor par (torque fill). `empuja`: suma todo lo que tiene mientras haya gas. */
export type Ayuda = 'rellena' | 'empuja';
type Lleva = Pick<ConfigMotor, 'electricoKw' | 'electricoNm'>;

const RAD_S = Math.PI / 30;
/** Lo que no se pierde entre la batería y el eje, de ida o de vuelta. Orden de magnitud usual de un motor de imanes con su control. */
export const RINDE = 0.92;
export const JULIOS_POR_KWH = 3.6e6;

export const llevaElectrico = (c: Lleva): boolean => c.electricoKw > 0;

/** Hasta qué vueltas da su par entero; de ahí en adelante la potencia es la misma y el par baja. */
export const rpmBase = (c: Lleva): number => (c.electricoKw * 1000) / c.electricoNm / RAD_S;

/** Lo más que puede empujar (o frenar) a estas vueltas, en N·m. */
export const parElectricoNm = (c: Lleva, rpm: number): number => (llevaElectrico(c) ? Math.min(c.electricoNm, (c.electricoKw * 1000) / Math.max(1, rpm * RAD_S)) : 0);

/** Lo que pone sobre lo que ya da el motor, con el gas de 0 a 1. */
export function empujaNm(c: Lleva & Pick<ConfigMotor, 'ayuda'>, rpm: number, gas: number, parMotorNm: number, parMaxNm: number): number {
  const puede = parElectricoNm(c, rpm);
  return c.ayuda === 'empuja' ? gas * puede : Math.min(puede, Math.max(0, gas * parMaxNm - parMotorNm));
}

/** El motor con su control. Supuesto entre los ligeros de carreras (7 kg sin control) y los de calle. */
export const electricoKg = (c: Lleva): number => (llevaElectrico(c) ? 4 + 0.07 * c.electricoNm + 0.04 * c.electricoKw : 0);
/** Ronda las publicadas de baterías hechas para dar mucha potencia: 6,1 kWh en unos 90 kg, 1,1 kWh en 20 kg. */
export const bateriaKg = (c: Lleva & Pick<ConfigMotor, 'bateriaKwh'>): number => (llevaElectrico(c) ? 4 + 14.2 * c.bateriaKwh : 0);
/** Cuánto dura una batería llena empujando con todo, en segundos. */
export const duraS = (c: Lleva & Pick<ConfigMotor, 'bateriaKwh'>): number => (llevaElectrico(c) ? (c.bateriaKwh * 3600 * RINDE) / c.electricoKw : 0);
