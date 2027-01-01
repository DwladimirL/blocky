// Arranque · escenario-armado (F12, BL-T12-CIERRE, D-105/D-110): la banda de avisos de la prueba. El modo «Escenario» (la pestaña «Objetos» de «Mundo») llega con el resto del mundo
// al usarlo (F20, `src/arranque/via.ts` y `src/perezoso/escenario.ts`): hasta entonces `ctx.modoEscenario` es null, como con `?f12=0`.
import { BandaAvisos12 } from '../perezoso/banda-avisos';
import type { Contexto } from './contexto';

export function registrarEscenario(ctx: Contexto): void {
  // La banda va también sin `?f12`: ahí solo dice A6 («La cinta está quieta en esta versión.») al probar un vehículo con Cinta (BL-F12-VIVO 6, `Cinta.md` C8).
  ctx.bandaAvisos = new BandaAvisos12(ctx.raiz);
}
