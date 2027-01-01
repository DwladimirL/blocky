// `src/render/escena/` · la base: todos los campos de la escena y su constructor. Un campo con valor inicial va solo aquí: en una capa se pondría después del constructor.
import { AmbientLight, BufferGeometry, CanvasTexture, Color, DirectionalLight, GridHelper, Group, HemisphereLight, LineSegments, Mesh, Points, PCFSoftShadowMap, OrthographicCamera, PerspectiveCamera, Plane, Raycaster, Scene, Vector3, Box3, Quaternion, Sphere, WebGLRenderer, type Intersection, type Material } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BotonesTaller, type BotonVisible } from '../botones';
import { CamaraSeguimiento } from '../camara-seguimiento';
import { CAMPO_PERSECUCION_GRADOS, type CamaraVehiculo } from '../camaras';
import { EVENTO_CAMARA_SIGUIENTE } from '../../entrada/entrada';
import { EVENTO_RESALTAR_PIEZAS, type DetalleResaltar } from '../../vehiculo/mecanismos';
import { Cielo } from '../cielo';
import { ControlCalidad, EVENTO_FIJAR_CALIDAD, type AjusteCalidad, type EscalonCalidad } from '../../rendimiento/calidad';
import { calidadElegida, escalonAutoGuardado } from '../../rendimiento/ajustes';
import { EVENTO_ZONA_LIBRE, type Reserva } from '../../ui/zona-libre';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { type BuscarDef, cajaVehiculo } from '../../vehiculo/geometria';
import { DibujoCinta } from '../cinta';
import type { PinturaCapa } from '../capa-esfuerzo-material';
import type { MarcaPieza } from '../marcas-diagnostico';
import type { Diagnostico } from '../../contratos/diagnostico';
import { EVENTO_DIAGNOSTICO, type DetalleDiagnostico } from '../../ui/diagnostico-html';
import { MotorCorte } from '../motor-corte';
import { DibujoMotoresArmados } from '../motor-armado';
import { MotorPorDentro } from '../motor-interior';
import type { MotoresPropiosEnEscena } from '../motor-propio/en-escena';
import type { EstadoGizmo } from '../../contratos/seleccion';
import { CapaGizmo, radiosDeTokens, type DibujoGizmo } from '../gizmo';
import type { IdVista } from '../vistas-taller';
import { AguaDibujo } from '../agua';
import { ParticulasClima } from '../clima';
import { EfectosAgua } from '../estela';
import { SESION_CLIMA_INICIAL, type SesionClima } from '../../contratos/clima';
import { Silueta } from '../silueta';
import { DibujoTransmision } from '../transmision';
import { type MiraMotor, token, type Marcas, type RepeticionAbierta, type FilaInsigniaDano, type PosesPuestas, type SoldaduraDibujada, type ToqueEnTapa } from './comun';
import { AmbienteEstudio } from '../estudio/ambiente';
import { materialDeEstudioPedido, sombrasPermitidas } from '../../rendimiento/ajustes';
import type { DondeSeDibuja } from './materiales';
import type { CapaVista } from './vista-tipos';

/** La base de `Escena`: sus campos y su arranque. Las demás capas se encadenan sobre ella (`README.md`). */
export abstract class EscenaBase {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** La cámara del taller en perspectiva (la vista libre de siempre). */
  protected readonly camaraPersp: PerspectiveCamera;
  /** La cámara del taller ortográfica, para las vistas exactas (BL-VR-4): sin perspectiva, las medidas se leen derechas contra la rejilla. */
  protected readonly camaraOrto: OrthographicCamera;
  /** La vista exacta puesta, o null en la vista libre. */
  protected vista: IdVista | null = null;
  /** Medio alto de la cámara ortográfica sin zoom, en m. */
  protected medioAltoOrto = 2;
  /** Una rejilla de 0,5 m en el plano de la vista, detrás del vehículo (frente, atrás, izquierda, derecha). */
  protected rejillaVista: GridHelper;
  /** La flecha en el suelo que marca el frente del vehículo (+Z) en el taller. */
  protected flechaFrente = new Group();
  /** El viaje de la cámara al enfocar o al cambiar de vista: el centro y la posición van de un lado a otro con suavidad. */
  protected viaje: { desdeCentro: Vector3; haciaCentro: Vector3; desdePos: Vector3; haciaPos: Vector3; inicioMs: number; duracionMs: number } | null = null;
  readonly camaraManejo: PerspectiveCamera;
  readonly orbita: OrbitControls;
  protected modo: 'taller' | 'manejo' = 'taller';
  protected grupoTaller = new Group();
  protected grupoManejo = new Group();
  protected gruposCuerpo = new Map<number, Group>();
  protected mallas = new Map<Uid, Mesh>();
  /** BL-T12-ARREGLOS (pedido de BL-T12-CIERRE): la lona y los chevrones de cada pieza Cinta del vehículo (`DibujoCinta`, `Cinta.md` C5/C7). */
  protected cintas = new Map<Uid, DibujoCinta>();
  /** Sin `?f12` (D-108) la Cinta se dibuja quieta: lona oscurecida y chevrones apagados. Lo fija el arranque. */
  cintasQuietas = false;
  protected fantasma = new Group();
  /** F18 (D-167): las piezas que faltan de un kit. Vacía si no hay ninguno abierto. */
  readonly silueta = new Silueta();
  /** F19 (D-174): lo que se dibuja de la transmisión armada, en el marco del vehículo. */
  readonly transmision = new DibujoTransmision();
  /** F10 (D-92, BL-P8 `Simetria.md`): el plano X = 0 con el espejo encendido y la gemela de lo que se coloca (contorno de puntos al 50 %). */
  protected planoEspejo = new Group();
  protected fantasmaGemela = new Group();
  /** F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo y la normal de la cara donde se apoya la pieza que se coloca (`.bl-fantasma__disco`, `__normal`). */
  protected apoyo = new Group();
  protected espejoEncendido = false;
  protected marcadores = new Group();
  protected cables = new Group();
  /** Puntos de control, marcas de arista y el hueco elegido de la herramienta de esculpir. */
  protected controles = new Group();
  protected mundo = new Group();
  /** F13: el agua dibujada de cada elemento `agua` del escenario (en vez de su caja), con la ola en el sombreador. */
  protected aguasDibujo: AguaDibujo[] = [];
  protected quitarEscuchasAgua: (() => void)[] = [];
  /** F13: lluvia y nieve (solo al probar); se crean la primera vez que el clima no es seco. */
  protected particulas: ParticulasClima | null = null;
  /** BL-T13-ARREGLOS (BL-F13-VIVO 7): estela de la hélice y burbujas al hundirse (`render/estela.ts`); se crean la primera vez que hacen falta. */
  protected efectosAgua: EfectosAgua | null = null;
  /** F15: la repetición abierta, con lo que hay que devolver al cerrarla; null si no hay. */
  protected repeticion: RepeticionAbierta | null = null;
  protected quitarEscuchaParticulas: (() => void) | null = null;
  protected sesionClima: SesionClima = SESION_CLIMA_INICIAL;
  /** F13: s de la prueba, el mismo que la física pasa a `alturaOla` (`SesionPrueba.dibujar`). */
  protected tiempoPrueba = 0;
  /**
   * Lo del banco que no es el suelo (la mesa y su caja): solo se ve al probar. En el taller el vehículo se arma sobre el suelo (y = 0)
   * y la mesa del banco (0,8 m) lo tapaba (BL-F6-VIVO hallazgo 5): en el taller no se dibuja.
   */
  protected obstaculosMundo = new Group();
  protected rejilla: GridHelper;
  protected raycaster = new Raycaster();
  protected planoSuelo = new Plane(new Vector3(0, 1, 0), 0);
  protected colores: Record<string, Color>;
  protected ultimoGrafo: { grafo: GrafoVehiculo; def: BuscarDef; marcas: Marcas } | null = null;
  protected seguimiento = new CamaraSeguimiento();
  // — manejo: cámaras (D-42), piezas y resaltado (D-35) —
  protected camaras: CamaraVehiculo[] = [];
  protected camaraActiva = 0;
  protected manejoGrafo: { grafo: GrafoVehiculo; def: BuscarDef } | null = null;
  protected piezasManejo = new Map<Uid, { malla: Mesh; contorno: LineSegments; grupo: Group }>();
  /** F17 (D-150): los motores armados a mano que se mueven por fórmula en la prueba, dibujados por partes. null si no hay. */
  protected motoresArmados: DibujoMotoresArmados | null = null;
  /** F24 (D-209): los motores propios, dibujados. null hasta que el vehículo lleva uno y baja su código. */
  protected motoresPropios: MotoresPropiosEnEscena | null = null;
  /** F6: el motor dibujado en corte en el banco, por uid del motor (solo en la prueba del banco). */
  protected cortes = new Map<Uid, MotorCorte>();
  /** F6 (D-35): los motores que detonan, para pintarlos aunque el diagnóstico no los marque (leve = amarillo, fuerte = rojo con «!»). */
  protected detonan = new Map<Uid, 'leve' | 'fuerte'>();
  protected firmaDetonan = '';
  protected resaltadas = new Map<Uid, 'amarillo' | 'rojo'>();
  /** Lo que el diagnóstico marca (D-35, D-45), por uid: lo pintan el taller (estimado) y la prueba (en vivo). */
  protected marcasDiag = new Map<Uid, MarcaPieza>();
  /** F7 (BL-T7-CAPAS): cómo pinta la capa de esfuerzo cada pieza; manda sobre el diagnóstico mientras la capa está encendida (mismos colores y umbrales). */
  protected pinturaCapa = new Map<Uid, PinturaCapa>();
  protected firmaCapa = '';
  /** El grupo del cuerpo con más piezas en la prueba (el chasis): las capas lo siguen. */
  protected grupoChasis: Group | null = null;
  protected firmaDiag = '';
  protected texturaInsignia: CanvasTexture | null = null;
  protected transparentes = new Set<Uid>();
  protected campoVisionActual = CAMPO_PERSECUCION_GRADOS;
  protected cielo!: Cielo;
  protected ultimoDibujoMs = 0;
  /** Espacio que tapa la vista previa abajo en el teléfono (lo avisa `ui/espacio-vista`). */
  tiempoCuadroMs = 0;
  // — F9 (BL-T9-GIZMO, D-82): el gizmo unificado. El editor escribe `EstadoGizmo` y lo pasa con `mostrarGizmo`; la escena lo dibuja cada cuadro. —
  /** Lo que el editor pidió dibujar, o null (sin selección no hay gizmo). */
  protected estadoGizmo: EstadoGizmo | null = null;
  /** La capa SVG del gizmo (null sin documento, en las pruebas de Node). */
  protected capaGizmo: CapaGizmo | null = null;
  /** El último dibujo del gizmo (lo usa `asaBajo`). */
  protected dibujoGizmo: DibujoGizmo | null = null;
  /** Con el dedo, el gizmo usa `--gizmo-r-tactil`; con ratón, `--gizmo-r`. Arranca con `pointer: coarse`; cambia con el último puntero. */
  protected punteroTactil = false;
  protected radiosGizmo = { raton: 112, tactil: 128 };
  /** Tiempo de disponer y pintar el gizmo en el último cuadro, en ms (va incluido en `tiempoCuadroMs`). */
  tiempoGizmoMs = 0;
  /** Se llama cuando el contexto WebGL vuelve tras perderse: hay que reconstruir desde el grafo. */
  alRecuperarContexto: (() => void) | null = null;
  // — BL-MJ-6: calidad gráfica adaptativa (`src/rendimiento/calidad.ts`). La escena mide sus propios cuadros en `dibujar()` y aplica el escalón. —
  /** El controlador de calidad: decide el escalón con los FPS medidos o lo deja fijo si el jugador eligió un nivel. */
  readonly calidad: ControlCalidad;
  /** El sol, que proyecta las sombras en los escalones que las llevan. */
  protected sol!: DirectionalLight;
  // — F20 (D-191): el aspecto de estudio del taller (`estudio.ts`, `src/render/estudio/`) —
  protected ambiente!: AmbienteEstudio;
  /** ¿El taller muestra el mundo (el modo Mundo)? Ahí va con el dibujo de siempre. Lo pone `arranque/aspecto.ts`. */
  tallerEnElMundo: () => boolean = () => false;
  /** Lo elegido mientras se le prueba un color: va sin tinte y con contorno. null: con su tinte. */
  protected eligiendoColor: string | null = null;
  /** Con qué materiales se armó el taller que se ve. */
  protected tallerDibujado: DondeSeDibuja | null = null;
  protected cuadrosHastaPreparar = 0;
  /** El centro y el radio de lo que se arma, para su sombra, y el vehículo del que salieron. */
  protected readonly bultoTaller = { de: null as GrafoVehiculo | null, centro: new Vector3(), radio: 1 };
  protected readonly permitido = { material: materialDeEstudioPedido(), sombras: sombrasPermitidas() };
  /** El antialias con que se creó el lienzo (WebGL no lo cambia en vivo). */
  readonly antialiasDelLienzo: boolean;
  /** Cuadros hasta volver a marcar qué mallas dan y reciben sombra (las piezas nuevas entran solas). */
  protected cuadrosHastaMarcarSombras = 0;
  /** F16 (D-141): los botones de las caras. null hasta que el encaje se engancha (`verBotones`). */
  protected botones: BotonesTaller | null = null;
  /** Los botones del vehículo dibujado, para no volver a contarlos en cada cuadro de una pose. */
  protected botonesContados: BotonVisible[] = [];
  /** F16: con los botones a la vista, los puntos amarillos sobran para una pieza que encaja por ellos. */
  protected sinPuntos = false;
  protected reserva: Reserva = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };
  protected reservaCongelada = false;
  /** F17 (D-148): qué piezas se ven con la mesa abierta, o null si se ven todas. */
  protected aislar: ((p: PiezaColocada) => boolean) | null = null;
  protected juntando = false;
  protected porRehacer = false;
  // ——— El motor chico por dentro (F17, PA-29, `motor-interior.ts`) ———

  /** Los contornos del taller, para cambiar solo los del motor al verlo por dentro. */
  protected readonly contornosTaller = new Map<Uid, LineSegments>();
  protected soldadurasTaller: SoldaduraDibujada[] = [];
  /** Las piezas que el motor en corte dibuja a su manera: su contorno de siempre está escondido. */
  protected fueraDelCorte: ReadonlySet<Uid> = new Set();
  // — F20 (D-189, D-190, D-195): poses de paso y capa de vista del taller (`vistas.ts`) —
  protected posesTaller: PosesPuestas | null = null;
  protected capaVista: CapaVista | null = null;
  /** ¿El taller se dibuja ahora distinto de como se armó? Sin poses ni capa, nada de `vistas.ts` corre. */
  protected vistasPuestas = false;
  /** Dónde dejó `construirTaller` cada pieza, para devolverla. */
  protected readonly sitiosTaller = new Map<Uid, { posicion: Vector3; giro: Quaternion }>();
  protected porAvisar: (() => void)[] = [];
  /** Los bloques del motor en corte de la mesa mientras van enteros por una pose o por la capa de vista. */
  protected bloquesDelCorte: readonly Uid[] = [];
  protected corteTaller = false;
  protected interiorTaller: MotorPorDentro | null = null;
  protected cerrarCorteTaller: (() => void)[] = [];
  protected interiores: MotorPorDentro[] = [];
  /** Los que tienen piezas chicas: solo con ellos hay botón «Ver por dentro». */
  protected uidsChicos = new Set<Uid>();
  protected miraMotor: MiraMotor | null = null;
  protected sueltasMotor = new Set<Uid>();
  /** «Ver por dentro» (X) encendido: abre en corte todos los motores armados. Se apaga al salir de la prueba. */
  verPorDentro = false;
  /** En el banco los motores armados van siempre en corte. */
  motoresEnCorte = false;
  /** Cambiar de vista de golpe, sin los 200 ms (con `prefers-reduced-motion`, siempre). */
  sinTransiciones = false;
  protected readonly menosMovimiento = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  /** F13 (BL-T13-REPARAR): cuántas uniones rotas se dibujan en el taller ahora (para las e2e). */
  rotasDibujadas = 0;
  /** BL-VR-19: cuántas piezas sueltas por una unión rota llevan el contorno discontinuo ahora (para las pruebas). */
  sueltasDibujadas = 0;
  /** BL-VR-19: las insignias numeradas de la hoja del daño sobre cada pieza (`Dano.md` DA2). */
  protected readonly insigniasDano = new Group();
  protected readonly texturasNumero = new Map<number, CanvasTexture>();
  protected filasDano: readonly FilaInsigniaDano[] | null = null;
  protected texturaRota: CanvasTexture | null = null;
  // ——— F18: piezas sueltas y lo que se separa (D-164, D-165, `SepararPiezas.md`) ———

  /** Cuántos grupos sueltos llevan anillo ahora (para las pruebas). */
  anillosDibujados = 0;
  protected texturaSuelta: CanvasTexture | null = null;
  /** Lo que se está separando: una sola malla y un solo contorno para todo, los puntos de donde salió y su anillo. */
  protected llevadas: { grupo: Group; malla: Mesh; halo: Mesh; contorno: LineSegments; anillo: Mesh; puntos: Points } | null = null;
  protected readonly vInsignia = new Vector3();
  protected readonly esferaBanco = new Sphere();
  protected readonly miraBanco = new Vector3();
  protected readonly posBanco = new Vector3();
  protected bancoListo = false;
  protected readonly cajaVehiculo = new Box3();
  protected readonly esquina = new Vector3();
  protected cuadrosEncuadre = 0;

  constructor(readonly lienzo: HTMLCanvasElement) {
    const ajuste = calidadElegida();
    this.calidad = new ControlCalidad(ajuste, escalonAutoGuardado());
    this.antialiasDelLienzo = this.calidad.escalon.antialias;
    // La plantilla (D-190) pinta la tapa del corte. WebGL la da o no al crear el lienzo: no se puede encender después.
    this.renderer = new WebGLRenderer({ canvas: lienzo, antialias: this.antialiasDelLienzo, powerPreference: 'high-performance', stencil: true });
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.colores = {
      estructura: new Color(token('--bl-pieza-estructura', '#d9d4c7')),
      rueda: new Color(token('--bl-pieza-rueda', '#3b3f45')),
      motor: new Color(token('--bl-pieza-motor', '#e07a3f')),
      bateria: new Color(token('--bl-pieza-bateria', '#3f9bd9')),
      otro: new Color(token('--bl-pieza-otro', '#9aa5b1')),
      contorno: new Color(token('--bl-pieza-contorno', '#22262b')),
      valido: new Color(token('--bl-fantasma-valido', '#36c275')),
      invalido: new Color(token('--bl-fantasma-invalido', '#e5483d')),
      cable: new Color(token('--bl-cable', '#f2c230')),
      suelo: new Color(token('--bl-suelo', '#c8cfc4')),
      sueloLinea: new Color(token('--bl-suelo-linea', '#aab3a6')),
      rampa: new Color(token('--bl-rampa', '#b9a98c')),
      seleccion: new Color(token('--bl-color-acento', '#f2b705')),
      // F4: mecanismos y cámaras con sus tokens (`--piece-mechanism`, `--piece-camera`).
      mecanismo: new Color(token('--bl-pieza-mecanismo', '#5b4fc4')),
      camara: new Color(token('--bl-pieza-camara', '#f2b705')),
      // F17: la culata del motor chico.
      riel: new Color(token('--riel', '#9aa3ab')),
      // F13 (BL-P11): la hélice con su token.
      helice: new Color(token('--bl-pieza-helice', '#b8487f')),
      lente: new Color(token('--world-outline', '#1a2026')),
      // Diagnóstico (D-35): `--diag-cerca` y `--diag-pasado` llegan con la tanda 4 (BL-T4-INTERFAZ); mientras, sus alias más cercanos del diseño.
      diagCerca: new Color(token('--diag-cerca', token('--accent-edge', '#b78700'))),
      diagPasado: new Color(token('--diag-pasado', token('--worse', '#b3261e'))),
      // F6 (BibliotecaEnsambles.md EM4): el hueco «?» de una pieza faltante.
      huecoRelleno: new Color(token('--warn-tint', '#fcefc6')),
      huecoBorde: new Color(token('--warn', '#7d5300')),
      // F10 (BL-P8 `Simetria.md`): el plano X = 0 lleva el color del eje X del gizmo.
      ejeX: new Color(token('--eje-x', '#b8332a')),
      acento: new Color(token('--accent', '#f2b705')),
    };
    this.scene.background = new Color('#a9cde6');
    this.cielo = new Cielo(this.scene.background);
    if (typeof document !== 'undefined') {
      // La interfaz avisa qué lados tapan sus paneles (paleta, hoja, panel lateral): el vehículo se centra en lo que queda libre.
      document.addEventListener(EVENTO_ZONA_LIBRE, (e) => {
        const r = (e as CustomEvent<Reserva>).detail;
        this.reservarEspacio(r.arriba, r.abajo, r.izquierda, r.derecha);
      });
    }

    if (typeof document !== 'undefined') {
      // «Cámara siguiente» (tecla C o botón en pantalla) y el resaltado de piezas de los avisos llegan como eventos del documento, sin que este nodo dependa de la entrada ni de la interfaz.
      document.addEventListener(EVENTO_CAMARA_SIGUIENTE, () => this.siguienteCamara());
      document.addEventListener(EVENTO_DIAGNOSTICO, (e) => this.marcarPiezas((e as CustomEvent<DetalleDiagnostico>).detail.diagnostico));
      document.addEventListener(EVENTO_RESALTAR_PIEZAS, (e) => this.resaltarManejo((e as CustomEvent<DetalleResaltar>).detail.piezas));
    }

    this.camaraPersp = new PerspectiveCamera(50, 1, 0.02, 500);
    this.camaraPersp.position.set(3.2, 2.6, -3.6);
    this.camaraOrto = new OrthographicCamera(-2, 2, 2, -2, -200, 400);
    this.camaraManejo = new PerspectiveCamera(60, 1, 0.1, 800);
    this.orbita = new OrbitControls(this.camaraPersp, lienzo);
    this.orbita.target.set(0, 0.4, 0);
    this.orbita.enableDamping = true;
    // BL-VR-4: para el trabajo de detalle la cámara se acerca hasta 30 cm, y la rueda acerca hacia donde apunta el cursor (no hacia el centro).
    this.orbita.minDistance = 0.3;
    this.orbita.maxDistance = 40;
    this.orbita.zoomToCursor = true;
    this.orbita.maxPolarAngle = Math.PI * 0.49;
    this.orbita.minZoom = 0.2;
    this.orbita.maxZoom = 20;
    // Tocar o arrastrar el centro a mano corta el viaje de la cámara.
    this.orbita.addEventListener('start', () => (this.viaje = null));
    this.orbita.update();

    const hemi = new HemisphereLight('#ffffff', '#8a8f84', 1.6);
    const sol = new DirectionalLight('#ffffff', 2.2);
    sol.position.set(6, 12, -4);
    // Sombras (solo en los escalones de calidad alta): un mapa de 1024 px que cubre 24 m alrededor de lo que se mira; el sol sigue a la cámara.
    sol.shadow.mapSize.set(1024, 1024);
    const cs = sol.shadow.camera;
    cs.left = -12;
    cs.right = 12;
    cs.top = 12;
    cs.bottom = -12;
    cs.near = 1;
    cs.far = 60;
    sol.shadow.bias = -0.0005;
    sol.shadow.normalBias = 0.02;
    this.sol = sol;
    this.ambiente = new AmbienteEstudio({ renderer: this.renderer, scene: this.scene, sol, cielo: this.cielo.color });
    this.repintarEstudio();
    this.scene.add(hemi, sol, sol.target, new AmbientLight('#ffffff', 0.25));

    this.rejilla = new GridHelper(20, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    this.rejilla.position.y = 0.002;
    this.rejillaVista = new GridHelper(20, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    this.rejillaVista.visible = false;
    this.armarFlechaFrente();
    this.scene.add(this.mundo, this.rejilla, this.rejillaVista, this.flechaFrente, this.grupoTaller, this.grupoManejo, this.fantasma, this.fantasmaGemela, this.apoyo, this.planoEspejo, this.marcadores, this.cables, this.controles, this.silueta.grupo, this.transmision.grupo, this.ambiente.grupo);

    // BL-VR-19 (`Dano.md` DA2): abrir o cerrar la hoja del daño («Ver») pone o quita las insignias numeradas sobre las piezas.
    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined')
      new MutationObserver((ms) => {
        if (ms.some((m) => (m.target as Element).classList?.contains('bl-hoja-dano'))) this.ponerInsigniasDano();
      }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    if (typeof document !== 'undefined') {
      this.capaGizmo = new CapaGizmo(lienzo);
      this.radiosGizmo = radiosDeTokens();
      this.punteroTactil = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      // El tipo del último puntero decide el radio (un iPad con teclado y trackpad pasa a ratón y vuelve al dedo).
      lienzo.addEventListener('pointerdown', (e) => this.fijarPunteroGizmo(e.pointerType === 'touch' || e.pointerType === 'pen'), { capture: true });
    }

    this.aplicarCalidad(this.calidad.escalon, ajuste === 'automatica' ? 'al cargar' : 'calidad fija al cargar');
    if (typeof document !== 'undefined') {
      // La interfaz cambia «Calidad: automática · alta · media · baja» con este evento; se guarda en este navegador.
      document.addEventListener(EVENTO_FIJAR_CALIDAD, (e) => this.fijarAjusteCalidad((e as CustomEvent<AjusteCalidad>).detail));
    }

    lienzo.addEventListener('webglcontextlost', (e) => e.preventDefault());
    lienzo.addEventListener('webglcontextrestored', () => {
      this.ambiente.alRecuperar();
      if (this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
      this.alRecuperarContexto?.();
    });
  }

  // Lo que la base o una capa anterior llama y pone una capa de más arriba.
  abstract reservarEspacio(arribaPx: number, abajoPx: number, izquierdaPx?: number, derechaPx?: number): void;
  abstract siguienteCamara(): void;
  abstract marcarPiezas(d: Diagnostico | null): void;
  abstract resaltarManejo(piezas: { uid: Uid; nivel: 'amarillo' | 'rojo' }[]): void;
  abstract ponerInsigniasDano(filas?: readonly FilaInsigniaDano[] | null): void;
  abstract fijarPunteroGizmo(tactil: boolean): void;
  abstract fijarAjusteCalidad(ajuste: AjusteCalidad): void;
  abstract construirTaller(entero: GrafoVehiculo, def: BuscarDef, marcas?: Marcas): void;
  abstract cerrarRepeticion(): void;
  abstract repintarEstudio(): void;
  protected abstract aplicarCalidad(escalon: EscalonCalidad, motivo: string): void;
  protected abstract armarFlechaFrente(): void;
  /** El primer toque del rayo ya puesto en `raycaster`, con lo que la capa de vista deja tocar. */
  protected abstract primerToque(): Intersection | ToqueEnTapa | null;
  protected abstract aplicarVistas(): void;
  protected abstract vestirPieza(uid: Uid): void;
  protected abstract vistasAlRehacer(): void;
  protected abstract vistasTrasRehacer(): void;
  protected abstract grupoDeCuerpo(id: number): Group;

  protected vaciar(g: Group): void {
    g.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
      (m.userData?.matBase as Material | undefined)?.dispose();
      // F13: la geometría sin abollar de una pieza abollada en la prueba (la que se ve es la copia hundida).
      (m.userData?.geomOriginal as BufferGeometry | undefined)?.dispose();
    });
    g.clear();
  }
}
