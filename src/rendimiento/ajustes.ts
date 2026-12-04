// Nodo `presupuesto-rendimiento` (BL-MEC, enmienda a D-47): el ajuste «Mecanismos en vivo». Apagado (por defecto), los mecanismos armados a mano
// (corredera, rótula, bisagra hecha con «Unir») se mueven solo en el banco y en el vehículo quedan rígidos: el teléfono no paga su costo. Encendido, se simulan
// y se ven moverse también al probar el vehículo: es para computadoras con potencia de sobra. Se guarda en este navegador; `?mecanismos=vivo` lo enciende
// para esa visita. Puro salvo `localStorage` y `location`, que pueden faltar (Node, pruebas): entonces vale apagado.

const CLAVE = 'blocky.mecanismosEnVivo';

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** ¿Se simulan los mecanismos armados al probar el vehículo (fuera del banco)? */
export function mecanismosEnVivo(): boolean {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mecanismos') === 'vivo') return true;
  return almacen()?.getItem(CLAVE) === '1';
}

/** Enciende o apaga el ajuste en este navegador. */
export function fijarMecanismosEnVivo(si: boolean): void {
  const a = almacen();
  if (!a) return;
  try {
    if (si) a.setItem(CLAVE, '1');
    else a.removeItem(CLAVE);
  } catch {
    // Navegación privada o almacenamiento lleno: el ajuste dura solo esta visita.
  }
}
