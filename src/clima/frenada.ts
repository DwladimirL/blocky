// Nodo `clima` (F13, D-118): la frenada ideal con agarre μ, para comprobar que el clima cambia la frenada lo que dice su factor. Pura.
// Modelo de punto: la rueda frena con la fuerza máxima de rozamiento, a = μ·g, desde v hasta 0. Distancia d = v² / (2·μ·g); tiempo t = v / (μ·g).

/** Gravedad con la que se frena, en m/s² (la misma de la física, `GRAVEDAD_OLAS_MS2` de clima.ts y Rapier). */
export const GRAVEDAD_MS2 = 9.81;

/** Distancia de frenada en m desde `velocidadMs` con agarre `mu` (fórmula cerrada). Infinita con μ ≤ 0. */
export function distanciaFrenadaM(velocidadMs: number, mu: number, g = GRAVEDAD_MS2): number {
  if (!(mu > 0)) return Infinity;
  return (velocidadMs * velocidadMs) / (2 * mu * g);
}

/** Tiempo de frenada en s desde `velocidadMs` con agarre `mu`. */
export function tiempoFrenadaS(velocidadMs: number, mu: number, g = GRAVEDAD_MS2): number {
  if (!(mu > 0)) return Infinity;
  return velocidadMs / (mu * g);
}

/**
 * La misma frenada integrada a paso fijo (como `bucle.ts`, Euler semiimplícito), sin la física real: lo que recorre hasta parar.
 * Sirve para ver que la cuenta a paso fijo sigue a la fórmula y al factor del clima. `pasoS` por defecto 1/60 s.
 */
export function frenadaIntegradaM(velocidadMs: number, mu: number, pasoS = 1 / 60, g = GRAVEDAD_MS2): number {
  if (!(mu > 0)) return Infinity;
  let v = velocidadMs;
  let d = 0;
  const a = mu * g;
  for (let i = 0; i < 1e6 && v > 0; i++) {
    const vNueva = Math.max(0, v - a * pasoS);
    // Último paso: solo el tramo hasta parar (trapecio), para no contar un paso entero de más.
    d += ((v + vNueva) / 2) * (vNueva > 0 ? pasoS : v / a);
    v = vNueva;
  }
  return d;
}

/** km/h → m/s. */
export function kmhAMs(kmh: number): number {
  return kmh / 3.6;
}
