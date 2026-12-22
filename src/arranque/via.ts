// Arranque · rieles (F8, BL-T8-EDITOR-VIA): el modo «Vía», herramienta del mundo sobre el taller (no es un `ModoJuego`). La vía se guarda con el escenario
// en su propia base IndexedDB (`blocky-vias`, aparte de los planos) y va a la prueba por `EscenarioMundo.via`. `?via=ovalo` abre el óvalo del contrato.
import type { EscenarioMundo } from '../contratos/mundo';
import { prepararVia, type Via } from '../contratos/rieles';
import { CUESTA_EJEMPLO, OVALO_EJEMPLO } from '../contratos/ejemplos/rieles';
import { ModoVia } from '../editor/modo-via';
import { DibujoVia } from '../render/via';
import { AlmacenVias, idViaDeEscenario } from '../rieles/almacen';
import { EditorVia } from '../rieles/editor-via';
import { ModoViaUI, type PestanaMundo } from '../ui/modo-via';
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
  // Desde BL-MJ-2 el constructor no tira: sin IndexedDB cae a la memoria de la pestaña (`listo()` da false).
  const almacenVias: AlmacenVias | null = new AlmacenVias();
  // BL-VR-10 (pedido de BL-MJ-2): como el chip de «Mis escenarios», el modo Vía dice «sin guardar» cuando la vía solo queda en la pestaña.
  // El chip reutiliza `.bl-chip-sin-guardar` (src/ui/modo-escenario.css) y va en la barra, a la vista solo con la pestaña Vía abierta.
  const chipSinGuardar = document.createElement('span');
  chipSinGuardar.className = 'bl-chip-sin-guardar';
  chipSinGuardar.dataset.prueba = 'chip-via-sin-guardar';
  chipSinGuardar.title = 'Este navegador no deja guardar: la vía queda en esta pestaña y no se guarda al cerrar.';
  chipSinGuardar.textContent = 'sin guardar';
  chipSinGuardar.hidden = true;
  const barra = raiz.querySelector<HTMLElement>('.bl-barra');
  const modoBarra = barra?.querySelector<HTMLElement>('.bl-modo');
  if (modoBarra) modoBarra.after(chipSinGuardar);
  else barra?.prepend(chipSinGuardar);
  let viaSinGuardar = false;
  const pintarChipVia = () => {
    chipSinGuardar.hidden = !(viaSinGuardar && modoVia.abierto);
  };
  void almacenVias.listo().then((persistente) => {
    viaSinGuardar = !persistente;
    pintarChipVia();
  });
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
  // F12 (BL-T12-CIERRE): con `?f12` el botón se llama «Mundo» y la paleta lleva las pestañas Vía · Objetos (la de Objetos es el modo «Escenario», `escenario.ts`).
  const modoViaUI = new ModoViaUI(
    raiz,
    {
      boton: (n) => modoVia.boton(n),
      entrar: () => entrarVia(),
      salir: () => salirVia(),
      probar: () => probarEnVia(),
      tren: () => ctx.alternarHojaConvoy(),
      pestana: (p) => elegirPestanaMundo(p),
    },
    { f12: ctx.f12 },
  );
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

  /** El taller del mundo está abierto: la pestaña Vía (`modoVia`) o, con `?f12`, la de Objetos (`ctx.modoEscenario`). */
  function modoViaAbierto(): boolean {
    return modoVia.abierto || !!ctx.modoEscenario?.abierto;
  }
  /** F12: la pestaña que abre «Mundo» (la última elegida; la primera vez, Vía). */
  let pestanaMundo: PestanaMundo = 'via';
  function abrirPestana(p: PestanaMundo): void {
    const objetos = p === 'objetos' && !!ctx.modoEscenario;
    // Primero se cierra la otra (cada una limpia sus marcas del cuerpo y de la barra) y después se abre la elegida.
    if (objetos) {
      ctx.pantallaConvoy.esconderHoja();
      if (modoVia.abierto) modoVia.cerrar();
      entrada.fijarObjetosMundo(true);
      ctx.modoEscenario!.abrir();
    } else {
      if (ctx.modoEscenario?.abierto) ctx.modoEscenario.cerrar();
      entrada.fijarObjetosMundo(false);
      modoVia.abrir();
    }
    pintarChipVia();
  }
  function elegirPestanaMundo(p: PestanaMundo): void {
    pestanaMundo = p === 'objetos' && ctx.modoEscenario ? 'objetos' : 'via';
    if (modoViaAbierto()) abrirPestana(pestanaMundo);
  }
  ctx.elegirPestanaMundo = elegirPestanaMundo;
  ctx.modoViaAbierto = modoViaAbierto;

  function entrarVia(): void {
    if (modoViaAbierto()) return;
    if (ctx.prueba) ctx.volverAlTaller();
    // F15 (D-132): en el mundo se cambia lo que había alrededor: la grabación ya no vale. Con F12 el botón se llama «Mundo», sea cual sea la pestaña.
    ctx.repeticion?.soltar(ctx.f12 ? 'abrir Mundo' : 'abrir Vía');
    taller.soltarTodo();
    taller.activar(false);
    entrada.fijarModoVia(true);
    camaraUI.mostrar(true);
    abrirPestana(pestanaMundo);
    ui.mostrarSubirNivel(true);
    ctx.pintarSeleccion();
    ctx.refrescarStatsTren();
  }

  function salirVia(): void {
    if (!modoViaAbierto()) return;
    ctx.pantallaConvoy.esconderHoja();
    ctx.modoEscenario?.cerrar();
    entrada.fijarObjetosMundo(false);
    // `modoVia.cerrar` (aunque estuviera cerrado) devuelve lo del taller que esconde la pantalla del mundo.
    modoVia.cerrar();
    pintarChipVia();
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
