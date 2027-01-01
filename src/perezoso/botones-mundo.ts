// Lo del mundo que está desde el arranque (F20, BL-T20-PESO): el botón «Mundo» (o «Vía») y los que lo acompañan en la barra y en el HUD, y el aviso de mecanismos rígidos de la prueba.
// La paleta, las hojas y los dos modos (`src/ui/modo-via.ts`, `src/ui/modo-escenario.ts`) llegan al abrirlo.
import { ordenarMenuMasArriba } from '../ui/barra-contextual';
import '../ui/via.css';
import '../ui/modo-escenario.css';

/** El botón de la barra del taller: «Vía» como hoy, o «Mundo» con la bandera `f12` (decisión de BL-P10, aprobada). Pura. */
export function htmlBotonMundo(f12: boolean): string {
  if (!f12)
    return `<button type="button" class="bl-boton bl-boton--planos bl-boton--via" data-via-barra="entrar" data-prueba="boton-via" data-modo-boton="via" aria-label="Vía: arma la vía del tren (V)" title="Vía: arma la vía del tren (V)"><span class="bl-boton__icono bl-via-icono" aria-hidden="true">☷</span><span class="bl-boton__texto">Vía</span></button>`;
  return `<button type="button" class="bl-boton bl-boton--planos bl-boton--via bl-boton--mundo" data-via-barra="entrar" data-prueba="boton-via" data-modo-boton="mundo" aria-label="Mundo: arma la vía y los objetos del mundo (V)" title="Mundo: arma la vía y los objetos del mundo (V)"><span class="bl-boton__icono bl-via-icono" aria-hidden="true">⛰</span><span class="bl-boton__texto">Mundo</span></button>`;
}

/** El texto del aviso de D-78 y D-178: cuántos mecanismos quedan rígidos en esta prueba y qué hacer. `porSoltar`: son de un plano de antes. Vacío si ninguno. */
export function textoAvisoRigidos(n: number, porSoltar = false): string {
  if (n <= 0) return '';
  const quedan = `${n} mecanismo${n === 1 ? '' : 's'} queda${n === 1 ? '' : 'n'} rígido${n === 1 ? '' : 's'} en esta prueba`;
  return porSoltar ? `${quedan}: el plano es de antes. En el taller, Más → Soltar los mecanismos.` : `${quedan}. En el taller, toca la pieza para ver por qué.`;
}

export interface AccionesBotonesMundo {
  entrar(): void;
  salir(): void;
  probar(): void;
  /** F8 (cierre de la tanda 4): «Vagones» abre o cierra la hoja «Poner en la vía» del convoy (`src/ui/convoy.ts`). */
  tren(): void;
}

export class BotonesMundo {
  private readonly botonEntrar: HTMLButtonElement;
  private readonly avisoRigidos: HTMLElement;

  /** `abierto`: la pestaña Vía está a la vista. */
  constructor(raiz: HTMLElement, f12: boolean, acciones: AccionesBotonesMundo, private readonly abierto: () => boolean) {
    const barra = raiz.querySelector<HTMLElement>('.bl-barra')!;
    // «Vía» en la barra del taller, junto a Planos (mismo botón; ícono de dos rieles con traviesas).
    // F12 (BL-T12-MODO): con `f12` el mismo botón se llama «Mundo» (sigue en 12 entradas) y abre el taller del mundo con las pestañas Vía · Objetos.
    barra.querySelector('[data-accion="planos"]')!.insertAdjacentHTML('beforebegin', htmlBotonMundo(f12));
    // BL-VR-11: el botón pasa al menú «Más» de arriba (primer nivel de vuelta a 12); con la tecla V sigue igual.
    if (typeof document !== 'undefined' && document.body) ordenarMenuMasArriba(document);
    barra.querySelector('.bl-marca')!.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-via-volver" data-via-barra="salir" data-prueba="via-volver" hidden aria-label="Volver al taller" title="Volver al taller (V)">◀</button>`,
    );
    barra.querySelector('[data-accion="probar"]')!.insertAdjacentHTML(
      'afterend',
      `<button type="button" class="bl-boton bl-boton--primario bl-via-probar" data-via-barra="probar" data-prueba="via-probar" hidden title="Probar en la vía: el tren sale del principio de la vía">Probar<span class="bl-via-probar__largo"> en la vía</span> ▶</button>`,
    );
    barra.querySelector('[data-via-barra="probar"]')!.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-via-vagones" data-via-barra="tren" data-prueba="via-vagones" hidden title="Vagones: engancha creaciones guardadas detrás de la tuya" aria-label="Vagones: engancha creaciones guardadas detrás de la tuya">Vagones</button>`,
    );
    this.botonEntrar = barra.querySelector('[data-via-barra="entrar"]')!;
    barra.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-via-barra]');
      if (!b) return;
      const a = b.dataset.viaBarra;
      if (a === 'entrar') acciones.entrar();
      else if (a === 'salir') acciones.salir();
      else if (a === 'probar') acciones.probar();
      else if (a === 'tren') acciones.tren();
    });
    // El botón Vía también en el HUD de la prueba (BL-P6: entrar desde la prueba).
    const filaHud = raiz.querySelector<HTMLElement>('.bl-hud__fila');
    filaHud?.querySelector('[data-accion="reiniciar"]')?.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-hud__boton bl-via-hud" data-prueba="hud-via" title="Vía: vuelve a armar la vía (V)" aria-label="Vía"><span class="bl-via-icono" aria-hidden="true">☷</span></button>`,
    );
    raiz.querySelector('[data-prueba="hud-via"]')?.addEventListener('click', () => acciones.entrar());
    // D-78: el aviso de mecanismos rígidos, bajo la fila del HUD.
    filaHud?.insertAdjacentHTML('afterend', `<p class="bl-aviso-rigidos" data-prueba="aviso-rigidos" role="status" hidden></p>`);
    this.avisoRigidos = raiz.querySelector('[data-prueba="aviso-rigidos"]')!;
  }

  /** El botón «Vía» (o «Mundo») vive en «Más», en el taller y en la prueba (F19). El del HUD queda para el teléfono, que en la prueba esconde la barra con «Más» (`marchas.css`). */
  fijarModoJuego(modo: 'taller' | 'manejo'): void {
    if (!this.abierto()) this.botonEntrar.hidden = false;
    if (modo !== 'manejo') this.mostrarAvisoRigidos(0);
  }

  /** El aviso de D-78 en el HUD de la prueba: `n` mecanismos rígidos (0 lo esconde). */
  mostrarAvisoRigidos(n: number, porSoltar = false): void {
    const t = textoAvisoRigidos(n, porSoltar);
    this.avisoRigidos.textContent = t;
    this.avisoRigidos.hidden = !t;
  }
}
