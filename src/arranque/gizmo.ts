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
  conectarGestoGizmo(gestoGizmo, escena.lienzo, window);
  // Las pestañas y el ✕ de las hojas de Modelar, Conectar y Ajustar (cabecera común de BL-P7).
  // BL-T10-PASOS: «Más» · Mover de a de lo unido y de varias llega al editor (el paso de las flechas y del asa del gizmo).
  document.addEventListener(EVENTO_PASO_MOVER, (e) => void taller.ponerPasoMoverGrupo((e as CustomEvent<DetallePasoMover>).detail.m));
  document.addEventListener(EVENTO_PESTANA_HOJA, (e) => void taller.elegirPestana((e as CustomEvent<DetallePestanaHoja>).detail.pestana));
  document.addEventListener(EVENTO_CERRAR_HOJA, (e) => {
    const h = (e as CustomEvent<DetalleCerrarHoja>).detail.herramienta;
    if (h === 'boceto') taller.tomarPieza(null);
    else if (taller.sel.herramienta === h) taller.sel.cerrarHerramienta();
  });
}
