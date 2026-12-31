// El trozo del mundo (F20, BL-T20-PESO): la vía (`via.ts`), los objetos y «Mis escenarios» (`escenario.ts`) y lo que se toca de ellos en la prueba (`src/arranque/toque-prueba.ts`).
// Van juntos porque se abren juntos («Mundo», con sus dos pestañas) y comparten la pantalla. Lo pide `src/arranque/via.ts`.
import type { Contexto } from '../arranque/contexto';
import { registrarToquePrueba } from '../arranque/toque-prueba';
import type { ViaEnJuego } from '../arranque/via';
import type { PestanaMundo } from '../ui/modo-via';
import type { BotonesMundo } from './botones-mundo';
import { convoyDePrueba } from './convoy';
import { crearEscenario } from './escenario';
import { crearVia } from './via';

export function crearMundo(ctx: Contexto, botones: BotonesMundo, pestana: PestanaMundo): ViaEnJuego {
  const via = crearVia(ctx, botones, pestana);
  if (ctx.f12) crearEscenario(ctx);
  registrarToquePrueba(ctx);
  ctx.convoyDePrueba = convoyDePrueba(ctx);
  return via;
}
