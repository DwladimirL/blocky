// Transmisión · el diferencial: reduce por última vez y reparte entre las dos ruedas. Puro.
import type { ConfigTransmision, TipoDiferencial } from './tipos';

/** Par en las ruedas que aguanta la corona por cada mm³ de diámetro, en N·m. Supuesto: una de 160 mm aguanta unos 4 100 N·m. */
const AGUANTE = 1e-3;
/** Par más grande que puede salir a las ruedas sin partir la corona. */
export const parDiferencialNm = (t: Pick<ConfigTransmision, 'coronaMm'>): number => AGUANTE * t.coronaMm ** 3;
export const EFICIENCIA_DIFERENCIAL = 0.97;

/**
 * Parte del agarre de las dos ruedas que se aprovecha saliendo recto. El abierto da a las dos la fuerza de la que menos agarra; el bloqueado las hace girar juntas. Supuesto del juego:
 * una rueda agarra siempre un poco menos que la otra.
 */
export const APROVECHA_AGARRE: Record<TipoDiferencial, number> = { abierto: 0.86, autoblocante: 1, bloqueado: 1.03 };

/** Un autoblocante da a la rueda lenta hasta tantas veces el par de la rápida. Supuesto: los de calle van de 1,5 a 4. */
const SESGO = 2.5;
/** Lo que aprietan sus discos aun sin fuerza, como parte de lo que aguanta la corona. Supuesto. */
const PRECARGA = 0.015;

/** Par más grande que el diferencial puede quitarle a la rueda rápida para dárselo a la lenta, con `parNm` llegando a las dos. El abierto, nada; el bloqueado, lo que haga falta. */
export const traspasoMaxNm = (t: Pick<ConfigTransmision, 'diferencial' | 'coronaMm'>, parNm: number): number =>
  t.diferencial === 'abierto' ? 0 : t.diferencial === 'bloqueado' ? Infinity : PRECARGA * parDiferencialNm(t) + (Math.abs(parNm) * (SESGO - 1)) / (2 * (SESGO + 1));

export const masaDiferencialKg = (t: Pick<ConfigTransmision, 'coronaMm'>): number => 28 * (t.coronaMm / 200) ** 2.4;
