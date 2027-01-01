// Arranque · F9 (cierre de la tanda 3): el taller unificado. La selección única vive en el editor (`taller.sel`); la barra contextual y su placa la leen,
// el gizmo se dibuja en la escena con el `EstadoGizmo` del editor y su gesto pasa por la entrada (`gizmo.ts`). Esc y «◀ Taller» son `subirNivel`.
import { accionesF20Para, piezasDe, type IdAccionF20, type Seleccion } from '../contratos/seleccion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { masaDePiezasKg } from '../ensambles/guardar';
import { CapaSubelementos } from '../render/subelementos';
import { seleccionDePiezas } from '../editor/seleccion';
import { conVerYRelacionar, type DatosBarra } from '../ui/barra-contextual';
import { pintarVer } from '../ui/ver';
import type { Contexto } from './contexto';

interface FilaDePrueba {
  prueba: string;
  /** El botón que la hace. */
  boton: string;
  texto: (puesto: boolean) => string;
  puesto: (b: HTMLElement) => boolean;
  /** Cuándo sale; sin esto, siempre. */
  va?: () => boolean;
  hacer?: (b: HTMLElement) => void;
}

/**
 * F19 (`Marchas.md`, primer nivel al manejar): «Gráficas», «Sonido» y «Viento» en el menú «Más» mientras se prueba, para que sus botones no ocupen la pantalla. Cada fila toca el botón de siempre
 * (`src/ui/telemetria.ts`, `src/audio/registro.ts`), que en la prueba está escondido; en el teléfono siguen a la vista. Repetirla no pone las filas dos veces.
 */
export function ponerMasDePrueba(doc: Document | undefined = globalThis.document): void {
  if (!doc) return;
  const menu = doc.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  const mas = doc.querySelector<HTMLElement>('[data-prueba="primeros-mas"]');
  if (!menu || !mas || 'filasDePrueba' in menu.dataset) return;
  menu.dataset.filasDePrueba = '';
  const filas = [
    { prueba: 'mas-graficas', boton: '.bl-telemetria__boton', texto: () => 'Gráficas', puesto: (b: HTMLElement) => b.getAttribute('aria-expanded') === 'true' },
    { prueba: 'mas-silencio', boton: '.bl-sonido__boton', texto: (si: boolean) => (si ? 'Sonido encendido' : 'Sonido apagado'), puesto: (b: HTMLElement) => /encendido/.test(b.getAttribute('aria-label') ?? '') },
    { prueba: 'mas-viento', boton: '.bl-sonido__viento', texto: (si: boolean) => (si ? 'Viento encendido' : 'Viento apagado'), puesto: (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true' },
    // F24 (M20): con «Nitro» a la vista, la cámara de las piezas cámara se cambia desde aquí. Su botón se aprieta con una tecla: escondido no recibe el dedo.
    { prueba: 'mas-camara', boton: '.bl-boton--camara', texto: () => 'Cámara siguiente', puesto: () => false, va: () => doc.querySelector('#bl-app')?.hasAttribute('data-nitro') === true, hacer: (b: HTMLElement) => b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })) },
  ].map((f: FilaDePrueba) => {
    const fila = doc.createElement('button');
    fila.type = 'button';
    fila.className = 'bl-pp-mas__item bl-mas-prueba';
    fila.setAttribute('role', 'menuitemcheckbox');
    fila.dataset.prueba = f.prueba;
    const pintar = () => {
      const b = doc.querySelector<HTMLElement>(f.boton);
      const si = !!b && f.puesto(b);
      fila.hidden = !!f.va && !(b && f.va());
      fila.setAttribute('aria-checked', String(si));
      fila.textContent = f.texto(si);
    };
    fila.addEventListener('click', () => {
      const b = doc.querySelector<HTMLElement>(f.boton);
      if (b && f.hacer) f.hacer(b);
      else b?.click();
      menu.hidden = true;
      mas.setAttribute('aria-expanded', 'false');
      pintar();
    });
    return { fila, pintar };
  });
  // Solo están en la prueba, y de primeras: el menú, al abrir, pone el foco en su primer botón, que debe verse.
  const pintarTodas = () => {
    if (doc.querySelector<HTMLElement>('#bl-app')?.dataset.modo === 'manejo') menu.prepend(...filas.map((f) => f.fila));
    else filas.forEach((f) => f.fila.remove());
    filas.forEach((f) => f.pintar());
  };
  // Antes de que el menú se abra: el sonido también se apaga con Mayús + M.
  mas.addEventListener('click', pintarTodas, { capture: true });
  pintarTodas();
}

/**
 * F20 y F22 (`Seleccion.md` v9 y v10): cuáles de las dos salen. «Ver», con piezas elegidas; «Relacionar», con una pieza o lo unido (un conjunto también se mueve entero), fuera de la mesa.
 * Con un punto o una cara elegidos no sale ninguna: ahí se moldea. Pura.
 */
export function listasF20(tipo: Seleccion['tipo'], o: { parte: boolean; conjunto: boolean; enMesa: boolean; hayVer: boolean; hayRelacionar: boolean }): IdAccionF20[] {
  if (tipo === 'nada' || tipo === 'punto' || o.parte) return [];
  const r: IdAccionF20[] = o.hayVer ? ['ver'] : [];
  if (o.hayRelacionar && !o.enMesa && (tipo !== 'varias' || o.conjunto)) r.push('relacionar');
  return r;
}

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
  // Sin lo que otros nodos le suman después a lo elegido (separar, rígida al manejar, sueltas): a una parte de un conjunto no se le hace nada de eso.
  const mostrarSola = ui.mostrarSeleccion.bind(ui);
  let eraParte = false;
  /** BL-T20-ARREGLOS (H1): parte de un conjunto, elegida en el árbol: se mira («Ver»), se pinta en el panel y se abre su conjunto en la mesa. false: no es el caso. */
  function pintarParte(): boolean {
    const parte = taller.sel.parteDe;
    if (parte && !eraParte) ui.mostrarSeleccion(null);
    eraParte = parte !== null;
    ui.inspector.soloMirar = eraParte;
    if (!parte) return false;
    const seleccion = seleccionDePiezas(taller.sel.miradas);
    const listas = listasF20(seleccion.tipo, { parte: false, conjunto: false, enMesa: false, hayVer: ctx.ver !== null, hayRelacionar: false });
    const acciones = conVerYRelacionar(taller.sel.acciones(), accionesF20Para(taller.sel.miradas, modelo.vista as GrafoVehiculo, { f20: { listas } }));
    mostrarSola({ seleccion, acciones, nombre: taller.sel.nombre(), detalle: parte.texto, ancla: null });
    return true;
  }
  /** Cambió lo elegido, el grafo o la herramienta abierta: la barra, la placa y la entrada (flechas de lo elegido o de la cámara) se ponen al día. */
  function pintarSeleccion(): void {
    const s = taller.sel.seleccion;
    const hay = s.tipo !== 'nada';
    // F10 (D-90, `EncajeSuperficie.md` ES5): con una pieza por colocar apoyada en una cara, las flechas la deslizan por la cara (no mueven la cámara).
    entrada.fijarHaySeleccion((hay || taller.hayCandidataEnSuperficie) && !ctx.prueba && !ctx.modoViaAbierto());
    ctx.alPintarSeleccion();
    camaraUI.fijarHaySeleccion(hay);
    if (pintarParte()) return void (firmaAncla = '');
    if (!hay) ui.mostrarSeleccion(null);
    else {
      const parte = !!taller.sel.subelemento;
      // F11 (BL-T11-HOJAS): con un subelemento, las acciones de su clase.
      const suyas = (parte ? taller.sel.accionesMoldear({ listas: taller.modelarF11.listasF11() }) : taller.sel.acciones()) as ReturnType<typeof taller.sel.acciones>;
      const listas = listasF20(s.tipo, { parte, conjunto: taller.sel.conjunto !== null, enMesa: taller.mesaAbierta !== null, hayVer: ctx.ver !== null, hayRelacionar: ctx.relacionar !== null });
      const acciones = conVerYRelacionar(suyas, accionesF20Para(taller.sel.piezas, modelo.vista as GrafoVehiculo, { f20: { listas } }));
      ui.mostrarSeleccion({ seleccion: s, acciones, parte, nombre: taller.sel.nombre(), detalle: detalleSeleccion(), ancla: anclaBarra(), pasoGiroGrados: taller.pasoGiroGrupoGrados, pasoMoverM: taller.pasoMoverGrupoM, todo: taller.sel.esTodo });
    }
    firmaAncla = '';
  }
  ctx.pintarSeleccion = pintarSeleccion;

  // F11 (BL-T11-SUBSEL, `Seleccion.md` v4): con Modelar abierto sobre una pieza con malla, sus aristas, sus vértices y lo elegido (vértice, arista o cara)
  // se dibujan encima; durante el arrastre del gizmo, la malla como quedaría. `data-sub` y `data-n` en el lienzo.
  const capaSub = new CapaSubelementos(escena.scene);
  function pintarSubelementos(): void {
    const enTaller = !ctx.prueba && !ctx.modoViaAbierto();
    const s = taller.sel.seleccion;
    const sub = taller.sel.subelemento;
    const g: GrafoVehiculo = taller.gizmo.grafoPrevia ?? (modelo.vista as GrafoVehiculo);
    const p = enTaller && taller.sel.eligeSubelementos && s.tipo !== 'nada' && 'pieza' in s ? g.piezas.find((x) => x.uid === s.pieza) : undefined;
    capaSub.mostrar(p?.malla ? p : null, p ? sub : null);
    // F11 (`TECLAS_F11`): con Modelar abierta sobre una malla, V/A/C eligen vértice, arista o cara en vez de su uso de siempre.
    entrada.fijarModelarMalla(!!p?.malla);
    const lienzo = escena.lienzo;
    if (sub && p) {
      lienzo.dataset.sub = sub.clase;
      lienzo.dataset.n = String(sub.ids.length);
    } else {
      delete lienzo.dataset.sub;
      delete lienzo.dataset.n;
    }
  }

  taller.sel.escuchar(pintarSeleccion);
  modelo.alCambiar(() => pintarSeleccion());

  // F20 y F22 (D-192): «Ver» abre los modos del panel encima de la barra; «Relacionar», su herramienta.
  ui.barraCtx.fijarAccionPropia('relacionar', () => ctx.relacionar?.abrir());
  ui.barraCtx.fijarVer((cuerpo) => ctx.ver && pintarVer(cuerpo, ctx.ver, taller.sel.miradas, modelo.vista.piezas));
  // El ✕ suelta lo elegido de una vez aunque «Ver» esté abierto; Esc cierra primero «Ver» (`VerYCorte.md`).
  ctx.raiz.addEventListener('click', (e) => (e.target as Element).closest?.('.bl-insp-soltar, .bl-ctx-nom__soltar') && ui.barraCtx.abrirVer(false), true);
  // Cuando ya están los demás: `ctx.ver` llega después, y este Esc va antes que el de todos.
  queueMicrotask(() => {
    ctx.ver?.alCambiar(() => ui.barraCtx.refrescarVer());
    const deAntes = ctx.procesarSeleccionAmplia;
    ctx.procesarSeleccionAmplia = (acciones) => {
      if (!acciones.pulsados.subirNivel || !ui.barraCtx.verAbierto) return deAntes(acciones);
      ui.barraCtx.abrirVer(false);
      return deAntes({ ...acciones, pulsados: { ...acciones.pulsados, subirNivel: false } });
    };
  });

  /** Cada cuadro del taller: el gizmo que pide el editor y, si se movió (cámara o arrastre), la barra junto a él. */
  ctx.cuadroGizmo = () => {
    const enTaller = !ctx.prueba && !ctx.modoViaAbierto();
    escena.mostrarGizmo(enTaller ? taller.estadoGizmo() : null);
    pintarSubelementos();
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
