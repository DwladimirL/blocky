// Nodo `modelo-vehiculo` (F5, D-38): si un nombre se le puede dar a una pieza. Puro: lo usan `ModeloVehiculo.nombrarPieza` y el campo de nombre del taller.
import type { Uid } from '../contratos/comunes';
import { LARGO_MAX_NOMBRE_PIEZA, nombrePiezaBienFormado, nombresDePiezas, normalizarNombre } from '../contratos/nombres';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from './geometria';

export type ResultadoNombre = { ok: true; nombre: string } | { ok: false; motivo: string };

/**
 * ¿Puede la pieza `uid` llamarse `texto`? El nombre se guarda sin espacios en los extremos; no puede estar vacío, pasar de `LARGO_MAX_NOMBRE_PIEZA` caracteres ni
 * repetir el nombre de otra pieza (propio o el de por defecto, ignorando mayúsculas y espacios de más). Los motivos hablan al jugador.
 */
export function comprobarNombrePieza(grafo: GrafoVehiculo, uid: Uid, texto: string, def: BuscarDef): ResultadoNombre {
  const limpio = texto.trim().replace(/\s+/g, ' ');
  if (limpio.length === 0) return { ok: false, motivo: 'El nombre no puede quedar vacío. Escribe uno o deja el de por defecto.' };
  if (limpio.length > LARGO_MAX_NOMBRE_PIEZA) return { ok: false, motivo: `El nombre pasa de ${LARGO_MAX_NOMBRE_PIEZA} caracteres: acórtalo.` };
  if (!nombrePiezaBienFormado(limpio)) return { ok: false, motivo: 'El nombre tiene un carácter que no se puede usar.' };
  const otras = nombresDePiezas(grafo, def);
  for (const [otra, nombre] of otras) {
    if (otra !== uid && normalizarNombre(nombre) === normalizarNombre(limpio)) return { ok: false, motivo: `Ya hay una pieza llamada «${nombre}». Elige otro nombre.` };
  }
  return { ok: true, nombre: limpio };
}
