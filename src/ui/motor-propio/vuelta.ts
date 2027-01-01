// F24 (M16) · irse al taller de motores y volver al mismo carro. Va en la carga inicial: el arranque lo lee antes de ofrecer lo de la última vez.

/** La deja `irA` (`enganche.ts`) al salir con el carro guardado: al volver a esta pestaña se abre tal cual, sin preguntar. */
export const CLAVE_VUELTA = 'blocky.vuelve';
/** La de `src/taller-motores/recado.ts` (una prueba mira que sea la misma): traer ese archivo metería su limpieza en la carga inicial. Aquí solo importa si hay uno; lo lee y lo limpia `recibir`. */
export const CLAVE_DEL_RECADO = 'blocky.motores.recado';

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function sesionDelNavegador(): Almacen | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** ¿Se vuelve del taller de motores? Se pregunta una vez. */
export function seVuelve(a: Almacen | null): boolean {
  try {
    const si = /"para":"carro"/.test(a?.getItem(CLAVE_DEL_RECADO) ?? '') || a?.getItem(CLAVE_VUELTA) === '1';
    a?.removeItem(CLAVE_VUELTA);
    return si;
  } catch {
    return false;
  }
}
