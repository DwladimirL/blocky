// Transmisión · el cardán: el tubo que lleva la fuerza de la caja al diferencial. Se rompe si lo tuercen de más o si gira tan rápido que latiguea. Puro.
import { MATERIALES_CARDAN, type ConfigTransmision } from './tipos';

type Tubo = Pick<ConfigTransmision, 'cardanMaterial' | 'cardanDiametroMm' | 'cardanParedMm' | 'cardanLargoM'>;

function seccion(t: Tubo) {
  const R = t.cardanDiametroMm / 2000;
  const r = Math.max(0, R - t.cardanParedMm / 1000);
  return { R, areaM2: Math.PI * (R * R - r * r), polarM4: (Math.PI / 2) * (R ** 4 - r ** 4) };
}

/** Los extremos y las juntas bajan la velocidad crítica respecto al tubo ideal: 0,88 cuadra con una tabla publicada de cardanes de acero y aluminio (ver la prueba). */
const JUNTAS = 0.88;

/** Vueltas a las que el tubo entra en resonancia y latiguea. Baja con el cuadrado del largo; sube con el diámetro. */
export function velocidadCriticaRpm(t: Tubo): number {
  const m = MATERIALES_CARDAN[t.cardanMaterial];
  const { areaM2, polarM4 } = seccion(t);
  const hz = (Math.PI / 2 / t.cardanLargoM ** 2) * Math.sqrt((m.elasticidadPa * polarM4) / 2 / (m.densidadKgM3 * areaM2));
  return hz * 60 * JUNTAS;
}

/** Par que lo tuerce hasta el límite del material. */
export function parCardanNm(t: Tubo): number {
  const { R, polarM4 } = seccion(t);
  return (MATERIALES_CARDAN[t.cardanMaterial].aguantaPa * polarM4) / R;
}

/** Grados que se tuerce, como un resorte, con ese par. */
export function torsionGrados(t: Tubo, parNm: number): number {
  return ((parNm * t.cardanLargoM) / (MATERIALES_CARDAN[t.cardanMaterial].torsionPa * seccion(t).polarM4)) * (180 / Math.PI);
}

export const masaCardanKg = (t: Tubo): number => seccion(t).areaM2 * t.cardanLargoM * MATERIALES_CARDAN[t.cardanMaterial].densidadKgM3 + 1.5 * (t.cardanDiametroMm / 76) ** 2;
/** Las dos juntas del cardán. */
export const EFICIENCIA_CARDAN = 0.99;
