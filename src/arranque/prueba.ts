// Arranque · manejo-vehiculo: entrar a la prueba («Probar ▶») y volver al taller. Probar no cambia el grafo (D-11): la física trabaja sobre una copia.
import type { PerfilEntrada } from '../contratos/entrada';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { diagnosticarTaller, reiniciarDiagnosticoDePrueba } from '../diagnostico/diagnostico';
import { porSoltar, repartoDe } from '../editor/taller/vivos';
import { puedeManejarse, tipoVehiculoDe, usaJoystick } from '../manejo/ordenes';
import type { SesionPrueba } from '../manejo/prueba';
import type { BuscarDef } from '../vehiculo/geometria';
import { cargarFisica, estadoFisica, fisicaSiEsta } from '../fisica/cargar';
import { PlacaCargandoFisica } from '../ui/cargando-fisica';
import { DibujoEnganches } from '../render/enganche';
import { avisoCintaQuieta } from '../render/objetos-mundo';
import { calcularHojaCarro } from '../stats/carro';
import { masaGrafoKg, textoPlacaTren } from '../ui/convoy';
import { crearSeguidorAvisos, crearSeguidorVuelo } from '../ui/hud-vuelo';
import { esperaMotorPropio } from '../motor-propio/puerto';
import { abrirTrozo, cancelarPendiente } from '../perezoso/cargador';
import { trozoMotorPropio } from '../perezoso/motor-propio';
import { ponerMasDePrueba } from './barra';
import type { Contexto } from './contexto';
import type { EscenarioMundo } from '../contratos/mundo';
import type { SesionClima } from '../contratos/clima';
import { BANCO, escenarioPorId, OLEAJE_MAR_POR_DEFECTO, terrenosDeClima } from '../mundo/escenarios';
import { cifrasEnElAgua } from '../stats/agua';
import { ClimaUI, PlacaAgua, type TerrenoClima } from '../ui/clima';
import { PARED } from '../mundo/escenarios';
import { QUE_MUEVE_PLACA_AGUA, QUE_MUEVE_PLACA_HELICE, textoPlacaAgua, textoPlacaHelicePrueba, type LecturaAgua } from '../manejo/textos-prueba';
import type { AvisoBandaF13 } from '../ui/modo-escenario';

/** BL-T13-ARREGLOS (BL-F13-VIVO 7): la placa del agua de la prueba (la monta `registrarClima`, solo con `?f13`). */
let placaAguaActual: PlacaAgua | null = null;

/** BL-T13-ARREGLOS (BL-F13-VIVO 4): quita los avisos pasajeros que quedan a la vista (`.bl-avisos`, los de 3,5 s). */
export function quitarAvisosPasajeros(raiz: ParentNode): void {
  raiz.querySelector('.bl-avisos')?.replaceChildren();
}

/**
 * BL-T13-ARREGLOS (resto de BL-VR-16): los terrenos de la hoja «Clima y terreno»: los de `terrenosDeClima()` con la Pared (D-116, el muro de los choques)
 * tras los secos y antes del Lago y el Mar. Pura.
 */
export function terrenosDeLaHoja(lista: readonly EscenarioMundo[]): EscenarioMundo[] {
  if (lista.some((e) => e.id === PARED.id)) return [...lista];
  const i = lista.findIndex((e) => e.geometria.some((g) => g.tipo === 'agua'));
  const r = [...lista];
  r.splice(i < 0 ? r.length : i, 0, PARED);
  return r;
}

/** Cuántas articulaciones quedan rígidas al manejar sin que nadie lo eligiera, para decirlo al empezar. Un motor armado a mano no cuenta: gira por fórmula (D-150). Pura. */
export function cuantosQuedanRigidos(g: GrafoVehiculo, def: BuscarDef): number {
  return repartoDe(g, def).rigidas.filter((r) => r.razon !== 'elegida' && r.razon !== 'formula').length;
}

/**
 * F17 («Verlo girar»): lo que `probarEnBanco` pide probar en el banco en vez del vehículo del taller. Espera aquí mientras carga la física (D-124); cancelar la espera
 * o que falle la carga lo suelta.
 */
let pedidoDeBanco: { grafo: GrafoVehiculo; conjunto: string } | null = null;
/** El conjunto que se está probando en el banco, o null. */
let conjuntoProbado: string | null = null;

export const conjuntoEnBanco = (): string | null => conjuntoProbado;

/** El acelerador con que abre el banco de un conjunto (`BancoMotor.md` v4). */
export const ACELERADOR_AL_VER_GIRAR = 0.4;

/**
 * F17: prueba `grafo` (una copia con su `anclaBanco`) en el banco, sin tocar el modelo del taller. Al salir vuelve el taller como estaba, con su terreno. La usa
 * `verGirarConjunto` (`src/arranque/banco.ts`).
 */
export function probarEnBanco(ctx: Contexto, grafo: GrafoVehiculo, conjunto: string): void {
  pedidoDeBanco = { grafo, conjunto };
  ctx.entrarPrueba();
}

export function registrarPrueba(ctx: Contexto): void {
  const { lienzo, escena, entrada, tactil, modelo, def, ui, taller, camaraUI, panelBanco, editorVia, modoViaUI, pantallaConvoy, esTactil } = ctx;
  const perfil = (modo: PerfilEntrada['modo'], vehiculo: PerfilEntrada['vehiculo'] = 'tierra'): PerfilEntrada => ({ modo, vehiculo });

  /** Entra a la prueba con la física ya cargada (la envuelve `entrarConCarga`, abajo, que la espera si hace falta). */
  function entrarPrueba(): void {
    const fisica = fisicaSiEsta();
    if (!fisica) return;
    const pedido = pedidoDeBanco;
    pedidoDeBanco = null;
    const g = pedido?.grafo ?? modelo.grafo;
    // F8 (`ModoVia.md`, V1): «Probar ▶» con un tren y sin vía abre el modo «Vía» vacío.
    if (!pedido && editorVia.via.tramos.length === 0 && g.piezas.some((p) => p.tipo === 'rueda-tren' || def(p.tipo)?.categoria === 'rueda-tren')) {
      ctx.entrarVia();
      ui.aviso('Tu tren necesita vía: arma una con Recto, Curva o Pendiente y toca «Probar en la vía».');
      return;
    }
    let escenario = pedido ? BANCO : ctx.escenarioDePrueba();
    // F12 (BL-T12-CIERRE, D-110): con `?f12`, el escenario armado abierto (sueltos, cintas, empujadores) se suma a la geometría de esta prueba como copia (D-11).
    const modoEsc = ctx.f12 && !pedido ? ctx.modoEscenario : null;
    if (modoEsc) {
      const armados = modoEsc.elementosParaPrueba();
      if (armados.length > 0) escenario = { ...escenario, geometria: [...escenario.geometria, ...armados] };
    }
    const ok = puedeManejarse(g, def, escenario);
    if (!ok.ok) {
      ui.aviso(ok.motivo, 'mal');
      return;
    }
    // BL-T9-CIERRE (BL-F9-VIVO 1): la hoja de herramienta abierta (Modelar, Conectar, Ajustar) y lo elegido no pasan a la prueba: la hoja tapaba el
    // freno y el joystick. Se cierra la hoja y se suelta la selección, como al entrar al modo Vía.
    taller.soltarTodo();
    taller.activar(false);
    // Con un propulsor el perfil es de cohete: aparece el segundo joystick (cabeceo y guiñada) y las teclas de vuelo (D-27).
    entrada.cambiarPerfil(perfil('manejo', tipoVehiculoDe(g, def)));
    // F8 (cierre de la tanda 3): la vía del modo «Vía» va a la prueba por `opciones.via`; la prueba la copia (D-11) y pone el tren sobre ella.
    // F8 (cierre de la tanda 4): con vagones elegidos en «Poner en la vía», el escenario lleva el convoy y la prueba lee sus planos (copias, D-11).
    const convoy = pedido ? null : ctx.convoyDePrueba(escenario, g);
    if (!pedido && pantallaConvoy.elegidasAhora.length > 0 && escenario.via && !convoy) ui.aviso('Los vagones elegidos no caben en esta vía: pruebas tu creación sola.', 'mal');
    if (convoy) escenario = { ...escenario, convoy };
    // F12: `f12` llega a `SimulacionVehiculo` por las opciones de la prueba (`SesionPrueba` las pasa enteras a la física).
    const opcionesPrueba = {
      ...(escenario.via ? { via: escenario.via } : {}),
      planos: (id: string) => ctx.planosConvoy.get(id)?.vehiculo.grafo ?? null,
      f12: ctx.f12,
      // F13 (BL-T13-CIERRE-A): agua, clima y hélice con `?f13`, con el clima y el oleaje de la sesión (D-120).
      // BL-T13-ARREGLOS (BL-F13-VIVO 2 y 7): los avisos A8, A9 y A11 van a la banda bajo el HUD; la placa del agua lee la prueba cada 100 ms.
      // F17: el banco de un conjunto va sin ella: sin daño, nada llega al grafo al volver (D-121).
      ...(ctx.f13 && !pedido
        ? {
            f13: true,
            clima: ctx.sesionClima,
            avisarBanda: (a: AvisoBandaF13) => ctx.bandaAvisos?.avisar(a),
            retirarBanda: (clave: string) => ctx.bandaAvisos?.quitar(clave),
            alLeerAgua: (l: LecturaAgua | null) => placaAguaActual?.mostrar(l ? textoPlacaAgua(l) : null, l ? textoPlacaHelicePrueba(l) : null),
          }
        : {}),
    };
    if (pedido) {
      conjuntoProbado = pedido.conjunto;
      escena.construirMundo(BANCO);
    }
    const prueba = new fisica.SesionPrueba(g, def, escenario, escena, (t) => ui.aviso(t), opcionesPrueba);
    if (modoEsc) {
      // Los objetos se dibujan desde su lugar de salida; el bucle los mueve con la física cada cuadro.
      modoEsc.dibujo.mostrar(true);
      modoEsc.dibujo.dibujar(modoEsc.editor.elementos, null);
    }
    ctx.bandaAvisos?.vaciar();
    // D-108: sin `?f12` una Cinta del vehículo pesa y choca, pero no mueve nada: se dice en la banda (A6).
    if (!ctx.f12 && g.piezas.some((p) => !!def(p.tipo)?.cinta)) ctx.bandaAvisos?.avisar(avisoCintaQuieta());
    // BL-T13-ARREGLOS (A12): con `?f13`, una hélice que ningún motor mueve se dice al empezar.
    for (const a of prueba.avisosAlEmpezar()) ctx.bandaAvisos?.avisar(a);
    ctx.prueba = prueba;
    // F15: otra prueba suelta la grabación de la anterior.
    ctx.repeticion?.alEmpezarPrueba();
    if (convoy && prueba.convoy) {
      pantallaConvoy.empezarPrueba(convoy, prueba.convoy);
      ctx.dibujoEnganches = new DibujoEnganches(escena.scene);
    } else {
      if (prueba.erroresConvoy.length > 0) ui.aviso(`El tren no se armó (${prueba.erroresConvoy[0]}): pruebas tu creación sola.`, 'mal');
      // BL-T8-CIERRE (BL-F8-VIVO 3): en la vía, la placa sale también con la creación sola (y sus cuerpos, si lleva rótulas: `TrenEnVia.md` T4).
      if (escenario.via) pantallaConvoy.mostrarPlaca(textoPlacaTren([{ masaKg: masaGrafoKg(g, def) }], ctx.cuerposDeTren(prueba, g)));
    }
    ctx.pruebaGrafo = g;
    ctx.pruebaHoja = calcularHojaCarro(g, def);
    reiniciarDiagnosticoDePrueba(g);
    ctx.mostrarDiag(null);
    // El monitor de la lógica (D-38) empieza en «—»; cada 100 ms recibe el `EstadoLogica` del intérprete.
    ui.mostrarEstadoLogica(null);
    ctx.vuelo = crearSeguidorVuelo(g, def);
    // Un vehículo sin propulsor ni motor de cilindros (un carro eléctrico) no tiene HUD de vuelo, pero sí los avisos de la física (D-31, D-32).
    ctx.vuelo ??= crearSeguidorAvisos(g, def);
    ctx.bucle.reiniciarAcumulador();
    ui.fijarModo('manejo');
    ponerMasDePrueba();
    modoViaUI.fijarModoJuego('manejo');
    modoViaUI.mostrarAvisoRigidos(escenario.banco ? 0 : cuantosQuedanRigidos(g, def), !g.vivasDecididas && porSoltar(g, def).length > 0);
    camaraUI.mostrar(false);
    ctx.capas?.fijarModo('manejo');
    // En el banco (D-44), un mecanismo sin ruedas ni motores se manda solo con los botones de grupo: sin joystick ni freno (Distribucion.md D8).
    // F6 (`BancoMotor.md`, Controles): un motor anclado solo tampoco tiene joystick ni freno: el gas va en la barra «Acelerador» y el freno es el del dinamómetro.
    const soloMotor = (!!prueba.banco || !!prueba.motorConTope) && !g.piezas.some((p) => ['rueda', 'rueda-tren', 'propulsor'].includes(def(p.tipo)?.categoria ?? ''));
    tactil.mostrar(esTactil(), { sinMarcha: !!escenario.banco && (!usaJoystick(g, def) || soloMotor) });
    if (pedido) {
      // `BancoMotor.md` v4 y B1: la pestaña Motor, el acelerador en 40 % y la vista a ⅟₁₆ (la que mueve la física solo va en tiempo real).
      panelBanco.elegirPestana('motor');
      entrada.fijarEje('aceleradorBanco', ACELERADOR_AL_VER_GIRAR, 'ninguna');
      prueba.banco?.fijarVista('lenta');
    }
    ctx.pintarSeleccion();
    lienzo.focus();
  }

  function volverAlTaller(): void {
    const prueba = ctx.prueba;
    if (!prueba) return;
    // F15 (D-132): cierra la repetición si está abierta y guarda lo grabado, para verlo desde el taller.
    ctx.repeticion?.alVolverAlTaller(prueba.grabacion);
    // BL-VR-20: antes de `salir()` (que libera la física y manda el daño al taller), el golpe de cada unión que se cortó, para el diagnóstico.
    if (ctx.f13) {
      for (const l of prueba.danoFinal.resumen.lineas) {
        if (l.tipo === 'suelta' && l.union && l.cifra.valor !== null) ctx.golpesUniones.set(l.union, l.cifra.valor);
      }
    }
    prueba.salir();
    if (conjuntoProbado !== null) {
      conjuntoProbado = null;
      // Lo grabado en el banco no se puede repetir sobre el terreno del taller.
      ctx.repeticion?.soltar('salir del banco');
      escena.construirMundo(ctx.escenario);
    }
    pantallaConvoy.salirPrueba();
    ctx.toquePrueba?.salir();
    // F12: la banda se vacía y los objetos vuelven a dibujarse en su lugar de salida (la prueba los movía; el escenario no cambió, D-11).
    ctx.bandaAvisos?.vaciar();
    // BL-T13-ARREGLOS (BL-F13-VIVO 4): con `?f13`, los avisos pasajeros de la prueba se van al volver: no tapan la placa «Daño de la prueba».
    if (ctx.f13) {
      quitarAvisosPasajeros(ctx.raiz);
      placaAguaActual?.mostrar(null, null);
    }
    const modoEsc = ctx.modoEscenario;
    if (modoEsc) {
      modoEsc.dibujo.quitarTodo();
      modoEsc.dibujo.dibujar(modoEsc.editor.elementos, null);
    }
    ctx.dibujoEnganches?.quitar();
    ctx.dibujoEnganches = null;
    panelBanco.actualizar(null);
    entrada.fijarEje('aceleradorBanco', 0, 'ninguna');
    if (ctx.pruebaGrafo) reiniciarDiagnosticoDePrueba(ctx.pruebaGrafo);
    ctx.prueba = null;
    ctx.pruebaGrafo = null;
    ctx.pruebaHoja = null;
    ctx.vuelo = null;
    ui.mostrarEstadoLogica(null);
    entrada.cambiarPerfil(perfil('taller'));
    tactil.mostrar(false);
    escena.fijarCielo(ctx.escenario.franjasAltitud[0]!.colorCielo);
    ui.fijarModo('taller');
    modoViaUI.fijarModoJuego('taller');
    camaraUI.mostrar(true);
    ctx.capas?.fijarModo('taller');
    taller.activar(true);
    taller.refrescar();
    ctx.mostrarDiag(diagnosticarTaller(modelo.grafo, def, calcularHojaCarro(modelo.grafo, def), ctx.golpesUniones));
    ctx.pintarSeleccion();
  }
  ctx.entrarPrueba = entrarPrueba;
  ctx.volverAlTaller = volverAlTaller;
  // BL-MJ-5 (H5): P prueba desde el taller, como «Probar ▶» (la tecla solo está en la tabla del taller; en la prueba, P sigue pausando el banco).
  // Esc ya volvía: `subirNivel` en la prueba llama a `volverAlTaller` (bucle-juego.ts).
  entrada.oirBoton('probar', () => {
    if (!ctx.prueba) ctx.entrarPrueba();
  });
  // F13 (BL-T13-CIERRE-A): el clima, el oleaje y el terreno de la prueba (solo con `?f13`). Va aquí, tras la prueba, porque envuelve `entrarPrueba` y
  // `volverAlTaller` (y `main.ts` no es de este encargo).
  registrarClima(ctx);
  registrarEsperaDeMotor(ctx);
  // BL-T14-CARGA (D-124): la última envoltura de «Probar ▶», por fuera de la del clima: espera la física si aún no cargó.
  registrarCargaFisica(ctx);
}

/**
 * F24 (D-210): «Probar ▶» con un motor propio cuyo código no ha bajado, en el vehículo o en un vagón elegido: sale «Cargando tu motor…» y al llegar entra con lo que haya en el taller en ese
 * momento. Cerrar la placa, Esc o «◀ Taller» la cancelan, como a la de la física.
 */
function registrarEsperaDeMotor(ctx: Contexto): void {
  const entrar = ctx.entrarPrueba;
  let esperando = false;
  ctx.entrarPrueba = () => {
    const planos = ctx.pantallaConvoy.elegidasAhora.map((e) => ctx.planosConvoy.get(e.plano)?.vehiculo.grafo);
    if (![pedidoDeBanco?.grafo ?? ctx.modelo.grafo, ...planos].some((g) => g && esperaMotorPropio(g))) return entrar();
    esperando = true;
    abrirTrozo(
      trozoMotorPropio,
      () => {
        esperando = false;
        if (!ctx.prueba) ctx.entrarPrueba();
      },
      () => {
        esperando = false;
        pedidoDeBanco = null;
      },
    );
  };
  const cancelarFisica = ctx.cancelarCargaFisica;
  ctx.cancelarCargaFisica = () => {
    if (!esperando) return cancelarFisica();
    cancelarPendiente();
    return true;
  };
}

/**
 * D-124 (BL-T14-CARGA): «Probar ▶» sin la física cargada. La escena del taller se queda y sale la placa «Cargando la física…» con «Volver al taller»;
 * cuando carga, entra a la prueba (con lo que haya en el taller en ese momento). Cancelada (el botón, Esc, «◀ Taller»: `ctx.cancelarCargaFisica`), no
 * entra aunque la carga termine. Si falla, la placa lo dice; «Probar ▶» otra vez lo vuelve a intentar. Con la física ya cargada, entra enseguida como antes.
 */
function registrarCargaFisica(ctx: Contexto): void {
  let espera: { cancelada: boolean } | null = null;
  const cancelar = (): boolean => {
    if (!espera && placa.estado === null) return false;
    if (espera) espera.cancelada = true;
    pedidoDeBanco = null;
    espera = null;
    placa.mostrar(null);
    ctx.lienzo.focus({ preventScroll: true });
    return true;
  };
  const placa = new PlacaCargandoFisica(ctx.raiz, () => void cancelar());
  const entrarConFisica = ctx.entrarPrueba;
  ctx.entrarPrueba = () => {
    if (fisicaSiEsta()) {
      if (placa.estado !== null) placa.mostrar(null);
      entrarConFisica();
      return;
    }
    if (espera) return;
    const esta = { cancelada: false };
    espera = esta;
    placa.mostrar('cargando');
    cargarFisica().then(
      () => {
        if (esta.cancelada || espera !== esta) return;
        espera = null;
        placa.mostrar(null);
        // El foco estaba en «Volver al taller» (BL-VR-22): vuelve a la escena, como al cancelar.
        ctx.lienzo.focus({ preventScroll: true });
        if (!ctx.prueba) ctx.entrarPrueba();
      },
      () => {
        if (esta.cancelada || espera !== esta) return;
        espera = null;
        pedidoDeBanco = null;
        placa.mostrar('fallo');
      },
    );
  };
  ctx.cancelarCargaFisica = cancelar;
  // Para las pruebas de punta a punta (`humo.cjs`, `sin-conexion.cjs`): lo que dice la placa ahora (null escondida) y en qué va la carga de la física.
  (window as unknown as { __blockyCarga?: object }).__blockyCarga = {
    placa: () => placa.estado,
    fisica: () => estadoFisica(),
  };
}

/** El terreno como sale en la lista de la hoja: con agua calma (Lago) u oleaje (Mar), o seco. Pura. */
export function terrenoDeLista(e: EscenarioMundo): TerrenoClima {
  const agua = e.geometria.find((g) => g.tipo === 'agua')?.agua;
  return { id: e.id, nombre: e.nombre, agua: agua ? (agua.conOleaje ? 'oleaje' : 'calmo') : null };
}

/** El oleaje con que abre un terreno (D-119): el Mar, con `OLEAJE_MAR_POR_DEFECTO` si la sesión estaba en calma; los demás, el de la sesión (el Lago es calmo igual). Pura. */
export function sesionAlElegirTerreno(s: SesionClima, id: string): SesionClima {
  return id === 'mar' && s.oleaje.alturaM === 0 ? { ...s, oleaje: { ...OLEAJE_MAR_POR_DEFECTO } } : s;
}

/**
 * F13 (BL-T13-CIERRE-A): el clima, el oleaje y el terreno de la prueba (`Clima.md`, `Agua.md` W1/W2) y «En el agua ≈» del taller. Todo detrás de `?f13`: sin la
 * bandera no se registra nada y el juego queda como antes. El clima no se guarda en el plano (D-120): vive en `ctx.sesionClima` mientras la pestaña está abierta.
 * Vive en este archivo (no en uno propio) porque cada archivo de `src/arranque/` se registra desde `main.ts`, que no es de este encargo.
 */
function registrarClima(ctx: Contexto): void {
  if (!ctx.f13) return;
  const { raiz, escena, ui, modelo, def } = ctx;

  // El terreno elegido en la hoja (null: el de la dirección o el del desafío). Manda sobre los dos; la vía del modo «Vía», si la hay, se queda.
  let elegido: EscenarioMundo | null = null;
  const base = ctx.escenarioDePrueba;
  ctx.escenarioDePrueba = (): EscenarioMundo => {
    const e = base();
    return elegido ? { ...elegido, ...(e.via ? { via: e.via } : {}) } : e;
  };

  const climaUI = new ClimaUI(raiz, {
    sesion: () => ctx.sesionClima,
    terreno: () => elegido?.id ?? ctx.escenario.id,
    terrenos: terrenosDeLaHoja(terrenosDeClima()).map(terrenoDeLista),
    alCambiarClima: (s) => ctx.fijarSesionClima(s),
    alCambiarTerreno: (id) => {
      const e = escenarioPorId(id, { f13: true });
      const enPrueba = !!ctx.prueba;
      // Cambiar de terreno reinicia la prueba en su salida; el clima se queda (`Clima.md`, W2).
      if (enPrueba) ctx.volverAlTaller();
      elegido = e;
      ctx.escenario = e;
      escena.construirMundo(e);
      ctx.fijarSesionClima(sesionAlElegirTerreno(ctx.sesionClima, e.id));
      if (enPrueba) {
        ctx.entrarPrueba();
        climaUI.abrir(true);
      }
    },
  });

  ctx.fijarSesionClima = (s: SesionClima) => {
    ctx.sesionClima = s;
    escena.fijarClimaEscena(s);
    ctx.prueba?.fijarClima(s);
    climaUI.pintar();
  };
  // `?escenario=mar` abre el Mar con su oleaje.
  ctx.fijarSesionClima(sesionAlElegirTerreno(ctx.sesionClima, ctx.escenario.id));

  placaAguaActual = new PlacaAgua(raiz, QUE_MUEVE_PLACA_AGUA, QUE_MUEVE_PLACA_HELICE);

  // El botón sale en el HUD de la prueba (a la izquierda de Capas) y se va con la hoja al volver al taller.
  const entrar = ctx.entrarPrueba;
  ctx.entrarPrueba = () => {
    entrar();
    // El banco de un conjunto (F17) no tiene clima ni terreno que elegir.
    climaUI.mostrar(!!ctx.prueba && conjuntoProbado === null);
  };
  const volver = ctx.volverAlTaller;
  ctx.volverAlTaller = () => {
    volver();
    climaUI.mostrar(false);
  };

  // «En el agua ≈» al pie de las stats del taller, cada vez que se pintan (sin tocar `arranque/taller.ts`).
  const mostrarHoja = ui.mostrarHoja.bind(ui);
  ui.mostrarHoja = (hoja, extra) => {
    mostrarHoja(hoja, extra);
    ui.mostrarEnElAgua(cifrasEnElAgua(modelo.grafo, def));
  };
  ui.mostrarEnElAgua(cifrasEnElAgua(modelo.grafo, def));

  // Para las e2e (`tests/e2e/f13.cjs`): leer el estado sin depender del dibujo.
  (window as unknown as { __blockyF13?: object }).__blockyF13 = {
    sesion: () => ctx.sesionClima,
    terreno: () => elegido?.id ?? ctx.escenario.id,
    prueba: () => {
      const p = ctx.prueba;
      if (!p) return null;
      return { tiempoS: p.sim.tiempoS, sumergida: p.sim.fraccionSumergida, helices: p.sim.estadosHelices(), velocidadKmh: p.telemetria.velocidadKmh, altitudM: p.telemetria.altitudM };
    },
    particulas: () => escena.cantidadParticulas,
    /** Pone este grafo en el taller (como abrir un plano): las e2e prueban un barco sin un ejemplo propio. */
    cargar: (g: GrafoVehiculo) => {
      if (ctx.prueba) ctx.volverAlTaller();
      modelo.reemplazar(structuredClone(g));
      ctx.taller.refrescar();
      escena.centrarOrbita(modelo.grafo, def);
    },
    aguas: () => escena.aguas.length,
    /** BL-T13-ARREGLOS: la placa del agua y de la hélice como se ve (null escondida), y los puntos de estela y burbujas. */
    placa: () => (placaAguaActual && !placaAguaActual.el.hidden ? placaAguaActual.el.innerText || placaAguaActual.el.textContent : null),
    efectos: () => escena.cantidadEfectosAgua,
  };
}
