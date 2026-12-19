// Arranque · rieles (F8, BL-T8-EDITOR-VIA): el modo «Vía», herramienta del mundo sobre el taller (no es un `ModoJuego`). La vía se guarda con el escenario
// en su propia base IndexedDB (`blocky-vias`, aparte de los planos) y va a la prueba por `EscenarioMundo.via`. `?via=ovalo` abre el óvalo del contrato.
import type { EscenarioMundo } from '../contratos/mundo';
import { prepararVia, type Via } from '../contratos/rieles';
import { CUESTA_EJEMPLO, OVALO_EJEMPLO } from '../contratos/ejemplos/rieles';
import { ModoVia } from '../editor/modo-via';
import { DibujoVia } from '../render/via';
import { AlmacenVias, idViaDeEscenario } from '../rieles/almacen';
import { EditorVia } from '../rieles/editor-via';
import { ModoViaUI } from '../ui/modo-via';
import type { Contexto } from './contexto';

/** Lo que las pruebas automáticas leen del modo «Vía» (`depuracion.ts`). */
export interface ViaParaPruebas {
  dibujoVia: DibujoVia;
  cargada: () => Promise<void>;
  guardarYa: () => Promise<void>;
}

export function registrarVia(ctx: Contexto): ViaParaPruebas {
  const { raiz, lienzo, escena, escenario, entrada, modelo, def, ui, taller, camaraUI } = ctx;
  const dibujoVia = new DibujoVia(escena.scene);
  dibujoVia.mostrarEditor(false);
  let almacenVias: AlmacenVias | null = null;
  try {
    almacenVias = new AlmacenVias();
  } catch {
    almacenVias = null;
  }
  const idVia = idViaDeEscenario(escenario.id);
  let temporizadorVia: ReturnType<typeof setTimeout> | null = null;
  /** La vía cambió: se redibuja (con lo que no guía discontinuo: el tramo entero o, en un trazo libre que guía en parte, solo su hueco) y se guarda un momento después (varios cambios seguidos, una escritura). */
  const alCambiarVia = (v: Via) => {
    const prepV = prepararVia(v);
    dibujoVia.dibujar(v, new Set(prepV.fallos.map((f) => f.tramo)), prepV.rangosGuia);
    if (!almacenVias) return;
    if (temporizadorVia) clearTimeout(temporizadorVia);
    temporizadorVia = setTimeout(() => {
      temporizadorVia = null;
      void almacenVias?.guardar(idVia, v).catch(() => ui.aviso('No se pudo guardar la vía en este navegador (IndexedDB).', 'mal'));
    }, 200);
  };
  const editorVia = new EditorVia(escenario.via ?? { id: idVia, nombre: 'Mi vía', tramos: [] }, alCambiarVia);
  const modoViaUI = new ModoViaUI(raiz, {
    boton: (n) => modoVia.boton(n),
    entrar: () => entrarVia(),
    salir: () => salirVia(),
    probar: () => probarEnVia(),
    tren: () => ctx.alternarHojaConvoy(),
  });
  const modoVia = new ModoVia(editorVia, escena, lienzo, modoViaUI, dibujoVia);
  ctx.editorVia = editorVia;
  ctx.modoViaUI = modoViaUI;
  ctx.modoVia = modoVia;
  const prepInicial = prepararVia(editorVia.via);
  dibujoVia.dibujar(editorVia.via, new Set(prepInicial.fallos.map((f) => f.tramo)), prepInicial.rangosGuia);
  /** La vía de la prueba: la del modo «Vía» si tiene tramos (la física la usa por `EscenarioMundo.via`, BL-T8-VIA). */
  ctx.escenarioDePrueba = (): EscenarioMundo => (editorVia.via.tramos.length > 0 ? { ...escenario, via: structuredClone(editorVia.via) } : escenario);
  /** Se termina de cargar la vía guardada (o el ejemplo): el modo «Vía» abierto se repinta. */
  let viaCargada: Promise<void> = Promise.resolve();
  // F9 (BL-T9-VIA): `?via=cuesta` abre la cuesta larga del contrato (con `&ejemplo=locomotora&convoy=2`, «Falta fuerza» en vivo).
  const viaDeEjemplo = ({ ovalo: OVALO_EJEMPLO, cuesta: CUESTA_EJEMPLO } as Record<string, Via | undefined>)[new URLSearchParams(location.search).get('via') ?? ''];
  if (viaDeEjemplo) editorVia.reemplazar({ ...structuredClone(viaDeEjemplo), id: idVia });
  else if (almacenVias && !escenario.via) {
    viaCargada = almacenVias
      .cargar(idVia)
      .then((v) => {
        if (v && editorVia.via.tramos.length === 0) {
          editorVia.reemplazar(v);
          modoVia.refrescar();
        }
      })
      .catch(() => undefined);
  }

  function modoViaAbierto(): boolean {
    return modoVia.abierto;
  }
  ctx.modoViaAbierto = modoViaAbierto;

  function entrarVia(): void {
    if (modoVia.abierto) return;
    if (ctx.prueba) ctx.volverAlTaller();
    taller.soltarTodo();
    taller.activar(false);
    entrada.fijarModoVia(true);
    camaraUI.mostrar(true);
    modoVia.abrir();
    ui.mostrarSubirNivel(true);
    ctx.pintarSeleccion();
    ctx.refrescarStatsTren();
  }

  function salirVia(): void {
    if (!modoVia.abierto) return;
    ctx.pantallaConvoy.esconderHoja();
    modoVia.cerrar();
    ui.mostrarSubirNivel(false);
    entrada.fijarModoVia(false);
    taller.activar(true);
    taller.refrescar();
    ui.fijarModo('taller');
    modoViaUI.fijarModoJuego('taller');
    escena.centrarOrbita(modelo.grafo, def);
    ctx.pintarSeleccion();
  }

  function probarEnVia(): void {
    salirVia();
    ctx.entrarPrueba();
  }
  ctx.entrarVia = entrarVia;
  ctx.salirVia = salirVia;

  return {
    dibujoVia,
    cargada: () => viaCargada,
    guardarYa: async () => {
      if (temporizadorVia) clearTimeout(temporizadorVia);
      temporizadorVia = null;
      await almacenVias?.guardar(idVia, editorVia.via);
    },
  };
}
