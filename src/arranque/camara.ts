// Arranque · cámara del taller (BL-VR-4): botones de enfocar, ver todo, vistas exactas, frente, copiar y pegar; pasan por la entrada como las teclas.
import { CamaraTallerUI } from '../ui/camara-taller';
import type { Contexto } from './contexto';

export function registrarCamara(ctx: Contexto): void {
  const { raiz, entrada, escena, esTactil } = ctx;
  ctx.camaraUI = new CamaraTallerUI(raiz, (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'), escena.zonaReservada);
}
