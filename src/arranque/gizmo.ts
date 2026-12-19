// Arranque · F9: el gesto del gizmo (pasa por la entrada, `GestoGizmo`) y los eventos de la barra y de las hojas (pestañas, ✕, «Más» · Mover de a).
import { asaPorId } from '../contratos/seleccion';
import { conectarGestoGizmo, GestoGizmo, type EventoGestoGizmo } from '../entrada/entrada';
import { EVENTO_CERRAR_HOJA, EVENTO_PASO_MOVER, EVENTO_PESTANA_HOJA, type DetalleCerrarHoja, type DetallePasoMover, type DetallePestanaHoja } from '../ui/barra-contextual';
import type { Contexto } from './contexto';

export function registrarGizmo(ctx: Contexto): void {
  const { escena, taller } = ctx;
  const gestoGizmo = new GestoGizmo(
    (x, y) => escena.asaBajo(x, y),
    (ev: EventoGestoGizmo) => {
      switch (ev.tipo) {
        case 'empezar':
          if (!taller.empezarArrastreGizmo(ev.asa)) queueMicrotask(() => gestoGizmo.cancelar('puntero'));
          return;
        case 'mover':
        case 'soltar': {
          const centro = escena.gizmoDibujado?.centro;
          const anillo = asaPorId(ev.asa).modo === 'girar' && centro ? { desde: [ev.x - ev.dx, ev.y - ev.dy] as [number, number], pivote: [centro.x, centro.y] as [number, number] } : undefined;
          taller.arrastrarGizmo(ev.dx, ev.dy, anillo);
          if (ev.tipo === 'soltar') taller.soltarGizmo();
          return;
        }
        // Un toque corto sobre un asa no transforma nada; cancelar (dedo fuera, foco perdido, Esc) deja todo donde estaba.
        case 'toque':
        case 'cancelar':
          taller.cancelarGizmo();
          return;
      }
    },
  );
  ctx.gestoGizmo = gestoGizmo;
  // BL-T11-ASAS (`TECLAS_PINCEL_TECLADO`): con la pestaña Pincel abierta, Espacio, [ ] y Mayús + [ ] son del pincel y Tab es del navegador.
  ctx.entrada.fijarConsultaPincel(() => taller.modelarF11.pestanaF11 === 'pincel');
  conectarGestoGizmo(gestoGizmo, escena.lienzo, window);
  // Las pestañas y el ✕ de las hojas de Modelar, Conectar y Ajustar (cabecera común de BL-P7).
  // BL-T10-PASOS: «Más» · Mover de a de lo unido y de varias llega al editor (el paso de las flechas y del asa del gizmo).
  document.addEventListener(EVENTO_PASO_MOVER, (e) => void taller.ponerPasoMoverGrupo((e as CustomEvent<DetallePasoMover>).detail.m));
  // F11 (BL-T11-HOJAS): Forma · Malla · Pincel · Caja de Modelar van a la hoja de F11; las demás, como en F9.
  document.addEventListener(EVENTO_PESTANA_HOJA, (e) => {
    const p = (e as CustomEvent<DetallePestanaHoja>).detail.pestana;
    if (p === 'malla' || p === 'pincel' || p === 'caja' || (p === 'forma' && taller.sel.herramienta === 'modelar')) void taller.elegirPestanaF11(p);
    else void taller.elegirPestana(p);
  });
  // F11: Combinar en la barra con dos piezas moldeables elegidas.
  ctx.ui.barraCtx.fijarAccionesF11(() => taller.modelarF11.accionesBarraF11());
  // F11: el Pincel y la Caja toman el puntero sobre el lienzo antes que la selección y la cámara (en captura); soltar el dedo, salir del área o perder el
  // foco sueltan el trazo y el arrastre (regla de `src/entrada/`).
  const puntero = (tipo: 'bajar' | 'mover' | 'subir' | 'cancelar') => (e: PointerEvent) => {
    if (tipo !== 'subir' && tipo !== 'cancelar' && e.target !== escena.lienzo) return;
    if (taller.modelarF11.punteroF11(tipo, e.clientX, e.clientY, e.isPrimary && e.button <= 0)) {
      e.stopImmediatePropagation();
      if (tipo === 'bajar') e.preventDefault();
    }
  };
  window.addEventListener('pointerdown', puntero('bajar'), true);
  window.addEventListener('pointermove', puntero('mover'), true);
  window.addEventListener('pointerup', puntero('subir'), true);
  window.addEventListener('pointercancel', puntero('cancelar'), true);
  window.addEventListener('blur', () => taller.modelarF11.soltarPunterosF11());
  escena.lienzo.addEventListener('pointerleave', () => taller.modelarF11.soltarPunterosF11());
  document.addEventListener(EVENTO_CERRAR_HOJA, (e) => {
    const h = (e as CustomEvent<DetalleCerrarHoja>).detail.herramienta;
    if (h === 'boceto') taller.tomarPieza(null);
    else if (taller.sel.herramienta === h) taller.sel.cerrarHerramienta();
  });
}
