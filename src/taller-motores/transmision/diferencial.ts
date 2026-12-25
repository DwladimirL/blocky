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

export const masaDiferencialKg = (t: Pick<ConfigTransmision, 'coronaMm'>): number => 28 * (t.coronaMm / 200) ** 2.4;
