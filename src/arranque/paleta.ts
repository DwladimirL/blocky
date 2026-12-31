// Arranque · F18 (nodo `paleta-piezas`, D-166): Ctrl + F lleva al buscador de la paleta que se ve (la del taller o la de la mesa) y la estrella de la pieza en la mano la suma a
// las favoritas. La paleta del taller la arma `Interfaz` y la de la mesa, `PantallaDeMesa`: aquí se unen con la entrada.
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { AVISO_LLENAS, nuevaEstrella, pintarEstrella } from '../ui/paleta';
import type { Contexto } from './contexto';

/** Lo que la paleta comparte con los demás archivos de enganche (`ctx.paleta`). */
export interface PaletaEnJuego {
  /** Lleva el foco al buscador. */
  buscar(): void;
  /** Con un kit abierto, «Mis piezas» no se ve ni sale al buscar. Lo llama el kit al abrirse y al cerrarse. */
  esconderMias(si: boolean): void;
}

export function registrarPaleta(ctx: Contexto): void {
  const { raiz, entrada, ui } = ctx;
  const aLaVista = () => [ui.buscador, ctx.mesa?.buscador].find((b) => b?.aLaVista);
  // F20: con el árbol a la vista, buscar una pieza para poner vuelve a «Piezas».
  const conArbol = () => !!ctx.arbol?.abierto && !raiz.querySelector<HTMLElement>('.bl-paleta')!.hidden;
  const buscar = () => {
    if (conArbol()) ctx.arbol!.cerrar();
    aLaVista()?.enfocar();
  };
  // Con la paleta escondida, Ctrl + F es del navegador.
  entrada.fijarConsultaF18('paleta', (boton) => boton === 'paletaBuscar' && !ctx.prueba && !ctx.modoViaAbierto() && (conArbol() || !!aLaVista()));
  entrada.oirBoton('paletaBuscar', buscar);
  mostrarEnAyuda('paleta');

  // La estrella va en la placa de la mano, antes de su ✕.
  const estrella = nuevaEstrella('bl-paleta-estrella--mano');
  estrella.dataset.prueba = 'mano-estrella';
  raiz.querySelector('[data-mano="soltar"]')?.before(estrella);
  let enMano: string | null = null;
  const pintar = () => {
    const nombre = enMano && ui.buscador.nombreDe(enMano);
    estrella.hidden = !nombre;
    if (enMano && nombre) pintarEstrella(estrella, enMano, nombre, ui.gustos.esFavorita(enMano));
  };
  estrella.addEventListener('click', () => void (enMano && !ui.gustos.alternar(enMano) && ui.aviso(AVISO_LLENAS)));
  ui.gustos.alCambiar(pintar);
  ui.oirPiezaEnMano((id) => {
    enMano = id;
    pintar();
  });

  ctx.paleta = { buscar, esconderMias: (si) => ui.buscador.esconderMias(si) };
}
