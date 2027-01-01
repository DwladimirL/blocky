// Arranque (BL-INF-PARTIR): lo que los archivos de enganche de `src/arranque/` comparten. `main.ts` crea el contexto con `crearContexto` y lo pasa,
// en orden, a la función `registrar…` de cada nodo; cada una llena su parte. Lo que cambia mientras se juega (la prueba, el HUD de vuelo, el
// diagnóstico…) se lee siempre como `ctx.x` en el momento, nunca copiado, para que todos vean lo mismo.
import type { ToquePrueba } from './toque-prueba';
import type { RepeticionEnJuego } from './repeticion';
import type { EncajeEnJuego } from './encaje';
import type { DibujoEnJuego } from './dibujo';
import type { MesaEnJuego } from './mesa';
import type { MedidasEnJuego } from './medidas';
import type { GuiaMotorEnJuego } from './guia-motor';
import type { KitEnJuego } from './kit';
import type { SepararEnJuego } from './separar';
import type { PaletaEnJuego } from './paleta';
import type { InstruccionesEnJuego } from './instrucciones';
import type { AspectoEnJuego } from './aspecto';
import { crearRegistro, ordenDeEntradas, ordenDeSecciones, type EntradaVista, type ModoTaller, type Registro, type SeccionInspector } from '../contratos/inspector';
import type { VerEnJuego } from '../contratos/vista-piezas';
import type { MotorPropioEnJuego } from './motor-propio';
import type { TransmisionEnJuego } from './transmision';
import type { Bucle } from '../bucle';
import { cargarCatalogo, CATALOGO_CON_CINTA, CATALOGO_F13, type Catalogo } from '../catalogo';
import { banderaEncendida, BANDERA_F12, BANDERA_F13 } from '../contratos/banderas';
import type { SesionClima } from '../contratos/clima';
import { SESION_CLIMA_INICIAL } from '../contratos/clima';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { EscenarioMundo } from '../contratos/mundo';
import type { ConvoyEnVia } from '../contratos/rieles';
import type { PlanoGuardado } from '../contratos/planos';
import type { DiagnosticoCalculado } from '../diagnostico/diagnostico';
import type { Taller } from '../editor/taller';
import type { EditorTecnico } from '../editor/modo-tecnico';
import type { ModoEscenario } from '../editor/modo-escenario';
import { conectarTeclado, EstadoEntrada, type GestoGizmo } from '../entrada/entrada';
import { crearControlesTactiles, type ControlesTactiles } from '../entrada/controles-tactiles';
import { cargarFisica } from '../fisica/cargar';
import type { SesionPrueba } from '../manejo/prueba';
import { escenarioPorId } from '../mundo/escenarios';
import { AlmacenPlanos } from '../planos/almacen';
import type { Autoguardado } from '../planos/autoguardado';
import { Escena } from '../render/escena';
import type { DibujoEnganches } from '../render/enganche';
import { MedidorFps } from '../rendimiento/medidor';
import type { calcularHojaCarro } from '../stats/carro';
import type { SeguidorVuelo } from '../ui/hud-vuelo';
import type { Interfaz } from '../ui/interfaz';
import type { CamaraTallerUI } from '../ui/camara-taller';
import type { SeleccionEnPantalla } from '../ui/caja-seleccion';
import type { PanelTecnico } from '../ui/modo-tecnico';
import type { PanelBanco } from '../ui/panel-banco';
import type { CapasEnJuego } from './capas';
import type { PestanaMundo } from '../ui/modo-via';
import type { BandaAvisos12 } from '../perezoso/banda-avisos';
import type { EditorViaEnJuego, ModoViaEnJuego, ModoViaUIEnJuego } from './via';
import type { PantallaConvoy } from '../ui/convoy';
import { ModeloVehiculo } from '../vehiculo/modelo';

/** Lo que la entrada da en cada cuadro (`entrada.leer`). */
export type AccionesLeidas = ReturnType<EstadoEntrada['leer']>;

/** Lo que el arranque comparte entre los archivos de enganche. */
/** BL-VR-10 (pedido de BL-MJ-2): lo que las e2e leen del autoguardado, para no esperar los 2 s. */
export interface AutoguardadoParaPruebas {
  /** Lo que hay en la ranura ahora. */
  leer: () => Promise<Autoguardado | undefined>;
  /** Escribe ya lo pendiente (si la hoja de recuperar no lo tiene en pausa). */
  ya: () => Promise<void>;
  /** true mientras la hoja de recuperar espera respuesta (no se escribe). */
  enPausa: () => boolean;
}

export interface Contexto {
  // — arranque (`crearContexto`) —
  raiz: HTMLElement;
  lienzo: HTMLCanvasElement;
  catalogo: Catalogo;
  def: Catalogo['obtener'];
  modelo: ModeloVehiculo;
  /** El escenario de la dirección (`?escenario=`), el de la prueba sin vía ni convoy. */
  escenario: EscenarioMundo;
  escena: Escena;
  entrada: EstadoEntrada;
  tactil: ControlesTactiles;
  esTactil: () => boolean;
  medidor: MedidorFps;
  almacen: AlmacenPlanos | null;
  /**
   * F12 (D-108, BL-T12-BANDERA): encendida para todos, leída una sola vez aquí (`f12Encendida`). Encendida: el catálogo trae la Cinta (paleta), la física hace
   * contacto por material, cintas y objetos sueltos (`SimulacionVehiculo`, opción `f12`), «Vía» pasa a «Mundo» con las pestañas Vía · Objetos y la prueba suma el
   * escenario armado. Con `?f12=0` (o `false`/`no`/`off`) se apaga y todo queda como F11, solo para comparar si algo falla.
   */
  f12: boolean;
  /**
   * F13 (BL-T13-CIERRE-A; BL-T13-BANDERA: encendida para todos, `f13Encendida`; `?f13=0` la apaga). Encendida: el catálogo trae la Hélice, la física hace agua,
   * clima y hélice (`SimulacionVehiculo`, opción `f13`), `?escenario=lago|mar` abre los terrenos con agua y la prueba suma el botón «Clima y terreno». Apagada, como F12.
   */
  f13: boolean;
  /** F13 (D-120): el clima y el oleaje de la sesión: se eligen en la prueba, en marcha, y no se guardan en el plano. Seco y calma al abrir. */
  sesionClima: SesionClima;
  /** F13: aplica un clima u oleaje nuevo a la prueba en marcha y a la escena (lo pone `arranque/clima.ts`). */
  fijarSesionClima: (s: SesionClima) => void;

  // — manejo-vehiculo (`prueba.ts`) —
  prueba: SesionPrueba | null;
  /** HUD de vuelo: solo con un vehículo con propulsor (null con un carro). */
  vuelo: SeguidorVuelo | null;
  /** El grafo y la hoja con que corre la prueba actual: el diagnóstico en vivo lee de aquí (la hoja no cambia mientras se prueba, D-11). */
  pruebaGrafo: GrafoVehiculo | null;
  pruebaHoja: ReturnType<typeof calcularHojaCarro> | null;
  /** F13 (BL-VR-20): el golpe en N que cortó cada unión en las pruebas de esta sesión (unión → N). El diagnóstico del taller lo usa para decir «golpe X N > Y N»; solo cuenta para las uniones que siguen rotas. */
  golpesUniones: Map<string, number>;
  /** El último diagnóstico (D-35, D-45): estimado en el taller, en vivo en la prueba. Lo muestran la interfaz y la escena; `__blocky.estado()` lo expone. */
  diagnostico: DiagnosticoCalculado | null;
  /** «Probar ▶». Si la física aún no cargó (D-124), sale la placa «Cargando la física…» y la prueba empieza cuando carga (`arranque/prueba.ts`). */
  entrarPrueba: () => void;
  volverAlTaller: () => void;
  /** BL-T14-CARGA (D-124): si se espera la física para entrar a la prueba (o la placa dice que falló), lo cancela y esconde la placa. true si había algo que cancelar. */
  cancelarCargaFisica: () => boolean;

  // — repeticion-prueba (`repeticion.ts`, F15) —
  /** La repetición de los últimos 10 s y la pausa al volver de ella. null hasta que se registra. */
  repeticion: RepeticionEnJuego | null;

  // — interfaz-informacion (`interfaz.ts`) —
  ui: Interfaz;
  /** Muestra un diagnóstico en la banda de la pantalla y pinta las piezas en la escena (`null` limpia las dos). */
  mostrarDiag: (d: DiagnosticoCalculado | null) => void;

  // — editor-construccion (`taller.ts`, `barra.ts`, `espejo-tecnico.ts`, `seleccion-amplia.ts`, `gizmo.ts`) —
  taller: Taller;
  /** F10 (cierre de la tanda 5): cambió la pieza por colocar (la entrada pasa las flechas a deslizarla por la cara). Lo engancha `espejo-tecnico.ts`. */
  alCambiarCandidata: () => void;
  /** F10: lo elegido o el modo cambiaron (la placa del espejo se esconde en la prueba y en el modo Vía). Lo engancha `espejo-tecnico.ts`. */
  alPintarSeleccion: () => void;
  /** Cambió lo elegido, el grafo o la herramienta abierta: la barra, la placa y la entrada se ponen al día. */
  pintarSeleccion: () => void;
  cuadroGizmo: () => void;
  seguirGizmo: () => void;
  gestoGizmo: GestoGizmo;
  espejo: boolean;
  ponerEspejo: (si: boolean) => void;
  editorTecnico: EditorTecnico;
  panelTecnico: PanelTecnico;
  /** La silueta en pantalla de una pieza: las 8 esquinas de su caja orientada, proyectadas. */
  esquinasEnPantalla: (p: PiezaColocada) => [number, number][] | null;
  selPantalla: SeleccionEnPantalla;
  procesarSeleccionAmplia: (a: AccionesLeidas) => AccionesLeidas;

  // — encaje-conectores (`encaje.ts`) y dibujo-caras (`dibujo.ts`), F16 —
  /** Lo que el encaje por conectores comparte. null hasta que su frente se engancha. */
  encaje: EncajeEnJuego | null;
  /** Lo que «Dibujar» comparte. null hasta que su frente se engancha. */
  dibujo: DibujoEnJuego | null;

  // — mesa-detalle (`mesa.ts`), piezas-chicas (`medidas.ts`) y guia-motor (`guia-motor.ts`), F17. null hasta que su frente se engancha. —
  mesa: MesaEnJuego | null;
  medidas: MedidasEnJuego | null;
  guiaMotor: GuiaMotorEnJuego | null;
  // — kit-etapas (`kit.ts`, `instrucciones.ts`), separar-piezas (`separar.ts`) y paleta-piezas (`paleta.ts`), F18. null hasta que su frente se engancha. —
  kit: KitEnJuego | null;
  separar: SepararEnJuego | null;
  paleta: PaletaEnJuego | null;
  instrucciones: InstruccionesEnJuego | null;
  // — transmision-armada y piezas-transmision (`transmision.ts`), F19. null hasta que su frente se engancha. —
  transmision: TransmisionEnJuego | null;
  // — motor-propio y motor-en-taller (`motor-propio.ts`), F24. null hasta que su frente se engancha. —
  motorPropio: MotorPropioEnJuego | null;
  /** F20: las secciones del panel derecho. Cada nodo da de alta la suya desde su `registrar…`, antes o después de que exista el panel. */
  secciones: Registro<SeccionInspector>;
  /** F20: los botones de la hoja «Vistas», igual. */
  entradasVista: Registro<EntradaVista>;
  /** F20: El árbol de piezas, en la columna izquierda. null hasta que su enganche lo llene. */
  arbol: ModoTaller | null;
  /** F20: Lo que se ve de cada pieza y el corte. null hasta que su enganche lo llene. */
  ver: VerEnJuego | null;
  /** F20: El aspecto de estudio. null hasta que su enganche lo llene. */
  aspecto: AspectoEnJuego | null;
  /** F22: Relacionar dos cosas tocadas. null hasta que su enganche lo llene. */
  relacionar: ModoTaller | null;
  /** F22: El mecanismo movido a mano: `cerrar` lo devuelve a su sitio. null hasta que su enganche lo llene. */
  moverMecanismo: ModoTaller | null;
  /** F22: La vista explotada. null hasta que su enganche lo llene. */
  explotar: ModoTaller | null;
  /** F22: Medir y revisar choques. null hasta que su enganche lo llene. */
  medir: ModoTaller | null;
  /** F23: «Ver hasta» un paso de la pieza. null hasta que su enganche lo llene. */
  pasos: ModoTaller | null;

  // — ensambles (`ensambles.ts`) —
  elegirPestanaPlanos: (p: 'planos' | 'ensambles') => void;

  // — banco, cámara y capas (`banco.ts`, `camara.ts`, `capas.ts`) —
  panelBanco: PanelBanco;
  camaraUI: CamaraTallerUI;
  /** F7 (BL-T7-CAPAS): las capas de análisis, estén cargadas o no (F20). Se crean después del taller; hasta entonces, nada que avisar. */
  capas: CapasEnJuego | null;

  // — rieles (`via.ts`, `convoy.ts`) —
  editorVia: EditorViaEnJuego;
  modoVia: ModoViaEnJuego;
  modoViaUI: ModoViaUIEnJuego;
  /** F20: trae el mundo sin abrirlo (para lo que necesita `modoEscenario`). Falla si no hay red. */
  cargarMundo: () => Promise<void>;
  /** La vía de la prueba: la del modo «Vía» si tiene tramos (la física la usa por `EscenarioMundo.via`, BL-T8-VIA). */
  escenarioDePrueba: () => EscenarioMundo;
  modoViaAbierto: () => boolean;
  entrarVia: () => void;
  salirVia: () => void;
  pantallaConvoy: PantallaConvoy;
  /** F12 (`via.ts`): la pestaña de «Mundo» que se abre (Vía u Objetos); con el mundo abierto, cambia a ella. Sin `f12`, solo hay Vía. */
  elegirPestanaMundo: (p: PestanaMundo) => void;

  // — escenario-armado (`escenario.ts`, F12) —
  /** El modo «Escenario» (pestaña Objetos de «Mundo»): null con `?f12=0` y mientras nadie lo ha necesitado (F20, `via.ts`). La prueba suma `elementosParaPrueba()` a su geometría (D-11). */
  modoEscenario: ModoEscenario | null;
  /** La banda de avisos de F12 en la prueba (`AvisosInteraccion.md`): null con `?f12=0`. */
  bandaAvisos: BandaAvisos12 | null;
  /** F12 (BL-T12-ARREGLOS): tocar objetos y la Cinta en la prueba, la leyenda y la insignia «!» (`toque-prueba.ts`). null con `?f12=0`. */
  toquePrueba: ToquePrueba | null;
  /** «Vagones» del modo «Vía»: abre o cierra la hoja «Poner en la vía». */
  alternarHojaConvoy: () => Promise<void>;
  refrescarStatsTren: () => void;
  dibujoEnganches: DibujoEnganches | null;
  /** Los planos que la hoja ofrece (los guardados y, con `?convoy=`, los de ejemplo), por id: la prueba los lee de aquí. */
  planosConvoy: Map<string, PlanoGuardado>;
  convoyDePrueba: (esc: EscenarioMundo, g: GrafoVehiculo) => ConvoyEnVia | null;
  cuerposDeTren: (sesion: SesionPrueba, g: GrafoVehiculo) => number;

  // — guardado-planos (`planos.ts`) —
  abrirPlanos: () => Promise<void>;
  guardarPlano: (nombre: string) => Promise<void>;
  cargarPlano: (id: string) => Promise<void>;
  exportarPlano: (id: string) => Promise<void>;
  importar: (f: File) => Promise<void>;
  borrarPlano: (id: string) => Promise<void>;
  /** BL-VR-10: el autoguardado del taller para las pruebas (`depuracion.ts` lo pone en `window.__blocky.autoguardado`). */
  autoguardado: AutoguardadoParaPruebas;

  // — bucle (`bucle.ts`) —
  bucle: Bucle;
}

/**
 * F12 encendida por defecto (BL-T12-BANDERA, criterio 9 de F12): sin `f12` en la dirección, encendida; con `?f12`, `?f12=1`, también; con `?f12=0`, `false`, `no`
 * u `off`, apagada (como `banderaEncendida`, sin cambiar su contrato). Pura.
 */
export function f12Encendida(search: string): boolean {
  if (!new URLSearchParams(search).has(BANDERA_F12)) return true;
  return banderaEncendida(search, BANDERA_F12);
}

/**
 * F13 encendida por defecto (BL-T13-BANDERA, criterio 9 de F13): sin `f13` en la dirección, encendida; con `?f13`, `?f13=1`, también; con `?f13=0`, `false`, `no`
 * u `off`, apagada (solo para comparar con F12 si algo falla). Como `f12Encendida`, sin cambiar el contrato de `banderaEncendida`. Pura.
 */
export function f13Encendida(search: string): boolean {
  if (!new URLSearchParams(search).has(BANDERA_F13)) return true;
  return banderaEncendida(search, BANDERA_F13);
}

/**
 * Lo primero del arranque, en el orden de siempre: catálogo, modelo, escenario, escena, entrada, rendimiento y planos.
 * El resto del contexto lo llenan las funciones `registrar…`. Rapier ya no se espera aquí (D-124): la física se precarga tras mostrar el taller
 * (`precargarFisicaAlQuedarLibre`, la llama `main.ts`) o se pide al probar.
 */
export async function crearContexto(): Promise<Contexto> {
  const raiz = document.getElementById('bl-app')!;
  const lienzo = document.getElementById('bl-lienzo') as HTMLCanvasElement;

  // — catalogo-piezas —
  // F12 (D-108): el catálogo trae siempre la Cinta, así un plano que la tiene la abre como Cinta (quieta con `?f12=0`, no un hueco «?», BL-F12-VIVO 6). La
  // paleta la muestra solo con F12 encendida (`piezasDePaleta`), que es lo de siempre desde BL-T12-BANDERA.
  const f12 = f12Encendida(location.search);
  // F13 (BL-T13-CIERRE-A, encendida para todos desde BL-T13-BANDERA): el catálogo suma la Hélice tras la Cinta; con `?f13=0`, el de F12.
  const f13 = f13Encendida(location.search);
  const catalogo = cargarCatalogo(f13 ? CATALOGO_F13 : CATALOGO_CON_CINTA);
  const def = catalogo.obtener;

  // — modelo-vehiculo —
  const modelo = new ModeloVehiculo();

  // — simulacion-fisica — a pedido (D-124, BL-T14-CARGA): `src/fisica/cargar.ts`; el taller abre sin esperar a Rapier.

  // — mundo-pruebas —
  // `?escenario=lomas-y-tramo` en la dirección elige el terreno; sin él, o con un id que no existe, el de F0.
  // F13: también `?escenario=lago` y `?escenario=mar` (D-119), salvo con `?f13=0`; el Mar abre con su oleaje (`arranque/clima.ts`).
  const escenario = escenarioPorId(new URLSearchParams(location.search).get('escenario'), { f13 });

  // — render-escena —
  const escena = new Escena(lienzo);
  // Con `?f12=0` la Cinta de un plano se dibuja quieta (lona oscura, chevrones apagados, D-108).
  escena.cintasQuietas = !f12;
  escena.construirMundo(escenario);

  // — entrada-controles —
  const entrada = new EstadoEntrada();
  conectarTeclado(entrada, window);
  const tactil = crearControlesTactiles(raiz, entrada);
  const esTactil = () => window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  // — presupuesto-rendimiento —
  const medidor = new MedidorFps();

  // — guardado-planos —
  // Desde BL-MJ-2 el constructor no tira (sin IndexedDB cae a la memoria de la pestaña). El tipo sigue admitiendo null para quien lo mira.
  const almacen: AlmacenPlanos | null = new AlmacenPlanos();

  // El resto (la interfaz, el taller, la vía…) lo llenan las funciones `registrar…` en el orden de `main.ts`.
  const ctx = {
    raiz,
    lienzo,
    catalogo,
    def,
    modelo,
    escenario,
    escena,
    entrada,
    tactil,
    esTactil,
    medidor,
    almacen,
    f12,
    f13,
    sesionClima: SESION_CLIMA_INICIAL,
    fijarSesionClima: () => {},
    modoEscenario: null,
    bandaAvisos: null,
    toquePrueba: null,
    prueba: null,
    repeticion: null,
    encaje: null,
    dibujo: null,
    mesa: null,
    medidas: null,
    guiaMotor: null,
    kit: null,
    separar: null,
    paleta: null,
    instrucciones: null,
    transmision: null,
    motorPropio: null,
    secciones: crearRegistro<SeccionInspector>(ordenDeSecciones),
    entradasVista: crearRegistro<EntradaVista>(ordenDeEntradas),
    arbol: null,
    ver: null,
    aspecto: null,
    relacionar: null,
    moverMecanismo: null,
    explotar: null,
    medir: null,
    pasos: null,
    vuelo: null,
    pruebaGrafo: null,
    pruebaHoja: null,
    golpesUniones: new Map<string, number>(),
    cancelarCargaFisica: () => false,
    diagnostico: null,
    capas: null,
    dibujoEnganches: null,
    espejo: false,
    planosConvoy: new Map<string, PlanoGuardado>(),
    alCambiarCandidata: () => {},
    alPintarSeleccion: () => {},
    elegirPestanaPlanos: () => {},
  } satisfies Partial<Contexto>;
  return ctx as Partial<Contexto> as Contexto;
}

/**
 * D-124 (BL-T14-CARGA): la precarga de la física. `main.ts` la llama cuando el taller ya está listo (`window.__blocky.estado`); se pide en el primer
 * momento libre (`requestIdleCallback`, o un `setTimeout` de 0 donde no está) para no frenar el primer dibujo. Si falla (sin red), no pasa nada:
 * «Probar ▶» la vuelve a pedir y dice si no se pudo. Devuelve la promesa de la carga (resuelve también si falla).
 */
export function precargarFisicaAlQuedarLibre(): Promise<void> {
  const g = globalThis as unknown as { requestIdleCallback?: (cb: () => void, op?: { timeout: number }) => number };
  return new Promise<void>((listo) => {
    const ir = (): void => void cargarFisica().then(
      () => listo(),
      () => listo(),
    );
    if (g.requestIdleCallback) g.requestIdleCallback(ir, { timeout: 500 });
    else setTimeout(ir, 0);
  });
}
