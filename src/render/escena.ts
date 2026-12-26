// Nodo `render-escena`: dibuja el mundo y el vehículo, con la cámara orbital del taller y la de persecución.
// El aspecto final lo fija `estilo-visual` (D-22); aquí, formas simples con toon shading y contorno de aristas.
import {
  AmbientLight,
  BoxGeometry,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  RingGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  GridHelper,
  Group,
  HemisphereLight,
  Matrix4,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  PCFSoftShadowMap,
  MeshBasicMaterial,
  OctahedronGeometry,
  MeshToonMaterial,
  MOUSE,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  TOUCH,
  Plane,
  Quaternion,
  Ray,
  Raycaster,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  Box3,
  Sphere,
  WebGLRenderer,
  type BufferGeometry as Geo,
  type Intersection,
  type Material,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { agujerosLocales } from '../vehiculo/agujeros';
import { bordesDePieza } from './bordes';
import { BotonesTaller, botonesVisibles } from './botones';
import { esParametrica, geometriaForma, medidasForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { contornoSoldadura } from './contorno';
import { bordeHueco, signoHueco } from './hueco-faltante';
import { CAMARA, CamaraSeguimiento, factorAlejar } from './camara-seguimiento';
import { camaraSiguiente, CAMPO_PERSECUCION_GRADOS, encuadreDeCamara, listaDeCamaras, piezasQueEnvuelven, textoCamaraActiva, type CamaraVehiculo } from './camaras';
import { EVENTO_CAMARA_SIGUIENTE } from '../entrada/entrada';
import { EVENTO_CAMARA_ACTIVA, EVENTO_RESALTAR_PIEZAS, EVENTO_VEHICULO_EN_MANEJO, gruposUsados, posesDeReposo, type DetalleCamaraActiva, type DetalleResaltar, type DetalleVehiculoEnManejo } from '../vehiculo/mecanismos';
import { Cielo } from './cielo';
import { ControlCalidad, EVENTO_CALIDAD_CAMBIO, EVENTO_FIJAR_CALIDAD, pixelRatioDe, type AjusteCalidad, type CambioCalidad, type DetalleCalidad, type EscalonCalidad } from '../rendimiento/calidad';
import { calidadElegida, escalonAutoGuardado, fijarCalidadElegida, fijarEscalonAutoGuardado } from '../rendimiento/ajustes';
import { desplazamientoDeVista, EVENTO_ZONA_LIBRE, type Reserva } from '../ui/zona-libre';
import { tienePropulsor } from '../ui/hud-vuelo';
import type { DefinicionPieza, FormaCollider } from '../contratos/catalogo';
import { definicionConMedidas, dientesDeAcople, MODULO_ENGRANAJE_M, moduloDeAcopleM, radioAcopleM } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { EscenarioMundo } from '../contratos/mundo';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { vehiculoParcial } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { medidaDeRuedaDibujada } from './rueda-dibujo';
import { DibujoCinta } from './cinta';
import { materialRayado, type PinturaCapa } from './capa-esfuerzo-material';
import { ESCALA_CONTORNO_MARCADO, firmaDeMarcas, marcasDeDiagnostico, type MarcaPieza } from './marcas-diagnostico';
import type { Diagnostico } from '../contratos/diagnostico';
import { EVENTO_DIAGNOSTICO, type DetalleDiagnostico } from '../ui/diagnostico-html';
import { piezasSueltasPorRotas } from '../diagnostico/rotas';
import { cajaVehiculo, colliderEscalado, cuaternionDe, esculpidaDe, matrizPieza } from '../vehiculo/geometria';
import { gruposSoldados } from '../vehiculo/soldadura';
import { MotorCorte, OPACIDAD_CARCASA, type EstadoCorte } from './motor-corte';
import { CAPA_JUNTAS, DibujoMotoresArmados } from './motor-armado';
import { cinematicasDeMotores, type CinematicaMotor } from '../manejo/motor-armado';
import { detalleDePieza, formaDeBloque, MotorPorDentro, type VistaMotor } from './motor-interior';
import { papelDeTipo, type PapelMotor } from '../contratos/motor-chico';
import { esMotorCilindros } from '../energia/combustible';
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import type { EjeEnPantalla, EjeGizmo, EstadoGizmo, IdAsa } from '../contratos/seleccion';
import { asaEnPunto, CapaGizmo, disponerGizmo, ejesDeCamara, radioGizmoPx, radiosDeTokens, type DibujoGizmo, type Marco } from './gizmo';
import { distanciaParaEncuadrar, EVENTO_VISTA_TALLER, medioAltoOrtografico, pasoTransicion, posicionRejilla, radioDe, vistaPorId, type DetalleVistaTaller, type IdVista } from './vistas-taller';
import { geometriaDeMalla } from './caja-control';
// F13 (BL-T13-CIERRE-A): el agua del Lago y del Mar, y la lluvia y la nieve (BL-T13-CLIMA).
import { AguaDibujo } from './agua';
import { ParticulasClima } from './clima';
import { EfectosAgua, type DatosEfectosAgua } from './estela';
import { mallaAbollada } from './dano';
import { puntoDeUnion } from '../vehiculo/dano';
import { SESION_CLIMA_INICIAL, type SesionClima } from '../contratos/clima';
import { Silueta } from './silueta';
import { COLOR_DE_TRANSMISION, DibujoTransmision, geometriaDeTransmision } from './transmision';
import { ALTO_MINIATURA_PX, ANCHO_MINIATURA_PX, capturarPixeles, pixelesADataUrl } from './captura';

/** En el banco, qué fracción del alto libre ocupa lo que se encuadra (el motor en corte o el vehículo), y desde dónde se mira: tres cuartos, adelante y arriba. */
export const FRACCION_ENCUADRE_BANCO = 0.55;
const DIRECCION_ENCUADRE_BANCO = new Vector3(-0.55, 0.45, 0.7).normalize();

/** F17: de qué color va cada pieza del motor chico (`MotorChico.md`, «Las seis piezas»). */
const COLOR_DE_PAPEL: Record<PapelMotor, string> = { bloque: 'motor', ciguenal: 'rueda', biela: 'mecanismo', piston: 'estructura', culata: 'riel', volante: 'rueda' };
/** F17: la cámara «Motor»: su campo de visión y qué parte del alto libre llena el motor (de sobra para que se vea transparente). */
export const ID_CAMARA_MOTOR = 'camara:motor';
const CAMPO_CAMARA_MOTOR_GRADOS = 45;
const FRACCION_CAMARA_MOTOR = 0.55;

/** F17: lo que sigue la cámara «Motor»: la caja del motor y desde dónde se mira, en el marco del vehículo, y una pieza de su cuerpo. */
interface MiraMotor {
  pieza: Uid;
  centro: Vector3;
  radio: number;
  direccion: Vector3;
}

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/** BL-VR-19 (`Dano.md` DA2): una fila de la hoja del daño para la escena: la pieza y su número. */
export interface FilaInsigniaDano {
  pieza: Uid;
  n: number;
}

/**
 * BL-VR-19: las filas de la hoja «Daño de la prueba» abierta (`.bl-hoja-dano`, de `src/ui/resumen-dano.ts`), con el número que muestra cada una. Vacío si la
 * hoja no está o está cerrada: las insignias solo salen con «Ver» (DA2).
 */
export function filasDeHojaDano(raiz: ParentNode | null = typeof document === 'undefined' ? null : document): FilaInsigniaDano[] {
  const hoja = raiz?.querySelector<HTMLElement>('.bl-hoja-dano');
  if (!hoja || hoja.hidden || !hoja.isConnected) return [];
  const filas: FilaInsigniaDano[] = [];
  hoja.querySelectorAll<HTMLElement>('.bl-dano-fila[data-pieza]').forEach((li, i) => {
    const n = Number(li.querySelector('.bl-dano-n')?.textContent ?? '') || i + 1;
    filas.push({ pieza: li.dataset.pieza!, n });
  });
  return filas;
}

/** El lado de la insignia «!», en m, y su parte de la medida del medio de la pieza: 0,34 m en un bloque de 0,5 m o en algo mayor, y menos en una pieza chica (BL-VR-30). */
const LADO_INSIGNIA_M = 0.34;
const INSIGNIA_DE_LA_PIEZA = 0.68;
/** El lado del disco de una unión rota entre dos piezas grandes, en m. */
const LADO_UNION_ROTA_M = 0.22;
/** El lado del número de una fila de la hoja del daño, en m. */
const LADO_NUMERO_M = 0.3;
/** Lo menos y lo más que ocupa del alto de la pantalla. */
const MINIMO_INSIGNIA = 0.022;
const TOPE_INSIGNIA = 0.07;

/** El lado de la placa de una pieza suelta, en px. */
const LADO_PLACA_SUELTA_PX = 26;
/** Cuánto asoma el contorno de lo que se separa, en m. */
const BORDE_LLEVADA_M = 0.025;
/** De un punto al siguiente de los que marcan de dónde salió lo que se separa, en m. */
const PASO_PUNTOS_M = 0.1;

/** La geometría con todos sus vértices de un color. Cambia `g`. */
function pintada(g: BufferGeometry, color: Color): BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  return g.setAttribute('color', new Float32BufferAttribute(c, 3));
}

/** Puntos a lo largo de unas aristas, seguidos como una línea de puntos. */
function puntosDeBordes(bordes: BufferGeometry): number[] {
  const p = bordes.getAttribute('position');
  const [a, b] = [new Vector3(), new Vector3()];
  const r: number[] = [];
  for (let i = 0; i + 1 < p.count; i += 2) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    const n = Math.max(1, Math.round(a.distanceTo(b) / PASO_PUNTOS_M));
    for (let k = 0; k < n; k++) r.push(...a.clone().lerp(b, k / n).toArray());
  }
  return r;
}

export interface Marcas {
  /** F18 (D-165): lo suelto, por grupos de piezas unidas entre sí: cada uno lleva un anillo doble en el suelo y la placa de la cadena abierta. */
  sueltas?: readonly (readonly Uid[])[];
  /** La altura del suelo donde van los anillos (el piso de la mesa), en m. */
  sueloM?: number;
  sinEnergia?: Uid[];
  faltantes?: Uid[];
  resaltada?: Uid | null;
  aQuitar?: Uid | null;
  origenCable?: Uid | null;
  /** Piezas elegidas con la herramienta de forma o de soldar: se tiñen con el acento. */
  seleccion?: Uid[];
  /** Dibuja el lado móvil de cada actuador en su posición de reposo (D-39), en vez de como se armó. */
  reposo?: boolean;
  /** La pieza anclada a la mesa del banco (D-44): se ve con un aro de acento. */
  ancla?: Uid | null;
}

export interface Impacto {
  pieza: Uid;
  /** Punto en el marco del vehículo. */
  punto: Vector3;
  /** Normal de la cara tocada, en el marco del vehículo. */
  normal: Vector3;
}

function geometriaDe(c: FormaCollider): Geo {
  if (c.tipo === 'caja') return new BoxGeometry(...c.medidas);
  if (c.tipo === 'esfera') return new SphereGeometry(c.radio, 20, 14);
  const g = new CylinderGeometry(c.radio, c.radio, c.alto, 24);
  if (c.eje === 'x') g.rotateZ(Math.PI / 2);
  if (c.eje === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/**
 * Una rueda (BL-MOD parte 7): la goma y, si tiene llanta, el aro del centro un poco más ancho que la goma y la maza; así se lee como rueda y no
 * como un disco o un engranaje. Una sola geometría (un material): sus bordes dibujan los círculos de la llanta.
 */
function geometriaRueda(radioM: number, anchoM: number, eje: 'x' | 'y' | 'z', llantaPct: number): Geo {
  const goma = geometriaDe({ tipo: 'cilindro', radio: radioM, alto: anchoM, eje });
  if (llantaPct <= 0) return goma;
  const r = (radioM * llantaPct) / 100;
  const aro = geometriaDe({ tipo: 'cilindro', radio: r, alto: anchoM * 1.08, eje });
  const maza = geometriaDe({ tipo: 'cilindro', radio: Math.max(r * 0.3, 0.005), alto: anchoM * 1.16, eje });
  return mergeGeometries([goma.toNonIndexed(), aro.toNonIndexed(), maza.toNonIndexed()]) ?? goma;
}

/** La malla de una pieza: toda forma nueva sale de una forma base con parámetros (`piezas-parametricas`). */
function geometriaPieza(def: DefinicionPieza | undefined, p: PiezaColocada): Geo {
  // F19 (D-174): el acople, la caja, el cardán y el diferencial tienen su dibujo aparte de la definición.
  const deTransmision = geometriaDeTransmision(def, p);
  if (deTransmision) return deTransmision;
  // Una rueda con medida elegida se dibuja con ese radio y ese ancho (D-43), los mismos que usa la física.
  const rueda = medidaDeRuedaDibujada(def, p);
  if (rueda) return geometriaRueda(rueda.radioM, rueda.anchoM, rueda.eje, rueda.llantaPct);
  if (p.malla && p.malla.vertices.length > 0) return geometriaDeMalla(p.malla); // F11 (BL-T11-HOJAS): la pieza moldeada se dibuja con su malla.
  const esculpida = def ? esculpidaDe(def, p) : null;
  if (esculpida) return esculpida.malla();
  if (def && esParametrica(def)) return geometriaForma(def, parametrosEfectivos(def, p.parametros));
  return geometriaDe(def ? colliderEscalado(def, p) : { tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
}

/** F15: al pasar a la cámara libre de la repetición, lo más cerca que queda el punto alrededor del que gira, en m. */
const LIBRE_MINIMO_M = 3;

/** F15: lo que guarda la escena mientras hay una repetición abierta. */
interface RepeticionAbierta {
  abriendo: boolean;
  /** Abierta desde el taller: cómo devolver su vista. null desde la prueba. */
  vistaTaller: (() => void) | null;
  orbitaActiva: boolean;
  seguimiento: CamaraSeguimiento;
  camaraActiva: number;
  posicion: Vector3;
  giro: Quaternion;
  bancoListo: boolean;
  miraBanco: Vector3;
  tiempoPrueba: number;
  clima: SesionClima;
  cielo: string;
  /** El tiempo de la prueba al abrir y el que se dibuja ahora, en s, y el de las partículas al abrir. */
  relojInicialS: number;
  relojS: number;
  relojClimaS: number;
  libre: OrbitControls;
  camara: 'libre' | number;
  /** Dónde está el vehículo ahora: la cámara libre se mueve con él. */
  ancla: Vector3;
}

export class Escena {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** La cámara del taller en perspectiva (la vista libre de siempre). */
  private readonly camaraPersp: PerspectiveCamera;
  /** La cámara del taller ortográfica, para las vistas exactas (BL-VR-4): sin perspectiva, las medidas se leen derechas contra la rejilla. */
  private readonly camaraOrto: OrthographicCamera;
  /** La vista exacta puesta, o null en la vista libre. */
  private vista: IdVista | null = null;
  /** Medio alto de la cámara ortográfica sin zoom, en m. */
  private medioAltoOrto = 2;
  /** Una rejilla de 0,5 m en el plano de la vista, detrás del vehículo (frente, atrás, izquierda, derecha). */
  private rejillaVista: GridHelper;
  /** La flecha en el suelo que marca el frente del vehículo (+Z) en el taller. */
  private flechaFrente = new Group();
  /** El viaje de la cámara al enfocar o al cambiar de vista: el centro y la posición van de un lado a otro con suavidad. */
  private viaje: { desdeCentro: Vector3; haciaCentro: Vector3; desdePos: Vector3; haciaPos: Vector3; inicioMs: number; duracionMs: number } | null = null;
  readonly camaraManejo: PerspectiveCamera;
  readonly orbita: OrbitControls;
  private modo: 'taller' | 'manejo' = 'taller';
  private grupoTaller = new Group();
  private grupoManejo = new Group();
  private gruposCuerpo = new Map<number, Group>();
  private mallas = new Map<Uid, Mesh>();
  /** BL-T12-ARREGLOS (pedido de BL-T12-CIERRE): la lona y los chevrones de cada pieza Cinta del vehículo (`DibujoCinta`, `Cinta.md` C5/C7). */
  private cintas = new Map<Uid, DibujoCinta>();
  /** Sin `?f12` (D-108) la Cinta se dibuja quieta: lona oscurecida y chevrones apagados. Lo fija el arranque. */
  cintasQuietas = false;
  private fantasma = new Group();
  /** F18 (D-167): las piezas que faltan de un kit. Vacía si no hay ninguno abierto. */
  readonly silueta = new Silueta();
  /** F19 (D-174): lo que se dibuja de la transmisión armada, en el marco del vehículo. */
  readonly transmision = new DibujoTransmision();
  /** F10 (D-92, BL-P8 `Simetria.md`): el plano X = 0 con el espejo encendido y la gemela de lo que se coloca (contorno de puntos al 50 %). */
  private planoEspejo = new Group();
  private fantasmaGemela = new Group();
  /** F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo y la normal de la cara donde se apoya la pieza que se coloca (`.bl-fantasma__disco`, `__normal`). */
  private apoyo = new Group();
  private espejoEncendido = false;
  private marcadores = new Group();
  private cables = new Group();
  /** Puntos de control, marcas de arista y el hueco elegido de la herramienta de esculpir. */
  private controles = new Group();
  private mundo = new Group();
  /** F13: el agua dibujada de cada elemento `agua` del escenario (en vez de su caja), con la ola en el sombreador. */
  private aguasDibujo: AguaDibujo[] = [];
  private quitarEscuchasAgua: (() => void)[] = [];
  /** F13: lluvia y nieve (solo al probar); se crean la primera vez que el clima no es seco. */
  private particulas: ParticulasClima | null = null;
  /** BL-T13-ARREGLOS (BL-F13-VIVO 7): estela de la hélice y burbujas al hundirse (`render/estela.ts`); se crean la primera vez que hacen falta. */
  private efectosAgua: EfectosAgua | null = null;
  /** F15: la repetición abierta, con lo que hay que devolver al cerrarla; null si no hay. */
  private repeticion: RepeticionAbierta | null = null;
  private quitarEscuchaParticulas: (() => void) | null = null;
  private sesionClima: SesionClima = SESION_CLIMA_INICIAL;
  /** F13: s de la prueba, el mismo que la física pasa a `alturaOla` (`SesionPrueba.dibujar`). */
  private tiempoPrueba = 0;
  /**
   * Lo del banco que no es el suelo (la mesa y su caja): solo se ve al probar. En el taller el vehículo se arma sobre el suelo (y = 0)
   * y la mesa del banco (0,8 m) lo tapaba (BL-F6-VIVO hallazgo 5): en el taller no se dibuja.
   */
  private obstaculosMundo = new Group();
  private rejilla: GridHelper;
  private raycaster = new Raycaster();
  private planoSuelo = new Plane(new Vector3(0, 1, 0), 0);
  private colores: Record<string, Color>;
  private ultimoGrafo: { grafo: GrafoVehiculo; def: BuscarDef; marcas: Marcas } | null = null;
  private seguimiento = new CamaraSeguimiento();
  // — manejo: cámaras (D-42), piezas y resaltado (D-35) —
  private camaras: CamaraVehiculo[] = [];
  private camaraActiva = 0;
  private manejoGrafo: { grafo: GrafoVehiculo; def: BuscarDef } | null = null;
  private piezasManejo = new Map<Uid, { malla: Mesh; contorno: LineSegments; grupo: Group }>();
  /** F17 (D-150): los motores armados a mano que se mueven por fórmula en la prueba, dibujados por partes. null si no hay. */
  private motoresArmados: DibujoMotoresArmados | null = null;
  /** F6: el motor dibujado en corte en el banco, por uid del motor (solo en la prueba del banco). */
  private cortes = new Map<Uid, MotorCorte>();
  /** F6 (D-35): los motores que detonan, para pintarlos aunque el diagnóstico no los marque (leve = amarillo, fuerte = rojo con «!»). */
  private detonan = new Map<Uid, 'leve' | 'fuerte'>();
  private firmaDetonan = '';
  private resaltadas = new Map<Uid, 'amarillo' | 'rojo'>();
  /** Lo que el diagnóstico marca (D-35, D-45), por uid: lo pintan el taller (estimado) y la prueba (en vivo). */
  private marcasDiag = new Map<Uid, MarcaPieza>();
  /** F7 (BL-T7-CAPAS): cómo pinta la capa de esfuerzo cada pieza; manda sobre el diagnóstico mientras la capa está encendida (mismos colores y umbrales). */
  private pinturaCapa = new Map<Uid, PinturaCapa>();
  private firmaCapa = '';
  /** El grupo del cuerpo con más piezas en la prueba (el chasis): las capas lo siguen. */
  private grupoChasis: Group | null = null;
  private firmaDiag = '';
  private texturaInsignia: CanvasTexture | null = null;
  private transparentes = new Set<Uid>();
  private campoVisionActual = CAMPO_PERSECUCION_GRADOS;
  private cielo!: Cielo;
  private ultimoDibujoMs = 0;
  /** Espacio que tapa la vista previa abajo en el teléfono (lo avisa `ui/espacio-vista`). */
  tiempoCuadroMs = 0;
  // — F9 (BL-T9-GIZMO, D-82): el gizmo unificado. El editor escribe `EstadoGizmo` y lo pasa con `mostrarGizmo`; la escena lo dibuja cada cuadro. —
  /** Lo que el editor pidió dibujar, o null (sin selección no hay gizmo). */
  private estadoGizmo: EstadoGizmo | null = null;
  /** La capa SVG del gizmo (null sin documento, en las pruebas de Node). */
  private capaGizmo: CapaGizmo | null = null;
  /** El último dibujo del gizmo (lo usa `asaBajo`). */
  private dibujoGizmo: DibujoGizmo | null = null;
  /** Con el dedo, el gizmo usa `--gizmo-r-tactil`; con ratón, `--gizmo-r`. Arranca con `pointer: coarse`; cambia con el último puntero. */
  private punteroTactil = false;
  private radiosGizmo = { raton: 112, tactil: 128 };
  /** Tiempo de disponer y pintar el gizmo en el último cuadro, en ms (va incluido en `tiempoCuadroMs`). */
  tiempoGizmoMs = 0;
  /** Se llama cuando el contexto WebGL vuelve tras perderse: hay que reconstruir desde el grafo. */
  alRecuperarContexto: (() => void) | null = null;
  // — BL-MJ-6: calidad gráfica adaptativa (`src/rendimiento/calidad.ts`). La escena mide sus propios cuadros en `dibujar()` y aplica el escalón. —
  /** El controlador de calidad: decide el escalón con los FPS medidos o lo deja fijo si el jugador eligió un nivel. */
  readonly calidad: ControlCalidad;
  /** El sol, que proyecta las sombras en los escalones que las llevan. */
  private sol!: DirectionalLight;
  /** El antialias con que se creó el lienzo (WebGL no lo cambia en vivo). */
  readonly antialiasDelLienzo: boolean;
  /** Cuadros hasta volver a marcar qué mallas dan y reciben sombra (las piezas nuevas entran solas). */
  private cuadrosHastaMarcarSombras = 0;

  constructor(readonly lienzo: HTMLCanvasElement) {
    const ajuste = calidadElegida();
    this.calidad = new ControlCalidad(ajuste, escalonAutoGuardado());
    this.antialiasDelLienzo = this.calidad.escalon.antialias;
    this.renderer = new WebGLRenderer({ canvas: lienzo, antialias: this.antialiasDelLienzo, powerPreference: 'high-performance' });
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
    this.scene.add(hemi, sol, sol.target, new AmbientLight('#ffffff', 0.25));

    this.rejilla = new GridHelper(20, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    this.rejilla.position.y = 0.002;
    this.rejillaVista = new GridHelper(20, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    this.rejillaVista.visible = false;
    this.armarFlechaFrente();
    this.scene.add(this.mundo, this.rejilla, this.rejillaVista, this.flechaFrente, this.grupoTaller, this.grupoManejo, this.fantasma, this.fantasmaGemela, this.apoyo, this.planoEspejo, this.marcadores, this.cables, this.controles, this.silueta.grupo, this.transmision.grupo);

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
      if (this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
      this.alRecuperarContexto?.();
    });
  }

  /** F16 (D-141): los botones de las caras. null hasta que el encaje se engancha (`verBotones`). */
  private botones: BotonesTaller | null = null;
  /** F16: con los botones a la vista, los puntos amarillos sobran para una pieza que encaja por ellos. */
  private sinPuntos = false;

  /** F16 (D-147): dibuja los botones de las piezas en el taller (en la prueba la pieza sale lisa). */
  verBotones(): void {
    if (this.botones) return;
    this.botones = new BotonesTaller(this.colores.acento!);
    this.scene.add(this.botones.grupo);
    this.botones.grupo.visible = this.modo === 'taller';
    this.ponerBotones();
  }

  /** Cuántos botones se dibujan ahora, y si van solo los de cerca (para la barra de la mano y las pruebas). */
  get estadoBotones(): { cuantos: number; ritmoBajo: boolean; aLaVista: boolean } {
    return { cuantos: this.botones?.cuantos ?? 0, ritmoBajo: this.botones?.ritmoBajo ?? false, aLaVista: !!this.botones?.grupo.visible };
  }

  private ponerBotones(): void {
    if (!this.botones || !this.ultimoGrafo) return;
    const { grafo, def, marcas } = this.ultimoGrafo;
    const reposo = marcas.reposo ? posesDeReposo(grafo, def) : null;
    this.botones.poner(botonesVisibles(this.aislar ? vehiculoParcial(grafo, this.aislar) : grafo, def), (uid) => (this.mallas.get(uid)?.userData.colorBase as Color | undefined) ?? null, (uid) => reposo?.get(uid) ?? null);
  }

  /** La pieza que se dibuja (y su gemela) va sin botones: taparían el contorno. Vacía los devuelve. */
  ocultarBotonesDe(piezas: readonly Uid[]): void {
    this.botones?.ocultar(piezas);
  }

  /** N17: con pocos cuadros por segundo, solo los botones cerca de `foco` (sin él, de lo que se mira). */
  fijarRitmoBotones(bajo: boolean, foco: Vector3 | null = null): void {
    this.botones?.fijarRitmo(bajo, foco ?? this.orbita.target);
  }

  /** Los botones que agarra la pieza en la mano, con la cara donde están; sin cara los quita. */
  mostrarAgarrados(centros: readonly Vector3[], cara: { u: Vector3; normal: Vector3 } | null): void {
    this.botones?.agarrar(centros, cara);
  }

  /** Con una pieza que encaja por conectores o botones en la mano, los puntos amarillos no se dibujan. */
  ocultarPuntos(si: boolean): void {
    this.sinPuntos = si;
    if (si) this.vaciar(this.marcadores);
  }

  /** Cuánto mide un píxel a `fondoM` de la cámara del taller, en m: el imán agarra también por lo que se ve en la pantalla (D-140). */
  metrosPorPx(fondoM: number): number {
    const c = this.camaraTaller;
    const alto = Math.max(1, this.lienzo.clientHeight);
    if (c instanceof PerspectiveCamera) return (2 * Math.max(0, fondoM) * Math.tan((c.fov * Math.PI) / 360)) / c.zoom / alto;
    return (c.top - c.bottom) / c.zoom / alto;
  }

  /** Mientras el dedo lleva la pieza, la cámara no gira con él. */
  dejarGirar(si: boolean): void {
    this.orbita.enabled = si;
  }

  private reserva: Reserva = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };

  /** Lo que los paneles tapan en cada lado ahora, en px: el e2e y el medidor de BL-T4-INTERFAZ lo leen. */
  get zonaReservada(): Reserva {
    return { ...this.reserva };
  }

  ajustarTamano(): void {
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camaraPersp, this.camaraManejo]) {
      c.aspect = w / Math.max(1, h);
      c.updateProjectionMatrix();
    }
    this.ajustarOrto();
    this.aplicarReserva();
  }

  /**
   * Deja libre una franja en cada lado del lienzo (paneles que tapan): el centro de la vista se corre al centro de lo que queda visible, así el vehículo
   * no queda detrás de un panel (`Distribucion.md`, zona libre). Solo mueve la proyección (`camera.setViewOffset`): el raycast sigue exacto.
   */
  reservarEspacio(arribaPx: number, abajoPx: number, izquierdaPx = 0, derechaPx = 0): void {
    const n = (x: number) => (Number.isFinite(x) ? Math.max(0, x) : 0);
    this.reserva = { arriba: n(arribaPx), abajo: n(abajoPx), izquierda: n(izquierdaPx), derecha: n(derechaPx) };
    this.aplicarReserva();
  }

  private reservaCongelada = false;

  /**
   * Mientras se arrastra un punto de control, la vista no se corre aunque aparezca la vista previa o cambie el panel: el punto que el
   * dedo lleva no debe saltar de lugar. Al soltar (`false`) se aplica lo que se acumuló.
   */
  congelarReserva(si: boolean): void {
    this.reservaCongelada = si;
    if (!si) this.aplicarReserva();
  }

  private aplicarReserva(): void {
    if (this.reservaCongelada) return;
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    const { arriba, abajo, izquierda, derecha } = this.reserva;
    for (const c of [this.camaraPersp, this.camaraOrto, this.camaraManejo]) {
      if (arriba === 0 && abajo === 0 && izquierda === 0 && derecha === 0) c.clearViewOffset();
      else {
        const d = desplazamientoDeVista(this.reserva);
        c.setViewOffset(w, h, d.x, d.y, w, h);
      }
      c.updateProjectionMatrix();
    }
  }

  construirMundo(esc: EscenarioMundo): void {
    this.mundo.clear();
    for (const q of this.quitarEscuchasAgua) q();
    for (const a of this.aguasDibujo) a.dispose();
    this.quitarEscuchasAgua = [];
    this.aguasDibujo = [];
    this.obstaculosMundo = new Group();
    this.obstaculosMundo.visible = this.modo === 'manejo';
    this.mundo.add(this.obstaculosMundo);
    for (const e of esc.geometria) {
      // F13 (pedido de BL-T13-CLIMA): un `agua` se dibuja con `AguaDibujo` (superficie con ola y borde), no como una caja. Solo los terrenos Lago y Mar la traen.
      if (e.tipo === 'agua' && e.agua) {
        const a = new AguaDibujo(e, this.sesionClima.oleaje);
        this.quitarEscuchasAgua.push(a.escucharVista());
        this.aguasDibujo.push(a);
        this.mundo.add(a.grupo);
        continue;
      }
      const color = e.tipo === 'suelo' ? this.colores.suelo! : this.colores.rampa!;
      const m = new Mesh(new BoxGeometry(...e.medidas), new MeshToonMaterial({ color }));
      m.position.set(...e.posicion);
      m.quaternion.copy(cuaternionDe(e.rotacion));
      if (e.tipo === 'suelo') this.mundo.add(m);
      else if (esc.banco) this.obstaculosMundo.add(m, this.contorno(m));
      else this.mundo.add(m, this.contorno(m));
    }
    // Marcas cada 10 m para que se note la velocidad.
    const lineas = new GridHelper(400, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    lineas.position.y = 0.001;
    this.mundo.add(lineas);
  }

  private colorDe(def: DefinicionPieza | undefined): Color {
    if (!def) return this.colores.otro!;
    const papel = papelDeTipo(def.id);
    if (papel) return this.colores[COLOR_DE_PAPEL[papel]]!;
    if (def.piezaTransmision) return this.colores[COLOR_DE_TRANSMISION[def.piezaTransmision.papel]]!;
    if (def.categoria === 'mecanismo') return this.colores.mecanismo!;
    if (def.categoria === 'camara') return this.colores.camara!;
    return this.colores[def.categoria] ?? this.colores.otro!;
  }

  private contorno(m: Mesh, bordes: BufferGeometry = new EdgesGeometry(m.geometry, 30)): LineSegments {
    const l = new LineSegments(bordes, new LineBasicMaterial({ color: this.colores.contorno!, transparent: true, opacity: 0.55 }));
    l.position.copy(m.position);
    l.quaternion.copy(m.quaternion);
    l.scale.copy(m.scale);
    return l;
  }

  private contornoSoldado(segmentos: number[]): LineSegments {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(segmentos, 3));
    return new LineSegments(geo, new LineBasicMaterial({ color: this.colores.contorno!, transparent: true, opacity: 0.55 }));
  }

  private mallaPieza(p: PiezaColocada, deFabrica: DefinicionPieza | undefined, marcas: Marcas): Mesh {
    // F17 (D-149): una pieza de medidas ajustables se dibuja con las suyas; las demás, con su definición de siempre.
    const def = deFabrica && definicionConMedidas(deFabrica, p);
    let color = this.colorDe(def).clone();
    const faltante = !def || (marcas.faltantes?.includes(p.uid) ?? false);
    // Una pieza que ya no existe es un hueco «?» del mismo tamaño (EM4): relleno `warn-tint`, borde `warn` discontinuo.
    if (faltante) color = this.colores.huecoRelleno!.clone();
    if (marcas.sinEnergia?.includes(p.uid)) color.lerp(new Color('#7a7a7a'), 0.45);
    if (marcas.resaltada === p.uid) color.lerp(new Color('#ffffff'), 0.35);
    if (marcas.origenCable === p.uid) color.lerp(this.colores.cable!, 0.6);
    if (marcas.seleccion?.includes(p.uid)) color.lerp(this.colores.seleccion!, 0.65);
    if (marcas.aQuitar === p.uid) color = this.colores.invalido!.clone();
    if (marcas.ancla === p.uid) color.lerp(this.colores.seleccion!, 0.35);
    const mat = new MeshToonMaterial({ color });
    const m = new Mesh(geometriaPieza(def, p), mat);
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    // F10 (D-92): una pieza `espejada` se dibuja reflejada en su X local. three.js ve el determinante negativo y da vuelta el frente de las caras,
    // así las normales siguen hacia afuera y el contorno (que copia la escala) también queda reflejado.
    m.scale.copy(escalaDeDibujo(p));
    m.userData.uid = p.uid;
    m.userData.colorBase = color.clone();
    // Una pieza cámara se dibuja como una cámara pequeña: el cuerpo (su caja) y un objetivo cilíndrico en la cara delantera (+Z), hacia donde mira (D-42).
    if (def?.camara) m.add(this.lenteDeCamara(def));
    // BL-MEC: una pieza de armar con agujeros muestra sus agujeros (un solo dibujo para todos, para no sumar llamadas en el teléfono).
    if (def?.agujeros) {
      const a = this.agujerosDibujo(def, p, color);
      if (a) m.add(a);
    }
    // BL-MEC parte 2: dientes de engranaje y cremallera, y una marca en la polea, para ver el giro (una sola malla por pieza, del color de la pieza).
    if (def?.acople) {
      const d = this.dientesDibujo(def, p, mat);
      if (d) m.add(d);
    }
    if (marcas.ancla === p.uid) m.add(this.aroDeAncla(m.geometry));
    // F12: una Cinta lleva su lona y sus chevrones sobre la caja (la caja es el bastidor: color, selección y contorno de pieza).
    if (def?.cinta && !faltante && !esculpidaDe(def, p) && !p.malla) {
      const c = colliderEscalado(def, p);
      if (c.tipo === 'caja') {
        // La velocidad de la pieza acotada al rango de su definición (como `velocidadDeCinta` de la física); no numérica, parada.
        const [min, max] = def.cinta.velocidadMs;
        const propia = p.cinta?.velocidadMs ?? def.cinta.porDefectoMs;
        const d = new DibujoCinta(c.medidas, Number.isFinite(propia) ? Math.min(max, Math.max(min, propia)) : 0, { sinBastidor: true });
        d.ponerQuieta(this.cintasQuietas);
        d.grupo.userData.cinta = p.uid;
        m.add(d.grupo);
        this.cintas.set(p.uid, d);
      }
    }
    if (faltante) {
      m.userData.hueco = true;
      m.add(bordeHueco(m.geometry, this.colores.huecoBorde!));
      m.geometry.computeBoundingBox();
      const alto = m.geometry.boundingBox ? m.geometry.boundingBox.max.y - m.geometry.boundingBox.min.y : 0.5;
      const signo = signoHueco(this.colores.huecoBorde!, alto);
      if (signo) m.add(signo);
    }
    return m;
  }

  /** Dientes (engranaje: alrededor del borde; cremallera: en su cara +Y) o una marca radial (polea), juntos en una sola malla. */
  private dientesDibujo(def: DefinicionPieza, p: PiezaColocada, mat: MeshToonMaterial): Mesh | null {
    const a = def.acople!;
    const partes: BufferGeometry[] = [];
    // F17 (D-153): los dientes de un engranaje de otro módulo son a su escala.
    const modulo = moduloDeAcopleM(a);
    const alto = modulo * 1.6;
    if (a.clase === 'engranaje') {
      const r = radioAcopleM(a, p)!;
      const n = dientesDeAcople(a, p) || 8;
      const ancho = ((2 * Math.PI * r) / n) * 0.5;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        const g = new BoxGeometry(alto, ancho, 0.09 * (modulo / MODULO_ENGRANAJE_M));
        g.translate(r + alto / 2 - modulo * 0.4, 0, 0);
        g.rotateZ(ang);
        partes.push(g);
      }
    } else if (a.clase === 'cremallera') {
      const medidas = medidasForma(def, parametrosEfectivos(def, p.parametros));
      const paso = Math.PI * MODULO_ENGRANAJE_M;
      const n = Math.floor(medidas[0] / paso);
      for (let i = 0; i < n; i++) {
        const g = new BoxGeometry(paso * 0.5, alto, medidas[2] * 0.9);
        g.translate((i - (n - 1) / 2) * paso, medidas[1] / 2 + alto / 2 - MODULO_ENGRANAJE_M * 0.4, 0);
        partes.push(g);
      }
    } else if (a.clase === 'leva') {
      // El disco corrido de su eje (+X local) y una marca oscura en su borde más lejano: así se ve cuándo empuja.
      const e = a.excentricidadM ?? 0;
      const disco = new CylinderGeometry(a.radioM ?? 0.15, a.radioM ?? 0.15, 0.09, 32).rotateX(Math.PI / 2);
      disco.translate(e, 0, 0);
      partes.push(disco);
    } else {
      const r = radioAcopleM(a)!;
      const g = new BoxGeometry(r * 0.9, 0.03, 0.104);
      g.translate(r * 0.5, 0, 0);
      partes.push(g);
    }
    if (partes.length === 0) return null;
    const unida = mergeGeometries(partes);
    for (const g of partes) g.dispose();
    if (!unida) return null;
    const malla = new Mesh(unida, a.clase === 'polea' ? new MeshBasicMaterial({ color: this.colores.lente! }) : mat);
    malla.userData.esDiente = true;
    return malla;
  }

  /** Los agujeros de una pieza de armar con agujeros (BL-MEC): cilindros oscuros que la atraviesan, juntos en una sola malla. null si no tiene. */
  private agujerosDibujo(def: DefinicionPieza, p: PiezaColocada, color: Color): Mesh | null {
    const a = def.agujeros;
    const centros = agujerosLocales(def, p);
    if (!a || centros.length === 0) return null;
    const medidas = medidasForma(def, parametrosEfectivos(def, p.parametros));
    const espesor = medidas[a.eje === 'x' ? 0 : a.eje === 'y' ? 1 : 2];
    const pintar = (g: BufferGeometry, c: Color) => {
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
      return g;
    };
    const partes = centros.flatMap((c) => {
      // F16 (`Encajar.md`): el agujero lleva un aro del color de su pieza que sale un poco de la cara; así se distingue de un botón por la forma.
      const aro = pintar(new CylinderGeometry(a.radioM * ARO_AGUJERO, a.radioM * ARO_AGUJERO, espesor + 0.012, 20), color);
      const hueco = pintar(new CylinderGeometry(a.radioM, a.radioM, espesor + 0.014, 16), this.colores.lente!);
      return [aro, hueco].map((g) => {
        if (a.eje === 'x') g.rotateZ(Math.PI / 2);
        if (a.eje === 'z') g.rotateX(Math.PI / 2);
        return g.translate(...c);
      });
    });
    const unida = mergeGeometries(partes);
    for (const g of partes) g.dispose();
    if (!unida) return null;
    const malla = new Mesh(unida, new MeshToonMaterial({ vertexColors: true }));
    malla.userData.esAgujero = true;
    return malla;
  }

  /** El objetivo de una pieza cámara: un cilindro corto sobre la cara +Z de su caja, con un aro más claro alrededor. */
  private lenteDeCamara(def: DefinicionPieza): Group {
    const c = def.collider;
    const [ancho, alto, largo] = c.tipo === 'caja' ? c.medidas : [0.2, 0.2, 0.3];
    const radio = Math.min(ancho, alto) * 0.34;
    const g = new Group();
    const tubo = new Mesh(new CylinderGeometry(radio, radio, 0.06, 20).rotateX(Math.PI / 2), new MeshToonMaterial({ color: this.colores.lente! }));
    tubo.position.z = largo / 2 + 0.03;
    const cristal = new Mesh(new CylinderGeometry(radio * 0.62, radio * 0.62, 0.012, 20).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: this.colores.bateria! }));
    cristal.position.z = largo / 2 + 0.066;
    g.add(tubo, cristal);
    g.userData.lente = true;
    return g;
  }

  /** El aro de la pieza anclada al banco: las aristas de su forma en el color de acento, un poco más grandes, para que se vea desde cualquier lado. */
  private aroDeAncla(geo: Geo): LineSegments {
    const aro = new LineSegments(new EdgesGeometry(geo, 30), new LineBasicMaterial({ color: this.colores.seleccion!, depthTest: false }));
    aro.scale.setScalar(1.08);
    aro.renderOrder = 9;
    aro.userData.aro = true;
    return aro;
  }

  private vaciar(g: Group): void {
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

  /** F17 (D-148): qué piezas se ven con la mesa abierta, o null si se ven todas. */
  private aislar: ((p: PiezaColocada) => boolean) | null = null;

  /**
   * F17 (D-148): en el taller, dibuja y deja tocar solo las piezas que cumplen `ver` (con sus uniones, cables y botones); `null` vuelve a mostrar todas. Vale también para
   * las piezas que se pongan después. No toca el grafo ni la cámara (`enfocar`), y la prueba dibuja siempre el vehículo entero.
   */
  aislarPiezas(ver: ((p: PiezaColocada) => boolean) | null): void {
    if (ver === this.aislar) return;
    this.aislar = ver;
    if (this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
  }

  private juntando = false;
  private porRehacer = false;

  /** F18: varios cambios seguidos (el grafo, lo que se ve, lo elegido) rehacen el taller una sola vez, al final. */
  deUnaVez<T>(hacer: () => T): T {
    if (this.juntando) return hacer();
    this.juntando = true;
    try {
      return hacer();
    } finally {
      this.juntando = false;
      if (this.porRehacer && this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
      this.porRehacer = false;
    }
  }

  /** Reconstruye el vehículo del taller desde el grafo. */
  construirTaller(entero: GrafoVehiculo, def: BuscarDef, marcas: Marcas = {}): void {
    this.ultimoGrafo = { grafo: entero, def, marcas };
    if (this.juntando) return void (this.porRehacer = true);
    const grafo = this.aislar ? vehiculoParcial(entero, this.aislar) : entero;
    this.vaciar(this.grupoTaller);
    this.vaciar(this.cables);
    this.mallas.clear();
    this.contornosTaller.clear();
    this.soldadurasTaller = [];
    this.interiorTaller = null;
    this.cerrarCorteTaller = [];
    this.cintas.clear();
    this.transmision.enTaller(entero, def);
    const soldadas = gruposSoldados(grafo);
    const enSoldadura = new Set([...soldadas.values()].flat());
    // El lado móvil de cada actuador se ve donde lo deja su posición de reposo (D-39); sin la opción, todo como se armó.
    const reposo = marcas.reposo ? posesDeReposo(entero, def) : new Map<Uid, Matrix4>();
    for (const p of grafo.piezas) {
      const m = this.mallaPieza(p, def(p.tipo), marcas);
      const pose = reposo.get(p.uid);
      if (pose) pose.clone().multiply(matrizPieza(p)).decompose(m.position, m.quaternion, new Vector3());
      this.mallas.set(p.uid, m);
      // Las piezas soldadas se dibujan como una sola: su contorno es uno para todo el grupo.
      // El hueco de una pieza faltante ya trae su borde discontinuo.
      if (enSoldadura.has(p.uid) || m.userData.hueco) this.grupoTaller.add(m);
      else {
        const contorno = this.contorno(m, bordesDePieza(def(p.tipo), p, m.geometry));
        this.contornosTaller.set(p.uid, contorno);
        this.grupoTaller.add(m, contorno);
      }
    }
    const contornoDe = (uids: readonly Uid[]): LineSegments => {
      const partes = uids.flatMap((uid) => {
        const pieza = grafo.piezas.find((x) => x.uid === uid)!;
        const d = def(pieza.tipo);
        return d ? [{ def: d, pieza }] : [];
      });
      const segmentos = contornoSoldadura(partes);
      // Una pieza esculpida dentro de una soldadura aporta sus propias aristas (no tiene las caras de la caja base).
      for (const { def: d, pieza } of partes) {
        const esculpida = esculpidaDe(d, pieza);
        if (!esculpida) continue;
        const aristas = new EdgesGeometry(esculpida.malla(), 30);
        const pos = aristas.getAttribute('position');
        const q = cuaternionDe(pieza.rotacion);
        const e = escalaDeDibujo(pieza);
        for (let i = 0; i < pos.count; i++) {
          const v = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).multiply(e).applyQuaternion(q).add(new Vector3(...pieza.posicion));
          segmentos.push(v.x, v.y, v.z);
        }
        aristas.dispose();
      }
      // Una soldadura entera del lado móvil de un actuador lleva su contorno a donde están sus piezas.
      const poseSoldadura = reposo.get(uids[0]!);
      if (poseSoldadura) {
        for (let i = 0; i + 2 < segmentos.length; i += 3) {
          const v = new Vector3(segmentos[i], segmentos[i + 1], segmentos[i + 2]).applyMatrix4(poseSoldadura);
          segmentos[i] = v.x;
          segmentos[i + 1] = v.y;
          segmentos[i + 2] = v.z;
        }
      }
      return this.contornoSoldado(segmentos);
    };
    for (const uids of soldadas.values()) {
      const linea = contornoDe(uids);
      this.grupoTaller.add(linea);
      this.soldadurasTaller.push({ uids, linea, sin: (fuera) => contornoDe(uids.filter((u) => !fuera.has(u))) });
    }
    // F13 (D-121, BL-T13-REPARAR, `Dano.md` DA1): el daño que trae el grafo. Las piezas abolladas se dibujan hundidas (`mallaAbollada`, solo el dibujo) y cada
    // unión rota lleva el disco `--diag-pasado` con ✕ en su punto. Sin daño en el grafo (sin `?f13`, o reparado) no se dibuja nada de esto.
    this.rotasDibujadas = 0;
    for (const p of grafo.piezas) {
      if (!p.dano) continue;
      const m = this.mallas.get(p.uid);
      if (!m || m.userData.hueco) continue;
      const s = m.scale;
      const local: Vec3 = [p.dano.punto[0] / (s.x || 1), p.dano.punto[1] / (s.y || 1), p.dano.punto[2] / (s.z || 1)];
      m.userData.geomOriginal = m.geometry;
      m.geometry = mallaAbollada(m.geometry, p.dano.abolladura, local).geometria;
      m.userData.abolladura = p.dano.abolladura;
    }
    for (const u of grafo.uniones) {
      if (u.rota !== true) continue;
      const punto = puntoDeUnion(grafo, def, u);
      if (!punto) continue;
      const pose = reposo.get(u.a.pieza);
      const v = new Vector3(...punto);
      if (pose) v.applyMatrix4(pose);
      const disco = new Sprite(new SpriteMaterial({ map: this.texturaUnionRota(), depthTest: false, transparent: true }));
      disco.position.copy(v);
      // BL-T17-ARREGLOS (H5): a la medida de la más chica de las dos piezas, como la insignia «!»: en un motor de un palmo, 22 cm lo tapaban entero.
      this.aLaMedida(disco, Math.min(LADO_UNION_ROTA_M, ...[u.a.pieza, u.b.pieza].flatMap((uid) => {
        const m = this.mallas.get(uid);
        return m ? [this.ladoDeInsignia(m.geometry)] : [];
      })));
      disco.renderOrder = 12;
      disco.name = 'bl-union-rota';
      disco.userData.union = u.uid;
      this.grupoTaller.add(disco);
      this.rotasDibujadas++;
    }
    // BL-VR-19 (`Dano.md` DA1): la pieza que quedó suelta por una unión rota (y lo que cuelga de ella) lleva el contorno discontinuo `--diag-pasado`.
    this.sueltasDibujadas = 0;
    for (const uid of piezasSueltasPorRotas(grafo, def)) {
      const m = this.mallas.get(uid);
      if (!m || m.userData.hueco) continue;
      const borde = new LineSegments(
        new EdgesGeometry(m.geometry, 30),
        new LineDashedMaterial({ color: this.colores.diagPasado!, dashSize: 0.06, gapSize: 0.04, depthTest: false, transparent: true }),
      );
      borde.position.copy(m.position);
      borde.quaternion.copy(m.quaternion);
      borde.scale.copy(m.scale).multiplyScalar(1.03);
      borde.computeLineDistances();
      borde.renderOrder = 11;
      borde.name = 'bl-contorno-suelta';
      borde.userData.pieza = uid;
      this.grupoTaller.add(borde);
      this.sueltasDibujadas++;
    }
    this.marcarSueltas(grafo, def, marcas);
    // Cables: una línea de la fuente al consumidor, por arriba.
    for (const c of grafo.cables) {
      const a = grafo.piezas.find((p) => p.uid === c.desde);
      const b = grafo.piezas.find((p) => p.uid === c.hasta);
      if (!a || !b) continue;
      const pa = new Vector3(...a.posicion);
      const pb = new Vector3(...b.posicion);
      const medio = pa.clone().add(pb).multiplyScalar(0.5);
      medio.y += 0.35;
      const puntos: number[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const q = pa.clone().multiplyScalar((1 - t) ** 2).add(medio.clone().multiplyScalar(2 * t * (1 - t))).add(pb.clone().multiplyScalar(t * t));
        puntos.push(q.x, q.y, q.z);
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(puntos, 3));
      const linea = new Line(geo, new LineBasicMaterial({ color: this.colores.cable! }));
      this.cables.add(linea);
    }
    // Las marcas del diagnóstico (y la capa de esfuerzo, F7) siguen puestas cuando el taller se reconstruye (cualquier cambio del grafo).
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.detonan.keys(), ...this.pinturaCapa.keys()])) this.repintar(uid);
    if (this.corteTaller) this.abrirCorteTaller();
    this.colocarFlechaFrente(entero, def);
    if (this.espejoEncendido) this.armarPlanoEspejo();
    this.ponerInsigniasDano();
    this.ponerBotones();
  }

  // ——— El motor chico por dentro (F17, PA-29, `motor-interior.ts`) ———

  /** Los contornos del taller, para cambiar solo los del motor al verlo por dentro. */
  private readonly contornosTaller = new Map<Uid, LineSegments>();
  private soldadurasTaller: { uids: readonly Uid[]; linea: LineSegments; sin: (fuera: ReadonlySet<Uid>) => LineSegments }[] = [];
  private corteTaller = false;
  private interiorTaller: MotorPorDentro | null = null;
  private cerrarCorteTaller: (() => void)[] = [];

  /** Con la mesa abierta, los motores chicos del taller van en corte y sus piezas de adentro, con detalle. No rehace el taller: cambia solo las piezas del motor. */
  fijarCorteTaller(si: boolean): void {
    if (si === this.corteTaller) return;
    this.corteTaller = si;
    if (!this.ultimoGrafo) return;
    if (si) this.abrirCorteTaller();
    else {
      for (const deshacer of this.cerrarCorteTaller) deshacer();
      this.cerrarCorteTaller = [];
      this.interiorTaller = null;
    }
  }

  private abrirCorteTaller(): void {
    const { grafo, def } = this.ultimoGrafo!;
    const suyas = grafo.piezas.flatMap((p) => {
      const [d, malla] = [def(p.tipo), this.mallas.get(p.uid)];
      const papel = papelDeTipo(p.tipo);
      return d && malla && papel && !malla.userData.hueco ? [{ p, d, malla, papel }] : [];
    });
    const bloques = suyas.flatMap(({ p, d, malla, papel }) => {
      const forma = papel === 'bloque' ? formaDeBloque(d, p) : null;
      return forma ? [{ uid: p.uid, malla, forma, grupo: () => this.grupoTaller }] : [];
    });
    if (bloques.length === 0) return;
    const deshacer = this.cerrarCorteTaller;
    // Los bordes de siempre de lo que cambia de forma se van: los de una pieza suelta se esconden y los de una soldadura se rehacen sin ella.
    const fuera = new Set<Uid>(bloques.map((b) => b.uid));
    for (const { p, d, malla } of suyas) {
      // Una pieza abollada conserva su forma hundida.
      const detalle = fuera.has(p.uid) || malla.userData.geomOriginal ? null : detalleDePieza(d, p);
      if (!detalle) continue;
      fuera.add(p.uid);
      const antes = malla.geometry;
      const puestos: Object3D[] = [new LineSegments(detalle.bordes, new LineBasicMaterial({ color: this.colores.contorno!, transparent: true, opacity: 0.55 }))];
      if (detalle.munequilla) puestos.push(new Mesh(detalle.munequilla, new MeshToonMaterial({ color: this.colores.acento! })));
      malla.geometry = detalle.geometria;
      malla.userData.geomOriginal = antes;
      malla.add(...puestos);
      deshacer.push(() => {
        malla.geometry.dispose();
        malla.geometry = antes;
        delete malla.userData.geomOriginal;
        for (const o of puestos) {
          malla.remove(o);
          (o as Mesh).geometry.dispose();
          ((o as Mesh).material as Material).dispose();
        }
      });
    }
    for (const uid of fuera) {
      const c = this.contornosTaller.get(uid);
      if (!c) continue;
      c.visible = false;
      deshacer.push(() => (c.visible = true));
    }
    for (const s of this.soldadurasTaller) {
      if (!s.uids.some((u) => fuera.has(u))) continue;
      const resto = s.sin(fuera);
      s.linea.visible = false;
      this.grupoTaller.add(resto);
      deshacer.push(() => {
        s.linea.visible = true;
        this.grupoTaller.remove(resto);
        resto.geometry.dispose();
        (resto.material as Material).dispose();
      });
    }
    const interior = new MotorPorDentro('mesa', bloques, new Box3(), this.colores.contorno!);
    this.interiorTaller = interior;
    interior.actualizar(this.camaraTaller, true, 0, true);
    for (const b of bloques) b.malla.traverse((o) => o.layers.set(CAPA_JUNTAS));
    deshacer.push(() => {
      interior.quitar();
      for (const b of bloques) b.malla.traverse((o) => o.layers.set(0));
    });
  }

  private interiores: MotorPorDentro[] = [];
  /** Los que tienen piezas chicas: solo con ellos hay botón «Ver por dentro». */
  private uidsChicos = new Set<Uid>();
  private miraMotor: MiraMotor | null = null;
  private sueltasMotor = new Set<Uid>();
  /** «Ver por dentro» (X) encendido: abre en corte todos los motores armados. Se apaga al salir de la prueba. */
  verPorDentro = false;
  /** En el banco los motores armados van siempre en corte. */
  motoresEnCorte = false;
  /** Cambiar de vista de golpe, sin los 200 ms (con `prefers-reduced-motion`, siempre). */
  sinTransiciones = false;
  private readonly menosMovimiento = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  /** Cada motor armado a mano de la prueba y cómo se ve ahora; `chico`: armado con las piezas del motor chico. */
  get vistasDeMotores(): { uid: Uid; vista: VistaMotor; fraccion: number; chico: boolean }[] {
    return this.interiores.map((m) => ({ uid: m.uid, vista: m.vista, fraccion: m.fraccion, chico: this.uidsChicos.has(m.uid) }));
  }

  /** La caja de una pieza de la prueba, en el marco del vehículo. */
  private cajaDePieza(uid: Uid, caja: Box3): Box3 {
    const malla = this.piezasManejo.get(uid)?.malla;
    if (!malla) return caja.makeEmpty();
    malla.updateMatrix();
    if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
    return caja.copy(malla.geometry.boundingBox!).applyMatrix4(malla.matrix);
  }

  /** Al armar la prueba: el detalle de las piezas de adentro y las tres vistas de cada motor armado a mano. */
  private armarInteriores(grafo: GrafoVehiculo, def: BuscarDef): void {
    const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
    const hayCilindros = grafo.piezas.some((p) => def(p.tipo)?.cilindro);
    const cinematicas: CinematicaMotor[] = hayCilindros ? cinematicasDeMotores(grafo, def) : [];
    const caja = new Box3();
    const esDe = (uid: Uid, papel: PapelMotor) => papelDeTipo(piezas.get(uid)?.tipo ?? '') === papel;
    const cajaDe = (uids: readonly Uid[]) => uids.reduce((c, uid) => c.union(this.cajaDePieza(uid, caja)), new Box3());
    let mira: { bloque: Uid; caja: Box3; normal: Vector3; eje: Vector3; suyas: Set<Uid> } | null = null;
    for (const c of cinematicas) {
      const bloques = c.bloques.flatMap((uid) => {
        const [p, e] = [piezas.get(uid), this.piezasManejo.get(uid)];
        const forma = p && e ? formaDeBloque(def(p.tipo), p) : null;
        return forma ? [{ uid, malla: e!.malla, forma, grupo: () => this.piezasManejo.get(uid)!.grupo, ...(forma.tipo === 'cilindro' ? { eje: c.eje } : {}) }] : [];
      });
      if (bloques.length === 0) continue;
      for (const uid of c.partes.flatMap((p) => p.piezas)) {
        const [p, e] = [piezas.get(uid), this.piezasManejo.get(uid)];
        const detalle = p && e ? detalleDePieza(def(p.tipo), p) : null;
        if (!detalle || !e) continue;
        e.malla.geometry.dispose();
        e.malla.geometry = detalle.geometria;
        e.contorno.geometry.dispose();
        e.contorno.geometry = detalle.bordes;
        if (detalle.munequilla) e.malla.add(new Mesh(detalle.munequilla, new MeshToonMaterial({ color: this.colores.acento! })));
      }
      const chico = bloques.some((b) => esDe(b.uid, 'bloque'));
      const cuerpo = cajaDe(bloques.map((b) => b.uid));
      if (chico) {
        const cerca = cuerpo.clone().expandByScalar(0.03);
        for (const uid of c.bancada) if (esDe(uid, 'culata') && cerca.containsPoint(this.cajaDePieza(uid, caja).getCenter(new Vector3()))) cuerpo.union(caja);
      } else cuerpo.union(cajaDe(c.partes.flatMap((p) => p.piezas)));
      const m = new MotorPorDentro(c.uid, bloques, cuerpo, this.colores.contorno!);
      this.interiores.push(m);
      if (chico) this.uidsChicos.add(c.uid);
      mira ??= { bloque: c.uid, caja: cuerpo, normal: m.normal, eje: c.eje, suyas: new Set([...c.bloques, ...c.partes.flatMap((p) => p.piezas), ...c.bancada.filter((uid) => esDe(uid, 'culata'))]) };
    }
    if (!mira) {
      // Sin ninguno armado a mano, la cámara «Motor» mira el primer motor de cilindros de catálogo.
      const p = grafo.piezas.find((x) => esMotorCilindros(x.tipo, def) && !def(x.tipo)?.cilindro && this.piezasManejo.has(x.uid));
      if (p) mira = { bloque: p.uid, caja: this.cajaDePieza(p.uid, caja).clone(), normal: new Vector3(0, 0, 1), eje: new Vector3(1, 0, 0), suyas: new Set([p.uid]) };
    }
    if (mira) this.miraMotor = this.elegirMira(mira.bloque, mira.caja, mira.normal, mira.eje, mira.suyas);
  }

  /** Desde dónde mira la cámara «Motor»: en tres cuartos del plano del corte, del lado con menos piezas del vehículo por delante. */
  private elegirMira(pieza: Uid, cajaMotor: Box3, normal: Vector3, eje: Vector3, suyas: ReadonlySet<Uid>): MiraMotor {
    const esfera = cajaMotor.getBoundingSphere(new Sphere());
    const otras = [...this.piezasManejo.keys()].filter((uid) => !suyas.has(uid)).map((uid) => this.cajaDePieza(uid, new Box3()));
    const lejos = this.distanciaMotor(esfera.radius, 1);
    const choca = new Vector3();
    const [rayo, hacia] = [new Ray(), new Vector3()];
    let mejor = { direccion: new Vector3(0, 1, 0), tapan: Infinity };
    for (const alto of [0.35, 0.9]) {
      for (const lado of [1, -1]) {
        for (const punta of [-1, 1]) {
          const direccion = normal.clone().multiplyScalar(0.85 * lado).addScaledVector(eje, 0.4 * punta);
          direccion.y += alto;
          direccion.normalize();
          hacia.copy(esfera.center).addScaledVector(direccion, lejos);
          let tapan = 0;
          for (const y of [cajaMotor.min.y, esfera.center.y, cajaMotor.max.y]) {
            rayo.origin.copy(hacia);
            const punto = new Vector3(esfera.center.x, y, esfera.center.z);
            rayo.direction.copy(punto).sub(hacia).normalize();
            const hasta = punto.distanceTo(hacia);
            for (const b of otras) if (b.containsPoint(hacia) || (rayo.intersectBox(b, choca) && choca.distanceTo(hacia) < hasta)) tapan++;
          }
          if (tapan < mejor.tapan) mejor = { direccion, tapan };
        }
      }
    }
    return { pieza, centro: esfera.center.clone(), radio: esfera.radius, direccion: mejor.direccion };
  }

  /** A qué distancia el motor llena `FRACCION_CAMARA_MOTOR` del alto libre. */
  private distanciaMotor(radio: number, fraccionLibre: number): number {
    const tan = Math.tan((CAMPO_CAMARA_MOTOR_GRADOS * Math.PI) / 360);
    return Math.max(radio, 0.05) / tan / (FRACCION_CAMARA_MOTOR * Math.max(0.4, fraccionLibre) * Math.min(1, (this.camaraManejo.aspect || 1) * 1.3));
  }

  /** La cámara «Motor»: va con el cuerpo del motor, sin ladearse con él. */
  private seguirMotor(mira: MiraMotor): void {
    const grupo = this.piezasManejo.get(mira.pieza)?.grupo;
    if (!grupo) return;
    grupo.updateWorldMatrix(true, false);
    this.miraBanco.copy(mira.centro).applyMatrix4(grupo.matrixWorld);
    this.camaraManejo.position
      .copy(mira.direccion)
      .multiplyScalar(this.distanciaMotor(mira.radio, this.libreVisible().fraccionAlto))
      .add(mira.centro)
      .applyMatrix4(grupo.matrixWorld);
    this.camaraManejo.position.y = Math.max(this.camaraManejo.position.y, 0.12);
    this.camaraManejo.lookAt(this.miraBanco);
  }

  private soltarInteriores(): void {
    // Sus mallas cuelgan de `grupoManejo`: ya se soltaron con él.
    this.interiores = [];
    this.uidsChicos.clear();
    this.sueltasMotor.clear();
    this.miraMotor = null;
  }

  /** La cámara saltó: cada motor en corte elige otra vez la mitad que quita. */
  private soltarMitades(): void {
    for (const m of this.interiores) m.soltarMitad();
  }

  /** Antes de dibujar: la vista de cada motor y qué piezas dibuja ella en lugar de su malla. */
  private actualizarInteriores(dtS: number): void {
    if (this.modo === 'taller') {
      this.interiorTaller?.actualizar(this.camaraTaller, true, 0, true);
      return;
    }
    if (this.interiores.length === 0) return;
    const deGolpe = this.sinTransiciones || this.motoresEnCorte || !!this.menosMovimiento?.matches;
    for (const m of this.interiores) {
      m.actualizar(this.camaraManejo, this.verPorDentro || this.motoresEnCorte, dtS, deGolpe);
      // Los bloques que no van en una malla junta (el motor que mueve la física, uno pintado) se esconden aquí.
      for (const b of m.bloques) {
        const capa = m.tapa(b.uid) ? CAPA_JUNTAS : 0;
        if (!this.motoresArmados?.lleva(b.uid)) {
          b.malla.layers.set(capa);
          this.piezasManejo.get(b.uid)?.contorno.layers.set(capa);
        }
        // El casco oscuro de una pieza marcada se vería detrás del bloque transparente; su insignia «!» se queda.
        for (const h of b.malla.children) h.layers.set(h.userData.insignia ? 0 : capa);
      }
    }
  }

  /** Las piezas de un motor armado que se soltaron: van en el color de «no se puede» y marcadas. Una lista vacía las devuelve a su color. */
  marcarSueltasDelMotor(uids: readonly Uid[]): void {
    const antes = this.sueltasMotor;
    this.sueltasMotor = new Set(uids);
    for (const uid of new Set([...antes, ...uids])) this.repintar(uid);
  }

  /** Las mallas que se tocan ahora: en lugar de un bloque en corte, la mitad que se ve, para llegar a lo de adentro. */
  private tocables(): Mesh[] {
    const [mallas, interiores] = this.modo === 'manejo' ? [[...this.piezasManejo.values()].map((e) => e.malla), this.interiores] : [[...this.mallas.values()], this.interiorTaller ? [this.interiorTaller] : []];
    const abiertos = interiores.filter((m) => m.vista === 'corte');
    if (abiertos.length === 0) return mallas;
    return [...mallas.filter((x) => !abiertos.some((m) => m.tapa(x.userData.uid as Uid))), ...abiertos.flatMap((m) => m.mallasTocables())];
  }

  private piezaTocada(h: Intersection): Uid | null {
    const propia = h.object.userData.uid as Uid | undefined;
    if (propia) return propia;
    for (const m of [...this.interiores, ...(this.interiorTaller ? [this.interiorTaller] : [])]) {
      const uid = m.bloqueDe(h.object, h.faceIndex ?? 0);
      if (uid) return uid;
    }
    return null;
  }

  /** F13 (BL-T13-REPARAR): cuántas uniones rotas se dibujan en el taller ahora (para las e2e). */
  rotasDibujadas = 0;
  /** BL-VR-19: cuántas piezas sueltas por una unión rota llevan el contorno discontinuo ahora (para las pruebas). */
  sueltasDibujadas = 0;
  /** BL-VR-19: las insignias numeradas de la hoja del daño sobre cada pieza (`Dano.md` DA2). */
  private readonly insigniasDano = new Group();
  private readonly texturasNumero = new Map<number, CanvasTexture>();
  private filasDano: readonly FilaInsigniaDano[] | null = null;

  /**
   * BL-VR-19 (`Dano.md` DA2): pone sobre cada pieza la insignia con el número de su fila en la hoja «Daño de la prueba» (`hud-bg` con el número en `hud-ink`).
   * `filas` null o vacío las quita. Una pieza que ya no tiene daño en el grafo (reparada) no lleva insignia. Sin `filas`, las lee de la hoja abierta.
   */
  ponerInsigniasDano(filas?: readonly FilaInsigniaDano[] | null): void {
    if (filas !== undefined) this.filasDano = filas;
    const lista = filas === undefined && this.filasDano === null ? filasDeHojaDano() : (this.filasDano ?? []);
    this.vaciar(this.insigniasDano);
    // Va dentro del vehículo del taller: se esconde con él en la prueba.
    if (this.insigniasDano.parent !== this.grupoTaller) this.grupoTaller.add(this.insigniasDano);
    const g = this.ultimoGrafo?.grafo;
    if (!g || lista.length === 0) return;
    const conDano = new Set(g.piezas.filter((p) => p.dano !== undefined).map((p) => p.uid));
    for (const u of g.uniones) if (u.rota === true) (conDano.add(u.a.pieza), conDano.add(u.b.pieza));
    const vistas = new Set<Uid>();
    for (const f of lista) {
      const m = this.mallas.get(f.pieza);
      if (!m || !conDano.has(f.pieza) || vistas.has(f.pieza)) continue;
      vistas.add(f.pieza);
      const caja = new Box3().setFromObject(m);
      const s = new Sprite(new SpriteMaterial({ map: this.texturaNumero(f.n), depthTest: false, transparent: true }));
      // El lado y lo que flota sobre la pieza, a su medida: en una chica, 30 cm taparían el motor.
      const lado = Math.min(LADO_NUMERO_M, this.ladoDeInsignia(m.geometry));
      s.position.set((caja.min.x + caja.max.x) / 2, caja.max.y + 0.73 * lado, (caja.min.z + caja.max.z) / 2);
      this.aLaMedida(s, lado);
      s.renderOrder = 21;
      s.name = 'bl-insignia-dano';
      s.userData.pieza = f.pieza;
      s.userData.n = f.n;
      this.insigniasDano.add(s);
    }
  }

  /** BL-VR-19: cuántas insignias numeradas del daño hay en la escena ahora (para las pruebas). */
  get insigniasDanoDibujadas(): number {
    return this.insigniasDano.children.length;
  }

  private texturaNumero(n: number): CanvasTexture {
    const hecha = this.texturasNumero.get(n);
    if (hecha) return hecha;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = token('--hud-bg', '#1a2026');
      x.beginPath();
      x.arc(32, 32, 29, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = token('--hud-ink', '#ffffff');
      x.font = '700 34px system-ui, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(String(n), 32, 34);
    }
    const t = new CanvasTexture(c);
    this.texturasNumero.set(n, t);
    return t;
  }
  private texturaRota: CanvasTexture | null = null;

  /** El disco de la unión rota (`Dano.md`): `--diag-pasado` con borde `world-outline` y ✕ en `surface-raised`. Una textura para todas. */
  private texturaUnionRota(): CanvasTexture {
    if (this.texturaRota) return this.texturaRota;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = `#${this.colores.diagPasado!.getHexString()}`;
      x.strokeStyle = token('--world-outline', '#1a2026');
      x.lineWidth = 4;
      x.beginPath();
      x.arc(32, 32, 28, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.strokeStyle = token('--surface-raised', '#ffffff');
      x.lineWidth = 7;
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(21, 21);
      x.lineTo(43, 43);
      x.moveTo(43, 21);
      x.lineTo(21, 43);
      x.stroke();
    }
    this.texturaRota = new CanvasTexture(c);
    return this.texturaRota;
  }

  // ——— F18: piezas sueltas y lo que se separa (D-164, D-165, `SepararPiezas.md`) ———

  /** Cuántos grupos sueltos llevan anillo ahora (para las pruebas). */
  anillosDibujados = 0;
  private texturaSuelta: CanvasTexture | null = null;
  /** Lo que se está separando: una sola malla y un solo contorno para todo, los puntos de donde salió y su anillo. */
  private llevadas: { grupo: Group; malla: Mesh; halo: Mesh; contorno: LineSegments; anillo: Mesh; puntos: Points } | null = null;

  /** El anillo doble de cada grupo suelto (blanco por dentro y `--world-outline` por fuera) y su placa: dos dibujos para todos. */
  private marcarSueltas(grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas): void {
    this.anillosDibujados = 0;
    const cajas = (marcas.sueltas ?? []).flatMap((uids) => {
      const caja = cajaVehiculo({ ...grafo, piezas: grafo.piezas.filter((p) => uids.includes(p.uid)) }, def);
      return caja.isEmpty() ? [] : [caja];
    });
    if (!cajas.length) return;
    this.anillosDibujados = cajas.length;
    const anillos = this.mallaDeAnillos(cajas, marcas.sueloM ?? 0);
    anillos.name = 'bl-anillos-sueltas';
    const lugares = cajas.flatMap((c) => [(c.min.x + c.max.x) / 2, c.max.y + 0.06 + 0.12 * Math.min(1, c.max.y - c.min.y), (c.min.z + c.max.z) / 2]);
    const placas = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lugares, 3)), new PointsMaterial({ map: this.texturaDeSuelta(), size: LADO_PLACA_SUELTA_PX, sizeAttenuation: false, transparent: true, depthTest: false }));
    placas.name = 'bl-placas-sueltas';
    placas.renderOrder = 12;
    this.grupoTaller.add(anillos, placas);
  }

  private mallaDeAnillos(cajas: readonly Box3[], sueloM: number): Mesh {
    const partes = cajas.flatMap((c) => {
      const t = c.getSize(new Vector3());
      const radio = Math.hypot(t.x, t.z) / 2;
      const ancho = Math.min(0.05, 0.09 * radio);
      return [[radio + ancho, '#ffffff'] as const, [radio + 2.6 * ancho, token('--world-outline', '#1a2026')] as const].map(([r, color]) => {
        const g = new RingGeometry(r, r + ancho, 48).rotateX(-Math.PI / 2).translate((c.min.x + c.max.x) / 2, sueloM + 0.006, (c.min.z + c.max.z) / 2);
        return pintada(g, new Color(color));
      });
    });
    const malla = new Mesh(mergeGeometries(partes)!, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    for (const p of partes) p.dispose();
    malla.renderOrder = 2;
    return malla;
  }

  /** La placa cuadrada con la cadena abierta: por la forma no se confunde con el disco ✕ del daño, tampoco en gris. */
  private texturaDeSuelta(): CanvasTexture {
    if (this.texturaSuelta) return this.texturaSuelta;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = token('--surface-raised', '#ffffff');
      x.strokeStyle = token('--world-outline', '#1a2026');
      x.lineWidth = 4;
      x.beginPath();
      x.roundRect(4, 4, 56, 56, 10);
      x.fill();
      x.stroke();
      // Dos eslabones separados, en diagonal.
      x.strokeStyle = token('--ink', '#1a2026');
      x.lineWidth = 5;
      x.lineCap = 'round';
      x.translate(32, 32);
      x.rotate(-Math.PI / 4);
      for (const lado of [-1, 1]) {
        x.beginPath();
        x.moveTo(lado * 5, -7);
        x.lineTo(lado * 13, -7);
        x.arc(lado * 13, 0, 7, -Math.PI / 2, Math.PI / 2, lado < 0);
        x.lineTo(lado * 5, 7);
        x.stroke();
      }
    }
    this.texturaSuelta = new CanvasTexture(c);
    this.texturaSuelta.colorSpace = SRGBColorSpace;
    return this.texturaSuelta;
  }

  /** Toma `piezas` (en su lugar de ahora) para llevarlas: se funden una sola vez y después solo se mueven (D-167). null las suelta. */
  llevarPiezas(piezas: readonly PiezaColocada[] | null, def: BuscarDef): void {
    if (this.llevadas) {
      this.vaciar(this.llevadas.grupo);
      this.scene.remove(this.llevadas.grupo, this.llevadas.puntos);
      this.llevadas.puntos.geometry.dispose();
      (this.llevadas.puntos.material as Material).dispose();
      this.llevadas = null;
    }
    if (!piezas?.length) return;
    const cuerpos: BufferGeometry[] = [];
    const bordes: BufferGeometry[] = [];
    const puntos: number[] = [];
    for (const p of piezas) {
      const d = def(p.tipo);
      const suya = d && definicionConMedidas(d, p);
      const g = geometriaPieza(suya, p);
      const pose = new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), escalaDeDibujo(p));
      const b = new BufferGeometry().setAttribute('position', (suya ? bordesDePieza(suya, p, g) : new EdgesGeometry(g, 30)).getAttribute('position').clone()).applyMatrix4(pose);
      bordes.push(b);
      puntos.push(...puntosDeBordes(b));
      const suelta = g.index ? g.toNonIndexed() : g;
      const c = new BufferGeometry();
      for (const atributo of ['position', 'normal']) c.setAttribute(atributo, suelta.getAttribute(atributo).clone());
      cuerpos.push(pintada(c.applyMatrix4(pose), this.colorDe(suya)));
      if (suelta !== g) suelta.dispose();
      g.dispose();
    }
    const malla = new Mesh(mergeGeometries(cuerpos)!, new MeshToonMaterial({ vertexColors: true, side: DoubleSide }));
    const contorno = new LineSegments(mergeGeometries(bordes)!, new LineBasicMaterial({ color: this.colores.acento! }));
    contorno.renderOrder = 3;
    const caja = new Box3().setFromBufferAttribute(malla.geometry.getAttribute('position') as Float32BufferAttribute);
    // Las líneas son de un píxel: el contorno que se ve de lejos es la misma malla, un poco más grande y por dentro.
    const [lado, centro] = [caja.getSize(new Vector3()), caja.getCenter(new Vector3())];
    const borde = 2 * Math.min(BORDE_LLEVADA_M, 0.06 * Math.max(lado.x, lado.y, lado.z));
    const halo = new Mesh(malla.geometry, new MeshBasicMaterial({ color: this.colores.acento!, side: BackSide }));
    halo.scale.set(1 + borde / lado.x, 1 + borde / lado.y, 1 + borde / lado.z);
    halo.position.copy(centro).multiply(new Vector3(1, 1, 1).sub(halo.scale));
    const anillo = this.mallaDeAnillos([caja], caja.min.y);
    const grupo = new Group();
    grupo.add(malla, halo, contorno, anillo);
    grupo.matrixAutoUpdate = false;
    const deDonde = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(puntos, 3)), new PointsMaterial({ color: this.colores.contorno!, size: 3, sizeAttenuation: false }));
    for (const g of [...cuerpos, ...bordes]) g.dispose();
    this.scene.add(grupo, deDonde);
    this.llevadas = { grupo, malla, halo, contorno, anillo, puntos: deDonde };
    this.moverLlevadas(new Matrix4(), { valida: true, enSuelo: false });
  }

  /** Lleva lo tomado con `llevarPiezas` desde donde estaba. En rojo si ahí no cabe; con su anillo si se quedaría suelto en el suelo. */
  moverLlevadas(desde: Matrix4, op: { valida: boolean; enSuelo: boolean }): void {
    const l = this.llevadas;
    if (!l) return;
    l.grupo.matrix.copy(desde);
    l.grupo.matrixWorldNeedsUpdate = true;
    l.anillo.visible = op.enSuelo && op.valida;
    for (const m of [l.contorno, l.halo]) (m.material as LineBasicMaterial | MeshBasicMaterial).color.copy(op.valida ? this.colores.acento! : this.colores.invalido!);
    (l.malla.material as MeshToonMaterial).color.copy(op.valida ? new Color('#ffffff') : this.colores.invalido!);
  }

  /** ¿Se ve ahora algo que se está separando? (para las pruebas) */
  get hayLlevadas(): boolean {
    return this.llevadas !== null;
  }

  /** F13 (BL-T13-REPARAR): cuántas piezas del taller se dibujan abolladas ahora (para las e2e). */
  get abolladasTaller(): number {
    let n = 0;
    for (const m of this.mallas.values()) if (m.userData.geomOriginal) n++;
    return n;
  }

  // ——— Simetría (F10, D-92) ———

  /** Enciende o apaga el plano X = 0 del modo espejo (BL-P8 SM2): franja `eje-x` al 16 %, borde discontinuo y el rótulo «X = 0». Solo se ve en el taller. */
  mostrarPlanoEspejo(encendido: boolean): void {
    this.espejoEncendido = encendido;
    if (!encendido) {
      this.vaciar(this.planoEspejo);
      this.vaciar(this.fantasmaGemela);
      return;
    }
    this.armarPlanoEspejo();
  }

  /** ¿Está el plano del espejo a la vista? (para las pruebas). */
  get planoEspejoVisible(): boolean {
    return this.espejoEncendido && this.planoEspejo.visible && this.planoEspejo.children.length > 0;
  }

  private armarPlanoEspejo(): void {
    this.vaciar(this.planoEspejo);
    const caja = this.ultimoGrafo ? cajaVehiculo(this.ultimoGrafo.grafo, this.ultimoGrafo.def) : null;
    this.planoEspejo.add(dibujoPlanoEspejo(caja && !caja.isEmpty() ? caja : null, this.colores.ejeX!));
    this.planoEspejo.visible = this.modo === 'taller';
  }

  /**
   * La gemela que el espejo va a poner del otro lado (BL-P8 SM3): la misma pieza reflejada, al 50 % con contorno de puntos. `null` la quita.
   * La pieza ya viene reflejada (`fantasmaGemelo` de `src/editor/simetria.ts`).
   */
  mostrarGemela(p: PiezaColocada | null, def: DefinicionPieza | undefined, valida: boolean): void {
    this.vaciar(this.fantasmaGemela);
    if (!p || !def) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    const m = new Mesh(geometriaPieza(def, p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    m.scale.copy(escalaDeDibujo(p));
    m.name = 'bl-gemela';
    const borde = new LineSegments(new EdgesGeometry(m.geometry, 30), new LineDashedMaterial({ color: this.colores.contorno!, dashSize: 0.02, gapSize: 0.02, transparent: true, opacity: 0.8 }));
    borde.computeLineDistances();
    borde.position.copy(m.position);
    borde.quaternion.copy(m.quaternion);
    borde.scale.copy(m.scale);
    this.fantasmaGemela.add(m, borde);
  }

  /**
   * F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo (radio 0,12 m, `accent` al 35 %) en el punto de la cara y la línea de su normal (0,3 m, `accent`).
   * null los quita (colocar en la grilla, nada en la mano).
   */
  mostrarApoyo(a: { punto: Vec3; normal: Vec3 } | null): void {
    this.vaciar(this.apoyo);
    if (!a) return;
    const n = new Vector3(...a.normal).normalize();
    const p = new Vector3(...a.punto).addScaledVector(n, 0.004);
    const color = this.colores.acento ?? new Color(token('--accent', '#f2b705'));
    const disco = new Mesh(new CircleGeometry(0.12, 32), new MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    disco.position.copy(p);
    disco.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n);
    disco.name = 'bl-fantasma__disco';
    const linea = new Line(new BufferGeometry().setFromPoints([p, p.clone().addScaledVector(n, 0.3)]), new LineBasicMaterial({ color }));
    linea.name = 'bl-fantasma__normal';
    // BL-T11-DEUDA (ES2/ES5): el anillo «⟲N» del fantasma: un aro `accent` alrededor de la normal con una punta que dice hacia dónde gira R (+15°).
    // Mayús + R gira al revés. Se dibuja sobre la cara (no tapa la pieza) y no toma el puntero.
    const anillo = new Mesh(new RingGeometry(0.17, 0.195, 48, 1, 0, Math.PI * 1.7), new MeshBasicMaterial({ color, depthWrite: false, depthTest: false, side: DoubleSide }));
    anillo.position.copy(p).addScaledVector(n, 0.002);
    anillo.quaternion.copy(disco.quaternion);
    anillo.renderOrder = 3;
    anillo.name = 'bl-fantasma__anillo-normal';
    const punta = new Mesh(
      new BufferGeometry().setFromPoints([new Vector3(0.15, 0, 0), new Vector3(0.215, 0, 0), new Vector3(0.1825, 0.05, 0)]),
      new MeshBasicMaterial({ color, depthWrite: false, depthTest: false, side: DoubleSide }),
    );
    // La punta al final del arco (1,7 π): en el sentido en que gira R.
    punta.rotation.z = Math.PI * 1.7;
    anillo.add(punta);
    this.apoyo.add(disco, linea, anillo);
  }

  /** ¿Se ve el anillo «⟲N» del fantasma? (para las pruebas). */
  get anilloNormalVisible(): boolean {
    return this.apoyo.children.some((o) => o.name === 'bl-fantasma__anillo-normal');
  }

  /** ¿Se ve el disco de apoyo? (para las pruebas). */
  get apoyoVisible(): boolean {
    return this.apoyo.children.length > 0;
  }

  /** Muestra la pieza candidata como fantasma verde (válida) o rojo (inválida). */
  mostrarFantasma(p: PiezaColocada | null, def: DefinicionPieza | undefined, valida: boolean): void {
    this.vaciar(this.fantasma);
    if (!p || !def) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    const m = new Mesh(geometriaPieza(def, p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    m.scale.copy(escalaDeDibujo(p));
    this.fantasma.add(m, this.contorno(m));
  }

  /**
   * Varias piezas como un solo fantasma (montar un ensamble, F6): verde si encaja, rojo si no. Una pieza sin definición (faltante) va como
   * hueco de una celda. `null` lo quita.
   */
  mostrarFantasmaGrupo(piezas: readonly PiezaColocada[] | null, def: BuscarDef, valida: boolean): void {
    this.vaciar(this.fantasma);
    if (!piezas) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    for (const p of piezas) {
      const m = new Mesh(geometriaPieza(def(p.tipo), p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(...p.posicion);
      m.quaternion.copy(cuaternionDe(p.rotacion));
      m.scale.copy(escalaDeDibujo(p));
      this.fantasma.add(m, this.contorno(m));
    }
  }

  /** Puntitos en los puntos de unión libres; el elegido, más grande. */
  mostrarPuntos(puntos: { posicion: Vector3 }[], elegido: Vector3 | null): void {
    this.vaciar(this.marcadores);
    if (this.sinPuntos) return;
    for (const p of puntos) {
      const m = new Mesh(new SphereGeometry(0.035, 8, 6), new MeshBasicMaterial({ color: this.colores.cable! }));
      m.position.copy(p.posicion);
      this.marcadores.add(m);
    }
    if (elegido) {
      const m = new Mesh(new SphereGeometry(0.07, 12, 8), new MeshBasicMaterial({ color: this.colores.valido! }));
      m.position.copy(elegido);
      this.marcadores.add(m);
    }
  }

  /**
   * Los puntos de control de la pieza que se esculpe (esferas; el elegido, más grande y blanco), las marcas del medio de cada arista
   * (cuando se está sumando un punto) y el hueco elegido como cuadrícula de alambre. Todo en el marco del vehículo; `null` lo quita.
   * Se dibujan por encima de la malla para que se puedan tocar desde cualquier lado.
   */
  mostrarControles(c: { puntos: { posicion: Vec3; elegido: boolean }[]; marcas: Vec3[]; hueco: number[] | null } | null): void {
    this.vaciar(this.controles);
    if (!c) return;
    const poner = (m: Mesh | LineSegments) => {
      m.renderOrder = 10;
      this.controles.add(m);
    };
    for (const p of c.puntos) {
      const m = new Mesh(new SphereGeometry(p.elegido ? 0.07 : 0.045, 14, 10), new MeshBasicMaterial({ color: p.elegido ? new Color('#ffffff') : this.colores.contorno!, depthTest: false }));
      m.position.set(...p.posicion);
      m.userData.control = true;
      poner(m);
    }
    for (const q of c.marcas) {
      const m = new Mesh(new OctahedronGeometry(0.05), new MeshBasicMaterial({ color: this.colores.bateria!, depthTest: false }));
      m.position.set(...q);
      poner(m);
    }
    if (c.hueco && c.hueco.length) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(c.hueco, 3));
      poner(new LineSegments(geo, new LineBasicMaterial({ color: this.colores.bateria!, depthTest: false })));
    }
  }

  /** Dónde cae, en el marco del vehículo, el punto de la pantalla (x, y) sobre el plano que mira a la cámara y pasa por `por`. Para arrastrar un punto. */
  puntoEnPlanoCamara(x: number, y: number, por: Vec3): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const normal = this.camaraTaller.getWorldDirection(new Vector3());
    const plano = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(...por));
    const p = this.raycaster.ray.intersectPlane(plano, new Vector3());
    return p ? [p.x, p.y, p.z] : null;
  }

  centrarOrbita(grafo: GrafoVehiculo, def: BuscarDef): void {
    const caja = cajaVehiculo(grafo, def);
    if (caja.isEmpty()) return;
    const c = caja.getCenter(new Vector3());
    const delta = c.clone().sub(this.orbita.target);
    this.viaje = null;
    this.orbita.target.copy(c);
    this.camaraTaller.position.add(delta);
    this.orbita.update();
  }

  // ——— Cámara del taller (BL-VR-4): enfocar, vistas exactas y el frente ———

  /** La cámara del taller que se usa ahora: la ortográfica en una vista exacta, la de perspectiva en la vista libre. */
  get camaraTaller(): PerspectiveCamera | OrthographicCamera {
    return this.vista ? this.camaraOrto : this.camaraPersp;
  }

  /** La vista exacta puesta, o null en la vista libre. */
  get vistaActual(): IdVista | null {
    return this.vista;
  }

  /** El centro de la órbita (lo que la cámara mira y alrededor de lo que gira), en el marco del vehículo. */
  get centroOrbita(): Vector3 {
    return this.orbita.target.clone();
  }

  /** ¿Va la cámara de viaje (enfocando o cambiando de vista)? */
  get enViaje(): boolean {
    return this.viaje !== null;
  }

  /**
   * Lleva el centro de la órbita al centro de la caja, con un viaje corto (frame selected). Con `acercar`, también la distancia: la caja entra entera
   * en la pantalla, con aire. Sin `acercar` la cámara conserva su distancia y su ángulo: solo se corre para girar alrededor de lo elegido.
   */
  enfocar(caja: Box3, acercar: boolean, duracionMs = 280): void {
    if (caja.isEmpty()) return;
    const centro = caja.getCenter(new Vector3());
    const cam = this.camaraTaller;
    const off = cam.position.clone().sub(this.orbita.target);
    if (acercar) {
      const libre = this.libreVisible();
      if (this.vista) {
        const v = vistaPorId(this.vista);
        this.medioAltoOrto = medioAltoOrtografico(caja, v, libre.aspecto) / libre.fraccionAlto;
        this.camaraOrto.zoom = 1;
        this.ajustarOrto();
      } else {
        // El campo de visión que queda en la zona libre (sin lo que tapan los paneles) es el que tiene que alcanzar.
        const fovLibre = (2 * Math.atan(Math.tan((this.camaraPersp.fov * Math.PI) / 360) * libre.fraccionAlto) * 180) / Math.PI;
        const d = Math.min(this.orbita.maxDistance, Math.max(this.orbita.minDistance, distanciaParaEncuadrar(radioDe(caja), fovLibre, libre.aspecto)));
        off.setLength(d);
      }
    }
    this.viajar(centro, centro.clone().add(off), duracionMs);
    if (this.vista) this.colocarRejillaVista(caja);
  }

  /**
   * Pone una vista exacta (ortográfica): Frente, Atrás, Izquierda, Derecha, Arriba o Abajo, centrada en `caja` (lo elegido o todo el vehículo).
   * En estas vistas no se gira: arrastrar desplaza y la rueda o el pellizco acercan. El terreno se esconde para que nada tape el vehículo (también desde abajo).
   */
  ponerVista(id: IdVista, caja: Box3): void {
    const v = vistaPorId(id);
    const centro = caja.isEmpty() ? this.orbita.target.clone() : caja.getCenter(new Vector3());
    this.viaje = null;
    this.vista = id;
    this.orbita.object = this.camaraOrto;
    this.orbita.enableRotate = false;
    this.orbita.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.orbita.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
    this.orbita.maxPolarAngle = Math.PI;
    const libre = this.libreVisible();
    this.medioAltoOrto = medioAltoOrtografico(caja, v, libre.aspecto) / libre.fraccionAlto;
    this.camaraOrto.zoom = 1;
    this.orbita.target.copy(centro);
    this.camaraOrto.position.copy(centro).addScaledVector(v.direccion, 30);
    this.camaraOrto.lookAt(centro);
    this.ajustarOrto();
    this.aplicarReserva();
    this.mundo.visible = false;
    this.colocarRejillaVista(caja);
    this.orbita.update();
    this.avisarVista();
  }

  private avisarVista(): void {
    if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(EVENTO_VISTA_TALLER, { detail: { vista: this.vista } satisfies DetalleVistaTaller }));
  }

  /** Vuelve a la vista libre en perspectiva, mirando desde donde miraba la vista exacta (un poco levantada, para que se note el volumen). */
  verVistaLibre(): void {
    if (!this.vista) return;
    const v = vistaPorId(this.vista);
    const dist = Math.min(this.orbita.maxDistance, Math.max(this.orbita.minDistance, (this.medioAltoOrto / this.camaraOrto.zoom) / Math.tan((this.camaraPersp.fov * Math.PI) / 360)));
    const dir = v.direccion.clone();
    // Arriba y abajo no se pueden ver en la órbita libre (no pasa bajo el suelo): se vuelve desde atrás y arriba.
    if (Math.abs(dir.y) > 0.5) dir.set(0.55, 0.6, -0.6);
    else dir.y += 0.35;
    dir.normalize();
    this.vista = null;
    this.orbita.object = this.camaraPersp;
    this.orbita.enableRotate = true;
    this.orbita.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.orbita.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
    this.orbita.maxPolarAngle = Math.PI * 0.49;
    this.camaraPersp.position.copy(this.orbita.target).addScaledVector(dir, dist);
    this.mundo.visible = true;
    this.rejillaVista.visible = false;
    this.aplicarReserva();
    this.orbita.update();
    this.avisarVista();
  }

  /** La parte de la pantalla que no tapan los paneles: qué fracción del alto es y su ancho entre su alto. El encuadre se hace para que todo entre ahí. */
  private libreVisible(): { fraccionAlto: number; aspecto: number } {
    const w = this.lienzo.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1);
    const h = this.lienzo.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1);
    const r = this.reserva;
    const altoLibre = Math.max(h * 0.25, h - r.arriba - r.abajo);
    const anchoLibre = Math.max(w * 0.25, w - r.izquierda - r.derecha);
    return { fraccionAlto: altoLibre / Math.max(1, h), aspecto: anchoLibre / Math.max(1, altoLibre) };
  }

  private aspecto(): number {
    const w = this.lienzo.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1);
    const h = this.lienzo.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1);
    return w / Math.max(1, h);
  }

  private ajustarOrto(): void {
    const a = this.aspecto();
    const h = this.medioAltoOrto;
    this.camaraOrto.left = -h * a;
    this.camaraOrto.right = h * a;
    this.camaraOrto.top = h;
    this.camaraOrto.bottom = -h;
    this.camaraOrto.updateProjectionMatrix();
  }

  /** La rejilla de 0,5 m en el plano de la vista, detrás del vehículo: así una forma se calca contra cuadros de la misma medida que la grilla. */
  private colocarRejillaVista(caja: Box3): void {
    const v = this.vista ? vistaPorId(this.vista) : null;
    const pos = v ? posicionRejilla(caja, v) : null;
    if (!v || !pos) {
      this.rejillaVista.visible = false;
      return;
    }
    this.rejillaVista.position.copy(pos);
    this.rejillaVista.rotation.set(0, 0, 0);
    // GridHelper está en el plano XZ: se para de frente (plano XY) o de lado (plano ZY).
    if (v.ejeRejilla === 'z') this.rejillaVista.rotation.x = Math.PI / 2;
    else this.rejillaVista.rotation.z = Math.PI / 2;
    // Que el borde de abajo quede en el suelo: la rejilla mide 20 m, su centro va a 10 m de alto.
    this.rejillaVista.position.y = 10;
    this.rejillaVista.visible = this.modo === 'taller';
  }

  private viajar(haciaCentro: Vector3, haciaPos: Vector3, duracionMs: number): void {
    const cam = this.camaraTaller;
    this.viaje = { desdeCentro: this.orbita.target.clone(), haciaCentro, desdePos: cam.position.clone(), haciaPos, inicioMs: performance.now(), duracionMs };
    if (duracionMs <= 0) this.avanzarViaje(performance.now());
  }

  private avanzarViaje(ahora: number): void {
    const v = this.viaje;
    if (!v) return;
    const t = pasoTransicion(ahora - v.inicioMs, v.duracionMs);
    this.orbita.target.lerpVectors(v.desdeCentro, v.haciaCentro, t);
    this.camaraTaller.position.lerpVectors(v.desdePos, v.haciaPos, t);
    if (t >= 1) this.viaje = null;
  }

  /** La flecha del frente: un chevrón de acento en el suelo, delante del vehículo (+Z), con la palabra «FRENTE». */
  private armarFlechaFrente(): void {
    const forma = new BufferGeometry();
    // Un chevrón plano de 0,6 m de ancho que apunta a +Z: dos triángulos, uno por ala.
    forma.setAttribute('position', new Float32BufferAttribute([-0.3, 0, 0, 0, 0, 0.32, 0, 0, 0.14, 0.3, 0, 0, 0, 0, 0.14, 0, 0, 0.32], 3));
    const mat = new MeshBasicMaterial({ color: this.colores.seleccion!, side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
    const punta = new Mesh(forma, mat);
    punta.position.y = 0.004;
    punta.renderOrder = 1;
    this.flechaFrente.add(punta);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.font = '700 40px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = token('--ink', '#1a2026');
        ctx.fillText('FRENTE', 128, 34);
        const tex = new CanvasTexture(c);
        const rotulo = new Mesh(new PlaneGeometry(0.8, 0.2), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: DoubleSide }));
        // Acostado en el suelo, legible desde atrás del vehículo (como se mira al armar).
        rotulo.rotation.x = -Math.PI / 2;
        rotulo.rotation.z = Math.PI;
        rotulo.position.set(0, 0.005, 0.48);
        this.flechaFrente.add(rotulo);
      }
    }
    this.flechaFrente.userData.flecha = true;
  }

  /** Pone la flecha del frente delante del vehículo (o en el origen si está vacío). Se ve solo en el taller. */
  private colocarFlechaFrente(grafo: GrafoVehiculo, def: BuscarDef): void {
    const caja = cajaVehiculo(grafo, def);
    const c = caja.isEmpty() ? new Vector3() : caja.getCenter(new Vector3());
    this.flechaFrente.position.set(c.x, 0, caja.isEmpty() ? 0.6 : caja.max.z + 0.25);
    this.flechaFrente.visible = this.modo === 'taller' && grafo.piezas.length > 0;
  }

  /** Gira la cámara del taller con el teclado (ejes de -1 a 1). */
  girarOrbita(dx: number, dy: number, dt: number): void {
    if (dx === 0 && dy === 0) return;
    // En una vista exacta no se gira: girar con el teclado vuelve a la vista libre desde ahí.
    if (this.vista) this.verVistaLibre();
    this.viaje = null;
    this.girarAlrededor(this.camaraTaller, this.orbita, dx, dy, dt);
  }

  private girarAlrededor(camara: PerspectiveCamera | OrthographicCamera, orbita: OrbitControls, dx: number, dy: number, dt: number): void {
    const off = camara.position.clone().sub(orbita.target);
    off.applyAxisAngle(new Vector3(0, 1, 0), -dx * dt * 1.8);
    const lado = new Vector3().crossVectors(off, new Vector3(0, 1, 0)).normalize();
    const nuevo = off.clone().applyAxisAngle(lado, dy * dt * 1.2);
    const polar = nuevo.angleTo(new Vector3(0, 1, 0));
    if (polar > 0.15 && polar < Math.PI * 0.49) off.copy(nuevo);
    camara.position.copy(orbita.target).add(off);
    orbita.update();
  }

  private ndc(x: number, y: number): Vector2 {
    const r = this.lienzo.getBoundingClientRect();
    return new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** Qué pieza hay bajo el cursor o el dedo (raycast de selección). */
  raycastPiezas(x: number, y: number): Impacto | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const hits = this.raycaster.intersectObjects(this.tocables(), false);
    const h = hits[0];
    const pieza = h ? this.piezaTocada(h) : null;
    if (!h || !h.face || !pieza) return null;
    const m = h.object as Mesh;
    // Una pieza espejada (escala −1 en X local): la normal de la cara se refleja igual que la malla.
    const normal = h.face.normal.clone().multiply(m.scale).applyQuaternion(m.quaternion).normalize();
    return { pieza, punto: h.point.clone(), normal };
  }

  /** BL-MOD: el rayo de la cámara del taller que pasa por un punto de la pantalla (origen y dirección unitaria, marco del vehículo). */
  rayoPantalla(x: number, y: number): { origen: Vec3; dir: Vec3 } {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const { origin: o, direction: d } = this.raycaster.ray;
    return { origen: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  raycastSuelo(x: number, y: number): Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    return this.raycaster.ray.intersectPlane(this.planoSuelo, new Vector3());
  }

  /** Posición en pantalla (px del documento) de un punto del vehículo en el taller. */
  aPantalla(p: Vec3 | Vector3): { x: number; y: number } {
    const v = Array.isArray(p) ? new Vector3(...p) : p.clone();
    v.project(this.camaraTaller);
    const r = this.lienzo.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  // ——— Gizmo (F9) ———

  /** Lo que el editor quiere ver del gizmo (null: sin selección, no hay gizmo). Se dibuja en el próximo `dibujar()`, solo en el taller. */
  mostrarGizmo(estado: EstadoGizmo | null): void {
    this.estadoGizmo = estado;
    if (!estado) {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
    }
  }

  /** Radio con el dedo (`--gizmo-r-tactil`) o con ratón (`--gizmo-r`). */
  fijarPunteroGizmo(tactil: boolean): void {
    this.punteroTactil = tactil;
  }

  /** El asa del gizmo bajo el puntero (coordenadas del cliente), o null: la entrada lo usa para decidir entre transformar y orbitar. */
  asaBajo(x: number, y: number): IdAsa | null {
    return this.modo === 'taller' ? asaEnPunto(this.dibujoGizmo, x, y) : null;
  }

  /** El último dibujo del gizmo (centro, radio y dónde quedó cada asa), para las pruebas y la revisión en vivo; null sin gizmo. */
  get gizmoDibujado(): DibujoGizmo | null {
    return this.dibujoGizmo;
  }

  /**
   * Cómo se ven en pantalla los tres ejes del gizmo con la cámara del taller de ahora (`EjeEnPantalla`: px por m con y hacia arriba, y la profundidad,
   * + hacia el fondo). Es lo que el editor pasa a `ejesDeTeclado` para las flechas, y a `avanceEnEje` / `giroEnAnillo` al arrastrar.
   * `pivote` en m en el marco del vehículo; `orientacionGrados`, Euler XYZ de los ejes del gizmo (hoy [0, 0, 0]).
   */
  ejesEnPantalla(pivote: Vec3, orientacionGrados: Vec3 = [0, 0, 0]): Record<EjeGizmo, EjeEnPantalla> {
    const r = this.lienzo.getBoundingClientRect();
    return ejesDeCamara(this.camaraTaller, { izquierda: r.left, arriba: r.top, ancho: r.width, alto: r.height }, pivote, orientacionGrados);
  }

  /** La zona libre del lienzo (sin lo que tapan los paneles), en coordenadas del cliente. */
  private marcoLibre(): Marco {
    const r = this.lienzo.getBoundingClientRect();
    const { arriba, abajo, izquierda, derecha } = this.reserva;
    return { izquierda: r.left + izquierda, arriba: r.top + arriba, derecha: r.right - derecha, abajo: r.bottom - abajo };
  }

  /** Dispone y pinta el gizmo para este cuadro (solo en el taller y con algo elegido). */
  private dibujarGizmo(): void {
    const t0 = performance.now();
    const e = this.estadoGizmo;
    if (!e || this.modo !== 'taller') {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
      this.tiempoGizmoMs = performance.now() - t0;
      return;
    }
    // Detrás de la cámara no se dibuja.
    const ndc = new Vector3(...e.pivote.posicion).project(this.camaraTaller);
    if (ndc.z > 1 || ndc.z < -1) {
      this.dibujoGizmo = null;
      this.capaGizmo?.pintar(null);
      this.tiempoGizmoMs = performance.now() - t0;
      return;
    }
    const centro = this.aPantalla(e.pivote.posicion);
    const libre = this.marcoLibre();
    const radio = radioGizmoPx(this.punteroTactil, centro, libre, this.radiosGizmo);
    this.dibujoGizmo = disponerGizmo(e, this.ejesEnPantalla(e.pivote.posicion, e.pivote.orientacionGrados), centro, radio, libre);
    this.capaGizmo?.pintar(this.dibujoGizmo);
    this.tiempoGizmoMs = performance.now() - t0;
  }

  // ——— Manejo ———

  /** Pasa al modo manejo: una malla por pieza, colgada del grupo de su cuerpo físico. */
  entrarManejo(grafo: GrafoVehiculo, def: BuscarDef, cuerpoDe: (uid: Uid) => number | undefined): void {
    // F15: una prueba nueva cierra la repetición que hubiera.
    if (this.repeticion && !this.repeticion.abriendo) this.cerrarRepeticion();
    const yaEnManejo = this.modo === 'manejo';
    // Al probar se maneja en el mundo: se sale de la vista exacta (que esconde el terreno) y se apaga lo que es solo del taller.
    this.verVistaLibre();
    this.viaje = null;
    this.modo = 'manejo';
    this.planoEspejo.visible = false;
    this.vaciar(this.fantasmaGemela);
    this.vaciar(this.apoyo);
    this.obstaculosMundo.visible = true;
    this.flechaFrente.visible = false;
    this.rejillaVista.visible = false;
    this.grupoTaller.visible = false;
    this.silueta.grupo.visible = false;
    if (this.botones) this.botones.grupo.visible = false;
    this.cables.visible = false;
    this.rejilla.visible = false;
    this.vaciar(this.fantasma);
    this.vaciar(this.marcadores);
    this.vaciar(this.controles);
    this.vaciar(this.grupoManejo);
    this.motoresArmados = null;
    this.soltarInteriores();
    this.gruposCuerpo.clear();
    this.piezasManejo.clear();
    // Las Cintas que corren son las del vehículo de la prueba (las del taller quedan en sus mallas, sin moverse).
    this.cintas.clear();
    this.quitarCortes();
    // Al reaparecer (R) las mallas se arman de nuevo: el resaltado que seguía pedido se vuelve a pintar.
    const pedido = yaEnManejo ? [...this.resaltadas].map(([uid, nivel]) => ({ uid, nivel })) : [];
    this.resaltadas.clear();
    this.transparentes.clear();
    for (const p of grafo.piezas) {
      const id = cuerpoDe(p.uid);
      if (id === undefined) continue;
      const g = this.grupoDeCuerpo(id);
      const m = this.mallaPieza(p, def(p.tipo), {});
      const contorno = this.contorno(m);
      g.add(m, contorno);
      this.piezasManejo.set(p.uid, { malla: m, contorno, grupo: g });
    }
    this.armarInteriores(grafo, def);
    this.seguimiento.reiniciar(tienePropulsor(grafo, def));
    this.camaraManejo.position.copy(this.seguimiento.posicion);
    this.bancoListo = false;
    // Cámaras (D-42): la de persecución y cada pieza cámara. Al reaparecer (R) se conserva la que se estaba usando; al entrar de nuevo se empieza en la de persecución.
    this.resaltarManejo(pedido);
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.detonan.keys(), ...this.pinturaCapa.keys()])) this.repintar(uid);
    // F7: el chasis (el cuerpo con más piezas) lleva los dibujos de las capas.
    const cuenta = new Map<Group, number>();
    for (const e of this.piezasManejo.values()) cuenta.set(e.grupo, (cuenta.get(e.grupo) ?? 0) + 1);
    this.grupoChasis = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    this.manejoGrafo = { grafo, def };
    this.camaras = listaDeCamaras(grafo, def);
    this.transmision.enManejo(grafo, def, (uid) => this.piezasManejo.get(uid)?.grupo ?? null);
    // F17: la cámara «Motor», la última del ciclo. Lleva la pieza del motor: con ella la repetición la ofrece entre las de «Pieza».
    const delMotor = this.miraMotor && grafo.piezas.find((p) => p.uid === this.miraMotor!.pieza);
    if (delMotor) this.camaras.push({ id: ID_CAMARA_MOTOR, nombre: 'Motor', campoVisionGrados: CAMPO_CAMARA_MOTOR_GRADOS, pieza: delMotor });
    if (!yaEnManejo || this.camaraActiva >= this.camaras.length) this.camaraActiva = 0;
    this.aplicarCamara();
    const detalle: DetalleVehiculoEnManejo = { grupos: gruposUsados(grafo, def), camaras: this.camaras.length - 1, modos: [...(grafo.logica?.modos ?? [])] };
    if (typeof document !== 'undefined' && !this.repeticion) document.dispatchEvent(new CustomEvent(EVENTO_VEHICULO_EN_MANEJO, { detail: detalle }));
  }

  /** La cámara que se está usando en la prueba (0 = persecución). */
  get indiceCamara(): number {
    return this.camaraActiva;
  }

  get listaCamaras(): readonly CamaraVehiculo[] {
    return this.camaras;
  }

  /** «Cámara siguiente» (tecla C o botón): pasa a la próxima cámara de la lista y da la vuelta. */
  siguienteCamara(): void {
    // F15: en la repetición la cámara la eligen sus mandos.
    if (this.modo !== 'manejo' || this.repeticion || this.camaras.length <= 1) return;
    this.camaraActiva = camaraSiguiente(this.camaraActiva, this.camaras.length);
    this.aplicarCamara();
  }

  /** Lleva a la pantalla la cámara activa: la pieza cámara no se dibuja (sería lo primero que se ve), lo que la envuelve se ve transparente y el campo de visión es el suyo. */
  private aplicarCamara(): void {
    for (const e of this.piezasManejo.values()) {
      e.malla.visible = true;
      e.contorno.visible = true;
    }
    for (const uid of this.transparentes) this.ponerTransparente(uid, false);
    this.transparentes.clear();
    this.soltarMitades();
    const c = this.camaras[this.camaraActiva];
    if (c?.pieza && c.id !== ID_CAMARA_MOTOR && this.manejoGrafo) {
      const propia = this.piezasManejo.get(c.pieza.uid);
      if (propia) {
        propia.malla.visible = false;
        propia.contorno.visible = false;
      }
      for (const uid of piezasQueEnvuelven(this.manejoGrafo.grafo, this.manejoGrafo.def, c.pieza.uid)) {
        this.transparentes.add(uid);
        this.ponerTransparente(uid, true);
      }
    }
    this.fijarCampoVision(c?.campoVisionGrados ?? CAMPO_PERSECUCION_GRADOS);
    if (typeof document !== 'undefined' && !this.repeticion) {
      const detalle: DetalleCamaraActiva = { texto: textoCamaraActiva(this.camaras, this.camaraActiva), indice: this.camaraActiva, total: this.camaras.length };
      document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_ACTIVA, { detail: detalle }));
    }
  }

  private fijarCampoVision(grados: number): void {
    if (grados === this.campoVisionActual && this.camaraManejo.fov === grados) return;
    this.campoVisionActual = grados;
    this.camaraManejo.fov = grados;
    this.camaraManejo.updateProjectionMatrix();
  }

  /** Una pieza que envuelve a la cámara activa se ve casi invisible (sin escribir en el z-buffer); al cambiar de cámara vuelve como era. */
  private ponerTransparente(uid: Uid, si: boolean): void {
    const e = this.piezasManejo.get(uid);
    if (!e) return;
    const mat = e.malla.material as MeshToonMaterial;
    mat.transparent = si;
    mat.opacity = si ? 0.16 : 1;
    mat.depthWrite = !si;
    mat.needsUpdate = true;
    const lin = e.contorno.material as LineBasicMaterial;
    lin.opacity = si ? 0.12 : 0.55;
  }

  /**
   * Resalta piezas en la prueba (avisos de mecanismo, D-35): amarillo desde que el mecanismo usa lo que puede, rojo si no llega. Cada llamada reemplaza
   * a la anterior; una lista vacía apaga todo. El color base de cada pieza se guarda al armarla.
   */
  resaltarManejo(piezas: { uid: Uid; nivel: 'amarillo' | 'rojo' }[]): void {
    const nuevo = new Map(piezas.map((p) => [p.uid, p.nivel] as const));
    const antes = this.resaltadas;
    this.resaltadas = nuevo;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) {
      if (antes.get(uid) === nuevo.get(uid)) continue;
      this.repintar(uid);
    }
  }

  /**
   * Marca en la escena lo que dice un diagnóstico (D-35, D-45): amarillo desde el 80 %, rojo al pasar, y el causante con la insignia «!» además.
   * `null` quita todas las marcas. Sirve igual al taller (estimado) y a la prueba (en vivo): busca cada pieza por su `uid`, esté en el cuerpo que esté.
   * Solo repinta cuando algo cambia, así que se puede llamar en cada cuadro.
   */
  marcarPiezas(d: Diagnostico | null): void {
    const nuevo = marcasDeDiagnostico(d);
    const firma = firmaDeMarcas(nuevo);
    if (firma === this.firmaDiag) return;
    const antes = this.marcasDiag;
    this.marcasDiag = nuevo;
    this.firmaDiag = firma;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) this.repintar(uid);
  }

  /**
   * F6 (BL-T6-BANCO): dibuja un motor de cilindros en corte dentro de su pieza (solo en la prueba; el banco lo pide). La carcasa queda casi transparente con su contorno.
   * `null` lo quita y devuelve la carcasa. Llamar otra vez con la misma pieza no rearma nada.
   */
  mostrarMotorCorte(uid: Uid, config: ConfiguracionMotorCilindros | null): void {
    const pieza = this.piezasManejo.get(uid);
    const previo = this.cortes.get(uid);
    if (!config || !pieza) {
      if (previo) {
        previo.liberar();
        this.cortes.delete(uid);
      }
      if (pieza) this.carcasa(pieza.malla, false);
      return;
    }
    if (previo) return;
    const corte = new MotorCorte(config, {
      piston: new Color(token('--piece-structure', '#d8cfc0')),
      biela: new Color(token('--piece-mechanism', '#5b4fc4')),
      ciguenal: new Color(token('--piece-wheel', '#3a4046')),
      munon: new Color(token('--accent', '#f2b705')),
      chispa: new Color(token('--accent', '#f2b705')),
      detonaLeve: this.colores.diagCerca!,
      detonaFuerte: this.colores.diagPasado!,
    });
    pieza.malla.add(corte.grupo);
    this.carcasa(pieza.malla, true);
    this.cortes.set(uid, corte);
  }

  /** Mueve el motor en corte de esa pieza (ángulo, sección, cilindro elegido y detonación). */
  moverMotorCorte(uid: Uid, e: EstadoCorte): void {
    this.cortes.get(uid)?.actualizar(e);
  }

  /** ¿Hay un motor en corte en esta pieza? (pruebas y depuración). */
  tieneMotorCorte(uid: Uid): boolean {
    return this.cortes.has(uid);
  }

  /**
   * F17 (D-150): los motores armados a mano de la prueba que se mueven por fórmula (`uids`: el primer cilindro de cada uno). Sus piezas se dibujan por partes y
   * `moverMotorArmado` las pone. `cuerpoAlEmpezar`: el cuerpo de cada pieza con el vehículo entero, si no es el de ahora (la repetición abierta desde el taller).
   */
  mostrarMotoresArmados(uids: readonly Uid[], cuerpoAlEmpezar?: (uid: Uid) => number | undefined): void {
    if (this.motoresArmados || !this.manejoGrafo) return;
    const cinematicas = cinematicasDeMotores(this.manejoGrafo.grafo, this.manejoGrafo.def).filter((c) => uids.includes(c.uid));
    if (cinematicas.length === 0) return;
    const idDe = new Map([...this.gruposCuerpo].map(([id, g]) => [g, id]));
    this.motoresArmados = new DibujoMotoresArmados(cinematicas, {
      piezas: this.piezasManejo,
      cuerpoDe: (uid) => idDe.get(this.piezasManejo.get(uid)!.grupo),
      cuerpoAlEmpezar,
      grupo: (id) => this.grupoDeCuerpo(id),
    });
    // Las piezas que dibuja la malla junta se siguen pudiendo tocar.
    this.raycaster.layers.enable(CAPA_JUNTAS);
  }

  /** F17: pone un motor armado a mano con su cigüeñal a ese ángulo, en grados. */
  moverMotorArmado(uid: Uid, anguloGrados: number): void {
    this.motoresArmados?.mover(uid, anguloGrados);
  }

  private grupoDeCuerpo(id: number): Group {
    let g = this.gruposCuerpo.get(id);
    if (!g) {
      g = new Group();
      this.gruposCuerpo.set(id, g);
      this.grupoManejo.add(g);
    }
    return g;
  }

  private carcasa(malla: Mesh, abierta: boolean): void {
    const mat = malla.material as MeshToonMaterial;
    mat.transparent = abierta;
    mat.opacity = abierta ? OPACIDAD_CARCASA : 1;
    mat.depthWrite = !abierta;
    mat.needsUpdate = true;
  }

  private quitarCortes(): void {
    for (const c of this.cortes.values()) c.liberar();
    this.cortes.clear();
  }

  /**
   * F6 (D-35, `PanelMotor.md` 6): los motores que detonan se pintan en amarillo (leve) o en rojo con la insignia «!» (fuerte), en el taller y en la prueba.
   * Una marca del diagnóstico en la misma pieza manda sobre esta. Solo repinta lo que cambia.
   */
  marcarDetonacion(motores: ReadonlyMap<Uid, 'leve' | 'fuerte'>): void {
    const firma = [...motores].map(([u, n]) => `${u}:${n}`).sort().join(',');
    if (firma === this.firmaDetonan) return;
    const antes = this.detonan;
    this.detonan = new Map(motores);
    this.firmaDetonan = firma;
    for (const uid of new Set([...antes.keys(), ...motores.keys()])) this.repintar(uid);
  }

  /** Los motores marcados por detonación (pruebas). */
  get motoresQueDetonan(): ReadonlyMap<Uid, 'leve' | 'fuerte'> {
    return this.detonan;
  }

  /** Las marcas puestas ahora, por uid (para las pruebas y la depuración). */
  get marcasDeDiagnostico(): ReadonlyMap<Uid, MarcaPieza> {
    return this.marcasDiag;
  }

  private readonly vInsignia = new Vector3();

  /** La insignia «!» del causante: un círculo del color del contorno con el signo en blanco, a la medida de su pieza. Una sola textura para todas. */
  private insignia(geometria: BufferGeometry): Sprite {
    if (!this.texturaInsignia && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      if (g) {
        g.fillStyle = `#${this.colores.lente!.getHexString()}`;
        g.beginPath();
        g.arc(32, 32, 30, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.font = '700 40px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('!', 32, 35);
      }
      this.texturaInsignia = new CanvasTexture(c);
    }
    const s = new Sprite(new SpriteMaterial({ map: this.texturaInsignia, depthTest: false, transparent: true }));
    s.renderOrder = 20;
    s.userData.insignia = true;
    this.aLaMedida(s, Math.min(LADO_INSIGNIA_M, this.ladoDeInsignia(geometria)));
    return s;
  }

  /** Lo que puede medir una insignia sobre esa pieza sin taparla, en m: una parte de su medida del medio. */
  private ladoDeInsignia(geometria: BufferGeometry): number {
    if (!geometria.boundingBox) geometria.computeBoundingBox();
    return INSIGNIA_DE_LA_PIEZA * geometria.boundingBox!.getSize(this.vInsignia).toArray().sort((a, b) => a - b)[1]!;
  }

  /** Le da ese lado (m) a una marca que mira a la cámara, entre `MINIMO_INSIGNIA` y `TOPE_INSIGNIA` del alto de la pantalla. */
  private aLaMedida(s: Sprite, lado: number): void {
    s.scale.setScalar(lado);
    // F17: de cerca (la cámara «Motor») no crece más que un tope de la pantalla, para no tapar la pieza que marca; de lejos se sigue viendo. El paso siguiente de matrices parte otra vez de `scale`.
    s.onBeforeRender = (_r, _e, camara) => {
      if (!(camara instanceof PerspectiveCamera)) return;
      const lejos = this.vInsignia.setFromMatrixPosition(s.matrixWorld).distanceTo(camara.position);
      const alto = 2 * lejos * Math.tan((camara.fov * Math.PI) / 360);
      const visto = Math.min(TOPE_INSIGNIA * alto, Math.max(MINIMO_INSIGNIA * alto, lado));
      if (visto !== lado) s.matrixWorld.scale(this.vInsignia.setScalar(visto / lado));
    };
  }

  /**
   * Pinta una pieza con lo que le toca ahora, en este orden: su marca de diagnóstico (color del token, contorno grueso, insignia si es causante), luego el resalte
   * de un aviso de mecanismo (solo en la prueba), y si no, su color de siempre. Funciona en el taller y en la prueba.
   */
  private repintar(uid: Uid): void {
    const malla = this.modo === 'manejo' ? this.piezasManejo.get(uid)?.malla : this.mallas.get(uid);
    if (!malla) return;
    const base = malla.userData.colorBase as Color | undefined;
    if (!base) return;
    // F7: la capa de esfuerzo manda mientras está encendida; «sin dato» cambia el material por el rayado y lo devuelve al apagarla.
    // F15 (D-131): la repetición no muestra capas, marcas del diagnóstico ni avisos: cada pieza va con su color.
    const limpia = this.repeticion !== null;
    const capa = limpia ? undefined : this.pinturaCapa.get(uid);
    if (capa?.rayado && !malla.userData.matBase) {
      malla.userData.matBase = malla.material;
      malla.material = materialRayado(malla.material as MeshToonMaterial, this.colores.lente!);
    } else if (!capa?.rayado && malla.userData.matBase) {
      (malla.material as Material).dispose();
      malla.material = malla.userData.matBase as Material;
      delete malla.userData.matBase;
    }
    const mat = malla.material as MeshToonMaterial;
    const det = this.detonan.get(uid);
    const marca = (limpia ? undefined : this.marcasDiag.get(uid)) ?? (det ? { uid, nivel: det === 'fuerte' ? ('rojo' as const) : ('amarillo' as const), uso: null, causante: det === 'fuerte' } : undefined);
    const aviso = this.modo === 'manejo' && !limpia ? this.resaltadas.get(uid) : undefined;
    const suelta = this.modo === 'manejo' && !limpia && this.sueltasMotor.has(uid);
    if (capa) mat.color.copy(capa.color);
    else if (suelta) mat.color.copy(this.colores.invalido!);
    else if (marca) mat.color.copy(marca.nivel === 'rojo' ? this.colores.diagPasado! : this.colores.diagCerca!);
    else if (aviso) mat.color.copy(base).lerp(aviso === 'rojo' ? this.colores.invalido! : this.colores.seleccion!, 0.75);
    else mat.color.copy(base);
    // Contorno más grueso (casco invertido a 1,10) e insignia: la señal no depende solo del color.
    const quitar = malla.children.filter((h) => h.userData.diagnostico || h.userData.insignia);
    for (const h of quitar) {
      malla.remove(h);
      const m = h as Mesh;
      (m.material as Material | undefined)?.dispose();
    }
    const grueso = capa ? capa.grueso : suelta || !!marca;
    if (!grueso) return;
    const casco = new Mesh(malla.geometry, new MeshBasicMaterial({ color: this.colores.lente!, side: BackSide }));
    casco.scale.setScalar(ESCALA_CONTORNO_MARCADO);
    casco.userData.diagnostico = true;
    malla.add(casco);
    if (capa ? capa.insignia : suelta || marca?.causante) malla.add(this.insignia(malla.geometry));
  }

  /**
   * F7 (BL-T7-CAPAS): pinta las piezas con la capa de esfuerzo (color del tramo, contorno grueso desde 80 %, insignia del causante, rayado sin dato).
   * `null` o un mapa vacío devuelve cada pieza a lo que le toque (diagnóstico, aviso o su color). Solo repinta lo que cambió: se puede llamar cada 100 ms.
   * No toca el grafo: solo el material de las mallas.
   */
  pintarCapa(pintura: ReadonlyMap<Uid, PinturaCapa> | null): void {
    const nuevo = new Map(pintura ?? []);
    const firma = [...nuevo].map(([u, p]) => `${u}:${p.color.getHexString()}:${p.grueso ? 1 : 0}${p.insignia ? 1 : 0}${p.rayado ? 1 : 0}`).sort().join(',');
    if (firma === this.firmaCapa) return;
    const antes = this.pinturaCapa;
    this.pinturaCapa = nuevo;
    this.firmaCapa = firma;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) this.repintar(uid);
  }

  /** Las piezas pintadas por la capa de esfuerzo ahora (pruebas y depuración). */
  get piezasPintadasPorCapa(): ReadonlyMap<Uid, PinturaCapa> {
    return this.pinturaCapa;
  }

  /** La cámara con que se dibuja ahora (la del taller o la de la prueba). */
  get camaraActual(): PerspectiveCamera | OrthographicCamera {
    return this.modo === 'taller' ? this.camaraTaller : this.camaraManejo;
  }

  /** El modo de la escena: el taller o la prueba. */
  get modoEscena(): 'taller' | 'manejo' {
    return this.modo;
  }

  /**
   * F7: la matriz que lleva el marco del vehículo (X izquierda, Y arriba, Z adelante) al mundo: la identidad en el taller; en la prueba, la del cuerpo
   * con más piezas (el chasis). Las capas cuelgan sus dibujos de un grupo con esta matriz.
   */
  matrizVehiculo(out: Matrix4): Matrix4 {
    if (this.modo === 'taller' || !this.grupoChasis) return out.copy(this.grupoTaller.matrixWorld);
    this.grupoChasis.updateMatrixWorld();
    return out.copy(this.grupoChasis.matrixWorld);
  }

  /** F7: dónde está ahora en el mundo el centro de la malla de una pieza (taller o prueba), o null si no se dibuja. */
  centroPieza(uid: Uid, out: Vector3): Vector3 | null {
    const malla = this.modo === 'manejo' ? this.piezasManejo.get(uid)?.malla : this.mallas.get(uid);
    if (!malla) return null;
    malla.updateWorldMatrix(true, false);
    if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
    malla.geometry.boundingBox!.getCenter(out);
    return out.applyMatrix4(malla.matrixWorld);
  }

  /** F7: la pieza bajo un punto de la pantalla con la cámara de ahora (taller o prueba), o null. */
  piezaBajo(x: number, y: number): Uid | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraActual);
    const h = this.raycaster.intersectObjects(this.tocables(), false)[0];
    return h ? this.piezaTocada(h) : null;
  }

  /** F7: posición en pantalla (px del documento) de un punto del mundo con la cámara de ahora; null si queda detrás de la cámara. */
  mundoAPantalla(p: Vector3): { x: number; y: number } | null {
    const v = p.clone().project(this.camaraActual);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.lienzo.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /**
   * F13 (BL-T13-CIERRE-B, D-116): dibuja una pieza de la prueba abollada (`mallaAbollada` de `render/dano.ts`) con `abolladura` de 0 a 1 y `punto` en el marco local
   * de la pieza. La copia hundida reemplaza a la de antes (que se libera); la geometría original se guarda para liberarla al salir. Solo el dibujo (D-11).
   */
  abollarPieza(uid: Uid, abolladura: number, punto: Vec3): void {
    const e = this.piezasManejo.get(uid);
    if (!e || !(abolladura > 0)) return;
    const m = e.malla;
    const original = (m.userData.geomOriginal as BufferGeometry | undefined) ?? m.geometry;
    if (!m.userData.geomOriginal) m.userData.geomOriginal = original;
    else m.geometry.dispose();
    // El punto llega sin la escala del dibujo: la geometría está antes de la escala de la malla.
    const s = m.scale;
    const local: Vec3 = [punto[0] / (s.x || 1), punto[1] / (s.y || 1), punto[2] / (s.z || 1)];
    m.geometry = mallaAbollada(original, abolladura, local).geometria;
    m.userData.abolladura = abolladura;
  }

  /** F15 (D-131): devuelve a una pieza abollada de la prueba su forma de siempre. Sin abolladura, nada. */
  restaurarPieza(uid: Uid): void {
    const m = this.piezasManejo.get(uid)?.malla;
    const original = m?.userData.geomOriginal as BufferGeometry | undefined;
    if (!m || !original) return;
    m.geometry.dispose();
    m.geometry = original;
    delete m.userData.geomOriginal;
    delete m.userData.abolladura;
  }

  /**
   * F13 (resto de BL-T13-CIERRE-A, en BL-T13-CIERRE-B): gira la Hélice de la prueba alrededor de su eje (Z local, el del collider) al ángulo dado, en radianes.
   * La primera vez le pone una pala de lado a lado (el disco solo no deja ver que gira). La pose base se guarda; el contorno gira con la malla.
   */
  girarHelice(uid: Uid, anguloRad: number): void {
    const e = this.piezasManejo.get(uid);
    if (!e || !Number.isFinite(anguloRad)) return;
    const m = e.malla;
    if (!m.userData.giroBase) {
      m.userData.giroBase = m.quaternion.clone();
      m.geometry.computeBoundingBox();
      const caja = m.geometry.boundingBox;
      if (caja) {
        const ancho = caja.max.x - caja.min.x;
        const largo = caja.max.z - caja.min.z;
        const base = (m.material as MeshToonMaterial).color ?? this.colores.helice!;
        const pala = new Mesh(new BoxGeometry(ancho * 0.96, ancho * 0.1, largo * 1.25), new MeshToonMaterial({ color: base.clone().multiplyScalar(0.6) }));
        pala.name = 'pala-helice';
        m.add(pala);
      }
    }
    const q = (m.userData.giroBase as Quaternion).clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), anguloRad));
    m.quaternion.copy(q);
    e.contorno.quaternion.copy(q);
    m.userData.giroRad = anguloRad;
  }

  /**
   * BL-T13-ARREGLOS (BL-F13-VIVO 7, `Agua.md` W4/W6, `Helice.md` HE5): la estela de cada hélice que empuja bajo el agua y las burbujas del vehículo que se hunde,
   * con su cantidad por la calidad gráfica (`densidadEfectos`; ninguna en el escalón más bajo). Lo llama la prueba en cada cuadro (`SesionPrueba.dibujar`).
   */
  actualizarEfectosAgua(dtS: number, datos: DatosEfectosAgua): void {
    if (this.modo !== 'manejo') return;
    if (!this.efectosAgua) {
      if (datos.hundido === null && !datos.helices.some((h) => h.sumergida > 0)) return;
      this.efectosAgua = new EfectosAgua(new Color(token('--agua-espuma', '#eaf5fb')));
      this.efectosAgua.fijarDensidad(this.calidad.escalon.densidadEfectos);
      this.scene.add(this.efectosAgua.grupo);
    }
    this.efectosAgua.actualizar(dtS, datos);
  }

  /** F13: cuántos puntos de estela y burbujas se ven (para las e2e). */
  get cantidadEfectosAgua(): { estela: number; burbujas: number } {
    return this.efectosAgua?.cantidad ?? { estela: 0, burbujas: 0 };
  }

  /** F13: el ángulo de giro dibujado de una Hélice de la prueba, en radianes (null si no giró nunca). Para las e2e. */
  giroHelice(uid: Uid): number | null {
    const g = this.piezasManejo.get(uid)?.malla.userData.giroRad;
    return typeof g === 'number' ? g : null;
  }

  /** F13: cuántas piezas de la prueba se dibujan abolladas ahora (para las e2e). */
  get cantidadAbolladas(): number {
    let n = 0;
    for (const e of this.piezasManejo.values()) if (e.malla.userData.geomOriginal) n++;
    return n;
  }

  /** F13 (BL-T13-CIERRE-B): una pieza que se soltó pasa al grupo de su cuerpo nuevo (el mismo marco: no se mueve en la pantalla al partir). */
  moverPiezaACuerpo(uid: Uid, id: number | undefined): void {
    const e = this.piezasManejo.get(uid);
    if (!e || id === undefined) return;
    let g = this.gruposCuerpo.get(id);
    if (g === e.grupo) return;
    if (!g) {
      g = new Group();
      g.position.copy(e.grupo.position);
      g.quaternion.copy(e.grupo.quaternion);
      this.gruposCuerpo.set(id, g);
      this.grupoManejo.add(g);
    }
    if (!this.motoresArmados?.moverPieza(uid, id)) g.add(e.malla, e.contorno);
    e.grupo = g;
  }

  moverCuerpo(id: number, posicion: Vector3, rotacion: Quaternion): void {
    const g = this.gruposCuerpo.get(id);
    if (!g) return;
    g.position.copy(posicion);
    g.quaternion.copy(rotacion);
  }

  /**
   * Cámara de persecución. Carro: detrás y arriba del chasis, siguiendo su rumbo. Con propulsor: se aleja con la velocidad y la
   * altitud y mira hacia arriba al subir, sin perder el vehículo (`camara-seguimiento.ts`).
   */
  seguir(posicion: Vector3, rotacion: Quaternion, dt: number, alinear = false): void {
    const activa = this.camaras[this.camaraActiva];
    if (!activa?.pieza) this.encuadrarAlto(posicion, dt, alinear);
    this.seguimiento.actualizar(posicion, rotacion, dt, alinear);
    if (activa?.id === ID_CAMARA_MOTOR && this.miraMotor) return this.seguirMotor(this.miraMotor);
    const grupo = activa?.pieza ? this.piezasManejo.get(activa.pieza.uid)?.grupo : undefined;
    if (activa?.pieza && grupo) {
      // Una pieza cámara va donde la lleve su cuerpo y mira hacia su cara delantera (D-42).
      grupo.updateMatrixWorld(true);
      const e = encuadreDeCamara(activa.pieza, grupo.matrixWorld);
      this.camaraManejo.position.copy(e.posicion);
      this.camaraManejo.quaternion.copy(e.rotacion);
      return;
    }
    if (this.manejoGrafo?.grafo.anclaBanco && this.encuadrarBanco(dt, alinear)) return;
    this.camaraManejo.position.copy(this.seguimiento.posicion);
    this.camaraManejo.lookAt(this.seguimiento.mira);
  }

  // ——— Repetición (F15, D-131, D-132): la escena que mueve `ReproductorRepeticion` (`src/manejo/repeticion/reproductor.ts`) ———

  /** ¿Hay una repetición abierta? */
  get enRepeticion(): boolean {
    return this.repeticion !== null;
  }

  /**
   * Abre la repetición: guarda la cámara, el clima, el cielo y los relojes de ahora, y esconde la estela, las capas y las marcas. Sigue con la cámara que se
   * usaba en la prueba; desde el taller, con la de persecución. `relojS`: el tiempo de la prueba en la última muestra; `vehiculo`: dónde estaba el vehículo en ella.
   * `armar` (al abrirla desde el taller): el vehículo de esa prueba, que se arma sin física; al cerrar vuelve el taller con su vista.
   */
  abrirRepeticion(relojS: number, vehiculo: Vector3, armar: { grafo: GrafoVehiculo; def: BuscarDef; cuerpoDe: (uid: Uid) => number | undefined } | null = null): void {
    if (this.repeticion) this.cerrarRepeticion();
    const cam = this.camaraManejo;
    const libre = new OrbitControls(cam, this.lienzo);
    libre.enabled = false;
    libre.enableDamping = true;
    libre.minDistance = 0.5;
    libre.maxDistance = 200;
    libre.maxPolarAngle = Math.PI * 0.49;
    const r: RepeticionAbierta = {
      abriendo: true,
      vistaTaller: armar ? this.guardarVistaTaller() : null,
      orbitaActiva: this.orbita.enabled,
      seguimiento: this.seguimiento,
      camaraActiva: this.camaraActiva,
      posicion: cam.position.clone(),
      giro: cam.quaternion.clone(),
      bancoListo: this.bancoListo,
      miraBanco: this.miraBanco.clone(),
      tiempoPrueba: this.tiempoPrueba,
      clima: this.sesionClima,
      cielo: `#${this.cielo.color.getHexString()}`,
      relojInicialS: relojS,
      relojS,
      relojClimaS: this.particulas?.tiempoDibujadoS ?? 0,
      libre,
      camara: this.camaraActiva,
      ancla: vehiculo.clone(),
    };
    this.repeticion = r;
    this.orbita.enabled = false;
    // La cámara de persecución de la prueba tiene memoria: la repetición usa otra, y al cerrar vuelve la misma.
    this.seguimiento = new CamaraSeguimiento();
    if (armar) this.entrarManejo(armar.grafo, armar.def, armar.cuerpoDe);
    else if (this.manejoGrafo) this.seguimiento.reiniciar(tienePropulsor(this.manejoGrafo.grafo, this.manejoGrafo.def));
    r.abriendo = false;
    this.repintarMarcadas();
    if (this.efectosAgua) this.efectosAgua.grupo.visible = false;
    this.ponerCamaraRepeticion(this.camaraActiva);
  }

  /** Mueve los relojes de la escena al tiempo de la prueba `relojS`: las olas, las cintas, la lluvia y la nieve van al ritmo de la repetición, también hacia atrás. */
  fijarTiempoRepeticion(relojS: number): void {
    const r = this.repeticion;
    if (!r) return;
    this.tiempoPrueba = relojS;
    for (const c of this.cintas.values()) c.avanzar(relojS - r.relojS);
    this.particulas?.fijarTiempo(r.relojClimaS + relojS - r.relojInicialS);
    r.relojS = relojS;
  }

  /** Con la prueba en pausa, la lluvia y la nieve se quedan donde están; al seguir, caen desde ahí. */
  pausarParticulas(si: boolean): void {
    if (this.repeticion || !this.particulas) return;
    this.particulas.fijarTiempo(si ? this.particulas.tiempoDibujadoS : null);
  }

  /** La cámara de la repetición: `libre` (se gira a mano y acompaña al vehículo) o una de `listaCamaras` por su lugar (0 = persecución). */
  ponerCamaraRepeticion(cual: 'libre' | number): void {
    const r = this.repeticion;
    if (!r || (cual !== 'libre' && !this.camaras[cual])) return;
    if (r.camara === 'libre' && cual === 'libre') return;
    r.camara = cual;
    this.camaraActiva = cual === 'libre' ? 0 : cual;
    this.aplicarCamara();
    r.libre.enabled = cual === 'libre';
    if (cual !== 'libre') return;
    // Sigue desde el ángulo que había: gira alrededor de lo que se miraba, a la distancia del vehículo (desde una pieza cámara, a unos metros por delante).
    const lejos = Math.max(LIBRE_MINIMO_M, this.camaraManejo.position.distanceTo(r.ancla));
    this.camaraManejo.getWorldDirection(r.libre.target).multiplyScalar(lejos).add(this.camaraManejo.position);
    r.libre.update();
  }

  /** Un cuadro de la cámara de la repetición, con la pose del vehículo. `dtS`: lo que avanzó la repetición; `alinear`: fue un salto. */
  seguirRepeticion(posicion: Vector3, rotacion: Quaternion, dtS: number, alinear: boolean): void {
    const r = this.repeticion;
    if (!r) return;
    const delta = posicion.clone().sub(r.ancla);
    r.ancla.copy(posicion);
    if (r.camara !== 'libre') {
      this.seguir(posicion, rotacion, dtS, alinear);
      return;
    }
    // Acompaña al vehículo sin girar con él: la distancia y el ángulo que puso el jugador no cambian.
    r.libre.target.add(delta);
    this.camaraManejo.position.add(delta);
    r.libre.update();
  }

  /** Gira la cámara libre de la repetición con el teclado (ejes de -1 a 1), como `girarOrbita` en el taller. */
  girarRepeticion(dx: number, dy: number, dt: number): void {
    const r = this.repeticion;
    if (!r || r.camara !== 'libre' || (dx === 0 && dy === 0)) return;
    this.girarAlrededor(this.camaraManejo, r.libre, dx, dy, dt);
  }

  /** Acerca (1) o aleja (−1) la cámara libre de la repetición mientras se mantiene la tecla: el doble o la mitad de lejos cada 0,6 s, dentro de sus topes. */
  acercarRepeticion(sentido: number, dt: number): void {
    const r = this.repeticion;
    if (!r || r.camara !== 'libre' || sentido === 0) return;
    const off = this.camaraManejo.position.clone().sub(r.libre.target);
    const lejos = off.length() * 2 ** ((-sentido * dt) / 0.6);
    off.setLength(Math.min(r.libre.maxDistance, Math.max(r.libre.minDistance, lejos)));
    this.camaraManejo.position.copy(r.libre.target).add(off);
    r.libre.update();
  }

  /** Cierra la repetición y deja la escena como estaba: la prueba (con la misma cámara) o el taller (con la misma vista). Sin ninguna abierta, nada. */
  cerrarRepeticion(): void {
    const r = this.repeticion;
    if (!r) return;
    r.libre.dispose();
    this.fijarTiempoRepeticion(r.relojInicialS);
    this.repeticion = null;
    this.particulas?.fijarTiempo(null);
    this.tiempoPrueba = r.tiempoPrueba;
    this.seguimiento = r.seguimiento;
    this.orbita.enabled = r.orbitaActiva;
    if (this.sesionClima !== r.clima) this.fijarClimaEscena(r.clima);
    if (this.efectosAgua) this.efectosAgua.grupo.visible = true;
    if (r.vistaTaller) this.salirManejo();
    else {
      this.camaraActiva = r.camaraActiva;
      this.aplicarCamara();
    }
    this.fijarCielo(r.cielo, true);
    this.camaraManejo.position.copy(r.posicion);
    this.camaraManejo.quaternion.copy(r.giro);
    this.bancoListo = r.bancoListo;
    this.miraBanco.copy(r.miraBanco);
    r.vistaTaller?.();
    this.repintarMarcadas();
  }

  /** Vuelve a pintar las piezas con marca, aviso o capa: al abrir la repetición se quitan y al cerrarla vuelven. */
  private repintarMarcadas(): void {
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.resaltadas.keys(), ...this.pinturaCapa.keys(), ...this.sueltasMotor])) this.repintar(uid);
  }

  /** Guarda la cámara del taller (también una vista exacta, que `entrarManejo` quita) y devuelve cómo ponerla otra vez. */
  private guardarVistaTaller(): () => void {
    const vista = this.vista;
    const centro = this.orbita.target.clone();
    const libre = this.camaraPersp.position.clone();
    const orto = { posicion: this.camaraOrto.position.clone(), zoom: this.camaraOrto.zoom, medioAlto: this.medioAltoOrto };
    const rejilla = { posicion: this.rejillaVista.position.clone(), giro: this.rejillaVista.rotation.clone(), visible: this.rejillaVista.visible };
    return () => {
      if (vista) {
        this.ponerVista(vista, new Box3());
        this.camaraOrto.position.copy(orto.posicion);
        this.camaraOrto.zoom = orto.zoom;
        this.medioAltoOrto = orto.medioAlto;
        this.ajustarOrto();
        this.rejillaVista.position.copy(rejilla.posicion);
        this.rejillaVista.rotation.copy(rejilla.giro);
        this.rejillaVista.visible = rejilla.visible;
      }
      this.camaraPersp.position.copy(libre);
      this.orbita.target.copy(centro);
      this.orbita.update();
    };
  }

  private readonly esferaBanco = new Sphere();
  private readonly miraBanco = new Vector3();
  private readonly posBanco = new Vector3();
  private bancoListo = false;

  /**
   * BL-T6-CIERRE (BL-F6-VIVO hallazgo 5, criterio 6): en el banco el vehículo no anda y la cámara de persecución (6,5 m atrás) dejaba el motor en ≈ 30 × 50 px.
   * Encuadra lo que el banco enseña: el motor en corte si hay uno (el pistón, la biela y la chispa se distinguen), si no el vehículo entero, para que ocupe
   * `FRACCION_ENCUADRE_BANCO` del alto libre. Mira en tres cuartos desde adelante y arriba. Devuelve false si no hay nada que encuadrar.
   */
  private encuadrarBanco(dt: number, alinear: boolean): boolean {
    const corte = this.cortes.keys().next();
    // F17: con un motor armado con piezas chicas se encuadra él: el vehículo entero lo dejaría en unos pocos píxeles.
    const chico = this.interiores.find((m) => this.uidsChicos.has(m.uid));
    const objeto = corte.done ? this.grupoManejo : this.piezasManejo.get(corte.value)?.malla;
    if (!objeto) return false;
    const caja = chico?.cuerpo ? this.cajaVehiculo.copy(chico.caja).applyMatrix4(chico.cuerpo.matrixWorld) : this.cajaVehiculo.setFromObject(objeto);
    if (caja.isEmpty()) return false;
    caja.getBoundingSphere(this.esferaBanco);
    const libre = this.libreVisible();
    const medioFov = (this.camaraManejo.fov * Math.PI) / 360;
    const radio = Math.max(this.esferaBanco.radius, chico ? 0.05 : 0.2);
    // Que quepa a lo alto (la fracción del alto libre) y a lo ancho (70 % del ancho, para el teléfono vertical).
    const tanV = Math.tan(medioFov);
    const aspecto = this.camaraManejo.aspect || 1;
    const dist = Math.max(radio / tanV / Math.max(0.2, FRACCION_ENCUADRE_BANCO * libre.fraccionAlto), radio / (tanV * aspecto * 0.7));
    this.posBanco.copy(this.esferaBanco.center).addScaledVector(DIRECCION_ENCUADRE_BANCO, dist);
    this.posBanco.y = Math.max(this.posBanco.y, CAMARA.alturaMinimaM);
    const primera = !this.bancoListo || alinear;
    const k = primera ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * 6);
    if (primera) this.miraBanco.copy(this.esferaBanco.center);
    else this.miraBanco.lerp(this.esferaBanco.center, k);
    this.camaraManejo.position.lerp(this.posBanco, k);
    this.camaraManejo.lookAt(this.miraBanco);
    this.bancoListo = true;
    return true;
  }

  private readonly cajaVehiculo = new Box3();
  private readonly esquina = new Vector3();
  private cuadrosEncuadre = 0;

  /**
   * Que un vehículo alto quepa en la zona libre (defecto 2 de la revisión en vivo de F5: en el teléfono vertical el monitor tapaba la punta del brazo).
   * Cada pocos cuadros mide la caja del vehículo: sube la mira a su centro si queda más alto que la de siempre y aleja la cámara lo justo (`factorAlejar`).
   * Un vehículo que ya cabía no cambia: la mira no baja de la de siempre y la cámara no se acerca más que la de siempre.
   */
  private encuadrarAlto(posicion: Vector3, dt: number, alinear: boolean): void {
    if (!alinear && this.cuadrosEncuadre++ % 4 !== 0) return;
    if (this.grupoManejo.children.length === 0) return;
    const caja = this.cajaVehiculo.setFromObject(this.grupoManejo);
    if (caja.isEmpty()) return;
    const k = alinear ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * 4 * 3);
    const elevar = Math.max(0, (caja.min.y + caja.max.y) / 2 - posicion.y - 0.6);
    this.seguimiento.elevarMiraM += (elevar - this.seguimiento.elevarMiraM) * k;
    const h = this.lienzo.clientHeight || window.innerHeight;
    const cam = this.camaraManejo;
    cam.updateMatrixWorld();
    let arriba = Infinity;
    let abajo = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.esquina.set(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z).project(cam);
      // Una esquina detrás de la cámara no cuenta (su proyección se da vuelta).
      if (this.esquina.z > 1) continue;
      const y = ((1 - this.esquina.y) / 2) * h;
      arriba = Math.min(arriba, y);
      abajo = Math.max(abajo, y);
    }
    if (!Number.isFinite(arriba)) return;
    const zona = { arriba: this.reserva.arriba, abajo: h - this.reserva.abajo };
    const objetivo = factorAlejar(this.seguimiento.alejar, { arriba, abajo }, zona, Math.round(h * 0.03));
    this.seguimiento.alejar += (objetivo - this.seguimiento.alejar) * k;
  }

  salirManejo(): void {
    if (this.repeticion) {
      // Abierta desde el taller, al cerrarla ya vuelve él con su vista.
      const alTaller = this.repeticion.vistaTaller !== null;
      this.cerrarRepeticion();
      if (alTaller) return;
    }
    this.modo = 'taller';
    this.efectosAgua?.vaciar();
    this.planoEspejo.visible = true;
    this.transmision.alTaller();
    this.obstaculosMundo.visible = false;
    this.quitarCortes();
    this.vaciar(this.grupoManejo);
    this.motoresArmados = null;
    this.soltarInteriores();
    this.verPorDentro = false;
    this.motoresEnCorte = false;
    this.gruposCuerpo.clear();
    this.piezasManejo.clear();
    this.cintas.clear();
    this.resaltadas.clear();
    this.transparentes.clear();
    this.camaras = [];
    this.camaraActiva = 0;
    this.manejoGrafo = null;
    this.grupoChasis = null;
    this.fijarCampoVision(CAMPO_PERSECUCION_GRADOS);
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent(EVENTO_VEHICULO_EN_MANEJO, { detail: { grupos: [], camaras: 0 } satisfies DetalleVehiculoEnManejo }));
      document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_ACTIVA, { detail: { texto: null, indice: 0, total: 1 } satisfies DetalleCamaraActiva }));
    }
    this.grupoTaller.visible = true;
    this.silueta.grupo.visible = true;
    if (this.botones) this.botones.grupo.visible = true;
    this.cables.visible = true;
    this.rejilla.visible = true;
    // Durante la prueba las marcas del diagnóstico se pintan solo en sus mallas: las del taller se ponen al día al volver, aunque el diagnóstico sea el mismo.
    for (const uid of this.mallas.keys()) this.repintar(uid);
    if (this.ultimoGrafo) this.colocarFlechaFrente(this.ultimoGrafo.grafo, this.ultimoGrafo.def);
  }

  /** El color del cielo a la altitud de ahora. Llega con suavidad (`cielo.ts`); `inmediato` lo pone de golpe (arranque). */
  fijarCielo(color: string, inmediato = false): void {
    this.cielo.fijar(color, inmediato);
  }

  /** F12 (prueba): los chevrones de las Cintas del vehículo corren `dtS` segundos con su lona (quietas sin `?f12`). */
  avanzarCintas(dtS: number): void {
    // F15: en la repetición las mueve `fijarTiempoRepeticion`.
    if (this.repeticion) return;
    for (const c of this.cintas.values()) c.avanzar(dtS);
  }

  /** Las Cintas del vehículo dibujadas (para las pruebas y la placa de la prueba). */
  get dibujosCinta(): ReadonlyMap<Uid, DibujoCinta> {
    return this.cintas;
  }

  /** Cambia el ajuste de calidad («automatica», «alta», «media», «baja»), lo guarda y lo aplica sin recrear la escena. */
  fijarAjusteCalidad(ajuste: AjusteCalidad): void {
    if (!['automatica', 'alta', 'media', 'baja'].includes(ajuste)) return;
    fijarCalidadElegida(ajuste);
    const cambio = this.calidad.fijarAjuste(ajuste);
    if (cambio) this.alCambiarCalidad(cambio);
    else this.avisarCalidad(this.calidad.escalon, ajuste === 'automatica' ? 'calidad automática' : 'calidad fija');
  }

  /**
   * F13 (D-120): el clima y el oleaje de la sesión en la escena: la lluvia o la nieve (`ParticulasClima`, con la calidad adaptativa) y la ola del agua dibujada.
   */
  fijarClimaEscena(s: SesionClima): void {
    this.sesionClima = s;
    for (const a of this.aguasDibujo) a.fijarOleaje(s.oleaje);
    if (!this.particulas && s.clima.tipo !== 'seco') {
      this.particulas = new ParticulasClima({ pixelRatio: this.renderer.getPixelRatio() });
      this.particulas.fijarEscalon(this.calidad.escalon);
      this.quitarEscuchaParticulas = this.particulas.escucharCalidad();
      this.scene.add(this.particulas.grupo);
    }
    this.particulas?.fijarClima(s.clima);
  }

  /** F13: el tiempo de la prueba para la ola dibujada (el de la física). */
  fijarTiempoPrueba(tiempoS: number): void {
    this.tiempoPrueba = tiempoS;
  }

  /** F13: cuántas gotas y copos se dibujan ahora (para las pruebas y la medida de FPS). */
  get cantidadParticulas(): { gotas: number; copos: number } {
    return this.particulas?.cantidad ?? { gotas: 0, copos: 0 };
  }

  /** F13: el agua dibujada del escenario (para las pruebas). */
  get aguas(): readonly AguaDibujo[] {
    return this.aguasDibujo;
  }

  /** El pixel ratio con que se dibuja ahora. */
  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  /** Densidad de efectos del escalón de calidad (0 a 1): quien dibuja partículas multiplica su cantidad por esto. */
  get densidadEfectos(): number {
    return this.calidad.escalon.densidadEfectos;
  }

  private alCambiarCalidad(cambio: CambioCalidad): void {
    if (this.calidad.ajuste === 'automatica') fijarEscalonAutoGuardado(cambio.hacia.indice);
    this.aplicarCalidad(cambio.hacia, cambio.motivo);
  }

  /** Aplica un escalón: pixel ratio y sombras en vivo, sin recrear la escena ni el lienzo. El antialias rige desde la próxima carga. */
  private aplicarCalidad(escalon: EscalonCalidad, motivo: string): void {
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const pr = pixelRatioDe(escalon, dpr);
    // `setPixelRatio` vuelve a fijar el tamaño del búfer con el mismo tamaño en CSS: el raycast y la interfaz no cambian.
    if (this.renderer.getPixelRatio() !== pr) this.renderer.setPixelRatio(pr);
    if (this.renderer.shadowMap.enabled !== escalon.sombras) {
      this.renderer.shadowMap.enabled = escalon.sombras;
      this.sol.castShadow = escalon.sombras;
      // Los programas de los materiales llevan las sombras compiladas: se recompilan una vez al cambiar.
      this.scene.traverse((o) => {
        const m = (o as Mesh).material;
        if (!m) return;
        for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
      });
      this.cuadrosHastaMarcarSombras = 0;
    }
    this.efectosAgua?.fijarDensidad(escalon.densidadEfectos);
    this.avisarCalidad(escalon, motivo);
  }

  private avisarCalidad(escalon: EscalonCalidad, motivo: string): void {
    if (typeof document === 'undefined') return;
    const detail: DetalleCalidad = { ajuste: this.calidad.ajuste, escalon, pixelRatio: this.renderer.getPixelRatio(), motivo };
    document.dispatchEvent(new CustomEvent(EVENTO_CALIDAD_CAMBIO, { detail }));
  }

  /** Con sombras: las mallas opacas del vehículo y del mundo dan y reciben sombra (cada 30 cuadros entran las nuevas); el sol sigue a lo que se mira. */
  private cuidarSombras(): void {
    if (!this.renderer.shadowMap.enabled) return;
    const centro = this.modo === 'taller' ? this.orbita.target : this.camaraManejo.position;
    this.sol.target.position.set(centro.x, 0, centro.z);
    this.sol.position.set(centro.x + 6, 12, centro.z - 4);
    if (this.cuadrosHastaMarcarSombras-- > 0) return;
    this.cuadrosHastaMarcarSombras = 30;
    this.scene.traverse((o) => {
      const malla = o as Mesh;
      if (!malla.isMesh) return;
      const m = Array.isArray(malla.material) ? malla.material[0] : malla.material;
      const opaca = !!m && !m.transparent && m.depthTest !== false && m.visible !== false && m.side !== BackSide; // sin los cascos de contorno
      // Los botones reciben sombra pero no la hacen: sería otra pasada por cada uno (D-141).
      malla.castShadow = opaca && malla.name !== 'bl-boton-cuadrado';
      malla.receiveShadow = opaca;
    });
  }

  dibujar(): void {
    const t0 = performance.now();
    const cambio = this.calidad.registrarCuadro(t0);
    if (cambio) this.alCambiarCalidad(cambio);
    this.cuidarSombras();
    const pasaronS = this.ultimoDibujoMs === 0 ? 0 : (t0 - this.ultimoDibujoMs) / 1000;
    this.cielo.avanzar(this.ultimoDibujoMs === 0 ? 0 : Math.min(0.25, (t0 - this.ultimoDibujoMs) / 1000));
    this.ultimoDibujoMs = t0;
    if (this.modo === 'taller') {
      this.avanzarViaje(t0);
      this.orbita.update();
    }
    // F13: la ola con el tiempo de la prueba (quieta en el taller) y las partículas alrededor de la cámara de la prueba.
    if (this.aguasDibujo.length > 0) for (const a of this.aguasDibujo) a.actualizar(this.modo === 'manejo' ? this.tiempoPrueba : 0);
    if (this.particulas) {
      this.particulas.grupo.visible = this.modo === 'manejo';
      if (this.modo === 'manejo') this.particulas.actualizar(t0 / 1000, this.camaraManejo.position);
    }
    this.transmision.cuadro(pasaronS);
    this.actualizarInteriores(pasaronS);
    this.motoresArmados?.alDia((uid) => this.interiores.some((m) => m.tapa(uid)));
    this.renderer.render(this.scene, this.modo === 'taller' ? this.camaraTaller : this.camaraManejo);
    this.dibujarGizmo();
    this.tiempoCuadroMs = performance.now() - t0;
  }

  /**
   * La foto del plano como data URL (BL-MJ-13, `captura.ts`): el vehículo entero desde tres cuartos fijos (adelante a la izquierda, 30° arriba),
   * con 10 % de margen, sobre el token de superficie, sin gizmo, fantasma, marcadores, grilla ni mundo. 192 × 120 px CSS dibujados al doble.
   * Fuera de pantalla: no mueve la cámara del taller, no borra el fantasma ni cambia el escalón de calidad. null si no se pudo dibujar.
   */
  miniatura(anchoPx = ANCHO_MINIATURA_PX, altoPx = ALTO_MINIATURA_PX): string | null {
    try {
      const caja = this.ultimoGrafo ? cajaVehiculo(this.ultimoGrafo.grafo, this.ultimoGrafo.def) : new Box3();
      const fondo = new Color(token('--surface', '#f3f5f6'));
      const foto = capturarPixeles(this.renderer, this.scene, caja, { mostrar: [this.grupoTaller, this.cables], fondo, anchoPx, altoPx });
      return foto ? pixelesADataUrl(foto) : null;
    } catch {
      return null;
    }
  }
}

/** La escala del dibujo de una pieza: (−1, 1, 1) si está `espejada` (F10, D-92: reflejada en su X local), si no (1, 1, 1). */
export function escalaDeDibujo(p: Pick<PiezaColocada, 'espejada'>): Vector3 {
  return new Vector3(p.espejada ? -1 : 1, 1, 1);
}

/** El borde del aro de un agujero, en radios del agujero: 58 mm para uno de 40 (`Encajar.md`). */
const ARO_AGUJERO = 1.45;

/** Margen del plano del espejo alrededor del vehículo, en m. */
export const MARGEN_PLANO_ESPEJO_M = 0.3;

/**
 * El dibujo del plano X = 0 del modo espejo (BL-P8 `Simetria.md`, `.bl-plano-espejo`): una franja del color del eje X al 16 % y su borde discontinuo
 * (6 · 4), del tamaño del vehículo más un margen (sin vehículo, 2 × 1,5 m sobre el suelo), y el rótulo «X = 0» arriba. Puro salvo el rótulo, que
 * necesita un lienzo (sin `document` no se pone).
 */
export function dibujoPlanoEspejo(caja: Box3 | null, color: Color): Group {
  const g = new Group();
  g.name = 'bl-plano-espejo';
  const yMin = 0;
  const yMax = caja ? Math.max(caja.max.y + MARGEN_PLANO_ESPEJO_M, 0.5) : 1.5;
  const zMin = caja ? caja.min.z - MARGEN_PLANO_ESPEJO_M : -1;
  const zMax = caja ? caja.max.z + MARGEN_PLANO_ESPEJO_M : 1;
  const alto = yMax - yMin;
  const largo = zMax - zMin;
  const franja = new Mesh(new PlaneGeometry(largo, alto), new MeshBasicMaterial({ color, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }));
  franja.name = 'bl-plano-espejo-franja';
  // El plano de la geometría es XY: se gira para que quede en YZ (perpendicular al eje X).
  franja.rotation.y = Math.PI / 2;
  franja.position.set(0, (yMin + yMax) / 2, (zMin + zMax) / 2);
  franja.renderOrder = 2;
  const esquinas = [
    [0, yMin, zMin],
    [0, yMax, zMin],
    [0, yMax, zMax],
    [0, yMin, zMax],
    [0, yMin, zMin],
  ];
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(esquinas.flat(), 3));
  const borde = new Line(geo, new LineDashedMaterial({ color, dashSize: 0.06, gapSize: 0.04 }));
  borde.computeLineDistances();
  borde.name = 'bl-plano-espejo-borde';
  g.add(franja, borde);
  if (typeof document !== 'undefined') {
    const lienzo = document.createElement('canvas');
    lienzo.width = 128;
    lienzo.height = 48;
    const ctx = lienzo.getContext('2d');
    if (ctx) {
      ctx.fillStyle = `#${color.getHexString()}`;
      ctx.font = '600 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('X = 0', 64, 24);
      const rotulo = new Sprite(new SpriteMaterial({ map: new CanvasTexture(lienzo), depthTest: false, transparent: true }));
      rotulo.scale.set(0.4, 0.15, 1);
      rotulo.position.set(0, yMax + 0.1, zMax);
      rotulo.name = 'bl-plano-espejo-rotulo';
      g.add(rotulo);
    }
  }
  return g;
}
