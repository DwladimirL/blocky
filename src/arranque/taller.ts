// Arranque · editor-construccion: el taller (`src/editor/taller.ts`) y lo que avisa a la interfaz cuando cambia el grafo.
import type { HojaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { diagnosticarTaller } from '../diagnostico/diagnostico';
import { Taller } from '../editor/taller';
import { motoresQueQueman } from '../energia/combustible';
import { consumidoresConFuente, esConsumidor } from '../energia/red';
import { calcularHojaCarro } from '../stats/carro';
import { tienePropulsor } from '../ui/hud-vuelo';
import { ponerChoqueEnStats } from '../ui/modelar/choque-stats';
import type { Contexto } from './contexto';

let ultimaHoja: HojaStats | null = null;
/** La masa del vehículo de la última hoja del taller, en kg: la mesa la muestra sin calcular la hoja otra vez. null sin piezas. */
export const masaDelVehiculoKg = (): number | null => ultimaHoja?.masa.valor ?? null;

/** El diagnóstico del taller con la última hoja. F17: con la mesa abierta no hay: lo que está a medio armar ahí no es una falla del vehículo. En la prueba no hace nada. */
export function diagnosticarEnTaller(ctx: Contexto, g: GrafoVehiculo): void {
  if (!ctx.prueba && ultimaHoja) ctx.mostrarDiag(ctx.taller?.mesaAbierta ? null : diagnosticarTaller(g, ctx.def, ultimaHoja, ctx.golpesUniones));
}

export function registrarTaller(ctx: Contexto): void {
  const { modelo, def, escena, entrada, ui } = ctx;
  const taller = new Taller(modelo, def, escena, {
    alCambiarGrafo: (g) => {
      ctx.capas?.invalidar();
      const conFuente = consumidoresConFuente(g, def);
      const hoja = calcularHojaCarro(g, def);
      ultimaHoja = hoja;
      // En el taller el diagnóstico es un estimado sin simular; en la prueba lo da la telemetría (el bucle).
      diagnosticarEnTaller(ctx, g);
      ui.mostrarHoja(hoja, {
        piezas: g.piezas.length,
        sinEnergia: g.piezas.filter((p) => esConsumidor(p.tipo, def) && !conFuente.has(p.uid)).length,
        // F18: lo suelto lo dice su propia línea, con lo que pesa y «Verlas» (`src/ui/sueltas.ts`).
        sueltas: 0,
        conPropulsor: tienePropulsor(g, def),
        conMotor: motoresQueQueman(g, def).length > 0,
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
