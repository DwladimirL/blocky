// Topes de la malla por pieza (`PA-21`, D-95, D-100). Propuestos por BL-T11-MALLA con la medida de `tests/medidas/pa21/` (node tests/medidas/pa21/correr.cjs,
// Chromium del contenedor, 4 núcleos); el iPad de referencia (D-83) los confirma en BL-F11-VIVO. Son constantes: cambiarlos no cambia ningún contrato.

/**
 * Más triángulos que esto por pieza y la operación no se aplica (`no-cabe`). Lo fija `validarMalla` al soltar, que crece con el cuadrado de los triángulos
 * (busca cruces arista × cara): 768 → 61 ms, 1 152 → 126 ms, 3 072 → 906 ms. Con 1 536, unos 220 ms (sin medir: cuenta cuadrática). Un trazo de pincel no
 * pesa (≤ 0,4 ms por cuadro con 3 072) ni los convexos (≤ 0,5 s, no dependen de los triángulos). Si `validarMalla` busca los cruces con la grilla, el tope
 * puede subir a 3 072 o más (pedido en la entrega).
 */
export const TOPE_TRIANGULOS_MALLA = 1536;

/**
 * Más convexos que esto por pieza y la física usa el casco convexo con el aviso «choque aproximado». El mismo tope que las esculpidas (`TOPE_CONVEXOS`):
 * VHACD con resolución 64 dio de 1 a 10 convexos en todas las piezas medidas.
 */
export const TOPE_CONVEXOS_MALLA = 12;
