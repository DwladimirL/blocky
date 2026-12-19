// Topes de la malla por pieza (`PA-21`, D-95, D-100). Propuestos por BL-T11-MALLA con la medida de `tests/medidas/pa21/` (node tests/medidas/pa21/correr.cjs,
// Chromium del contenedor, 4 núcleos); el iPad de referencia (D-83) los confirma en BL-F11-VIVO. Son constantes: cambiarlos no cambia ningún contrato.

/**
 * Más triángulos que esto por pieza y la operación no se aplica (`no-cabe`). Lo fija `validarMalla` al soltar. Con la grilla de cajas de BL-T11-T3-CIERRE
 * ya no es cuadrática: 3 072 triángulos 906 → 34 ms (Chromium del contenedor). BL-T11-NUCLEO2 lo sube de 1 536 a 3 072 (decisión del central, 18-dic);
 * `tests/unit/nucleo2-f11/tope.test.ts` mide `validarMalla` a 3 072 en Node. El iPad de referencia (D-83) lo vuelve a medir en BL-F11-VIVO. Un trazo de
 * pincel no pesa (≤ 0,4 ms por cuadro con 3 072) ni los convexos (≤ 0,5 s, no dependen de los triángulos).
 */
export const TOPE_TRIANGULOS_MALLA = 3072;

/**
 * Más convexos que esto por pieza y la física usa el casco convexo con el aviso «choque aproximado». El mismo tope que las esculpidas (`TOPE_CONVEXOS`):
 * VHACD con resolución 64 dio de 1 a 10 convexos en todas las piezas medidas.
 */
export const TOPE_CONVEXOS_MALLA = 12;
