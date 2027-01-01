// Taller de motores (F21, BL-T24-F21) · el recado entre las dos páginas: el juego manda el motor de una pieza a cambiar («Editar motor») y el taller manda uno a poner. Va en `sessionStorage`, que es
// de esta pestaña, para que dos pestañas no se crucen. Nada cambia solo: quien lo toma pregunta o lo ofrece. Solo importa la limpieza, que ya va en la carga inicial del juego (D-210).
import type { MotorPropio } from '../contratos/motor-propio';
import { limpiarMotorPropio } from '../motor-propio/limpiar';

export const CLAVE_RECADO = 'blocky.motores.recado';
/** Con qué se abre `./motores.html` para cambiar el motor del recado; sin eso, el taller abre el suyo de siempre. Va tras `#` y no tras `?`: así la página también abre sin conexión. */
export const ABRE_RECADO = '#editar';
/** Lo más largo que se lee: por encima de un motor con su sonido y su pieza. */
const LARGO_MAX = 12_000;

export interface Recado {
  /** A qué página va: al taller, para cambiarlo; al carro, para ponerlo. */
  para: 'taller' | 'carro';
  /** El motor con su `origen`, si salió de uno guardado en este navegador: el recado nunca sale de él. Quien lo lee lo recibe ya limpio. */
  motor: MotorPropio;
  /** La pieza de donde salió y a la que vuelve; `null`, uno nuevo para tenerlo en la mano. */
  pieza: string | null;
  /** El nombre del vehículo, para decirlo en pantalla. Es texto, nunca HTML. */
  vehiculo: string;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Deja el recado antes de cambiar de página. `false` si este navegador no deja guardar: entonces no se cambia de página y se ofrece «Copiar motor». */
export function dejarRecado(a: Almacen | null, r: Recado): boolean {
  try {
    if (!a) return false;
    const texto = JSON.stringify({ para: r.para, motor: r.motor, pieza: r.pieza, vehiculo: r.vehiculo.slice(0, 80) });
    if (texto.length > LARGO_MAX) return false;
    a.setItem(CLAVE_RECADO, texto);
    return true;
  } catch {
    return false;
  }
}

/** El recado para esta página, o `null`. Sigue ahí: recargar no lo pierde. */
export function verRecado(a: Almacen | null, para: Recado['para']): Recado | null {
  try {
    const texto = a?.getItem(CLAVE_RECADO);
    if (!texto || texto.length > LARGO_MAX) return null;
    const x = JSON.parse(texto) as Partial<Recado> | null;
    if (x?.para !== para || typeof x.vehiculo !== 'string' || (x.pieza !== null && typeof x.pieza !== 'string')) return null;
    const m = limpiarMotorPropio(x.motor);
    return m.ok ? { para, motor: m.motor, pieza: x.pieza, vehiculo: x.vehiculo } : null;
  } catch {
    return null;
  }
}

/** Lo toma y lo borra: el juego, en cuanto lo ofrece; el taller, al salir sin cambiar nada. */
export function tomarRecado(a: Almacen | null, para: Recado['para']): Recado | null {
  const r = verRecado(a, para);
  if (r) {
    try {
      a!.removeItem(CLAVE_RECADO);
    } catch {
      /* si no deja borrar, tampoco dejó guardar */
    }
  }
  return r;
}
