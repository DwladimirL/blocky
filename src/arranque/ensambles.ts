// Arranque · ensambles (F6, D-48) y «Mis piezas» (F10, D-94): la biblioteca aparte de los planos (su propia base IndexedDB), la pestaña «Ensambles»
// en Planos y en la paleta, y «Guardar como pieza».
import { AlmacenEnsambles } from '../ensambles';
import { BibliotecaEnsambles, pestanasPlanos } from '../ui/biblioteca-ensambles';
import { escucharGuardarComoPieza, EVENTO_PIEZA_GUARDADA } from '../ui/guardar-pieza';
import type { Contexto } from './contexto';

export function registrarEnsambles(ctx: Contexto): void {
  const { raiz, def, modelo, escena, ui, taller } = ctx;
  const ensambles = new AlmacenEnsambles((t) => def(t) !== undefined);
  const cajaPlanos = raiz.querySelector<HTMLElement>('[data-prueba="modal-planos"] .bl-modal__caja')!;
  cajaPlanos.classList.add('bl-planos');
  const biblioteca = new BibliotecaEnsambles(cajaPlanos, ensambles, {
    montar: (id) => {
      ui.cerrarPlanos();
      void taller.elegirEnsamble(id);
    },
    avisar: (t) => {
      ui.aviso(t);
      void taller.refrescarPaletaEnsambles();
    },
  });
  ctx.elegirPestanaPlanos = pestanasPlanos(cajaPlanos, biblioteca);
  taller.usarEnsambles(ensambles, raiz.querySelector<HTMLElement>('.bl-paleta')!, () => {
    void ctx.abrirPlanos().then(() => ctx.elegirPestanaPlanos('ensambles'));
  });
  // F10 (BL-T10-MISPIEZAS, D-94): «Guardar como pieza» escucha `bl:guardar-como-pieza` (lo emite «Guardar como pieza» de la barra o de «Más») y guarda en «Mis piezas».
  escucharGuardarComoPieza({ raiz, almacen: ensambles, grafo: () => modelo.grafo, def, miniatura: () => escena.miniatura(),
    // BL-T11-DEUDA (S17): la silueta de 64 × 48 de lo elegido (sus esquinas en pantalla; `esquinasEnPantalla` la pone `seleccion-amplia.ts` y se llama al abrir la hoja).
    siluetas: (uids) => modelo.grafo.piezas.filter((p) => uids.includes(p.uid)).map((p) => ctx.esquinasEnPantalla(p)).filter((e): e is [number, number][] => !!e),
    aviso: (t) => ui.aviso(t), alGuardar: () => void taller.refrescarPaletaEnsambles() });
  // Cierre de la tanda 6 (`Seleccion.md` v3 S19): guardada la pieza, se suelta lo elegido; la pieza nueva queda primera en «Mis piezas».
  document.addEventListener(EVENTO_PIEZA_GUARDADA, () => taller.sel.elegir({ tipo: 'nada' }));
}
