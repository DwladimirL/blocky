// Arranque · F20, D-189, D-191 (nodo `materiales-estudio`): los materiales de estudio del taller y la sección «Aspecto» del panel.
import { seccionAspecto } from '../ui/aspecto';
import type { Contexto } from './contexto';

/** Lo que el aspecto comparte con los demás archivos de enganche (`ctx.aspecto`). */
export interface AspectoEnJuego {
  /** El taller se ve con los materiales de estudio. Apagado, con el dibujo de siempre. */
  readonly encendido: boolean;
}

export function registrarAspecto(ctx: Contexto): void {
  const { escena, modelo } = ctx;
  escena.tallerEnElMundo = () => ctx.modoViaAbierto();
  ctx.aspecto = {
    get encendido() {
      return escena.ambienteDelTaller === 'estudio';
    },
  };
  ctx.secciones.registrar(
    seccionAspecto(ctx.def, (uids, cambios) =>
      // El color nuevo y el contorno, en un solo dibujo.
      escena.deUnaVez(() => {
        escena.verColorDeLoElegido();
        modelo.fijarAspecto(uids, cambios);
      }),
    ),
  );
  const repintar = () => escena.repintarEstudio();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repintar);
  new MutationObserver(repintar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });
}
