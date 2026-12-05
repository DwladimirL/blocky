// Nodo `render-escena` (F7, BL-T7-CAPAS, `CapasAnalisis.md`): de un dato de capa al token con que se dibuja. Puro (sin WebGL ni DOM): lo prueban las pruebas en Node.
// No calcula nada de la capa: recibe el uso, el desvío o el caudal que ya trae el contrato (`src/contratos/vistas.ts`) y elige color, grosor y velocidad del dibujo.
import { colorEsfuerzo } from '../contratos/vistas';

/** Los tokens de la rampa de esfuerzo, de menos a más uso; los dos últimos son los del diagnóstico. */
export const RAMPA_ESFUERZO = ['esfuerzo-bajo', 'esfuerzo-1', 'esfuerzo-2', 'esfuerzo-3', 'diag-cerca', 'diag-pasado'] as const;
export type TokenTramoEsfuerzo = (typeof RAMPA_ESFUERZO)[number] | 'esfuerzo-sin-dato';

/** Ancho de cada tramo de la rampa bajo el amarillo, en fracción de uso (20 %). */
export const TRAMO_ESFUERZO = 0.2;

/**
 * El token de una pieza según su uso: la mezcla de `colorEsfuerzo` (azul → amarillo, `t` = uso ÷ 0,8) cuantizada en cuatro tramos de 20 %
 * (`esfuerzo-bajo`, `-1`, `-2`, `-3`); desde 80 % el amarillo y desde 100 % el rojo, exactamente donde los pone el diagnóstico (`nivelDeUso`).
 * Sin dato (null, NaN o negativo): `esfuerzo-sin-dato`.
 */
export function tramoEsfuerzo(uso: number | null): TokenTramoEsfuerzo {
  const c = colorEsfuerzo(uso);
  if (c.desde === c.hasta) return c.desde;
  const i = Math.min(3, Math.max(0, Math.floor(c.t * 4 + 1e-9)));
  return RAMPA_ESFUERZO[i]!;
}

/** Desde qué uso la pieza lleva contorno grueso y etiqueta con su % (el umbral amarillo del diagnóstico). */
export function esfuerzoConEtiqueta(uso: number | null): boolean {
  return colorEsfuerzo(uso).nivel !== null;
}

/** Tokens de las líneas de aire por desvío: poco (0–0,33), medio (0,33–0,66), mucho (0,66–1). */
export const TOKENS_AIRE = ['aire-0', 'aire-1', 'aire-2'] as const;
export type TokenAire = (typeof TOKENS_AIRE)[number];

export function tramoAire(desvio: number): TokenAire {
  if (!(desvio >= 1 / 3)) return 'aire-0';
  if (desvio < 2 / 3) return 'aire-1';
  return 'aire-2';
}

/**
 * Velocidad con que corren las rayas de una línea de aire, en m/s del dibujo, para el aire a `kmh`. Proporcional a la del aire (`TODO(spec)` de
 * `CapasAnalisis.md`, la fija este bloque): 1/15 de la real, que a 100 km/h da 1,85 m/s y se sigue con la vista. 0 sin aire.
 */
export const ESCALA_VELOCIDAD_AIRE = 1 / 15;
export function velocidadRayasAire(kmh: number): number {
  return Number.isFinite(kmh) && kmh > 0 ? (kmh / 3.6) * ESCALA_VELOCIDAD_AIRE : 0;
}

/**
 * El tercio de caudal de un tramo dentro de su unidad (`TODO(spec)` de `CapasAnalisis.md`, lo fija este bloque): 0 quieto; 1 hasta un tercio del
 * caudal más alto de esa unidad en la red; 2 hasta dos tercios; 3 por encima. Más caudal, rayas más gruesas y más rápidas.
 */
export function tercioCaudal(caudal: number, maximo: number): 0 | 1 | 2 | 3 {
  if (!(caudal > 0)) return 0;
  if (!(maximo > 0)) return 3;
  const f = caudal / maximo;
  if (f <= 1 / 3 + 1e-9) return 1;
  if (f <= 2 / 3 + 1e-9) return 2;
  return 3;
}

/** Grosor de las rayas (px) y velocidad (m/s del dibujo) por tercio de caudal. */
export const GROSOR_FLUJO_PX: Record<1 | 2 | 3, number> = { 1: 2, 2: 3, 3: 4 };
export const VELOCIDAD_FLUJO_MS: Record<1 | 2 | 3, number> = { 1: 0.35, 2: 0.7, 3: 1.1 };

/** El caudal más alto de cada unidad en una lista de tramos (para los tercios). */
export function maximosPorUnidad(tramos: readonly { caudal: number; unidad: 'W' | 'L/h' }[]): Record<'W' | 'L/h', number> {
  const m = { W: 0, 'L/h': 0 };
  for (const t of tramos) if (Number.isFinite(t.caudal)) m[t.unidad] = Math.max(m[t.unidad], t.caudal);
  return m;
}

/**
 * Cuántas líneas de aire pedir según la fluidez (criterio 7): todas con la meta o sin medir; por debajo, en proporción a los FPS, nunca menos que `minimo`.
 */
export function lineasSegunFluidez(fps: number, meta: number | null, todas: number, minimo: number): number {
  if (meta === null || !(fps > 0) || fps >= meta) return todas;
  return Math.max(minimo, Math.min(todas, Math.floor((todas * fps) / meta)));
}
