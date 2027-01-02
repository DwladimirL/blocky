// Taller de motores (F21) · «Manejar»: desde dónde se oye según lo que se mira. Puro.
import type { ClaveMicrofono } from '../capas';
import { CAMARAS, type ClaveCamara } from './oido';

/** Pegado al motor se oye el metal; adentro, el escape si van abajo las ventanas, y todo más grave si van arriba; persiguiéndolo, el escape. */
export function seOyeDesde(ventanas: 'arriba' | 'abajo', modo: 'completa' | 'desnuda' | 'motor', lado: 'adentro' | 'cofre' | 'atras'): { camara: ClaveCamara; microfono: ClaveMicrofono } {
  const camara: ClaveCamara = modo === 'motor' || (modo === 'completa' && lado === 'cofre') ? 'motor' : modo === 'completa' && lado === 'adentro' && ventanas === 'arriba' ? 'cabina' : 'atras';
  return { camara, microfono: CAMARAS[camara].microfono };
}
