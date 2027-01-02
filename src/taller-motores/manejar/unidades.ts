// Taller de motores (F21) · «Manejar»: en qué se lee la velocidad, km/h o mph. La física va siempre en metros por segundo; esto es solo para los ojos. Puro.
export type Unidad = 'kmh' | 'mph';
/** Cómo se llama, cuánto vale un km/h en ella, y de a cuánto van los números redondos de un letrero. */
export const UNIDADES: Record<Unidad, { nombre: string; porKmh: number; redondo: number }> = {
  kmh: { nombre: 'km/h', porKmh: 1, redondo: 10 },
  mph: { nombre: 'mph', porKmh: 1 / 1.609344, redondo: 5 },
};

/** De metros por segundo al número que se lee. */
export const leida = (ms: number, u: Unidad): number => ms * 3.6 * UNIDADES[u].porKmh;

/** Lo que dice un letrero de velocidad aconsejada: redondo, y siempre hacia abajo. */
export const aconsejada = (ms: number, u: Unidad): number => {
  const { redondo } = UNIDADES[u];
  return Math.max(redondo, Math.floor(leida(ms, u) / redondo + 0.15) * redondo);
};
