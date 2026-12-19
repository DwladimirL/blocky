// Arranque de Blocky y registro de sistemas: un punto por nodo de MAPA.md.
// Cada bloque trabaja en su carpeta; si un nodo nuevo necesita engancharse aquí, se pide en la entrega.
import { Bucle } from './bucle';
import { cargarCatalogo } from './catalogo';
import type { PerfilEntrada } from './contratos/entrada';
import { registrarDesafios } from './desafios';
import { Taller } from './editor/taller';
import { esMotorCilindros } from './energia/combustible';
import { consumidoresConFuente, esConsumidor } from './energia/red';
import { diagnosticarPrueba, diagnosticarTaller, reiniciarDiagnosticoDePrueba, type DiagnosticoCalculado } from './diagnostico/diagnostico';
import { conectarGestoGizmo, conectarTeclado, EstadoEntrada, GestoGizmo, type EventoGestoGizmo } from './entrada/entrada';
import { crearControlesTactiles } from './entrada/controles-tactiles';
import { iniciarRapier } from './fisica/simulacion';
import { puedeManejarse, tipoVehiculoDe, usaJoystick } from './manejo/ordenes';
import { SesionPrueba } from './manejo/prueba';
import { escenarioPorId } from './mundo/escenarios';
import { mecanismosEnVivo } from './rendimiento/ajustes';
import { AlmacenPlanos, crearPlano, exportarArchivo } from './planos/almacen';
import { registrarPrimerosPasos } from './primeros-pasos';
import { Escena } from './render/escena';
import { MedidorFps } from './rendimiento/medidor';
import { calcularHojaCarro } from './stats/carro';
import type { GrafoVehiculo } from './contratos/vehiculo';
import { crearSeguidorAvisos, crearSeguidorVuelo, tienePropulsor, type SeguidorVuelo } from './ui/hud-vuelo';
import { Interfaz } from './ui/interfaz';
import { CamaraTallerUI } from './ui/camara-taller';
import { EVENTO_CERRAR_HOJA, EVENTO_GUARDAR_COMO_PIEZA, EVENTO_PASO_MOVER, type DetalleGuardarComoPieza, EVENTO_PESTANA_HOJA, type DatosBarra, type DetalleCerrarHoja, type DetallePasoMover, type DetallePestanaHoja } from './ui/barra-contextual';
import { asaPorId, MOTIVO_LLEGA_EN_F10, piezasDe, seleccionDeLista, seleccionPorCaja, type CajaSeleccion, type IdAccionF10, type IdAccionSeleccion } from './contratos/seleccion';
import { pegarGrupo, type DestinoPegar, type GrupoCopiado, type ResultadoPegar } from './editor/copiar';
import { consultaSuperficie } from './editor/encaje-superficie';
import { SeleccionEnPantalla, siluetaTocaRect, type RectPantalla } from './ui/caja-seleccion';
import type { PiezaColocada } from './contratos/vehiculo';
import { aplicarEspejo, cruzaPlanoCentral, duplicarVolteado } from './editor/simetria';
import { EditorTecnico } from './editor/modo-tecnico';
import { PanelTecnico } from './ui/modo-tecnico';
import type { FiltroCambio } from './vehiculo/modelo';
import { CARRO_CHASIS_ESCULPIDO_F10 } from './contratos/ejemplos/f10';
import { masaDePiezasKg } from './ensambles/guardar';
import { PanelBanco } from './ui/panel-banco';
import { estadoPanelBanco } from './ui/estado-banco';
import { ID_EJEMPLO_MOTOR_BANCO, motorEnBanco, recortarMecanicaDeGrafo } from './editor/motor';
import { ID_EJEMPLO_MOTOR, primerMotor } from './contratos/ejemplos/motor-armado';
import { ModeloVehiculo } from './vehiculo/modelo';
import { bielaManivela, ID_EJEMPLO_BIELA, ID_EJEMPLO_RELOJ, primerReloj } from './editor/ejemplos-mecanismos';
import { cajaOrientada, puntosEnVehiculo } from './vehiculo/geometria';
import { leerGrafo } from './vehiculo/serializacion';
import { AlmacenEnsambles } from './ensambles';
import { BibliotecaEnsambles, pestanasPlanos } from './ui/biblioteca-ensambles';
import { escucharGuardarComoPieza, EVENTO_PIEZA_GUARDADA } from './ui/guardar-pieza';
import { CapasUI } from './ui/capas';
import { calcularAire, calcularEsfuerzo, calcularFlujo } from './vistas';
import { EJEMPLOS_CAPAS, proveedorDeEjemplo } from './ui/capas-ejemplos';
import { BOTON_CAPA, CAPAS_VISTA, type CapaVista } from './contratos/vistas';
import type { EscenarioMundo } from './contratos/mundo';
import { type Via } from './contratos/rieles';
import { CUESTA_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO } from './contratos/ejemplos/rieles';
import { EditorVia } from './rieles/editor-via';
import { AlmacenVias, idViaDeEscenario } from './rieles/almacen';
import { DibujoVia } from './render/via';
import { ModoViaUI } from './ui/modo-via';
import { ModoVia } from './editor/modo-via';
import { PantallaConvoy, filaDePlano, masaGrafoKg, textoPlacaTren } from './ui/convoy';
import { cifrasTrenEnVia } from './stats/tren-via';
import { DibujoEnganches } from './render/enganche';
import { convoyEnFila, posicionInicial, type CreacionElegida } from './rieles';
import { prepararVia, type ConvoyEnVia } from './contratos/rieles';
import { PLANOS_CONVOY_EJEMPLO } from './contratos/ejemplos/rieles';
import type { PlanoGuardado } from './contratos/planos';
import { cajaVehiculo } from './vehiculo/geometria';
import { esUnionDeMecanismo, rotulasEntreRuedas } from './fisica/simulacion';

async function arrancar(): Promise<void> {
  const raiz = document.getElementById('bl-app')!;
  const lienzo = document.getElementById('bl-lienzo') as HTMLCanvasElement;

  // — catalogo-piezas —
  const catalogo = cargarCatalogo();
  const def = catalogo.obtener;

  // — modelo-vehiculo —
  const modelo = new ModeloVehiculo();

  // — simulacion-fisica — (carga el WebAssembly de Rapier)
  await iniciarRapier();

  // — mundo-pruebas —
  // `?escenario=lomas-y-tramo` en la dirección elige el terreno; sin él, o con un id que no existe, el de F0.
  const escenario = escenarioPorId(new URLSearchParams(location.search).get('escenario'));

  // — render-escena —
  const escena = new Escena(lienzo);
  escena.construirMundo(escenario);

  // — entrada-controles —
  const entrada = new EstadoEntrada();
  conectarTeclado(entrada, window);
  const tactil = crearControlesTactiles(raiz, entrada);
  const esTactil = () => window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  // — presupuesto-rendimiento —
  const medidor = new MedidorFps();

  // — guardado-planos —
  let almacen: AlmacenPlanos | null = null;
  try {
    almacen = new AlmacenPlanos();
  } catch {
    almacen = null;
  }

  // — manejo-vehiculo —
  let prueba: SesionPrueba | null = null;
  /** HUD de vuelo: solo con un vehículo con propulsor (null con un carro). */
  let vuelo: SeguidorVuelo | null = null;
  /** El grafo y la hoja con que corre la prueba actual: el diagnóstico en vivo lee de aquí (la hoja no cambia mientras se prueba, D-11). */
  let pruebaGrafo: GrafoVehiculo | null = null;
  let pruebaHoja: ReturnType<typeof calcularHojaCarro> | null = null;
  /** El último diagnóstico (D-35, D-45): estimado en el taller, en vivo en la prueba. Lo muestran la interfaz y la escena; `__blocky.estado()` lo expone. */
  let diagnostico: DiagnosticoCalculado | null = null;

  // — interfaz-informacion —
  /** Muestra un diagnóstico en la banda de la pantalla y pinta las piezas en la escena (`null` limpia las dos). */
  let ui: Interfaz;
  function mostrarDiag(d: DiagnosticoCalculado | null): void {
    diagnostico = d;
    ui.mostrarDiagnostico(d);
    escena.marcarPiezas(d);
  }
  let taller: Taller;
  /** F10 (cierre de la tanda 5): cambió la pieza por colocar (la entrada pasa las flechas a deslizarla por la cara). Se engancha más abajo. */
  let alCambiarCandidata: () => void = () => {};
  /** F10: lo elegido o el modo cambiaron (la placa del espejo se esconde en la prueba y en el modo Vía). Se engancha más abajo. */
  let alPintarSeleccion: () => void = () => {};
  // F7 (BL-T7-CAPAS): las capas de análisis se crean después del taller; hasta entonces, nada que avisar.
  let capas: CapasUI | null = null;
  let elegirPestanaPlanos: (p: 'planos' | 'ensambles') => void = () => {};
  ui = new Interfaz(raiz, catalogo.datos.piezas, {
    tomarPieza: (id) => taller.tomarPieza(id),
    probar: () => entrarPrueba(),
    volver: () => volverAlTaller(),
    reiniciar: () => entrada.pulsarUnaVez('reiniciar'),
    deshacer: () => modelo.deshacer(),
    rehacer: () => modelo.rehacer(),
    confirmarVistaPrevia: () => taller.aplicar('toque'),
    cancelarVistaPrevia: () => taller.cancelarVistaPrevia(),
    // Planos abre en su pestaña «Planos»; «Biblioteca ›» de la paleta la abre en «Ensambles».
    abrirPlanos: () => void abrirPlanos().then(() => elegirPestanaPlanos('planos')),
    guardarPlano: (nombre) => void guardarPlano(nombre),
    cargarPlano: (id) => void cargarPlano(id),
    exportarPlano: (id) => void exportarPlano(id),
    importarArchivo: (f) => void importar(f),
    borrarPlano: (id) => void borrarPlano(id),
    // F9 (cierre de la tanda 3): «◀ Taller» pasa por la acción abstracta `subirNivel` (como Esc); la barra contextual, la placa y su ✕ llegan al editor.
    pulsar: (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'),
    accionSeleccion: (id: IdAccionSeleccion) => void taller.aplicarAccion(id),
    tamanoSeleccion: (f: number) => void taller.tamanoSeleccion(f),
    pasoGiroSeleccion: (g: number) => taller.ponerPasoGiroGrupo(g),
    renombrar: (_pieza, nombre) => taller.renombrarElegida(nombre).ok,
    soltarSeleccion: () => void taller.sel.elegir({ tipo: 'nada' }),
  });

  // — editor-construccion —
  taller = new Taller(modelo, def, escena, {
    alCambiarGrafo: (g) => {
      capas?.invalidar();
      const conFuente = consumidoresConFuente(g, def);
      const hoja = calcularHojaCarro(g, def);
      // En el taller el diagnóstico es un estimado sin simular; en la prueba lo da la telemetría (el bucle).
      if (!prueba) mostrarDiag(diagnosticarTaller(g, def, hoja));
      ui.mostrarHoja(hoja, {
        piezas: g.piezas.length,
        sinEnergia: g.piezas.filter((p) => esConsumidor(p.tipo, def) && !conFuente.has(p.uid)).length,
        sueltas: modelo.sueltas().length,
        conPropulsor: tienePropulsor(g, def),
        conMotor: g.piezas.some((p) => esMotorCilindros(p.tipo, def)),
      });
      ui.habilitarDeshacer(modelo.puedeDeshacer(), modelo.puedeRehacer());
    },
    alVistaPrevia: (v) => {
      ui.mostrarVistaPrevia(v);
      alCambiarCandidata();
    },
    alAviso: (t) => ui.aviso(t),
    alCambiarPiezaEnMano: (p) => ui.marcarHerramienta(p),
    alPulsarAccion: (accion) => entrada.pulsarUnaVez(accion),
  });
  taller.refrescar();

  // — ensambles — (F6, D-48): biblioteca aparte de los planos (su propia base IndexedDB), pestaña «Ensambles» en Planos y en la paleta.
  const ensambles = new AlmacenEnsambles((t) => def(t) !== undefined);
  const cajaPlanos = raiz.querySelector<HTMLElement>('[data-prueba="modal-planos"] .bl-modal__caja')!;
  cajaPlanos.classList.add('bl-planos');
  const biblioteca = new BibliotecaEnsambles(cajaPlanos, ensambles, {
    montar: (id) => {
      ui.cerrarPlanos();
      void taller.elegirEnsamble(id);
    },
    avisar: (t) => {
      ui.aviso(t);
      void taller.refrescarPaletaEnsambles();
    },
  });
  elegirPestanaPlanos = pestanasPlanos(cajaPlanos, biblioteca);
  taller.usarEnsambles(ensambles, raiz.querySelector<HTMLElement>('.bl-paleta')!, () => {
    void abrirPlanos().then(() => elegirPestanaPlanos('ensambles'));
  });
  // F10 (BL-T10-MISPIEZAS, D-94): «Guardar como pieza» escucha `bl:guardar-como-pieza` (lo emite «Guardar como pieza» de la barra o de «Más») y guarda en «Mis piezas».
  escucharGuardarComoPieza({ raiz, almacen: ensambles, grafo: () => modelo.grafo, def, miniatura: () => escena.miniatura(),
    // BL-T11-DEUDA (S17): la silueta de 64 × 48 de lo elegido (sus esquinas en pantalla; `esquinasEnPantalla` está más abajo y se llama al abrir la hoja).
    siluetas: (uids) => modelo.grafo.piezas.filter((p) => uids.includes(p.uid)).map((p) => esquinasEnPantalla(p)).filter((e): e is [number, number][] => !!e),
    aviso: (t) => ui.aviso(t), alGuardar: () => void taller.refrescarPaletaEnsambles() });
  // Cierre de la tanda 6 (`Seleccion.md` v3 S19): guardada la pieza, se suelta lo elegido; la pieza nueva queda primera en «Mis piezas».
  document.addEventListener(EVENTO_PIEZA_GUARDADA, () => taller.sel.elegir({ tipo: 'nada' }));
  // BL-VR-4: botones de la cámara del taller (enfocar, ver todo, vistas exactas, frente, copiar y pegar); pasan por la entrada como las teclas.
  // F6 (BL-T6-BANCO): la hoja del banco con pestañas Motor, Dinamómetro y Reloj. Los controles pasan por la entrada (acelerador, pausa, ±15°) o por el mando del banco de la sesión.
  const panelBanco = new PanelBanco(raiz, {
    fijarAcelerador: (v, fuente) => entrada.fijarEje('aceleradorBanco', v, fuente),
    fijarVista: (v) => prueba?.banco?.fijarVista(v),
    fijarSeccion: (sec) => prueba?.banco?.fijarSeccion(sec),
    elegirCilindro: (i) => prueba?.banco?.elegirCilindro(i),
    mover15: (sentido) => entrada.pulsarUnaVez(sentido < 0 ? 'bancoAtras15' : 'bancoAdelante15', esTactil() ? 'toque' : 'raton'),
    fijarFreno: (f) => (f === 'barrido' ? prueba?.barrer() : prueba?.banco?.fijarFreno(f)),
    fijarCarga: (nm) => prueba?.banco?.fijarCargaMano(nm),
    barrer: () => prueba?.barrer(),
    parar: () => prueba?.banco?.fijarFreno('libre'),
    ajustarPendulo: () => {
      volverAlTaller();
      ui.aviso('Ajusta el péndulo con «Ajustar»: toca el escape y cambia su largo. Probar no cambia el vehículo.');
    },
  });
  const camaraUI = new CamaraTallerUI(raiz, (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'), escena.zonaReservada);
  // — vistas-analisis — (F7, BL-T7-CAPAS): botón «Capas», leyendas, túnel y dibujo. Solo leen (D-11): el grafo no cambia.
  // El cálculo sale de `src/vistas/` (BL-T7-T2-CIERRE); `?ejemplo=capas-*` lo cambia por el de ejemplo más abajo.
  capas = new CapasUI(raiz, escena, {
    pulsar: (b, fuente) => entrada.pulsarUnaVez(b, fuente),
    contexto: () => ({
      grafo: prueba && pruebaGrafo ? pruebaGrafo : modelo.grafo,
      def,
      telemetria: prueba?.telemetria ?? null,
      estado: prueba?.estadoFisico ?? null,
      datosFlujo: { reparto: prueba?.reparto ?? null, ordenes: prueba?.ordenes ?? null, balance: prueba?.balance ?? null, combustible: prueba?.balanceCombustible ?? null },
      causantes: (diagnostico?.causantes ?? []).flatMap((c) => (c.uid ? [c.uid] : [])),
      fps: medidor.fps,
      fluidezBaja: medidor.fluidezBaja(),
    }),
    soltar: () => entrada.soltarTodo(),
    puedeTocarPieza: () => !!prueba || !taller.hayHojaAbierta,
    esTactil,
    avisar: (t) => ui.aviso(t, 'mal'),
  });
  capas.ponerProveedor({ esfuerzo: calcularEsfuerzo, aire: calcularAire, flujo: calcularFlujo });

  // — F9 (cierre de la tanda 3): el taller unificado. La selección única vive en el editor (`taller.sel`); la barra contextual y su placa la leen,
  // el gizmo se dibuja en la escena con el `EstadoGizmo` del editor y su gesto pasa por la entrada (`GestoGizmo`). Esc y «◀ Taller» son `subirNivel`.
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
    entrada.fijarHaySeleccion((hay || taller.hayCandidataEnSuperficie) && !prueba && !modoViaAbierto());
    alPintarSeleccion();
    camaraUI.fijarHaySeleccion(hay);
    ui.mostrarSeleccion(hay ? { seleccion: s, acciones: taller.sel.acciones(), nombre: taller.sel.nombre(), detalle: detalleSeleccion(), ancla: anclaBarra(), pasoGiroGrados: taller.pasoGiroGrupoGrados, pasoMoverM: taller.pasoMoverGrupoM, todo: taller.sel.esTodo } : null);
    firmaAncla = '';
  }
  taller.sel.escuchar(pintarSeleccion);
  modelo.alCambiar(() => pintarSeleccion());

  // — F10 (cierre de la tanda 5): encaje a la superficie, espejo en X = 0, Volteado y modo técnico —
  // Espejo (D-92, `Simetria.md`): estado de la sesión, apagado al abrir. Encendido, cada cambio del grafo pasa por `aplicarEspejo` como UN paso de deshacer
  // (el filtro del modelo); si la gemela chocaría, no cambia nada y la placa dice por qué.
  let espejo = false;
  const placaEspejo = document.createElement('div');
  placaEspejo.className = 'bl-placa-modo';
  placaEspejo.dataset.prueba = 'placa-espejo';
  placaEspejo.setAttribute('role', 'status');
  placaEspejo.hidden = true;
  placaEspejo.innerHTML = `<span><span aria-hidden="true">⇋</span> Espejo en X = 0 · M</span><button type="button" class="bl-boton" data-prueba="espejo-apagar" aria-label="Apagar el espejo" title="Apagar el espejo (M)">✕</button>`;
  placaEspejo.querySelector('button')!.addEventListener('click', () => ponerEspejo(false));
  raiz.appendChild(placaEspejo);
  const filtroEspejo: FiltroCambio = (antes, despues) => {
    const r = aplicarEspejo(antes, despues, def);
    if (!r.ok) return { ok: false, motivo: r.motivo ?? 'Espejo: la gemela chocaría con otra pieza.' };
    if (r.avisos[0]) ui.aviso(r.avisos[0]);
    return { ok: true, grafo: r.grafo };
  };
  function pintarPlacaEspejo(): void {
    placaEspejo.hidden = !espejo || !!prueba || modoViaAbierto();
  }
  alPintarSeleccion = pintarPlacaEspejo;
  alCambiarCandidata = () => entrada.fijarHaySeleccion((taller.sel.seleccion.tipo !== 'nada' || taller.hayCandidataEnSuperficie) && !prueba && !modoViaAbierto());
  function ponerEspejo(si: boolean): void {
    espejo = si;
    escena.mostrarPlanoEspejo(si);
    if (si) raiz.dataset.espejo = '';
    else delete raiz.dataset.espejo;
    modelo.ponerFiltro(si ? filtroEspejo : null, (m) => ui.aviso(m, 'mal'));
    taller.ponerEspejo(si);
    pintarPlacaEspejo();
    pintarSeleccion();
  }
  // Modo técnico (D-91, `ModoTecnico.md`): la hoja en milímetros y décimas de grado. El interruptor vive en «Más»; la preferencia se recuerda.
  const editorTecnico = new EditorTecnico(modelo, def, taller.sel);
  const panelTecnico = new PanelTecnico(raiz, editorTecnico, {
    alPrevia: (r) => taller.previaExterna(r ? { grafo: r.grafo, piezas: r.piezas, valida: r.ok, titulo: r.cambios[0] ?? 'Modo técnico', ...(r.motivo ? { motivo: r.motivo } : {}) } : null),
    alPlaca: (t) => t && ui.aviso(t),
    alAviso: (t, ok) => ui.aviso(t, ok ? 'info' : 'mal'),
    alCambiarModo: () => pintarSeleccion(),
  });
  taller.sel.escuchar(() => panelTecnico.actualizar());
  modelo.alCambiar(() => panelTecnico.actualizar());
  // Lo que las acciones de F10 necesitan del taller (`ContextoAcciones.f10`) y quién las hace. Elegir todo, por caja y guardar como pieza llegan en la tanda 6.
  const listasF10: IdAccionF10[] = ['espejo', 'duplicarVolteado', 'modoTecnico', 'elegirTodo', 'elegirCaja', 'guardarComoPieza'];
  taller.sel.ponerOyentes({
    contextoF10: () => ({ listas: listasF10, espejo, modoTecnico: panelTecnico.encendido, cruzaX0: (u) => cruzaPlanoCentral(modelo.vista as GrafoVehiculo, def, u) }),
    accionF10: (id, uids) => {
      switch (id) {
        case 'espejo':
          ponerEspejo(!espejo);
          return { ok: true, aviso: espejo ? 'Espejo en X = 0: lo que hagas de un lado se repite del otro.' : 'Espejo apagado.' };
        case 'duplicarVolteado': {
          const r = duplicarVolteado(modelo.grafo, def, uids);
          if (!r.ok) return { ok: false, motivo: r.motivo ?? 'No se puede voltear.' };
          modelo.aplicarCambio(r.grafo);
          if (modelo.ultimoRechazo) return { ok: false, motivo: modelo.ultimoRechazo };
          taller.sel.elegir(seleccionDeLista(modelo.vista as GrafoVehiculo, r.piezas));
          return { ok: true, aviso: r.avisos[0] ?? 'Duplicado volteado en X = 0.' };
        }
        case 'modoTecnico':
          panelTecnico.alternar();
          return { ok: true };
        // BL-T10-SELECCION: «Por caja» arma la caja (el próximo arrastre la dibuja); «Guardar como pieza» solo avisa a «Mis piezas» con los uids.
        case 'elegirCaja':
          selPantalla.armarCaja(true);
          return { ok: true, aviso: esTactil() ? 'Arrastra el dedo para dibujar la caja: entra lo que toca. Esc o ✕ lo deja.' : 'Arrastra para dibujar la caja: entra lo que toca. Esc lo deja.' };
        case 'guardarComoPieza':
          document.dispatchEvent(new CustomEvent<DetalleGuardarComoPieza>(EVENTO_GUARDAR_COMO_PIEZA, { detail: { piezas: [...uids] } }));
          return { ok: true };
        default:
          return { ok: false, motivo: MOTIVO_LLEGA_EN_F10 };
      }
    },
  });
  // — F10 (BL-T10-SELECCION, D-93): elegir todo, por caja, menú del vacío y pegar varias piezas sobre la superficie —
  /** La silueta en pantalla de una pieza: las 8 esquinas de su caja orientada, proyectadas. */
  const esquinasEnPantalla = (p: PiezaColocada): [number, number][] | null => {
    const d = def(p.tipo);
    if (!d) return null;
    const c = cajaOrientada(d, p);
    const r: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const v = c.centro.clone();
      for (let k = 0; k < 3; k++) v.addScaledVector(c.ejes[k]!, (i >> k) & 1 ? c.mitad[k]! : -c.mitad[k]!);
      const q = escena.aPantalla(v);
      r.push([q.x, q.y]);
    }
    return r;
  };
  /**
   * «Lo que toca» la caja (`Seleccion.md` S12): la pieza entra si su silueta (la envolvente de su caja proyectada, no el rectángulo que la encierra) se cruza
   * con el rectángulo. Al contrato se le pasa el rectángulo de la pieza solo si se cruzan (si no, null).
   */
  const cajaEnPantalla = (r: RectPantalla): CajaSeleccion => ({
    marco: 'pantalla',
    desde: r.desde,
    hasta: r.hasta,
    proyectar: (v) => {
      const q = escena.aPantalla(v);
      return [q.x, q.y];
    },
    rectangulo: (p) => {
      const e = esquinasEnPantalla(p);
      if (!e || !siluetaTocaRect(e, r)) return null;
      const xs = e.map((q) => q[0]);
      const ys = e.map((q) => q[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    },
  });
  const superficieBajo = consultaSuperficie((x, y) => escena.rayoPantalla(x, y), () => modelo.grafo, def);
  let pegandoGrupo: GrupoCopiado | null = null;
  let previaPegada: ResultadoPegar | null = null;
  /** Dónde se pega: la cara bajo el puntero o, al aire, el suelo del taller. */
  const destinoEn = (x: number, y: number): DestinoPegar | null => {
    const sup = superficieBajo(x, y);
    if (sup) return { pieza: sup.pieza, punto: sup.punto, normal: sup.normal };
    const suelo = escena.raycastSuelo(x, y);
    return suelo ? { pieza: null, punto: [suelo.x, 0, suelo.z], normal: [0, 1, 0] } : null;
  };
  const terminarPegar = () => {
    pegandoGrupo = null;
    previaPegada = null;
    taller.previaExterna(null);
    pintarPlacaPegar();
  };
  // BL-T10-CIERRE (BL-F10-VIVO 7, `Seleccion.md` S16): mientras se pegan varias piezas, una placa fija dice qué hacer («Pegar · 2 piezas · Toca dónde van»)
  // y su ✕ cancela; con el dedo no había nada a la vista hasta mover el fantasma (el aviso se va solo).
  const placaPegar = document.createElement('div');
  placaPegar.className = 'bl-placa-modo bl-placa-modo--pegar';
  placaPegar.dataset.prueba = 'placa-pegar';
  placaPegar.setAttribute('role', 'status');
  placaPegar.hidden = true;
  placaPegar.innerHTML = `<span data-campo="texto"></span><button type="button" class="bl-boton" data-prueba="pegar-cancelar" aria-label="Cancelar pegar" title="Cancelar (Esc)">✕</button>`;
  raiz.appendChild(placaPegar);
  function pintarPlacaPegar(): void {
    placaPegar.hidden = !pegandoGrupo;
    if (pegandoGrupo) placaPegar.querySelector('[data-campo="texto"]')!.textContent = `Pegar · ${pegandoGrupo.piezas.length} piezas · Toca dónde van`;
  }
  const selPantalla = new SeleccionEnPantalla(raiz, lienzo, {
    activo: () => !prueba && !modoViaAbierto() && !taller.hayHojaAbierta,
    bajo: (x, y) => ({ pieza: escena.raycastPiezas(x, y) !== null, asa: escena.asaBajo(x, y) !== null }),
    contar: (r) => piezasDe(seleccionPorCaja(cajaEnPantalla(r), modelo.grafo)).length,
    // BL-T11-DEUDA (S12): lo que la caja toca se marca con contorno mientras se arrastra (la silueta de cada pieza, la misma que decide si entra).
    siluetas: (r) => {
      const uids = new Set(piezasDe(seleccionPorCaja(cajaEnPantalla(r), modelo.grafo)));
      return modelo.grafo.piezas.filter((p) => uids.has(p.uid)).map((p) => esquinasEnPantalla(p)).filter((e): e is [number, number][] => !!e);
    },
    elegirCaja: (r, sumar) => {
      const res = taller.sel.elegirPorCaja(cajaEnPantalla(r), sumar);
      if (res.ok && res.aviso) ui.aviso(res.aviso);
    },
    menu: (fila) => {
      if (fila === 'elegirTodo') void taller.aplicarAccion('elegirTodo');
      else if (fila === 'elegirCaja') selPantalla.armarCaja(true), ui.aviso(esTactil() ? 'Arrastra el dedo para dibujar la caja: entra lo que toca.' : 'Arrastra para dibujar la caja: entra lo que toca.');
      else pegarAhora();
    },
    estadoMenu: () => {
      const g = taller.sel.portapapelesGrupo;
      const una = taller.sel.portapapeles;
      return { copia: g ? `${g.piezas.length} piezas` : (una?.nombre ?? null), hayPiezas: modelo.grafo.piezas.length > 0 };
    },
    bloquearCamara: (si) => void (escena.orbita.enabled = !si),
    previaPegar: (x, y) => {
      if (!pegandoGrupo) return;
      const d = destinoEn(x, y);
      if (!d) return;
      previaPegada = pegarGrupo(modelo.grafo, def, pegandoGrupo, d);
      const r = previaPegada;
      taller.previaExterna({ grafo: r.grafo, piezas: r.piezas, valida: r.ok, titulo: `Pegar · ${pegandoGrupo.piezas.length} piezas · toca dónde van`, ...(r.motivo ? { motivo: r.motivo } : {}) });
    },
    colocarPegar: (x, y) => colocarPegada(x, y),
    cancelarPegar: () => terminarPegar(),
  });
  /** Pone lo que se está pegando: en (x, y) o, sin punto (Intro), donde está el fantasma. Un solo paso de deshacer. */
  function colocarPegada(x: number | null, y: number | null): void {
      if (!pegandoGrupo) return;
      if (x !== null && y !== null) {
        const d = destinoEn(x, y);
        previaPegada = d ? pegarGrupo(modelo.grafo, def, pegandoGrupo, d) : null;
      }
      const r = previaPegada;
      if (!r) return ui.aviso('Toca una pieza o el suelo del taller para pegar ahí.', 'mal');
      if (!r.ok) return ui.aviso(r.motivo ?? 'No cabe aquí.', 'mal');
      selPantalla.ponerPegando(false);
      terminarPegar();
      modelo.aplicarCambio(r.grafo);
      if (modelo.ultimoRechazo) return ui.aviso(modelo.ultimoRechazo, 'mal');
      taller.sel.elegir(seleccionDeLista(modelo.grafo, r.piezas));
      ui.aviso(r.avisos[0] ?? `Pegadas ${r.piezas.length} piezas. Deshacer las quita.`);
  }
  selPantalla.conectar(window);
  placaPegar.querySelector('button')!.addEventListener('click', () => {
    selPantalla.cancelarTodo();
    ui.aviso('Pegar cancelado: nada cambió.');
  });
  taller.sel.ponerOyentes({
    pegarGrupo: (copia) => {
      pegandoGrupo = copia;
      selPantalla.ponerPegando(true);
      pintarPlacaPegar();
    },
  });
  /** Ctrl + V, «Pegar» de la barra o del menú del vacío: una pieza como siempre (candidata), varias con el fantasma del grupo. */
  function pegarAhora(): void {
    if (taller.sel.portapapelesGrupo) {
      const r = taller.sel.pegarCopia();
      ui.aviso(r.ok ? (r.aviso ?? '') : r.motivo, r.ok ? 'info' : 'mal');
    } else taller.pegar();
  }
  /**
   * Lo de la selección amplia que llega por la entrada (acciones abstractas): Ctrl + A, B, la tecla Menú; Ctrl + C con varias piezas y Ctrl + V con varias
   * copiadas; Intro y Esc mientras se pega o con la caja armada. Devuelve las acciones sin lo que ya se usó, para el taller.
   */
  function procesarSeleccionAmplia(a: ReturnType<typeof entrada.leer>): ReturnType<typeof entrada.leer> {
    const p = { ...a.pulsados };
    if (selPantalla.pegandoAhora) {
      if (p.colocar) (colocarPegada(null, null), (p.colocar = false));
      if (p.subirNivel) (selPantalla.cancelarTodo(), (p.subirNivel = false), ui.aviso('Pegar cancelado: nada cambió.'));
    } else if (p.subirNivel && selPantalla.cajaArmada) {
      selPantalla.armarCaja(false);
      p.subirNivel = false;
    }
    if (p.elegirTodo) (void taller.aplicarAccion('elegirTodo'), (p.elegirTodo = false));
    if (p.elegirCaja) (void taller.aplicarAccion('elegirCaja'), (p.elegirCaja = false));
    if (p.menuVacio) (selPantalla.abrirMenu(null, null, 'teclado'), (p.menuVacio = false));
    if (p.copiar && taller.sel.piezas.length > 1) {
      const r = taller.sel.aplicarAccion('copiar');
      ui.aviso(r.ok ? (r.aviso ?? '') : r.motivo, r.ok ? 'info' : 'mal');
      p.copiar = false;
    }
    if (p.pegar && taller.sel.portapapelesGrupo) (pegarAhora(), (p.pegar = false));
    return { ...a, pulsados: p };
  }
  /** Cada cuadro del taller: el gizmo que pide el editor y, si se movió (cámara o arrastre), la barra junto a él. */
  function cuadroGizmo(): void {
    const enTaller = !prueba && !modoViaAbierto();
    escena.mostrarGizmo(enTaller ? taller.estadoGizmo() : null);
  }
  function seguirGizmo(): void {
    if (prueba || modoViaAbierto() || taller.sel.seleccion.tipo === 'nada') return;
    const a = anclaBarra();
    const firma = a ? `${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.radioPx)}` : '';
    if (firma === firmaAncla) return;
    firmaAncla = firma;
    ui.colocarBarra(a);
  }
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

  // — rieles — (F8, BL-T8-EDITOR-VIA): el modo «Vía», herramienta del mundo sobre el taller (no es un `ModoJuego`). La vía se guarda con el escenario
  // en su propia base IndexedDB (`blocky-vias`, aparte de los planos) y va a la prueba por `EscenarioMundo.via`. `?via=ovalo` abre el óvalo del contrato.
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
    tren: () => alternarHojaConvoy(),
  });
  const modoVia = new ModoVia(editorVia, escena, lienzo, modoViaUI, dibujoVia);
  const prepInicial = prepararVia(editorVia.via);
  dibujoVia.dibujar(editorVia.via, new Set(prepInicial.fallos.map((f) => f.tramo)), prepInicial.rangosGuia);
  /** La vía de la prueba: la del modo «Vía» si tiene tramos (la física la usa por `EscenarioMundo.via`, BL-T8-VIA). */
  const escenarioDePrueba = (): EscenarioMundo => (editorVia.via.tramos.length > 0 ? { ...escenario, via: structuredClone(editorVia.via) } : escenario);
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

  // — F8 tanda 4 (BL-T8-ENGANCHE, opción 4b): el convoy. En el modo «Vía», «Vagones» abre la hoja «Poner en la vía» con las creaciones guardadas en Planos;
  // las elegidas van enganchadas detrás de la creación del taller (la que se maneja, siempre la primera y sin prefijo, PA-18). La prueba arma un solo grafo
  // copia (D-11: ni el taller ni los planos cambian). `?convoy=2` (con `&ejemplo=locomotora&via=ovalo`) suma el vagón del contrato dos veces, para la revisión en vivo.
  const pantallaConvoy = new PantallaConvoy(raiz, { alCambiar: () => refrescarStatsTren() });
  /** BL-T8-CIERRE (`TrenEnVia.md` T8): «Masa del tren» y «Sube hasta» de la creación del taller con lo elegido en «Poner en la vía». */
  function refrescarStatsTren(): void {
    modoViaUI.fijarCifrasTren(cifrasTrenEnVia(modelo.grafo, def, { creaciones: pantallaConvoy.elegidasAhora.length, masaKg: pantallaConvoy.masaElegidasKg }));
  }
  let dibujoEnganches: DibujoEnganches | null = null;
  /** Los planos que la hoja ofrece (los guardados y, con `?convoy=`, los de ejemplo), por id: la prueba los lee de aquí. */
  let planosConvoy = new Map<string, PlanoGuardado>();
  const convoyEjemplo = Number(new URLSearchParams(location.search).get('convoy') ?? 0);

  async function cargarPlanosConvoy(): Promise<PlanoGuardado[]> {
    const lista: PlanoGuardado[] = convoyEjemplo > 0 ? structuredClone(PLANOS_CONVOY_EJEMPLO) : [];
    if (almacen) {
      try {
        for (const r of await almacen.listar()) {
          const p = await almacen.cargar(r.id);
          if (p && !lista.some((x) => x.id === p.id)) lista.push(p);
        }
      } catch {
        // Sin IndexedDB la hoja ofrece solo lo de ejemplo (o nada): lo dice su texto.
      }
    }
    planosConvoy = new Map(lista.map((p) => [p.id, p]));
    return lista;
  }

  async function alternarHojaConvoy(): Promise<void> {
    if (!pantallaConvoy.hoja.hidden) return pantallaConvoy.esconderHoja();
    const lista = await cargarPlanosConvoy();
    if (!modoVia.abierto) return;
    pantallaConvoy.mostrarHoja(lista, def, pantallaConvoy.elegidasAhora);
    pantallaConvoy.hoja.querySelector<HTMLElement>('button')?.focus();
  }

  if (convoyEjemplo > 0) {
    // `?convoy=N`: N vagones del contrato ya elegidos (sin abrir la hoja), para probar el convoy con una dirección.
    const elegidas = Array.from({ length: Math.min(convoyEjemplo, 8) }, (_, i) => ({ id: i === 0 ? 'plano-vagon' : `plano-vagon-${i + 1}`, plano: 'plano-vagon' }));
    void cargarPlanosConvoy().then((lista) => {
      pantallaConvoy.cargarFilas(lista, def, elegidas);
      refrescarStatsTren();
    });
  }

  /** El convoy de la prueba: la creación del taller adelante y las elegidas detrás, en fila desde la aparición proyectada a la vía. null sin nada elegido. */
  function convoyDePrueba(esc: EscenarioMundo, g: GrafoVehiculo): ConvoyEnVia | null {
    const elegidas = pantallaConvoy.elegidasAhora.filter((e) => planosConvoy.has(e.plano));
    if (!esc.via || elegidas.length === 0) return null;
    const prep = prepararVia(esc.via);
    const caja = cajaVehiculo(g, def);
    const taller: CreacionElegida = { id: 'mi-creacion', plano: null, atrasM: caja.isEmpty() ? 0 : Math.max(0, -caja.min.z), adelanteM: caja.isEmpty() ? 0 : Math.max(0, caja.max.z) };
    const filas: CreacionElegida[] = [taller];
    for (const e of elegidas) {
      const f = filaDePlano(planosConvoy.get(e.plano)!, def);
      if (f.motivo) continue;
      filas.push({ id: e.id, plano: e.plano, atrasM: f.atrasM, adelanteM: f.adelanteM });
    }
    if (filas.length < 2) return null;
    const ap = esc.apariciones[0] ?? { posicion: [0, 0, 0] as [number, number, number], rumboGrados: 0 };
    // El tren entero tiene que caber detrás de la primera: se pide el inicio con el largo de todo el convoy hacia atrás.
    const largoAtras = filas.reduce((s, f, i) => s + (i === 0 ? f.atrasM : f.adelanteM + f.atrasM + 0.15), 0);
    const inicio = posicionInicial(prep, { cerca: ap.posicion, rumboGrados: ap.rumboGrados }, largoAtras, taller.adelanteM);
    return inicio ? convoyEnFila(prep, inicio, filas) : null;
  }

  function modoViaAbierto(): boolean {
    return modoVia.abierto;
  }

  function entrarVia(): void {
    if (modoVia.abierto) return;
    if (prueba) volverAlTaller();
    taller.soltarTodo();
    taller.activar(false);
    entrada.fijarModoVia(true);
    camaraUI.mostrar(true);
    modoVia.abrir();
    ui.mostrarSubirNivel(true);
    pintarSeleccion();
    refrescarStatsTren();
  }

  function salirVia(): void {
    if (!modoVia.abierto) return;
    pantallaConvoy.esconderHoja();
    modoVia.cerrar();
    ui.mostrarSubirNivel(false);
    entrada.fijarModoVia(false);
    taller.activar(true);
    taller.refrescar();
    ui.fijarModo('taller');
    modoViaUI.fijarModoJuego('taller');
    escena.centrarOrbita(modelo.grafo, def);
    pintarSeleccion();
  }

  function probarEnVia(): void {
    salirVia();
    entrarPrueba();
  }

  /**
   * D-78: cuántos mecanismos quedan rígidos en esta prueba porque «Mecanismos en vivo» está apagado. La prueba dice si quedó alguno
   * (`SesionPrueba.mecanismosQuedanRigidos`, BL-T8-VIA); la cuenta descuenta las rótulas entre partes con ruedas propias (los vagones), que se simulan siempre.
   */
  /** Cuántos cuerpos con ruedas de tren tiene la creación en la prueba (los que une una rótula se mueven aparte: el tren de 3 cuerpos da 3). */
  function cuerposDeTren(sesion: SesionPrueba, g: GrafoVehiculo): number {
    // Cada rueda es un rayo con su propio id: cuenta el cuerpo de la pieza a la que va unida con bisagra.
    const ruedas = new Set(g.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda-tren').map((p) => p.uid));
    const apoyos = g.uniones.filter((u) => u.tipo === 'bisagra' && (ruedas.has(u.a.pieza) !== ruedas.has(u.b.pieza))).map((u) => (ruedas.has(u.a.pieza) ? u.b.pieza : u.a.pieza));
    const ids = new Set(apoyos.map((uid) => sesion.sim.cuerpoDe(uid)).filter((x) => x !== undefined));
    return Math.max(1, ids.size);
  }

  function mecanismosRigidos(sesion: SesionPrueba, g: GrafoVehiculo): number {
    if (!sesion.mecanismosQuedanRigidos) return 0;
    const vivas = rotulasEntreRuedas(g, def);
    return Math.max(1, g.uniones.filter((u) => esUnionDeMecanismo(u, g, def) && !vivas.has(u.uid)).length);
  }
  // BL-MEC parte 3: `?ejemplo=primera-biela` abre el taller con el ejemplo guiado (el enlace de la guía del panel Unir lo abre en el banco).
  ui.mostrarHoja(calcularHojaCarro(modelo.grafo, def), { piezas: 0, sinEnergia: 0, sueltas: 0 });
  // F6: `?ejemplo=primer-reloj` abre «Mi primer reloj» (escape + engranajes) del mismo modo.
  const ejemplo = new URLSearchParams(location.search).get('ejemplo');
  // F6 (BL-T6-BANCO): `?ejemplo=motor-banco` abre un motor de 4 cilindros con su tanque, anclado al banco.
  // F6 (BL-T6-T3-CIERRE): `?ejemplo=primer-motor` abre «Mi primer motor» (un cilindro armado a mano con Unir, D-63).
  const ejemplos: Record<string, () => GrafoVehiculo> = {
    [ID_EJEMPLO_BIELA]: () => bielaManivela(def),
    [ID_EJEMPLO_RELOJ]: () => primerReloj(def),
    [ID_EJEMPLO_MOTOR_BANCO]: () => motorEnBanco(),
    [ID_EJEMPLO_MOTOR]: () => primerMotor(),
    // F8 (cierre de la tanda 3): `?ejemplo=locomotora` y `?ejemplo=tren` abren los trenes del contrato; con `&via=ovalo` se prueban en la vía.
    // F10 (cierre de la tanda 5): `?ejemplo=chasis-esculpido` abre el carro con el chasis esculpido en cuña, una rueda y un foco en puntos libres.
    'chasis-esculpido': () => structuredClone(CARRO_CHASIS_ESCULPIDO_F10),
    locomotora: () => structuredClone(LOCOMOTORA_EJEMPLO),
    tren: () => structuredClone(TREN_ROTULA_EJEMPLO),
    // F7 (BL-T7-CAPAS): `?ejemplo=capas-carro`, `capas-avion`, `capas-red` (y sus variantes) abren el vehículo de ejemplo del contrato con sus datos de capa.
    ...Object.fromEntries(Object.entries(EJEMPLOS_CAPAS).map(([id, j]) => [id, j.grafo])),
  };
  const abrirEjemplo = ejemplo ? ejemplos[ejemplo] : undefined;
  if (abrirEjemplo) {
    modelo.reemplazar(abrirEjemplo());
    taller.refrescar();
  }
  if (ejemplo && ejemplo in EJEMPLOS_CAPAS) {
    // `&calculo=real` deja el cálculo de `src/vistas/` con el vehículo de ejemplo (BL-T7-CIERRE: lo que la revisión en vivo hacía importando un plano).
    if (new URLSearchParams(location.search).get('calculo') !== 'real') capas.ponerProveedor(proveedorDeEjemplo(ejemplo));
    escena.centrarOrbita(modelo.grafo, def);
    // `&capas=esfuerzo,aire` enciende esas capas al abrir (capturas y pruebas): pasa por la entrada como una tecla.
    for (const c of (new URLSearchParams(location.search).get('capas') ?? '').split(',')) if (CAPAS_VISTA.includes(c as CapaVista)) entrada.pulsarUnaVez(BOTON_CAPA[c as CapaVista], 'ninguna');
  }
  ui.habilitarDeshacer(false, false);
  ui.fijarModo('taller');
  modoViaUI.fijarModoJuego('taller');

  // — desafios — y — primeros-pasos —: huecos reservados para sus bloques.
  registrarDesafios();
  registrarPrimerosPasos();

  // — estilo-visual —: los tokens están en src/estilo/tokens.css (provisionales, TODO(spec)).

  const perfil = (modo: PerfilEntrada['modo'], vehiculo: PerfilEntrada['vehiculo'] = 'tierra'): PerfilEntrada => ({ modo, vehiculo });

  function entrarPrueba(): void {
    const g = modelo.grafo;
    // F8 (`ModoVia.md`, V1): «Probar ▶» con un tren y sin vía abre el modo «Vía» vacío.
    if (editorVia.via.tramos.length === 0 && g.piezas.some((p) => p.tipo === 'rueda-tren' || def(p.tipo)?.categoria === 'rueda-tren')) {
      entrarVia();
      ui.aviso('Tu tren necesita vía: arma una con Recto, Curva o Pendiente y toca «Probar en la vía».');
      return;
    }
    let escenario = escenarioDePrueba();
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
    // BL-MEC: «Mecanismos en vivo» (ajuste de rendimiento) mueve los mecanismos armados también fuera del banco.
    // F8 (cierre de la tanda 3): la vía del modo «Vía» va a la prueba por `opciones.via`; la prueba la copia (D-11) y pone el tren sobre ella.
    // F8 (cierre de la tanda 4): con vagones elegidos en «Poner en la vía», el escenario lleva el convoy y la prueba lee sus planos (copias, D-11).
    const convoy = convoyDePrueba(escenario, g);
    if (pantallaConvoy.elegidasAhora.length > 0 && escenario.via && !convoy) ui.aviso('Los vagones elegidos no caben en esta vía: pruebas tu creación sola.', 'mal');
    if (convoy) escenario = { ...escenario, convoy };
    prueba = new SesionPrueba(g, def, escenario, escena, (t) => ui.aviso(t), {
      mecanismosEnVivo: mecanismosEnVivo(),
      ...(escenario.via ? { via: escenario.via } : {}),
      planos: (id) => planosConvoy.get(id)?.vehiculo.grafo ?? null,
    });
    if (convoy && prueba.convoy) {
      pantallaConvoy.empezarPrueba(convoy, prueba.convoy);
      dibujoEnganches = new DibujoEnganches(escena.scene);
    } else {
      if (prueba.erroresConvoy.length > 0) ui.aviso(`El tren no se armó (${prueba.erroresConvoy[0]}): pruebas tu creación sola.`, 'mal');
      // BL-T8-CIERRE (BL-F8-VIVO 3): en la vía, la placa sale también con la creación sola (y sus cuerpos, si lleva rótulas: `TrenEnVia.md` T4).
      if (escenario.via) pantallaConvoy.mostrarPlaca(textoPlacaTren([{ masaKg: masaGrafoKg(g, def) }], cuerposDeTren(prueba, g)));
    }
    pruebaGrafo = g;
    pruebaHoja = calcularHojaCarro(g, def);
    reiniciarDiagnosticoDePrueba(g);
    mostrarDiag(null);
    // El monitor de la lógica (D-38) empieza en «—»; cada 100 ms recibe el `EstadoLogica` del intérprete.
    ui.mostrarEstadoLogica(null);
    vuelo = crearSeguidorVuelo(g, def);
    // Un vehículo sin propulsor ni motor de cilindros (un carro eléctrico) no tiene HUD de vuelo, pero sí los avisos de la física (D-31, D-32).
    vuelo ??= crearSeguidorAvisos(g, def);
    bucle.reiniciarAcumulador();
    ui.fijarModo('manejo');
    modoViaUI.fijarModoJuego('manejo');
    modoViaUI.mostrarAvisoRigidos(mecanismosRigidos(prueba, g));
    camaraUI.mostrar(false);
    capas?.fijarModo('manejo');
    // En el banco (D-44), un mecanismo sin ruedas ni motores se manda solo con los botones de grupo: sin joystick ni freno (Distribucion.md D8).
    // F6 (`BancoMotor.md`, Controles): un motor anclado solo tampoco tiene joystick ni freno: el gas va en la barra «Acelerador» y el freno es el del dinamómetro.
    const soloMotor = !!prueba.banco && !g.piezas.some((p) => ['rueda', 'rueda-tren', 'propulsor'].includes(def(p.tipo)?.categoria ?? ''));
    tactil.mostrar(esTactil(), { sinMarcha: !!escenario.banco && (!usaJoystick(g, def) || soloMotor) });
    pintarSeleccion();
    lienzo.focus();
  }

  function volverAlTaller(): void {
    if (!prueba) return;
    prueba.salir();
    pantallaConvoy.salirPrueba();
    dibujoEnganches?.quitar();
    dibujoEnganches = null;
    panelBanco.actualizar(null);
    entrada.fijarEje('aceleradorBanco', 0, 'ninguna');
    if (pruebaGrafo) reiniciarDiagnosticoDePrueba(pruebaGrafo);
    prueba = null;
    pruebaGrafo = null;
    pruebaHoja = null;
    vuelo = null;
    ui.mostrarEstadoLogica(null);
    entrada.cambiarPerfil(perfil('taller'));
    tactil.mostrar(false);
    escena.fijarCielo(escenario.franjasAltitud[0]!.colorCielo);
    ui.fijarModo('taller');
    modoViaUI.fijarModoJuego('taller');
    camaraUI.mostrar(true);
    capas?.fijarModo('taller');
    taller.activar(true);
    taller.refrescar();
    mostrarDiag(diagnosticarTaller(modelo.grafo, def, calcularHojaCarro(modelo.grafo, def)));
    pintarSeleccion();
  }

  async function abrirPlanos(): Promise<void> {
    if (!almacen) return ui.aviso('Este navegador no deja guardar planos (IndexedDB).', 'mal');
    ui.abrirPlanos(modelo.vista.nombre, await almacen.listar());
  }

  async function guardarPlano(nombre: string): Promise<void> {
    if (!almacen) return;
    modelo.renombrar(nombre);
    const previo = await almacen.porNombre(nombre);
    const plano = crearPlano(modelo.grafo, nombre, escena.miniatura(), previo?.id, previo?.creado);
    await almacen.guardar(plano);
    ui.mostrarPlanos(await almacen.listar());
    ui.aviso(`Plano «${nombre}» guardado en este navegador. Exportar deja una copia en archivo.`);
  }

  async function cargarPlano(id: string): Promise<void> {
    if (!almacen) return;
    const p = await almacen.cargar(id);
    if (!p) return ui.aviso('No encontré ese plano.', 'mal');
    abrirGrafo(p.vehiculo, p.nombre);
  }

  function abrirGrafo(datos: unknown, nombre: string): void {
    const r = leerGrafo(datos, (t) => !!def(t));
    if (!r.ok) return ui.aviso(`No se pudo abrir: ${r.motivo}.`, 'mal');
    // Criterio 4 de F6: la mecánica de un motor fuera de rango se recorta al abrir y se avisa (no queda guardada fuera de rango).
    const rec = recortarMecanicaDeGrafo(r.grafo, def);
    modelo.reemplazar(rec.grafo);
    taller.alCargarPlano(rec.recortes);
    if (rec.recortes.size) ui.aviso(`Motor con valores fuera de rango: ${[...rec.recortes.values()][0]} Ajustar → motor → Por dentro lo muestra.`, 'mal');
    escena.centrarOrbita(r.grafo, def);
    if (r.faltantes.length) ui.aviso(`${r.faltantes.length} pieza(s) faltante(s) en el catálogo: se ven como un hueco «?».`, 'mal');
    if (r.soloLectura) ui.aviso(`Abierto en solo lectura: ${r.motivo}.`, 'mal');
    else ui.aviso(`Plano «${nombre}» cargado.`);
  }

  async function exportarPlano(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (p) exportarArchivo(p);
  }

  async function importar(f: File): Promise<void> {
    abrirGrafo(await f.text(), f.name.replace(/\.blocky\.json$|\.json$/, ''));
    ui.cerrarPlanos();
  }

  async function borrarPlano(id: string): Promise<void> {
    if (!almacen) return;
    await almacen.borrar(id);
    ui.mostrarPlanos(await almacen.listar());
  }

  // — bucle —
  let cuadro = 0;
  let ultimoHud = 0;
  let aceleradorHud = 0;
  let aceleradorBanco = 0;
  const bucle = new Bucle({
    alCuadro: (dt) => {
      const a = entrada.leer(cuadro++);
      aceleradorHud = a.ejes.acelerar;
      aceleradorBanco = a.ejes.aceleradorBanco;
      // Reaparecer olvida lo que el diagnóstico recuerda de la cuesta (la espera de 1 s de «Falta fuerza»).
      if (prueba && pruebaGrafo && a.pulsados.reiniciar) reiniciarDiagnosticoDePrueba(pruebaGrafo);
      // F9: Esc o «◀ Taller» (`subirNivel`) corta el arrastre del gizmo y sale del modo Vía o de la prueba; en el taller lo baja un nivel el editor.
      if (a.pulsados.subirNivel) {
        if (gestoGizmo.asaActiva) gestoGizmo.cancelar('subirNivel');
        if (modoVia.abierto) return salirVia();
        if (prueba) return volverAlTaller();
      }
      // F8: V (o el botón Vía) abre o cierra el modo «Vía», también desde la prueba.
      if (a.pulsados.modoVia) {
        if (modoVia.abierto) salirVia();
        else entrarVia();
        return;
      }
      if (modoVia.abierto) {
        modoVia.procesar(a, dt);
        return;
      }
      capas?.procesar(a);
      if (prueba) prueba.fijarAcciones(a);
      else taller.procesar(procesarSeleccionAmplia(a), dt);
    },
    alPaso: (dt) => prueba?.avanzar(dt),
    alDibujar: (alfa, dt) => {
      const ahora = performance.now();
      medidor.marcar(ahora);
      prueba?.dibujar(alfa, dt);
      if (prueba && dibujoEnganches) dibujoEnganches.actualizar(prueba.sim.puntosEnganches());
      capas?.actualizar(ahora);
      modoVia.cuadro();
      cuadroGizmo();
      escena.dibujar();
      seguirGizmo();
      if (prueba && ahora - ultimoHud > 100) {
        ultimoHud = ahora;
        ui.mostrarHUDVuelo(vuelo ? vuelo.leer(prueba.telemetria, prueba.balance, ahora, aceleradorHud) : null);
        ui.mostrarHUD(prueba.cifrasHUD(medidor.fps));
        if (prueba.convoy) pantallaConvoy.actualizar(prueba.telemetria.enganches ?? []);
        if (escenario.banco) {
          const b = prueba.banco;
          const mb = prueba.motorBanco;
          panelBanco.actualizar(
            estadoPanelBanco({
              telemetria: prueba.telemetria,
              tiempoS: prueba.tiempoS,
              motor:
                b && mb
                  ? { uid: b.uid, config: prueba.configMotorBanco!, resultado: b.resultado, vista: b.vista, freno: b.estadoFreno, cargaMaxNm: b.cargaMaxNm, bancadas: b.bancadas, rpm: mb.rpm, acelerador: aceleradorBanco }
                  : null,
            }),
          );
        }
        // Monitor de reglas, modo activo y «la regla manda» (D-38): `null` si el vehículo no tiene lógica.
        ui.mostrarEstadoLogica(prueba.estadoLogica);
        if (pruebaGrafo && pruebaHoja) {
          mostrarDiag(diagnosticarPrueba({ grafo: pruebaGrafo, def, telemetria: prueba.telemetria, hoja: pruebaHoja, acelerador: aceleradorHud, tiempoMs: ahora }));
        }
      }
    },
  });

  const redimensionar = () => escena.ajustarTamano();
  window.addEventListener('resize', redimensionar);
  redimensionar();
  bucle.iniciar();

  // Gancho para las pruebas automáticas y la depuración (sin efecto en el juego).
  (window as unknown as Record<string, unknown>).__blocky = {
    /** El estado de entrada, para que las pruebas pulsen botones de grupo (`botonTactil('grupoN', true)`). */
    entrada,
    estado: () => ({
      modo: modoVia.abierto ? 'via' : prueba ? 'manejo' : 'taller',
      /** F8: la vía del modo «Vía» (la que va a la prueba), su estado en pantalla, sus fallos y si está cerrada. */
      via: { via: editorVia.via, estado: editorVia.estado, fallos: editorVia.fallos, cerrada: editorVia.cerrada, libres: editorVia.libres.length, herramienta: editorVia.herramienta },
      grafo: modelo.grafo,
      hoja: calcularHojaCarro(modelo.grafo, def),
      telemetria: prueba?.telemetria ?? null,
      balance: prueba?.balance ?? null,
      balanceCombustible: prueba?.balanceCombustible ?? null,
      fps: medidor.fps,
      candidata: taller.estadoCandidata,
      /** F9 (cierre de la tanda 3b): lo elegido, la herramienta abierta y su pestaña. */
      seleccion: { seleccion: taller.sel.seleccion, herramienta: taller.sel.herramienta, pestana: taller.sel.pestana },
      diagnostico,
      /** El estado de la lógica en el último paso (reglas, lecturas, mandos y modo), o `null` sin lógica o en el taller. */
      logica: prueba?.estadoLogica ?? null,
      /** F8 (cierre de la tanda 4): el convoy de la prueba (creaciones y enganches) y lo elegido en «Poner en la vía». */
      convoy: prueba?.convoy ?? null,
      erroresConvoy: prueba?.erroresConvoy ?? [],
      elegidasConvoy: pantallaConvoy.elegidasAhora,
    }),
    /** Dónde está en pantalla un punto de unión (o el centro de una pieza si no se da punto). */
    enPantalla: (uid: string, punto?: string) => {
      const p = modelo.vista.piezas.find((x) => x.uid === uid);
      const d = p && def(p.tipo);
      if (!p || !d) return null;
      if (!punto) return escena.aPantalla(p.posicion);
      const pt = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (!pt) return null;
      // Un poco hacia adentro de la cara, para que el raycast toque esa cara.
      return escena.aPantalla(pt.posicion.clone().addScaledVector(pt.normal, -0.02));
    },
    escena,
    /** F8: el modo «Vía» para las pruebas: dónde queda en pantalla un punto del mundo o un extremo libre, y la vía guardada ya leída. */
    via: {
      aPantalla: (p: [number, number, number]) => escena.aPantalla(p),
      extremosEnPantalla: () => editorVia.libres.map((e) => ({ tramo: e.tramo, lado: e.lado, posicion: e.posicion, ...escena.aPantalla(e.posicion) })),
      cargada: () => viaCargada,
      guardarYa: async () => {
        if (temporizadorVia) clearTimeout(temporizadorVia);
        temporizadorVia = null;
        await almacenVias?.guardar(idVia, editorVia.via);
      },
      triangulos: () => dibujoVia.triangulos,
      /** Un toque en el suelo en ese punto del mundo (como un dedo: apunta o marca, sin colocar). */
      tocarSuelo: (p: [number, number, number]) => modoVia.tocar(p, true),
    },
    /** F7: las capas de análisis (encendidas, túnel, objetos en la escena, piezas pintadas, etiquetas y los datos que se dibujan). */
    capas: () => capas?.resumen() ?? null,
    /** F10 (cierre de la tanda 5): el modo técnico (hoja y editor), el espejo y el encaje, para las pruebas de punta a punta. */
    tecnico: { panel: panelTecnico, editor: editorTecnico },
    f10: {
      espejo: () => espejo,
      ponerEspejo,
      modoEncaje: () => taller.modoEncaje,
      apoyoVisible: () => escena.apoyoVisible,
      /** BL-T11-DEUDA (ES5): el anillo «⟲N» del fantasma. */
      anilloNormalVisible: () => escena.anilloNormalVisible,
      planoEspejoVisible: () => escena.planoEspejoVisible,
      /** Abre un grafo como si se cargara un plano (un paso de deshacer), para preparar una prueba sin contar sus pasos. */
      abrirGrafo: (g: GrafoVehiculo) => {
        modelo.reemplazar(g);
        taller.refrescar();
      },
    },
  };
}

arrancar().catch((e) => {
  console.error(e);
  const div = document.createElement('div');
  div.className = 'bl-error';
  div.textContent = `Blocky no pudo arrancar: ${e instanceof Error ? e.message : String(e)}`;
  document.body.appendChild(div);
});
