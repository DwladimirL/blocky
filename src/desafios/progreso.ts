// Nodo `desafios` · el progreso entre visitas (BL-MJ-8): estado de cada reto (Logrado · Falta · Sin intentar) y su mejor cifra, en `localStorage`.
// Puro salvo `leerProgreso`/`guardarProgreso`, que reciben el almacén (en las pruebas, uno en memoria). Un progreso roto se ignora: empieza de cero.
import { erroresDeProgreso, esMejor, type Desafio, type ProgresoDesafio, type ProgresoDesafios, type ResultadoIntento } from '../contratos/desafios';

export const CLAVE_PROGRESO = 'blocky.desafios.progreso';

/** Lo mínimo de `Storage`. */
export type Almacen = Pick<Storage, 'getItem' | 'setItem'>;

export function progresoVacio(): ProgresoDesafios {
  return { version: 1, retos: [] };
}

/** El progreso de un reto (sin intentar si no hay nada guardado). */
export function progresoDe(p: ProgresoDesafios, d: Desafio): ProgresoDesafio {
  return p.retos.find((r) => r.desafio === d.id) ?? { desafio: d.id, estado: 'sin-intentar', mejor: null, unidad: d.condicion.unidad, intentos: 0 };
}

/**
 * Suma un intento. «Logrado» se queda aunque después falte. La mejor cifra es la de la magnitud del reto (la del requisito no cuenta: una creación
 * liviana de «Llevar 500 kg» no tiene distancia que guardar).
 */
export function sumarIntento(p: ProgresoDesafios, d: Desafio, r: ResultadoIntento): ProgresoDesafios {
  const previo = progresoDe(p, d);
  const delReto = r.alcanzada.unidad === d.condicion.unidad && r.alcanzada.valor !== null;
  const mejor = delReto && esMejor(d.condicion.comparacion, r.alcanzada.valor!, previo.mejor) ? r.alcanzada.valor : previo.mejor;
  const nuevo: ProgresoDesafio = {
    desafio: d.id,
    estado: previo.estado === 'logrado' || r.estado === 'logrado' ? 'logrado' : 'falta',
    mejor,
    unidad: d.condicion.unidad,
    intentos: previo.intentos + 1,
  };
  return { version: 1, retos: [...p.retos.filter((x) => x.desafio !== d.id), nuevo] };
}

export function leerProgreso(almacen: Almacen | null): ProgresoDesafios {
  try {
    const texto = almacen?.getItem(CLAVE_PROGRESO);
    if (!texto) return progresoVacio();
    const x: unknown = JSON.parse(texto);
    return erroresDeProgreso(x).length === 0 ? (x as ProgresoDesafios) : progresoVacio();
  } catch {
    return progresoVacio();
  }
}

/** Guarda; devuelve false si el navegador no deja (modo privado lleno): el progreso sigue en memoria esta visita. */
export function guardarProgreso(almacen: Almacen | null, p: ProgresoDesafios): boolean {
  try {
    if (!almacen) return false;
    almacen.setItem(CLAVE_PROGRESO, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
