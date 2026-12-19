// Arranque · vistas-analisis (F7, BL-T7-CAPAS): botón «Capas», leyendas, túnel y dibujo. Solo leen (D-11): el grafo no cambia.
// El cálculo sale de `src/vistas/` (BL-T7-T2-CIERRE); `?ejemplo=capas-*` lo cambia por el de ejemplo (`ejemplos.ts`).
import { CapasUI } from '../ui/capas';
import { calcularAire, calcularEsfuerzo, calcularFlujo } from '../vistas';
import type { Contexto } from './contexto';

export function registrarCapas(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, medidor, ui, taller, esTactil } = ctx;
  const capas = new CapasUI(raiz, escena, {
    pulsar: (b, fuente) => entrada.pulsarUnaVez(b, fuente),
    contexto: () => {
      const prueba = ctx.prueba;
      return {
        grafo: prueba && ctx.pruebaGrafo ? ctx.pruebaGrafo : modelo.grafo,
        def,
        telemetria: prueba?.telemetria ?? null,
        estado: prueba?.estadoFisico ?? null,
        datosFlujo: { reparto: prueba?.reparto ?? null, ordenes: prueba?.ordenes ?? null, balance: prueba?.balance ?? null, combustible: prueba?.balanceCombustible ?? null },
        causantes: (ctx.diagnostico?.causantes ?? []).flatMap((c) => (c.uid ? [c.uid] : [])),
        fps: medidor.fps,
        fluidezBaja: medidor.fluidezBaja(),
      };
    },
    soltar: () => entrada.soltarTodo(),
    puedeTocarPieza: () => !!ctx.prueba || !taller.hayHojaAbierta,
    esTactil,
    avisar: (t) => ui.aviso(t, 'mal'),
  });
  ctx.capas = capas;
  capas.ponerProveedor({ esfuerzo: calcularEsfuerzo, aire: calcularAire, flujo: calcularFlujo });
}
