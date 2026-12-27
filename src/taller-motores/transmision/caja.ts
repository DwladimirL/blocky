// Transmisión · la caja: engranes de toma constante sobre dos ejes. Puro.
import type { ConfigTransmision } from './tipos';

/** Dientes que suman las dos ruedas de cada marcha. Igual en todas las cajas: supuesto. */
export const DIENTES_PAR = 62;
/** Dientes de la rueda que va con el motor y de la que va con la salida. */
export function dientes(relacion: number): { entra: number; sale: number } {
  const entra = Math.min(DIENTES_PAR - 9, Math.max(9, Math.round(DIENTES_PAR / (1 + relacion))));
  return { entra, sale: DIENTES_PAR - entra };
}

/** Par de salida que aguantan los dientes por cada mm³ de ancho × tamaño², en N·m. Escogido para que una caja de 75 × 22 mm aguante de sobra un motor de 2 L; no es una norma de engranes. */
const AGUANTE = 1.2e-2;

/** Par más grande que puede entrar a la caja en esa marcha sin partir dientes. Los rectos no empujan de lado y aguantan un poco más. */
export const parCajaNm = (t: Pick<ConfigTransmision, 'engranes' | 'engraneAnchoMm' | 'engraneTamanoMm'>, relacion: number): number =>
  (AGUANTE * t.engraneAnchoMm * t.engraneTamanoMm ** 2 * (t.engranes === 'rectos' ? 1.15 : 1)) / Math.max(1, relacion);

/** Parte de la fuerza que sale de la caja: un par de engranes inclinados pierde un 4 %, uno de rectos un 2,5 %. */
export const eficienciaCaja = (t: Pick<ConfigTransmision, 'engranes'>): number => (t.engranes === 'rectos' ? 0.975 : 0.96);

export const masaCajaKg = (t: Pick<ConfigTransmision, 'engraneAnchoMm' | 'engraneTamanoMm' | 'marchas'>): number => 8 + t.marchas.length * t.engraneAnchoMm * t.engraneTamanoMm ** 2 * 1.9e-5;
