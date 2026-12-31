// Taller de motores (F21) · la mesa de mezcla: cada parte del sonido por separado y desde dónde se oye el motor. Puro.
import type { Caracter } from './sintesis';
import { llevaCompresor, llevaTurbo, type ConfigMotor } from './modelo';

/** Las capas que se pueden subir, apagar o dejar solas. */
export type ClaveCapa = 'escape' | 'petardos' | 'aspiracion' | 'viento' | 'soplador' | 'metal' | 'caja';
export const CLAVES_CAPA: readonly ClaveCapa[] = ['escape', 'petardos', 'aspiracion', 'viento', 'soplador', 'metal', 'caja'];
/** Cuánto se oye cada una: 1 = como sale del motor. */
export type NivelCapas = Record<ClaveCapa, number>;
export const CAPAS_NORMALES: NivelCapas = { escape: 1, petardos: 1, aspiracion: 1, viento: 1, soplador: 1, metal: 1, caja: 1 };

/** Cómo se llama cada una y qué se oye en ella. */
export const CAPAS: Record<ClaveCapa, { nombre: string; nota: string; lleva?: (c: ConfigMotor) => boolean }> = {
  escape: { nombre: 'Escape', nota: 'La voz: cada explosión saliendo por el tubo.' },
  petardos: { nombre: 'Petardos', nota: 'Truenan al soltar el gas.', lleva: (c) => c.combustible !== 'diesel' },
  aspiracion: { nombre: 'Aspiración', nota: 'El motor tragando aire, cilindro por cilindro.' },
  viento: { nombre: 'Viento del escape', nota: 'El soplido parejo del gas por el tubo. Viene apagado: a fondo tapa la voz.' },
  soplador: { nombre: 'Turbo o compresor', nota: 'El silbido y el aire de sus aspas.', lleva: (c) => llevaTurbo(c) || llevaCompresor(c) },
  metal: { nombre: 'Metal del bloque', nota: 'El hierro que timbra, las válvulas y la correa.' },
  caja: { nombre: 'Caja y engranes', nota: 'Los engranes cantando en la subida y el golpe al sacar la marcha.' },
};

/** Desde dónde se oye. En la punta del escape, todo sale como se afinó. */
export type ClaveMicrofono = 'escape' | 'toma' | 'bloque' | 'cabina';
export const MICROFONOS: Record<ClaveMicrofono, { nombre: string; nota: string; capas: NivelCapas; mueve: Partial<Pick<Caracter, 'microfono' | 'espacio' | 'ancho'>> }> = {
  escape: { nombre: 'Escape', nota: 'Atrás, junto a la punta del tubo.', capas: CAPAS_NORMALES, mueve: {} },
  toma: { nombre: 'Toma de aire', nota: 'Adelante, donde el motor traga.', capas: { escape: 0.36, petardos: 0.5, aspiracion: 12, viento: 0.36, soplador: 4, metal: 1.6, caja: 0.9 }, mueve: { espacio: 0.2, ancho: 0.4 } },
  bloque: { nombre: 'Bloque', nota: 'Encima del motor: válvulas, engranes y hierro.', capas: { escape: 0.32, petardos: 0.35, aspiracion: 4, viento: 0.32, soplador: 3, metal: 5, caja: 3 }, mueve: { espacio: 0.15, ancho: 0.4 } },
  cabina: { nombre: 'Cabina', nota: 'Sentado adentro: oscuro, grave y con la caja cerca.', capas: { escape: 1.2, petardos: 0.9, aspiracion: 2, viento: 1.2, soplador: 1.3, metal: 1.3, caja: 2.6 }, mueve: { microfono: 0.06, espacio: 0.08, ancho: 0.35 } },
};

/** Lo que alguien puso en la mesa. */
export interface Mesa {
  nivel: NivelCapas;
  apagadas: readonly ClaveCapa[];
  /** La única que se oye, o `null` si se oyen todas. */
  sola: ClaveCapa | null;
  microfono: ClaveMicrofono;
}
export const MESA_NORMAL: Mesa = { nivel: CAPAS_NORMALES, apagadas: [], sola: null, microfono: 'escape' };

/** Una capa sola se acerca hasta que se oye bien, porque muchas viven muy por debajo del escape. Las que ya suenan fuerte o son golpes sueltos, poco o nada. */
const ACERCA_SOLA: NivelCapas = { escape: 1, petardos: 1, aspiracion: 16, viento: 6, soplador: 16, metal: 8, caja: 3 };
export const acercaSola = (m: Mesa): number => (m.sola ? ACERCA_SOLA[m.sola] : 1);
/** La aspiración de un motor callado; a uno que traga fuerte, el micrófono no necesita acercarse tanto. */
const ASPIRA_POCO = 0.09;

/** Lo que suena de cada capa en un motor que aspira con fuerza `aspira`. La que está sola gana aunque esté apagada, y suena a su nivel sin importar el micrófono. */
export function mezclaCapas(m: Mesa, aspira = ASPIRA_POCO): NivelCapas {
  const suyo = MICROFONOS[m.microfono].capas;
  const mic = { ...suyo, aspiracion: Math.max(Math.min(1, suyo.aspiracion), suyo.aspiracion * Math.min(1, ASPIRA_POCO / Math.max(0.01, aspira)) ** 0.7) };
  const r = { ...CAPAS_NORMALES };
  for (const k of CLAVES_CAPA) r[k] = m.sola ? (m.sola === k ? m.nivel[k] : 0) : m.apagadas.includes(k) ? 0 : m.nivel[k] * mic[k];
  return r;
}

export const conMicrofono = (p: Caracter, m: ClaveMicrofono): Caracter => ({ ...p, ...MICROFONOS[m].mueve });
