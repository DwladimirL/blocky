// Arranque · editor-construccion: el taller (`src/editor/taller.ts`) y lo que avisa a la interfaz cuando cambia el grafo.
import { diagnosticarTaller } from '../diagnostico/diagnostico';
import { Taller } from '../editor/taller';
import { esMotorCilindros } from '../energia/combustible';
import { consumidoresConFuente, esConsumidor } from '../energia/red';
import { calcularHojaCarro } from '../stats/carro';
import { tienePropulsor } from '../ui/hud-vuelo';
import { ponerChoqueEnStats } from '../ui/modelar/choque-stats';
import type { Contexto } from './contexto';

export function registrarTaller(ctx: Contexto): void {
  const { modelo, def, escena, entrada, ui } = ctx;
  const taller = new Taller(modelo, def, escena, {
    alCambiarGrafo: (g) => {
      ctx.capas?.invalidar();
      const conFuente = consumidoresConFuente(g, def);
      const hoja = calcularHojaCarro(g, def);
      // En el taller el diagnóstico es un estimado sin simular; en la prueba lo da la telemetría (el bucle).
      if (!ctx.prueba) ctx.mostrarDiag(diagnosticarTaller(g, def, hoja, ctx.golpesUniones));
      ui.mostrarHoja(hoja, {
        piezas: g.piezas.length,
        sinEnergia: g.piezas.filter((p) => esConsumidor(p.tipo, def) && !conFuente.has(p.uid)).length,
        sueltas: modelo.sueltas().length,
        conPropulsor: tienePropulsor(g, def),
        conMotor: g.piezas.some((p) => esMotorCilindros(p.tipo, def)),
      });
      // F11 (BL-T11-ARREGLOS, `Malla.md` MC4): «Choque» en los stats cuando hay piezas con malla.
      if (typeof document !== 'undefined') ponerChoqueEnStats(document, g);
      ui.habilitarDeshacer(modelo.puedeDeshacer(), modelo.puedeRehacer());
    },
    alVistaPrevia: (v) => {
      ui.mostrarVistaPrevia(v);
      ctx.alCambiarCandidata();
    },
    alAviso: (t) => ui.aviso(t),
    alCambiarPiezaEnMano: (p) => ui.marcarHerramienta(p),
    alPulsarAccion: (accion) => entrada.pulsarUnaVez(accion),
  });
  // F12 (BL-T12-ARREGLOS 1): Forma con fricción y rebote solo con `?f12`.
  taller.materialConContacto = ctx.f12;
  ctx.taller = taller;
  taller.refrescar();
}
