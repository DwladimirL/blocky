// Arranque · F9 (cierre de la tanda 3): el taller unificado. La selección única vive en el editor (`taller.sel`); la barra contextual y su placa la leen,
// el gizmo se dibuja en la escena con el `EstadoGizmo` del editor y su gesto pasa por la entrada (`gizmo.ts`). Esc y «◀ Taller» son `subirNivel`.
import { piezasDe } from '../contratos/seleccion';
import { masaDePiezasKg } from '../ensambles/guardar';
import type { DatosBarra } from '../ui/barra-contextual';
import type { Contexto } from './contexto';

export function registrarBarra(ctx: Contexto): void {
  const { escena, entrada, modelo, def, ui, taller, camaraUI } = ctx;
  taller.ponerProyeccionEjes(() => {
    const e = taller.estadoGizmo();
    return escena.ejesEnPantalla(e?.pivote.posicion ?? [0, 0, 0], e?.pivote.orientacionGrados ?? [0, 0, 0]);
  });
  const formatoKg = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
  /** La línea de detalle de la placa: la masa de lo elegido, con su unidad. */
  /**
   * BL-T10-CIERRE (BL-F10-VIVO 7, `Seleccion.md` S15): qué piezas eran lo elegido cuando se copió (se anota cuando cambia el portapapeles). Mientras lo
   * elegido sea eso mismo, la placa dice «copiada · Pegar la pone donde toques».
   */
  let ultimaCopia: unknown = null;
  let copiadoDe = '';
  function detalleSeleccion(): string {
    const lista = piezasDe(taller.sel.seleccion);
    const uids = new Set(lista);
    if (uids.size === 0) return '';
    const copia = taller.sel.portapapelesGrupo ?? taller.sel.portapapeles;
    const firma = [...lista].sort().join(',');
    if (copia !== ultimaCopia) {
      ultimaCopia = copia;
      copiadoDe = copia ? firma : '';
    }
    const kg = `${formatoKg.format(masaDePiezasKg(modelo.grafo.piezas.filter((p) => uids.has(p.uid)), def))} kg`;
    return copia && copiadoDe === firma ? `${kg} · ${uids.size > 1 ? 'copiadas' : 'copiada'} · Pegar la pone donde toques` : kg;
  }
  /** Dónde flota la barra: el centro del gizmo dibujado y su radio (px); null hasta que el gizmo se dibuje (la barra va al pie de la zona libre). */
  function anclaBarra(): DatosBarra['ancla'] {
    const d = escena.gizmoDibujado;
    return d ? { x: d.centro.x, y: d.centro.y, radioPx: d.radioPx } : null;
  }
  let firmaAncla = '';
  /** Cambió lo elegido, el grafo o la herramienta abierta: la barra, la placa y la entrada (flechas de lo elegido o de la cámara) se ponen al día. */
  function pintarSeleccion(): void {
    const s = taller.sel.seleccion;
    const hay = s.tipo !== 'nada';
    // F10 (D-90, `EncajeSuperficie.md` ES5): con una pieza por colocar apoyada en una cara, las flechas la deslizan por la cara (no mueven la cámara).
    entrada.fijarHaySeleccion((hay || taller.hayCandidataEnSuperficie) && !ctx.prueba && !ctx.modoViaAbierto());
    ctx.alPintarSeleccion();
    camaraUI.fijarHaySeleccion(hay);
    ui.mostrarSeleccion(hay ? { seleccion: s, acciones: taller.sel.acciones(), nombre: taller.sel.nombre(), detalle: detalleSeleccion(), ancla: anclaBarra(), pasoGiroGrados: taller.pasoGiroGrupoGrados, pasoMoverM: taller.pasoMoverGrupoM, todo: taller.sel.esTodo } : null);
    firmaAncla = '';
  }
  ctx.pintarSeleccion = pintarSeleccion;
  taller.sel.escuchar(pintarSeleccion);
  modelo.alCambiar(() => pintarSeleccion());

  /** Cada cuadro del taller: el gizmo que pide el editor y, si se movió (cámara o arrastre), la barra junto a él. */
  ctx.cuadroGizmo = () => {
    const enTaller = !ctx.prueba && !ctx.modoViaAbierto();
    escena.mostrarGizmo(enTaller ? taller.estadoGizmo() : null);
  };
  ctx.seguirGizmo = () => {
    if (ctx.prueba || ctx.modoViaAbierto() || taller.sel.seleccion.tipo === 'nada') return;
    const a = anclaBarra();
    const firma = a ? `${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.radioPx)}` : '';
    if (firma === firmaAncla) return;
    firmaAncla = firma;
    ui.colocarBarra(a);
  };
}
