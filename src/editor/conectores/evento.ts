// Nodo `encaje-conectores` (F16): el aviso de que dos piezas se unieron o se separaron por sus conectores. Lo oye el sonido.
export const EVENTO_ENCAJE = 'bl:encaje';
export interface DetalleEncaje {
  tipo: 'encaja' | 'separa';
}
