// Banderas de la dirección (F12, D-108): encienden una parte del juego que aún no pasó su puerta, sin cambiar nada para quien no la pide.
// Se leen una sola vez en el arranque (`src/main.ts` o su archivo de `src/arranque/`), que pasa el valor como booleano; ningún sistema lee la dirección por su cuenta.
// Solo funciones puras: reciben `location.search` como texto.

/** F12 «interacción»: con `?f12`, la cinta en la paleta, el modo «Escenario», el escenario armado en la prueba y materiales/cinta/objetos en la física. */
export const BANDERA_F12 = 'f12';

/** Valores que apagan una bandera escrita con valor (`?f12=0`). Sin valor (`?f12`) o con cualquier otro, está encendida. */
const VALORES_APAGADO: readonly string[] = ['0', 'false', 'no', 'off'];

/**
 * ¿Está encendida la bandera `nombre` en la parte de búsqueda de la dirección (`location.search`, con o sin `?`)? Encendida con `?f12`, `?f12=1`, `?f12=true`
 * o junto a otras (`?x=2&f12`); apagada si falta o con `?f12=0`, `false`, `no` u `off` (sin distinguir mayúsculas). Si se repite, manda la última. Pura.
 */
export function banderaEncendida(search: string, nombre: string): boolean {
  if (!nombre) return false;
  const valores = new URLSearchParams(search).getAll(nombre);
  if (valores.length === 0) return false;
  const v = valores[valores.length - 1]!.trim().toLowerCase();
  return !VALORES_APAGADO.includes(v);
}
