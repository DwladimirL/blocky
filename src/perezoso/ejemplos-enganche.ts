// Los ejemplos al arrancar (F20, BL-T20-PESO): las cifras y los botones del taller recién abierto y, si la dirección pide uno (`?ejemplo=…`), ese vehículo.
import type { Contexto } from '../arranque/contexto';
import { calcularHojaCarro } from '../stats/carro';
import { crearTrozo } from './cargador';

export const trozoEjemplos = crearTrozo('los kits y ejemplos', () => import('./ejemplos'), true);

export const ejemploPedido = (busqueda: string): string | null => new URLSearchParams(busqueda).get('ejemplo');

/** `main.ts` ya trajo el trozo si la dirección pide un ejemplo. */
export function registrarEjemplos(ctx: Contexto): void {
  const { modelo, def, ui } = ctx;
  ui.mostrarHoja(calcularHojaCarro(modelo.grafo, def), { piezas: 0, sinEnergia: 0, sueltas: 0 });
  const ejemplo = ejemploPedido(location.search);
  if (ejemplo) {
    const m = trozoEjemplos.siEsta();
    if (m) m.registrarEjemploPedido(ctx, ejemplo);
    else ui.aviso('No se pudo cargar el ejemplo: revisa la conexión y ábrelo en «Más» · Kits y ejemplos.', 'mal');
  }
  ui.habilitarDeshacer(false, false);
  ui.fijarModo('taller');
  ctx.modoViaUI.fijarModoJuego('taller');
}
