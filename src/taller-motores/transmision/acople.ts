// Transmisión · entre el motor y la caja: el embrague de disco y el convertidor de par. Puro.
import type { ConfigTransmision } from './tipos';

const RAD_S = Math.PI / 30;
/** Roce del forro y presión del plato. Valores corrientes de un embrague seco de calle; supuestos. */
const ROCE = 0.3;
const PRESION_PA = 0.25e6;
/** El forro ocupa desde este tanto del radio hasta el borde. */
const HUECO = 0.65;

/** Par más grande que pasa el embrague sin patinar: dos caras por disco, a su radio medio. */
export function parEmbragueNm(t: Pick<ConfigTransmision, 'embragueDiametroMm' | 'embragueDiscos'>): number {
  const r = t.embragueDiametroMm / 2000;
  // ∫ μ·p·r·dA entre el radio de adentro y el de afuera.
  return 2 * t.embragueDiscos * ROCE * PRESION_PA * ((2 * Math.PI) / 3) * r ** 3 * (1 - HUECO ** 3);
}

/** Diámetro de disco que pasa ese par con esos discos: el inverso de `parEmbragueNm`. */
export const diametroEmbragueMm = (parNm: number, discos = 1): number => 2000 * Math.cbrt(parNm / (parEmbragueNm({ embragueDiametroMm: 2000, embragueDiscos: discos })));

/** Kilos de metal que se calientan al patinar. */
export const masaEmbragueKg = (t: Pick<ConfigTransmision, 'embragueDiametroMm' | 'embragueDiscos'>): number => 6 * (t.embragueDiametroMm / 240) ** 2 * (0.6 + 0.4 * t.embragueDiscos);
/** Grados a los que el forro se quema. Supuesto. */
export const EMBRAGUE_QUEMA_C = 420;

/**
 * Convertidor: cuánto multiplica el par y cuánta velocidad pide según lo que gira la turbina respecto a la bomba. Son los valores de ejemplo del bloque «Torque Converter»
 * de Simscape Driveline (MathWorks); aquí se toman como los de uno de 280 mm. `k` = velocidad de la bomba entre la raíz de su par, en rad/s/√(N·m).
 */
const RELACION = [0, 0.5, 0.6, 0.7, 0.8, 0.87, 0.92, 0.94, 0.96, 0.97];
const MULTIPLICA = [2.232, 1.5462, 1.4058, 1.2746, 1.1528, 1.0732, 1.0192, 1, 1, 1];
const CAPACIDAD_K = [12.2938, 12.8588, 13.1452, 13.6285, 14.6163, 16.2675, 19.3503, 22.1046, 29.9986, 50];
const CONVERTIDOR_REF_MM = 280;

function interpola(x: number, xs: readonly number[], ys: readonly number[]): number {
  if (x <= xs[0]!) return ys[0]!;
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]!) return ys[i - 1]! + ((ys[i]! - ys[i - 1]!) * (x - xs[i - 1]!)) / (xs[i]! - xs[i - 1]!);
  return ys[ys.length - 1]!;
}

export interface PasoConvertidor {
  /** Par que le quita al motor y par que le da a la caja. Al rodar sin gas los dos cambian de signo. */
  parBombaNm: number;
  parTurbinaNm: number;
  /** Lo que se vuelve calor en el aceite. */
  perdidaW: number;
  eficiencia: number;
}

export function convertidor(diametroMm: number, bombaRpm: number, turbinaRpm: number): PasoConvertidor {
  const wb = Math.max(0, bombaRpm) * RAD_S;
  const wt = Math.max(0, turbinaRpm) * RAD_S;
  // La fuerza del aceite crece con la quinta potencia del diámetro.
  const tamano = (diametroMm / CONVERTIDOR_REF_MM) ** 5;
  const empuja = wb >= wt;
  const alta = Math.max(wb, wt);
  if (alta < 0.1) return { parBombaNm: 0, parTurbinaNm: 0, perdidaW: 0, eficiencia: 0 };
  const sr = Math.min(wb, wt) / alta;
  // Cerca de girar iguales ya casi no hay fuerza: baja a cero en vez de saltar.
  const cerca = sr > 0.97 ? (1 - sr) / 0.03 : 1;
  const par = (alta / interpola(sr, RELACION, CAPACIDAD_K)) ** 2 * tamano * cerca;
  // Al revés (el carro empuja al motor) no multiplica y agarra menos.
  const parBombaNm = empuja ? par : -0.7 * par;
  const parTurbinaNm = empuja ? par * interpola(sr, RELACION, MULTIPLICA) : -0.7 * par;
  const perdidaW = Math.max(0, parBombaNm * wb - parTurbinaNm * wt);
  const entraW = Math.max(parBombaNm * wb, -parTurbinaNm * wt);
  return { parBombaNm, parTurbinaNm, perdidaW, eficiencia: entraW > 0 ? 1 - perdidaW / entraW : 0 };
}

/** Vueltas a las que el motor se queda clavado con el freno puesto y ese par (velocidad de calado). */
export const caladoRpm = (diametroMm: number, parNm: number): number => (CAPACIDAD_K[0]! * Math.sqrt(Math.max(0, parNm) / (diametroMm / CONVERTIDOR_REF_MM) ** 5)) / RAD_S;
/** Diámetro para que un motor de ese par se cale a esas vueltas. */
export const diametroConvertidorMm = (parNm: number, rpm: number): number => CONVERTIDOR_REF_MM * ((parNm * CAPACIDAD_K[0]! ** 2) / (rpm * RAD_S) ** 2) ** 0.2;
