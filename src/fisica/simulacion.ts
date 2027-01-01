// Nodo `simulacion-fisica`: arma el mundo de Rapier desde el grafo y lo avanza paso a paso.
// Uniones fijas → un cuerpo compuesto; bisagras → uniones revolutas de Rapier (D-5); la cara móvil de una bisagra con motor o de un pistón
// parte el vehículo en dos cuerpos con un actuador entre ellos (D-39). Indestructible (D-17).
// El taller y la prueba son mundos separados (D-11): esta clase nunca toca el grafo que recibe.
import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion, Vector3 } from 'three';
import { FISICA_USA_CONVEXOS_ESCULPIDOS } from '../catalogo/parametricas/esculpido';
import { esParametrica, medidasForma, parametrosEfectivos, verticesTronco } from '../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { RepartoEnergia } from '../contratos/energia';
import type { AvisoFisica, EstadoCuerpo, EstadoFisico, FuerzaPieza, Contacto, Telemetria } from '../contratos/fisica';
import type { LimiteFisica } from '../contratos/fisica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { esUnionEnPuntoLibre } from '../contratos/vehiculo';
import type { CreacionEnVia, EstadoEnganche, EstadoTren, ExtremoEnganche, GuiaRuedaTren, MotivoSinGuia, PosicionEnVia, ViaPreparada } from '../contratos/rieles';
import { avanzarEnVia, muestrearVia, prepararVia } from '../contratos/rieles';
import {
  contactoConRiel,
  distanciaParaFrenarM,
  esFinal,
  extremosHaciaSinGuia,
  finDentroDe,
  fuerzaGuiaN,
  fuerzaTopeN,
  MARGEN_FIN_M,
  REARME_AVISO_FIN_M,
  motivoDeFinal,
  muestraSuavizada,
  pendientePct,
  posicionInicial,
  ruedaEnRiel,
  seguirEnVia,
} from '../rieles/guia';
import { EnganchePrueba } from '../rieles/enganche';
import { cadenaEnganchada } from '../rieles/convoy';
import { condicionesEn } from '../mundo/escenarios';
import type { ConvexosDePieza } from '../vehiculo/colliders-esculpidos';
import { convexosDePieza } from '../vehiculo/colliders-esculpidos';
import { convexosDeMalla } from '../vehiculo/colliders-malla';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, centroEnvolventeLocal, colliderEscalado, cuaternionDe, puntosEnVehiculo, GRAVEDAD_REF } from '../vehiculo/geometria';
import {
  ALTURA_FUERZA_LATERAL,
  ALTURA_FUERZA_LONGITUDINAL,
  AMORTIGUAMIENTO_RELATIVO,
  cdACuerpoVehiculoM2,
  COEF_RODADURA,
  FACTOR_AGARRE_LATERAL_TRASERO,
  PAR_FRENO_NM,
  CN_CUERPO,
  PASO_FISICA_S,
  RESPUESTA_CONTROL_S,
  VELOCIDAD_EXPLOSION_COHETE_MS,
  VELOCIDAD_GIRO_CONTROL_RAD_S,
  VELOCIDAD_VOLANTE_GRADOS_S,
} from './constantes';
import type { AletaDatos, DatosCohete } from './cohete';
import { cdACuerpoM2, cdAAletaM2, cdAConoM2, datosCohete, direccionEmpuje } from './cohete';
import {
  amortiguamientoNsm,
  anguloGiroEfectivoGrados,
  centroDeMasa,
  centroDePieza,
  distanciaEntreEjesM,
  esBisagraDeRueda,
  agarreConClima,
  esCategoriaRueda,
  fuerzasNeumatico,
  fuerzaSuspensionN,
  masaPiezaKg,
  parametrosDeRueda,
  parametrosDeRuedaTren,
  agarreDeLado,
  ruedasDelanteras,
} from './ruedas';
import { Actuadores } from './actuadores';
import { Acoples, entradasEscape, type EjeAcople, type EntradaAcople } from './acoples';
import { relacionAcople } from '../vehiculo/acoples';
import { partesUnidas, vehiculoUnido } from '../vehiculo/unido';
import type { AvisoActuador, EntradaActuador, EstadoActuadorFisica, FuerzaAplicada } from './actuadores';
import { datosAletas } from './aletas';
import type { PlanTren, SalidaTren } from './tren-motriz';
import { calcularTren, esMotorDeCilindros, planTren } from './tren-motriz';
import type { MarchaPedida } from '../contratos/transmision';
import { arbolesDeGiro, conMasaDeTransmision, grafoSinBridas, TransmisionesDePrueba, unionesDeCajas, type RuedaEnPrueba } from '../transmision';
import { Dinamometro, EjeMotorBanco } from './dinamometro';
import { CombustionArmada, RPM_TOPE_BANCO_ARMADO, type PoseCuerpo } from './combustion';
import { GiroMotoresArmados, unionesDelMotor, type EstadoMotorArmado } from '../manejo/motor-armado';
import { tanquesCableados } from '../catalogo/motor/armado';
import { aplicarContacto, contactoDeElemento, contactoDePieza } from './contacto';
import { CintasFisica, crearCintaDeElemento, SeguidorNoArrastra, velocidadDeCinta, type EventoCinta } from './cinta';
import { ObjetosMundo } from './objetos';
import { friccionLona } from '../catalogo/cinta';
// F13 (BL-T13-CIERRE-A): agua, clima y hélice en la física, solo con `opciones.f13`.
import type { HelicePieza } from '../contratos/catalogo';
import type { ElementoMundo } from '../contratos/mundo';
import { densidadFluido, dentroDeAguaXZ } from '../contratos/mundo';
import type { SesionClima } from '../contratos/clima';
import { SESION_CLIMA_INICIAL, superficieAgua, velocidadVerticalOla } from '../contratos/clima';
import { multiplicadoresClima } from '../clima/factores';
import { densidadMedioEn, fuerzasAgua, muestreoDePieza, type MundoAgua, type MuestreoPieza, type PiezaEnAgua } from './agua';
import { fuerzasHelice, type FluidoHelice, type FuerzasHelice } from './helice';
import { inerciaHeliceKgM2 } from '../catalogo/helice';
import { estimarFlotacion } from '../stats/flotacion';
// F13 (BL-T13-CIERRE-B, D-116): golpes, uniones que se cortan y lo que cuelga como cuerpo propio, solo con `opciones.f13`.
import { DanoEnPrueba, type ContactoPieza, type CorteUniones } from './dano';
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import { MotoresPropiosEnPrueba } from '../motor-propio/en-prueba';
import type { DanoDePrueba, EventoGolpe, ResumenDano } from '../contratos/dano';
import { unionesSinRomper } from '../contratos/vehiculo';
// D-125 (BL-T14-CARGA): lo puro vive en `puras.ts` (sin Rapier) para que el arranque no arrastre este módulo; se vuelve a exportar aquí.
import { esUnionDeMecanismo, gruposFijos, rotulasEntreRuedas } from './puras';
import { repartirVivas, vigilarVivas } from './vivos';
import type { ArticulacionRigida, VigiaVivas } from '../contratos/vivos';
export { esBisagraDeRueda, esPuntoMovil, esUnionDeMecanismo, rotulasEntreRuedas } from './puras';

let listo: Promise<void> | null = null;

/** Carga el WebAssembly de Rapier una sola vez. */
export function iniciarRapier(): Promise<void> {
  if (!listo) listo = RAPIER.init();
  return listo;
}

// Grupos de colisión: el vehículo choca con el mundo, no consigo mismo.
const GRUPO_MUNDO = (0x0001 << 16) | 0xffff;
const GRUPO_VEHICULO = (0x0002 << 16) | 0x0001;

const VELOCIDAD_EXPLOSION_MS = 150;
/** F19: con el freno puesto, una rueda motriz que va más despacio que esto se queda quieta, en m/s. */
const PARADO_CON_FRENO_MS = 0.5;
// Sin ruedas delanteras que giren, el carro gira como un tanque: par distinto a cada lado y una ayuda de guiñada.
const AYUDA_GIRO_NM_POR_KG = 2.2;
const DIFERENCIAL_GIRO = 0.6;

/**
 * F9 (BL-T9-VIA, D21): por cuánto multiplicar el mando de una rueda motriz para que su fuerza quede lineal con el acelerador. El par de los motores ya llega
 * escalado por lo que pidió el acelerador (`pideMotor`, fracción de su consumo); si además se acelera (`acelMotor` > 0), el mando de la rueda se divide por esa
 * fracción. Sin acelerador (girar como tanque en el sitio) queda 1, como antes. Con el acelerador a fondo `pideMotor` es 1 y tampoco cambia nada.
 */
export function compensacionAcelerador(pideMotor: number, acelMotor: number): number {
  return acelMotor > 0 && pideMotor > 1e-6 ? 1 / pideMotor : 1;
}
const AGARRE_LATERAL_SIN_DIRECCION = 0.35;
/** BL-T8-CIERRE: constante de tiempo, en s, del uso sostenido que se publica para una rueda de tren guiada (filtra el rebote de un paso en las uniones de tramos). */
export const TAU_USO_RIEL_S = 0.5;
const ARRIBA = new Vector3(0, 1, 0);
// Grupos de los rayos de las ruedas: ven solo el mundo, nunca al vehículo.
const GRUPO_RAYO = (0x0004 << 16) | 0x0001;

export interface Pose {
  posicion: Vector3;
  rotacion: Quaternion;
}

/** Fuerzas de una rueda en un paso, en N: lo que verifican las pruebas del contrato `fuerzas-de-piezas` (solo carro). */
export interface FuerzasRueda {
  pieza: Uid;
  /** true si el rayo de la rueda toca el suelo. */
  enSuelo: boolean;
  /** Carga que el resorte y el amortiguador ponen sobre el chasis, hacia arriba del vehículo. */
  suspensionN: number;
  /** Tracción a lo largo de la rueda (positiva = hacia adelante). */
  traccionN: number;
  /** Freno (opuesto a la velocidad). */
  frenoN: number;
  /** Agarre lateral del neumático (positiva = hacia la izquierda de la rueda). */
  lateralN: number;
  /** Resistencia a la rodadura (opuesta a la velocidad). No sale en `fuerzas` del estado: es de unos pocos N. */
  rodaduraN: number;
  /** Cuánto se comprime el resorte, en m (0 = extendido del todo). */
  compresionM: number;
  /** Ángulo de la rueda respecto del chasis, en grados (positivo = hacia la izquierda). */
  anguloGiroGrados: number;
  /** true si el neumático llegó a su tope de agarre. */
  derrapa: boolean;
}

/** Qué fuerza es cada entrada de `fuerzas` por rueda, en orden: suspensión, tracción, freno, lateral. */
export const ORDEN_FUERZAS_RUEDA = ['suspension', 'traccion', 'freno', 'lateral'] as const;

interface RuedaFisica {
  uid: Uid;
  /** Cuerpo de la rueda (cinemático: se coloca cada paso desde la suspensión y el giro). */
  cuerpo: number;
  /** Cuerpo al que se une la rueda y que recibe sus fuerzas. */
  chasis: number;
  /** Eje de giro en el marco del vehículo, con el sentido que empuja hacia +Z. */
  eje: Vector3;
  lado: number;
  radio: number;
  /** Centro de la rueda en el marco del vehículo (donde el taller la dibuja). */
  posLocal: Vector3;
  rigidez: number;
  recorrido: number;
  amort: number;
  mu: number;
  /** Parte de ese agarre que vale de lado (la goma deportiva agarra más solo a lo largo). */
  deLado: number;
  masaRuedaKg: number;
  /** Masa de la propia rueda (con su medida), en kg: su inercia al girar en el aire. */
  masaPropiaKg: number;
  /** Compresión del resorte con el carro quieto: la rueda está en `posLocal` cuando se comprime esto. */
  compresionReposo: number;
  delantera: boolean;
  // Estado entre pasos.
  compresion: number;
  contacto: boolean;
  volanteRad: number;
  giroRad: number;
  omega: number;
  /** Par que la rueda recibió en el último paso, en N·m (tracción por el radio en el suelo; el del motor en el aire). Lo lee el banco. */
  parNm: number;
  /** F8 (BL-T8-VIA): solo las ruedas de tren en una prueba con vía; dónde está sobre ella y si la guía. */
  tren?: GuiaTrenFisica;
}

/** El estado de la guía de una rueda de tren entre pasos (F8). `pos` null: no está sobre ninguna vía (`sin-via`). */
interface GuiaTrenFisica {
  pos: PosicionEnVia | null;
  /** De qué riel es: +1 el de la izquierda de su marcha, −1 el de la derecha. */
  lado: 1 | -1;
  alturaPestanaM: number;
  recorridoM: number;
  desvioLateralM: number;
  enVia: boolean;
  motivo?: MotivoSinGuia;
  /** Tangente de la vía bajo la rueda en el último paso, en el sentido de la marcha de su cuerpo (para la pendiente). */
  tangente: Vec3;
}

/** F8 (BL-T8-ENGANCHE): un extremo de una creación para el enganche: en qué cuerpo está, el punto y hacia dónde mira hacia afuera, en el marco del cuerpo (el del vehículo). */
interface ExtremoFisico {
  cuerpo: number;
  punto: Vector3;
  afuera: Vector3;
}

/** F13 (BL-T13-CIERRE-B): lo que se mide al partir un cuerpo: no debe haber saltos de energía ni de posición. */
export interface MedidaCorte {
  energiaAntesJ: number;
  energiaDespuesJ: number;
  /** El mayor corrimiento de una pieza que cuelga al partir, en m. */
  saltoPosicionM: number;
  /** El mayor cambio de velocidad de una pieza que cuelga al partir (en su centro), en m/s. */
  saltoVelocidadMs: number;
  /** La velocidad del centro de lo que cuelga antes y después, en m/s. */
  velocidadAntesMs: number;
  velocidadDespuesMs: number;
}

interface CuerpoArmado {
  id: number;
  cuerpo: RAPIER.RigidBody;
  piezas: Uid[];
  colliders: RAPIER.Collider[];
}

/**
 * F13 (BL-T13-CIERRE-A): una hélice en la física. Como una rueda de rayo, no es un cuerpo aparte: va en el cuerpo de lo que la sostiene y su giro (`omega`) lo
 * lleva este estado, con el par del motor (por cable o por el tren motriz) y la carga del agua (`parPedidoNm`).
 */
interface HeliceFisica {
  uid: Uid;
  cuerpo: number;
  /** El centro del disco y su eje (+Z local de la pieza), en el marco del vehículo. */
  centroLocal: Vector3;
  ejeLocal: Vector3;
  helice: HelicePieza;
  /** kg·m²: la de la hélice más la del eje del motor (`INERCIA_EJE_HELICE_KGM2`). */
  inercia: number;
  omega: number;
  /** Los motores eléctricos unidos a ella (le dan par con su orden de acelerar). */
  motores: Uid[];
  /** Lo último que dio `fuerzasHelice` (para la telemetría y las pruebas). */
  salida: FuerzasHelice | null;
  parMotorNm: number;
}

/**
 * F13: la inercia del eje y el rotor del motor que mueve una hélice, en kg·m² (estimada: un rotor de motor eléctrico chico). Sin ella la hélice sola (≈ 0,01 kg·m²)
 * saltaría de 0 a todo el giro en un paso de 1/60 s.
 */
export const INERCIA_EJE_HELICE_KGM2 = 0.02;

export interface ResultadoPaso {
  estado: EstadoFisico;
  telemetria: Telemetria;
  avisos: AvisoFisica[];
  /** Fuerzas de cada rueda de este paso (vacío si el carro no tiene ruedas con rayo). */
  ruedas: FuerzasRueda[];
  /** Los avisos de actuador de este paso con la pieza que los causó (los mismos de `avisos`, para escribir el texto con su nombre). */
  avisosActuador: AvisoActuador[];
}

function v(x: Vec3 | Vector3): RAPIER.Vector3 {
  return Array.isArray(x) ? new RAPIER.Vector3(x[0], x[1], x[2]) : new RAPIER.Vector3(x.x, x.y, x.z);
}

function aV3(r: { x: number; y: number; z: number }): Vec3 {
  return [r.x, r.y, r.z];
}

function aVec(r: { x: number; y: number; z: number }): Vector3 {
  return new Vector3(r.x, r.y, r.z);
}


/**
 * El collider de una pieza con forma de caja. Con ahusado es el casco convexo del tronco (`verticesTronco`), no el cubo que
 * lo envuelve: así una pieza apoyada sobre su punta cae y no queda flotando sobre un cubo invisible (D-25). La escala ya viene
 * en `medidas`. Si el casco no se puede armar, cae al cubo.
 */
function colliderDeCaja(d: DefinicionPieza, p: PiezaColocada, medidas: Vec3): RAPIER.ColliderDesc {
  const cubo = () => RAPIER.ColliderDesc.cuboid(medidas[0] / 2, medidas[1] / 2, medidas[2] / 2);
  if (!esParametrica(d)) return cubo();
  const par = parametrosEfectivos(d, p.parametros);
  if (par.ahusado <= 0) return cubo();
  const vertices = verticesTronco(medidasForma(d, par), par.ahusado);
  return RAPIER.ColliderDesc.convexHull(new Float32Array(vertices.flat())) ?? cubo();
}

/** Una junta que gira o desliza entre dos cuerpos (por índice), con su eje y ancla en el marco del vehículo (BL-MEC parte 2: para los acoples). */
interface JuntaAnotada {
  ca: number;
  cb: number;
  eje: Vector3;
  ancla: Vector3;
  desliza: boolean;
}

/**
 * F8: la pose de un cuerpo con ruedas de tren propias sobre la vía, desde `origen` (el centro de su creación sobre la vía): el centro de sus ruedas sobre la vía y
 * mirando por la cuerda entre sus ruedas de más atrás y de más adelante (así en una curva o en el quiebre de una cuesta todas tocan su riel), con la altura suavizada
 * en los quiebres, la misma que usa el contacto con el riel: así ninguna rueda empieza hundida en él.
 */
function poseEnVia(
  via: ViaPreparada,
  origen: PosicionEnVia,
  ruedas: { posLocal: Vector3; radio: number }[],
): { traslacion: Vector3; rotacion: Quaternion; pos: PosicionEnVia; centroZ: number } {
  const enVia = (z: number) => {
    const pos = avanzarEnVia(via, origen, z).posicion;
    const m = muestraSuavizada(via, pos, muestrearVia(via, pos)!);
    return { p: new Vector3(...m.posicion), m };
  };
  const c = ruedas.reduce((acc, r) => acc.add(r.posLocal), new Vector3()).divideScalar(ruedas.length);
  const radio = ruedas.reduce((acc, r) => acc + r.radio, 0) / ruedas.length;
  const zs = ruedas.map((r) => r.posLocal.z);
  const [zMin, zMax] = [Math.min(...zs), Math.max(...zs)];
  const pos = avanzarEnVia(via, origen, c.z).posicion;
  const m = enVia(c.z).m;
  const t = zMax - zMin > 0.1 ? enVia(zMax).p.sub(enVia(zMin).p).normalize() : new Vector3(...m.tangente);
  const izq = new Vector3(t.z, 0, -t.x).normalize();
  const n = new Vector3().crossVectors(t, izq).normalize();
  if (zMax - zMin > 0.1) m.posicion = enVia(zMax).p.add(enVia(zMin).p).multiplyScalar(0.5).toArray() as Vec3;
  const q = new Quaternion().setFromEuler(new Euler(-Math.asin(Math.max(-1, Math.min(1, t.y))), Math.atan2(t.x, t.z), 0, 'YXZ'));
  const destino = new Vector3(...m.posicion).addScaledVector(izq, c.x).addScaledVector(n, radio);
  return { traslacion: destino.sub(c.clone().applyQuaternion(q)), rotacion: q, pos, centroZ: c.z };
}

/**
 * Los convexos de choque de una pieza (F11, D-95, criterio 18): los de su malla si la tiene (`convexosDeMalla ?? convexosDePieza`), si no los de su forma
 * esculpida; null si choca con su collider de siempre. Si VHACD falla con una malla rara, cae a la esculpida o a la caja: la prueba no se rompe.
 */
export function convexosDeLaPieza(d: DefinicionPieza, p: PiezaColocada): ConvexosDePieza | null {
  let deMalla: ConvexosDePieza | null = null;
  try {
    deMalla = convexosDeMalla(p);
  } catch {
    deMalla = null;
  }
  return deMalla ?? (FISICA_USA_CONVEXOS_ESCULPIDOS ? convexosDePieza(d, p) : null);
}

/** F19: una articulación que se mueve al manejar, con su ancla en el marco del vehículo y, si es una corredera, su guía. */
interface ArticulacionViva {
  union: Uid;
  ancla: Vector3;
  guia?: { eje: Vector3; limites: readonly [number, number] };
}

/** Cuánto está abierta una articulación, en m: lo que se separó su ancla vista desde los dos cuerpos. En una corredera, lo que se salió de su guía o pasó de su recorrido. */
function aperturaM(viva: ArticulacionViva, a: Pose, b: Pose): number {
  const enMundo = (p: Pose) => viva.ancla.clone().applyQuaternion(p.rotacion).add(p.posicion);
  const d = enMundo(b).sub(enMundo(a));
  if (!viva.guia) return d.length();
  const eje = viva.guia.eje.clone().applyQuaternion(a.rotacion);
  const corre = d.dot(eje);
  const [min, max] = viva.guia.limites;
  return Math.hypot(d.addScaledVector(eje, -corre).length(), Math.max(min - corre, corre - max, 0));
}

export class SimulacionVehiculo {
  readonly mundo: RAPIER.World;
  private cuerpos: CuerpoArmado[] = [];
  private cuerpoDePieza = new Map<Uid, number>();
  private ruedas: RuedaFisica[] = [];
  private chasis = 0;
  private masaTotal = 0;
  private cdA = 0;
  private paso = 0;
  private velAnterior = new Vector3();
  private aceleracionG = 0;
  private origen = new Vector3();
  private rumbo = new Quaternion();
  private previas = new Map<number, Pose>();
  private actuales = new Map<number, Pose>();
  /** true si alguna rueda delantera tiene orden de girar: entonces se gira con la dirección y no como tanque. */
  private conDireccion = false;
  /** Distancia entre ejes y agarre más bajo de las ruedas: topan el ángulo del volante a velocidad. */
  private distanciaEjesM: number | null = null;
  private agarreMinimo = 1;
  /** Los propulsores, aletas y conos del vehículo, o null si no hay propulsor (un carro, por ejemplo). */
  private cohete: DatosCohete | null = null;
  /** Inercia del vehículo al girar sobre su eje de cabeceo (X) y de guiñada, en kg·m² (masas puntuales alrededor del centro de masa). */
  private inerciaCabeceo = 1;
  private inerciaGuinada = 1;
  /** Los caminos de fuerza de los motores de cilindros (D-30), o null si el vehículo no tiene ninguno. */
  private plan: PlanTren | null = null;
  /** Lo que limitó al tren en el último paso y lo que ya se avisó (un aviso sale cuando el límite empieza, no en cada paso). */
  private limitesPaso: LimiteFisica[] = [];
  /** Uso de capacidad de cada pieza del camino de fuerza en el último paso (el mayor de lo que dan el tren y el agarre de la rueda). */
  private usoPaso = new Map<Uid, number>();
  /** BL-T8-CIERRE: el uso sostenido de cada rueda de tren guiada (ver `TAU_USO_RIEL_S`). */
  private usoRiel = new Map<Uid, number>();
  private limitesAvisados = new Set<string>();
  private sinCombustiblePaso: Uid[] = [];
  private sinCaminoPaso: Uid[] = [];
  /** Los actuadores del vehículo (bisagras con motor y pistones, D-39), o null si no hay ninguno. */
  private actuadores: Actuadores | null = null;
  /** BL-MEC parte 2: engranajes, correas y cremalleras acoplados (null si no hay o si los mecanismos van rígidos). */
  private acoples: Acoples | null = null;
  /** Las aletas de un vehículo de tierra (en un cohete las lleva `cohete`): el aire las empuja según la orientación real de su cuerpo. */
  private aletasTierra: AletaDatos[] = [];
  /** Fuerzas del aire de este paso sobre cada cuerpo: el servo de un actuador las cuenta como carga de lo que mueve. */
  private aire: FuerzaAplicada[] = [];
  /** true si el vehículo está anclado a la mesa del banco (D-44): su cuerpo no se mueve y las ruedas giran en el aire. */
  private anclado = false;
  /** F6 tanda 3 (D-63): la combustión de los motores armados a mano. Solo empuja donde el mecanismo se mueve (banco o «Mecanismos en vivo», D-47). */
  private combustion: CombustionArmada | null = null;
  /**
   * F17 (D-150): el giro de los motores armados a mano. Uno que con su cigüeñal no mueve nada más va por fórmula, también en el banco: sus piezas quedan en el cuerpo
   * de la bancada, sin uniones que simular, y el ángulo sale de sumar sus rpm. Lo lee el dibujo.
   */
  private readonly giroArmados: GiroMotoresArmados;
  /** true donde los mecanismos armados se mueven (el banco o «Mecanismos en vivo»): ahí, un motor armado que mueve algo más lo lleva la física. */
  private readonly mecanismosVivos: boolean;
  /** Los motores armados con un tanque cableado: sin reparto de combustible (la física sola, en pruebas), estos tienen y los demás no. */
  private readonly armadosConTanque: ReadonlySet<Uid>;
  /** true si el vehículo tiene otro motor que mueva ruedas o hélices además de los armados. */
  private readonly otrosMotores: boolean;
  /** F19: true si todos sus motores mueven las ruedas por una transmisión armada. */
  /** F24: el freno que pidió la marcha en el paso anterior (atrás en una hacia adelante), de 0 a 1. */
  private frenoDeMarcha = 0;
  private readonly todoPorTransmision: boolean;
  /** Ruedas que recibieron orden de acelerar en el último paso (las motrices del banco). */
  private motrizPaso = new Set<Uid>();
  /** true si el vehículo tiene algún motor (eléctrico o de cilindros): sin él, el sensor `rpm` de la lógica no tiene dato. Se calcula una vez. */
  private readonly conMotor: boolean;
  /**
   * F6 (BL-T6-BANCO): en el banco, el cigüeñal de cada motor de cilindros sin camino a las ruedas (anclado solo) gira con su propia inercia (`EjeMotorBanco`);
   * el primero lleva el dinamómetro. Vacío fuera del banco: fuera de él el motor por dentro no se simula (criterio 6).
   */
  private ejesMotor: EjeMotorBanco[] = [];
  private dino: Dinamometro | null = null;
  /** true desde que llegó una orden con `cargaNm` (el jugador abrió el dinamómetro), o si el escenario lo trae encendido. */
  private dinoActivo = false;
  /** Ángulo del cigüeñal (0 a 720°) de los motores del banco con camino a las ruedas: sale del giro de sus ruedas. */
  private angulosMotor = new Map<Uid, number>();
  /** F8 (BL-T8-VIA): la vía de la prueba, preparada una vez (null sin vía), y los extremos que dan a un tramo con fallo. */
  private readonly via: ViaPreparada | null;
  private readonly haciaSinGuia: Set<string>;
  /** F8: el aviso de final de vía y el de salida de la vía ya salieron (se repiten solo después de alejarse del final o de volver todas a la vía). */
  private finAvisado = false;
  private fueraAvisado = false;
  /** F8: el estado del tren en el último paso (null sin vía o sin ruedas de tren). */
  private estadoTren: EstadoTren | null = null;
  /** F8: por qué paró el tren la última vez que llegó a un final: `fin-de-via` o `tramo-sin-guia` (el tramo siguiente tiene un fallo). Lo lee el texto del aviso. */
  motivoFin: 'fin-de-via' | 'tramo-sin-guia' = 'fin-de-via';
  /** F8 (D-78): true si al armar quedó rígido algún mecanismo armado a mano (fuera del banco y sin «Mecanismos en vivo»). */
  private rigidosQuedan = false;
  /** F19 (D-178): las articulaciones que se mueven fuera del banco, con lo que hace falta para medir cuánto se abren, y quien las vigila (null si no hay ninguna). */
  private vivas: ArticulacionViva[] = [];
  private vigia: VigiaVivas | null = null;
  private readonly aperturasMm = new Map<Uid, number>();
  /** F19: las que van rígidas en esta prueba, con su razón. La lista se cambia por otra al sumar una: quien guardó la de antes no la ve cambiar. */
  private rigidasF19: readonly ArticulacionRigida[] = [];
  /**
   * F8 (BL-T8-ENGANCHE, PA-18): con un convoy en el escenario, el grafo trae varias creaciones; `creacionDe` dice de cuál es cada pieza (lo arma `armarGrafoConvoy`).
   * Vacío sin convoy: todo es una sola creación, como siempre.
   */
  private readonly creacionDe: ReadonlyMap<Uid, string>;
  /** F8: la masa de cada creación del convoy, en kg (para `masaTotalKg` de la cadena enganchada). */
  private masaCreacion = new Map<string, number>();
  /** F8: los enganches entre creaciones, uniones propias de la prueba (no del grafo), con sus dos extremos. */
  private enganches: { e: EnganchePrueba; a: ExtremoFisico; b: ExtremoFisico }[] = [];
  private soltadosPaso: { id: string; fuerzaN: number; fuerzaMaxN: number }[] = [];
  /**
   * F12 (BL-T12-CIERRE, D-108): con `opciones.f12`, los objetos sueltos y cinemáticos del escenario (null sin la bandera), las cintas (elementos y piezas) y
   * el seguidor del aviso «la cinta no arrastra». Sin la bandera, todo como en F11: ni contacto por material, ni cintas, ni objetos.
   */
  readonly objetos: ObjetosMundo | null = null;
  readonly cintas: CintasFisica | null = null;
  private readonly noArrastra: SeguidorNoArrastra | null = null;
  /** Las cintas que son piezas del vehículo (se rearman al reaparecer). */
  private cintasPieza: string[] = [];
  // — F13 (BL-T13-CIERRE-A) —
  private readonly f13: boolean;
  private sesionClima: SesionClima = SESION_CLIMA_INICIAL;
  /** Los elementos `agua` del escenario: con `f13` no tienen collider (la física les aplica empuje y arrastre). */
  private aguas: ElementoMundo[] = [];
  private piezasAgua: { uid: Uid; muestreo: MuestreoPieza; cuerpo: number; pos: Vector3; rot: Quaternion }[] = [];
  private helices: HeliceFisica[] = [];
  /** La μ de cada collider sin el clima, por su handle: el clima la multiplica y el rayo de la rueda la lee sin él (el agarre ya lleva el suyo). */
  private friccionMundo = new Map<number, number>();
  private friccionVehiculo = new Map<number, number>();
  private faltaEmpujeKgEstimado: number | null = null;
  private seHundeAvisado = false;
  private heliceFueraAvisado = false;
  private potenciaMotorW = 0;
  /** De 0 a 1: la parte del volumen del vehículo bajo el agua en el último paso. */
  private fraccionSumergidaPaso = 0;
  // — F13 (BL-T13-CIERRE-B, D-116) —
  /** Los eventos de fuerza de contacto de Rapier (solo con `f13`). */
  private readonly eventos: RAPIER.EventQueue | null;
  /** El daño de esta prueba (null sin `f13`): se crea al armar el vehículo (al empezar y al reaparecer). */
  private dano: DanoEnPrueba | null = null;
  /** De qué pieza es cada collider (por su handle) y los colliders de cada pieza: para leer los golpes y para pasar una pieza a otro cuerpo. */
  private piezaDeCollider = new Map<number, Uid>();
  private collidersDePieza = new Map<Uid, RAPIER.Collider[]>();
  /** La junta de Rapier de cada unión móvil entre cuerpos, con cómo rehacerla si una de sus piezas pasa a otro cuerpo. */
  private juntaDeUnion = new Map<Uid, { junta: RAPIER.ImpulseJoint; a: Uid; b: Uid; datos: () => RAPIER.JointData; limites?: [number, number] }>();
  /** La bola de masa de cada rueda de rayo (va en el cuerpo de su apoyo) y la pieza donde se apoya. */
  private bolaDeRueda = new Map<Uid, RAPIER.Collider>();
  private apoyoDeRueda = new Map<Uid, Uid>();
  /** Los cortes de este paso y los golpes de este paso (para el aviso «Se soltó» y la abolladura dibujada). */
  private cortesPaso: CorteUniones[] = [];
  private golpesPaso: EventoGolpe[] = [];
  /** Todo lo que se soltó en esta prueba, en orden (el diagnóstico lo marca con su cifra). */
  private cortesPrueba: CorteUniones[] = [];
  /** La medida del último corte: energía cinética de todo el vehículo y posición de lo que cuelga, justo antes y justo después de partir (criterio 12). */
  ultimoCorte: MedidaCorte | null = null;

  /** F18 (D-165): el vehículo sin lo suelto (el mismo grafo si todo está unido). De aquí salen la masa, el aire, el centro de masa y el reparto; lo suelto es su propio cuerpo. */
  private readonly unido: GrafoVehiculo;
  private readonly delVehiculo: ReadonlySet<Uid>;
  /** F19 (D-172): las transmisiones armadas del vehículo; null sin ninguna, y entonces todo va por el tren motriz de siempre (D-175). */
  private readonly transmision: TransmisionesDePrueba | null;
  /** F24 (D-204): los motores del taller de motores, vivos. Vacío sin ninguno. */
  private readonly propios: MotoresPropiosEnPrueba;
  /** F24: ¿está apretado el óxido nitroso? Lo pone quien maneja, antes de `avanzar`. */
  nitroso = false;
  /** Las ruedas que frenan cuando la marcha pide frenar: las que tienen freno y las motrices. */
  private readonly frenanConMarcha: ReadonlySet<Uid>;
  /** La copia del grafo que arma la física: sin las uniones `rota` (F13, D-121: una unión rota no une; lo que colgaba de ella va suelto desde el inicio). */
  private readonly grafo: GrafoVehiculo;

  private readonly def: BuscarDef;

  constructor(
    completo: GrafoVehiculo,
    deCatalogo: BuscarDef,
    private readonly escenario: EscenarioMundo,
    /**
     * BL-MEC (enmienda a D-47): `mecanismosEnVivo` simula los mecanismos armados a mano también fuera del banco (ajuste de rendimiento para computadoras potentes,
     * `src/rendimiento/ajustes.ts`). Sin él, fuera del banco quedan rígidos.
     */
    private readonly opciones: { mecanismosEnVivo?: boolean; creacionDe?: ReadonlyMap<Uid, string>; f12?: boolean; f13?: boolean; clima?: SesionClima } = {},
  ) {
    // F19: las piezas de una transmisión pesan lo de su medida, que sigue al motor. Sin transmisión, el mismo grafo y el mismo catálogo.
    const { grafo: grafoEntrada, def } = conMasaDeTransmision(completo, deCatalogo);
    this.def = def;
    // Los árboles salen del grafo entero: una unión rota corta el camino, y hay que decirlo.
    const arboles = arbolesDeGiro(grafoEntrada, def);
    // F13 (D-121): las uniones `rota` no unen. Sin ninguna rota, el mismo grafo (como antes de F13).
    this.grafo = grafoEntrada.uniones.some((u) => u.rota === true) ? { ...grafoEntrada, uniones: unionesSinRomper(grafoEntrada.uniones) } : grafoEntrada;
    const grafo = this.grafo;
    this.f13 = !!opciones.f13;
    this.eventos = this.f13 ? new RAPIER.EventQueue(true) : null;
    if (opciones.clima) this.sesionClima = opciones.clima;
    this.creacionDe = escenario.convoy && escenario.via ? (opciones.creacionDe ?? new Map()) : new Map();
    // En el banco no se separa nada: lo que se mide está puesto en la mesa, y un tanque solo cableado también lo alimenta.
    this.unido = escenario.banco ? grafo : vehiculoUnido(grafo, def, this.creacionDe);
    this.delVehiculo = new Set(this.unido.piezas.map((p) => p.uid));
    const g0 = escenario.franjasAltitud[0]?.gravedadMs2 ?? GRAVEDAD_REF;
    this.mundo = new RAPIER.World(new RAPIER.Vector3(0, -g0, 0));
    this.mundo.timestep = PASO_FISICA_S;
    this.propios = new MotoresPropiosEnPrueba(grafo, def, new Set(arboles.map((a) => a.motor)));
    this.transmision = arboles.length > 0 ? new TransmisionesDePrueba(arboles, grafo, def, (uid) => this.propios.motor(uid)) : null;
    this.frenanConMarcha = new Set([...(this.transmision?.ruedas ?? []), ...(this.transmision ? grafo.controles.filter((c) => c.accion === 'frenar').map((c) => c.pieza) : [])]);
    const plan = planTren(grafo, def);
    // Un motor con transmisión armada no entra al reparto de siempre: su fuerza pasa solo por ella.
    if (this.transmision) plan.motores = plan.motores.filter((m) => !this.transmision!.motores.has(m.uid));
    this.plan = plan.motores.length > 0 ? plan : null;
    this.mecanismosVivos = !!escenario.banco || !!opciones.mecanismosEnVivo;
    this.giroArmados = new GiroMotoresArmados(grafoSinBridas(grafo), def, (uid) => !!this.plan?.motores.some((m) => m.uid === uid && m.ramas.length > 0));
    const esTanque = (tipo: string) => (def(tipo)?.combustible?.capacidadL ?? 0) > 0;
    this.armadosConTanque = new Set(
      this.giroArmados.motores.filter((m) => m.motor.cilindros.some((c) => tanquesCableados(grafo, esTanque, c.cilindro).length > 0)).map((m) => m.cinematica.uid),
    );
    this.todoPorTransmision = (!!this.transmision || this.propios.hay) && !this.plan && grafo.piezas.every((p) => def(p.tipo)?.categoria !== 'motor' || !!this.transmision?.motores.has(p.uid));
    this.otrosMotores = grafo.piezas.some((p) => ['motor', 'motor-cilindros', 'motor-propio'].includes(def(p.tipo)?.categoria ?? ''));
    if (escenario.banco && this.plan) {
      // Un motor armado que no mueve nada más es, en el banco, un eje como el de un motor de cilindros: sin tope y con dinamómetro (D-150).
      const conEje = (m: PlanTren['motores'][number]) => !m.armado || this.giroArmados.de(m.uid)?.mueve === null;
      this.ejesMotor = this.plan.motores.filter((m) => conEje(m) && m.ramas.length === 0 && m.resultado.cilindros.length > 0).map((m) => new EjeMotorBanco(m.uid, m.resultado));
      this.dino = this.ejesMotor[0] ? new Dinamometro(this.ejesMotor[0]) : null;
      this.dinoActivo = !!escenario.banco.dinamometro;
    }
    this.via = escenario.via ? prepararVia(escenario.via) : null;
    this.haciaSinGuia = this.via ? extremosHaciaSinGuia(this.via) : new Set();
    this.conMotor = grafo.piezas.some((p) => {
      const c = def(p.tipo)?.categoria;
      return c === 'motor' || c === 'motor-cilindros' || c === 'motor-propio' || c === 'cilindro';
    });
    const f12 = !!opciones.f12;
    if (f12) {
      this.cintas = new CintasFisica(this.mundo);
      this.noArrastra = new SeguidorNoArrastra();
    }
    for (const e of escenario.geometria) {
      // F12 (BL-T12-CIERRE): los sueltos y cinemáticos los crea `ObjetosMundo` (aquí serían cajas fijas encima de cada uno); la cinta, su cuerpo con la lona.
      if (e.tipo === 'suelto' || e.tipo === 'cinematico') continue;
      // F13 (pedido de BL-T13-CONTRATOS y AGUA): con `f13` el agua no choca; la empuja `aplicarAgua`. Sin la bandera sigue siendo una caja (como antes).
      if (e.tipo === 'agua' && this.f13) {
        this.aguas.push(e);
        continue;
      }
      if (e.tipo === 'cinta' && this.cintas) {
        crearCintaDeElemento(this.mundo, this.cintas, e, GRUPO_MUNDO);
        continue;
      }
      const q = cuaternionDe(e.rotacion);
      const desc = RAPIER.ColliderDesc.cuboid(e.medidas[0] / 2, e.medidas[1] / 2, e.medidas[2] / 2)
        .setTranslation(...e.posicion)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(e.friccion)
        .setCollisionGroups(GRUPO_MUNDO);
      // F12 (D-107): fricción y rebote del elemento con las reglas del contrato (promedio y mayor).
      if (f12) aplicarContacto(desc, contactoDeElemento(e));
      const col = this.mundo.createCollider(desc);
      if (this.f13) this.friccionMundo.set(col.handle, col.friction());
    }
    this.armarVehiculo();
    this.revisarTransmision();
    // F12: los objetos después del suelo y del vehículo (buscan solapes con lo ya creado para subir lo que aparece dentro, BL-T12-OBJETOS).
    if (f12) this.objetos = new ObjetosMundo(this.mundo, escenario.geometria, { limites: escenario.limites, grupoColision: GRUPO_MUNDO });
    const simulados = this.giroArmados.motores.filter((m) => this.mecanismosVivos && m.mueve !== null);
    if (simulados.length > 0) this.combustion = new CombustionArmada(grafo, def, simulados.map((m) => m.motor));
  }

  private armarVehiculo(): void {
    const ap = this.escenario.apariciones[0] ?? { posicion: [0, 0, 0] as Vec3, rumboGrados: 0 };
    const caja = cajaVehiculo(this.grafo, this.def);
    // En el banco (D-44) la pieza ancla queda fija a la mesa: el vehículo se apoya en ella sin holgura.
    const ancla = this.escenario.banco ? this.grafo.anclaBanco : undefined;
    this.anclado = ancla !== undefined && this.grafo.piezas.some((p) => p.uid === ancla);
    const elevar = caja.isEmpty() ? 0.5 : -caja.min.y + (this.anclado ? 0 : 0.05);
    this.origen.set(ap.posicion[0], ap.posicion[1] + elevar, ap.posicion[2]);
    this.rumbo = cuaternionDe([0, ap.rumboGrados, 0]);
    // Arrastre del cuerpo (BL-T8-AIRE): sin las aletas ni las alas, que llevan el suyo (`aplicarAletasTierra`).
    this.cdA = cdACuerpoVehiculoM2(this.unido, this.def);
    this.cohete = datosCohete(this.unido, this.def);
    if (this.cohete) this.calcularInerciaDeControl(this.cohete);
    this.aletasTierra = this.cohete ? [] : datosAletas(this.grafo, this.def);
    this.actuadores = null;
    this.piezaDeCollider = new Map();
    this.collidersDePieza = new Map();
    this.juntaDeUnion = new Map();
    this.bolaDeRueda = new Map();
    this.apoyoDeRueda = new Map();

    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    // BL-MEC: los mecanismos armados a mano se mueven en el banco; fuera de él sus uniones son rígidas, salvo con el ajuste «Mecanismos en vivo».
    const mecanismosRigidos = !this.mecanismosVivos;
    // D-78: la rótula entre dos partes con ruedas propias se simula siempre; las demás uniones de mecanismo siguen rígidas.
    const vivas = mecanismosRigidos ? rotulasEntreRuedas(this.grafo, this.def) : new Set<Uid>();
    // F19 (D-178): y las que llevan `viva`, menos las que no aguantarían. Un motor armado va siempre por fórmula fuera del banco (D-150).
    // Una caja armada también (D-177): su fuerza la calcula la transmisión, y no suma cuerpos.
    const deCajas = this.escenario.banco ? [] : unionesDeCajas(this.grafo, this.def);
    const reparto = mecanismosRigidos ? repartirVivas(this.grafo, this.def, new Set([...this.giroArmados.motores.flatMap((m) => unionesDelMotor(this.grafo, m.motor)), ...deCajas])) : null;
    for (const uid of reparto?.vivas ?? []) vivas.add(uid);
    this.rigidasF19 = reparto?.rigidas ?? [];
    this.vivas = [];
    // F13: las bisagras de las hélices quedan rígidas en el cuerpo de lo que las sostiene (el giro lo lleva `HeliceFisica`).
    const conHelice = this.f13 ? new Set(this.grafo.piezas.filter((p) => !!this.def(p.tipo)?.helice).map((p) => p.uid)) : new Set<Uid>();
    const unionesHelice = new Set(this.grafo.uniones.filter((u) => u.tipo === 'bisagra' && (conHelice.has(u.a.pieza) || conHelice.has(u.b.pieza))).map((u) => u.uid));
    this.rigidosQuedan = mecanismosRigidos && this.grafo.uniones.some((u) => esUnionDeMecanismo(u, this.grafo, this.def) && !vivas.has(u.uid) && !unionesHelice.has(u.uid));
    const rigidaDeMecanismo = (u: Union) => mecanismosRigidos && esUnionDeMecanismo(u, this.grafo, this.def) && !vivas.has(u.uid);
    // F17 (D-150): las uniones de un motor armado que va por fórmula tampoco se simulan, ni en el banco: sus piezas son un cuerpo con la bancada.
    this.giroArmados.reiniciar();
    const rigidas = new Set([...unionesHelice, ...deCajas]);
    for (const m of this.giroArmados.motores) if (m.mueve === null) for (const u of unionesDelMotor(this.grafo, m.motor)) rigidas.add(u);
    const grupos = gruposFijos(this.grafo, this.def, mecanismosRigidos, vivas, rigidas);
    const grupoDe = new Map<Uid, number>();
    grupos.forEach((g, i) => g.forEach((uid) => grupoDe.set(uid, i)));

    // Una rueda sola, unida con bisagra a otro cuerpo, no es un cuerpo con collider: es una rueda de rayo (suspensión y agarre).
    // Una rueda suelta, sin unión, queda como cualquier otra pieza.
    const ruedaDeRayo = new Set<Uid>();
    for (const g of grupos) {
      const uid = g[0]!;
      if (g.length !== 1 || !esCategoriaRueda(this.def(porUid.get(uid)!.tipo)?.categoria)) continue;
      const u = this.grafo.uniones.find((x) => x.tipo === 'bisagra' && (x.a.pieza === uid || x.b.pieza === uid));
      const otro = u && (u.a.pieza === uid ? u.b.pieza : u.a.pieza);
      if (otro !== undefined && grupoDe.has(otro) && grupoDe.get(otro) !== grupoDe.get(uid)) ruedaDeRayo.add(uid);
    }

    let id = 0;
    let masaMayor = -1;
    this.masaTotal = 0;
    this.masaCreacion = new Map();
    // F8: en un convoy, el chasis (lo que sigue la cámara y mide la telemetría) es el cuerpo más pesado de la primera creación, la que se maneja.
    const primera = this.escenario.convoy?.creaciones[0]?.id;
    const creacion = (uid: Uid) => this.creacionDe.get(uid) ?? primera ?? '';
    for (const grupo of grupos) {
      const esRayo = grupo.length === 1 && ruedaDeRayo.has(grupo[0]!);
      const anclaAqui = this.anclado && grupo.includes(this.grafo.anclaBanco!);
      const desc = (esRayo ? RAPIER.RigidBodyDesc.kinematicPositionBased() : anclaAqui ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
        .setTranslation(this.origen.x, this.origen.y, this.origen.z)
        .setRotation({ x: this.rumbo.x, y: this.rumbo.y, z: this.rumbo.z, w: this.rumbo.w })
        .setAngularDamping(0.05)
        .setLinearDamping(0)
        .setCcdEnabled(!esRayo)
        // F13 (BL-T13-DANO): un cuerpo dormido no da eventos de contacto; al despertar, el peso apoyado contaría como golpe. Con `f13` no duerme.
        .setCanSleep(!this.f13);
      const cuerpo = this.mundo.createRigidBody(desc);
      const colliders: RAPIER.Collider[] = [];
      let masaGrupo = 0;
      for (const uid of grupo) {
        const p = porUid.get(uid)!;
        const d = this.def(p.tipo);
        if (!d) continue;
        this.cuerpoDePieza.set(uid, id);
        if (esRayo) continue;
        const c = colliderEscalado(d, p);
        const qp = cuaternionDe(p.rotacion);
        const m = masaPiezaKg(d, p);
        const agarre = d.stats.find((s) => s.clave === 'agarre')?.valor ?? 0.6;
        // Pieza con malla (F11, D-95, criterio 18) o esculpida (BL-T3-FORMA): los colliders salen de sus convexos (`convexosDeMalla`, `convexosDePieza`), no
        // de la caja que la envuelve. La masa de la pieza (la de su malla, `masaKg`) se reparte entre ellos según su volumen (Rapier lo calcula con densidad 1).
        const convexos = convexosDeLaPieza(d, p);
        // F10 (D-92): una pieza `espejada` se dibuja reflejada en su X local: sus convexos también.
        const sx = p.espejada ? -1 : 1;
        const descConvexos = (convexos?.convexos ?? [])
          .map((vs) => RAPIER.ColliderDesc.convexHull(new Float32Array(vs.flatMap((v) => [sx * v[0], v[1], v[2]]))))
          .filter((x): x is RAPIER.ColliderDesc => x !== null);
        if (convexos && descConvexos.length > 0) {
          masaGrupo += m;
          const creados = descConvexos.map((cd2) =>
            this.mundo.createCollider(
              this.contactoPieza(
                cd2.setDensity(1).setTranslation(...p.posicion).setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w }).setFriction(agarre).setRestitution(0).setCollisionGroups(GRUPO_VEHICULO),
                d,
                p,
              ),
              cuerpo,
            ),
          );
          for (const col of creados) this.registrarCollider(uid, col);
          const total = creados.reduce((sum, col) => sum + col.mass(), 0);
          for (const col of creados) col.setMass(total > 0 ? (m * col.mass()) / total : m / creados.length);
          colliders.push(...creados);
          continue;
        }
        let cd: RAPIER.ColliderDesc;
        if (c.tipo === 'caja') cd = colliderDeCaja(d, p, c.medidas);
        else if (c.tipo === 'esfera') cd = RAPIER.ColliderDesc.ball(c.radio);
        else {
          // F17: a un eje de 20 mm no le caben 30 mm de canto redondeado (daría medidas negativas): en una pieza así de chica el canto es una parte de su lado corto.
          const corto = Math.min(c.alto / 2, c.radio);
          const canto = corto > 0.03 ? 0.03 : corto * 0.3;
          cd = RAPIER.ColliderDesc.roundCylinder(c.alto / 2 - canto, c.radio - canto, canto);
          // El cilindro de Rapier va a lo largo de Y; se gira al eje declarado.
          const ajuste = new Quaternion();
          if (c.eje === 'x') ajuste.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
          if (c.eje === 'z') ajuste.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
          qp.multiply(ajuste);
        }
        masaGrupo += m;
        // Una malla sin convexos (no debería pasar: `convexosDeMalla` da al menos su casco) cae a su caja, con el centro de la malla.
        const centro = new Vector3(...centroEnvolventeLocal(p)).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
        cd.setTranslation(centro.x, centro.y, centro.z)
          .setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w })
          .setMass(m)
          .setFriction(agarre)
          .setRestitution(0)
          .setCollisionGroups(GRUPO_VEHICULO);
        const col = this.mundo.createCollider(this.contactoPieza(cd, d, p), cuerpo);
        this.registrarCollider(uid, col);
        colliders.push(col);
        // F12 (BL-T12-CINTA): una pieza cinta suma su lona después del contacto (deja su fricción en 0 con la regla Min).
        if (this.cintas && d.cinta) {
          const vel = velocidadDeCinta(p, d);
          this.cintas.agregar(uid, col, vel.ok ? vel.velocidadMs : 0, friccionLona(d));
          this.cintasPieza.push(uid);
        }
      }
      // F18 (D-165): un cuerpo suelto no suma a la masa del vehículo ni puede ser el chasis.
      const cuenta = this.delVehiculo.has(grupo[0]!);
      if (cuenta) {
        this.masaTotal += masaGrupo;
        this.masaCreacion.set(creacion(grupo[0]!), (this.masaCreacion.get(creacion(grupo[0]!)) ?? 0) + masaGrupo);
      }
      if (cuenta && masaGrupo > masaMayor && (this.creacionDe.size === 0 || creacion(grupo[0]!) === primera)) {
        masaMayor = masaGrupo;
        this.chasis = id;
      }
      this.cuerpos.push({ id, cuerpo, piezas: grupo, colliders });
      id++;
    }

    // Uniones móviles entre cuerpos distintos (las ruedas de rayo no llevan: su giro lo da el modelo de rueda). Bisagra → revoluta; BL-MEC: corredera →
    // prismática con su recorrido como topes; rótula → esférica. El ancla y el eje salen de la unión (herramienta «Unir») o, si no los trae, del punto `a`.
    // Un lazo cerrado (biela → pistón → guía) es solo una unión más entre cuerpos que ya estaban unidos por otro camino: Rapier lo resuelve igual.
    // BL-MEC parte 2: cada junta que gira o desliza queda anotada, para que un acople (engranaje, correa, cremallera) encuentre el eje de sus piezas.
    const juntas: JuntaAnotada[] = [];
    for (const u of this.grafo.uniones) {
      if (u.tipo === 'fija' || esUnionAcople(u.tipo) || rigidaDeMecanismo(u) || ruedaDeRayo.has(u.a.pieza) || ruedaDeRayo.has(u.b.pieza)) continue;
      const ca = this.cuerpoDePieza.get(u.a.pieza);
      const cb = this.cuerpoDePieza.get(u.b.pieza);
      if (ca === undefined || cb === undefined || ca === cb) continue;
      const pa = porUid.get(u.a.pieza)!;
      const da = this.def(pa.tipo);
      const punto = da && puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto);
      if (!punto && (!u.ancla || (!u.eje && u.tipo !== 'rotula'))) continue;
      // Todos los cuerpos nacen con el mismo origen y giro, así que el ancla local es la misma en los dos.
      const ancla = u.ancla ? new Vector3(...u.ancla) : punto!.posicion;
      const eje = u.eje ? new Vector3(...u.eje).normalize() : punto!.normal.clone();
      // F10 (D-92): el eje de giro de una pieza `espejada` sale de su punto reflejado (un vector); un giro reflejado va al revés sobre él, así que se invierte.
      // Una unión copiada con `eje` (espejo, Volteado) ya trae el eje de giro reflejado: no se invierte otra vez.
      if (!u.eje && pa.espejada && u.tipo !== 'corredera') eje.negate();
      const datos =
        u.tipo === 'rotula'
          ? RAPIER.JointData.spherical(v(ancla), v(ancla))
          : u.tipo === 'corredera'
            ? RAPIER.JointData.prismatic(v(ancla), v(ancla), v(eje))
            : RAPIER.JointData.revolute(v(ancla), v(ancla), v(eje));
      const junta = this.mundo.createImpulseJoint(datos, this.cuerpos[ca]!.cuerpo, this.cuerpos[cb]!.cuerpo, true);
      // F13: cómo rehacer la junta si una de sus piezas pasa a otro cuerpo al soltarse algo (todos los cuerpos nacen con el mismo marco: el ancla local no cambia).
      const tipo = u.tipo;
      const anclaJ = ancla.clone();
      const ejeJ = eje.clone();
      this.juntaDeUnion.set(u.uid, {
        junta,
        a: u.a.pieza,
        b: u.b.pieza,
        datos: () =>
          tipo === 'rotula' ? RAPIER.JointData.spherical(v(anclaJ), v(anclaJ)) : tipo === 'corredera' ? RAPIER.JointData.prismatic(v(anclaJ), v(anclaJ), v(ejeJ)) : RAPIER.JointData.revolute(v(anclaJ), v(anclaJ), v(ejeJ)),
        ...(u.tipo === 'corredera' ? { limites: [...(u.recorrido ?? [0, 0.5])] as [number, number] } : {}),
      });
      if (u.tipo !== 'rotula') juntas.push({ ca, cb, eje: eje.clone().normalize(), ancla: ancla.clone(), desliza: u.tipo === 'corredera' });
      if (u.tipo === 'corredera') {
        const [min, max] = u.recorrido ?? [0, 0.5];
        (junta as RAPIER.UnitImpulseJoint).setLimits(min, max);
      }
      if (reparto?.vivas.has(u.uid)) this.vivas.push({ union: u.uid, ancla: ancla.clone(), ...(u.tipo === 'corredera' ? { guia: { eje: eje.clone().normalize(), limites: u.recorrido ?? [0, 0.5] } } : {}) });
    }

    this.vigia = reparto && this.vivas.length > 0 ? vigilarVivas(reparto.vivas, reparto.cuelga) : null;

    // Actuadores (D-39): entre el cuerpo de la cara base y el de la cara móvil va una unión revoluta (bisagra con motor) o prismática (pistón).
    const entradas: EntradaActuador[] = [];
    for (const p of this.grafo.piezas) {
      const d = this.def(p.tipo);
      const a = d?.actuador;
      if (!d || !a) continue;
      const union = this.grafo.uniones.find((x) => x.tipo === 'fija' && ((x.a.pieza === p.uid && x.a.punto !== 'base') || (x.b.pieza === p.uid && x.b.punto !== 'base')));
      if (!union) continue;
      const [punto, colgada] = union.a.pieza === p.uid ? [union.a.punto, union.b.pieza] : [union.b.punto, union.a.pieza];
      const base = this.cuerpoDePieza.get(p.uid);
      const movil = this.cuerpoDePieza.get(colgada);
      const pu = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (base === undefined || movil === undefined || base === movil || !pu) continue;
      // F10 (D-92): una bisagra con motor `espejada` gira en espejo de su gemela con las mismas rpm: su eje de giro es el reflejo con el signo cambiado.
      if (p.espejada && a.tipo !== 'piston') pu.normal.negate();
      juntas.push({ ca: base, cb: movil, eje: pu.normal.clone().normalize(), ancla: new Vector3(...p.posicion), desliza: a.tipo === 'piston' });
      entradas.push({
        uid: p.uid,
        tipo: a.tipo,
        padre: this.cuerpos[base]!.cuerpo,
        hijo: this.cuerpos[movil]!.cuerpo,
        ancla: new Vector3(...p.posicion),
        eje: pu.normal.clone(),
        recorrido: [a.recorrido[0], a.recorrido[1]],
        esfuerzoMax: a.esfuerzoMax,
        velocidadMax: a.velocidadMax,
        // BL-MEC: la bisagra con motor en giro continuo (sin topes).
        ...(a.tipo === 'bisagra-motor' && p.actuador?.giro ? { giroRpm: p.actuador.giro.rpm } : {}),
      });
    }
    if (entradas.length > 0) this.actuadores = new Actuadores(this.mundo, entradas);
    this.acoples = mecanismosRigidos ? null : this.armarAcoples(juntas);

    // Ruedas de rayo: la masa de cada una se suma al cuerpo donde se apoya (su collider no choca con nada).
    const apoyoDe = (uid: Uid): { otro: Uid; punto: string } => {
      const u = this.grafo.uniones.find((x) => x.tipo === 'bisagra' && (x.a.pieza === uid || x.b.pieza === uid))!;
      return u.a.pieza === uid ? { otro: u.b.pieza, punto: u.a.punto } : { otro: u.a.pieza, punto: u.b.punto };
    };
    for (const p of this.grafo.piezas) {
      if (!ruedaDeRayo.has(p.uid)) continue;
      const mRueda = masaPiezaKg(this.def(p.tipo)!, p);
      const bola = this.mundo.createCollider(
        RAPIER.ColliderDesc.ball(0.01).setTranslation(...p.posicion).setMass(mRueda).setCollisionGroups(0),
        this.cuerpos[this.cuerpoDePieza.get(apoyoDe(p.uid).otro)!]!.cuerpo,
      );
      this.bolaDeRueda.set(p.uid, bola);
      this.apoyoDeRueda.set(p.uid, apoyoDe(p.uid).otro);
      if (!this.delVehiculo.has(p.uid)) continue;
      this.masaTotal += mRueda;
      this.masaCreacion.set(creacion(p.uid), (this.masaCreacion.get(creacion(p.uid)) ?? 0) + mRueda);
    }

    // Parámetros de cada rueda: eje, lado, suspensión y agarre.
    const centro = centroDeMasa(this.unido, this.def);
    const delanteras = new Set(ruedasDelanteras(this.unido, this.def));
    this.conDireccion = delanteras.size > 0;
    this.distanciaEjesM = distanciaEntreEjesM(this.unido, this.def);
    this.agarreMinimo = Math.min(1e9, ...[...ruedaDeRayo].filter((u) => this.delVehiculo.has(u)).map((u) => agarreDeLado(this.def, this.grafo, u)));
    const nRuedas = Math.max(1, [...ruedaDeRayo].filter((u) => this.delVehiculo.has(u)).length);
    // F8: en un convoy, cada rueda sostiene la masa de su creación (una locomotora pesada y un vagón liviano no se reparten el peso entre sí).
    const ruedasDe = new Map<string, number>();
    for (const uid of ruedaDeRayo) if (this.delVehiculo.has(uid)) ruedasDe.set(creacion(uid), (ruedasDe.get(creacion(uid)) ?? 0) + 1);
    // F18 (D-165): las ruedas de una parte suelta (un eje con sus ruedas al lado del carro) sostienen esa parte, no el vehículo.
    const partes = this.delVehiculo.size < this.grafo.piezas.length ? partesUnidas(this.grafo) : null;
    const masaPorRuedaSuelta = (uid: Uid) => {
      const suyas = this.grafo.piezas.filter((p) => partes!.get(p.uid) === partes!.get(uid));
      const masa = suyas.reduce((suma, p) => suma + (this.def(p.tipo) ? masaPiezaKg(this.def(p.tipo)!, p) : 0), 0);
      return masa / Math.max(1, suyas.filter((p) => ruedaDeRayo.has(p.uid)).length);
    };
    const masaPorRuedaDe = (uid: Uid) =>
      !this.delVehiculo.has(uid) ? masaPorRuedaSuelta(uid) :
      this.creacionDe.size === 0 ? this.masaTotal / nRuedas : (this.masaCreacion.get(creacion(uid)) ?? 0) / Math.max(1, ruedasDe.get(creacion(uid)) ?? 1);
    for (const p of this.grafo.piezas) {
      if (!ruedaDeRayo.has(p.uid)) continue;
      const masaPorRueda = masaPorRuedaDe(p.uid);
      const d = this.def(p.tipo)!;
      const par = parametrosDeRueda(this.def, this.grafo, p.uid)!;
      const { otro, punto } = apoyoDe(p.uid);
      const pr = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (!pr) continue;
      const eje = pr.normal.clone();
      // Adelante = eje × Y; si apunta hacia −Z, se invierte el eje.
      if (new Vector3().crossVectors(eje, ARRIBA).z < 0) eje.negate();
      const reposo = Math.min(Math.max((masaPorRueda * GRAVEDAD_REF) / par.rigidezNm, 0.1 * par.recorridoM), 0.85 * par.recorridoM);
      this.ruedas.push({
        uid: p.uid,
        cuerpo: this.cuerpoDePieza.get(p.uid)!,
        chasis: this.cuerpoDePieza.get(otro)!,
        eje,
        lado: Math.sign(p.posicion[0] - centro.x) || 0,
        radio: par.radioM,
        posLocal: new Vector3(...p.posicion),
        rigidez: par.rigidezNm,
        recorrido: par.recorridoM,
        amort: amortiguamientoNsm(par.rigidezNm, masaPorRueda, AMORTIGUAMIENTO_RELATIVO),
        mu: par.agarreMu,
        deLado: par.deLado,
        masaRuedaKg: masaPorRueda,
        masaPropiaKg: par.masaKg,
        compresionReposo: reposo,
        delantera: delanteras.has(p.uid),
        compresion: reposo,
        contacto: false,
        volanteRad: 0,
        giroRad: 0,
        omega: 0,
        parNm: 0,
        ...(this.via && d.categoria === 'rueda-tren'
          ? {
              tren: {
                pos: null,
                lado: 1 as const,
                alturaPestanaM: parametrosDeRuedaTren(this.def, this.grafo, p.uid)?.alturaPestanaM ?? 0.03,
                recorridoM: 0,
                desvioLateralM: 0,
                enVia: false,
                motivo: 'sin-via' as const,
                tangente: [0, 0, 1] as Vec3,
              },
            }
          : {}),
      });
    }
    if (this.via && this.ruedas.some((r) => r.tren)) this.ponerEnVia();
    this.armarEnganches();
    if (this.f13) this.armarF13();
    // F13 (BL-T13-CIERRE-B, D-116): el daño empieza de cero con el vehículo entero (al empezar y al reaparecer).
    this.dano = this.f13 ? new DanoEnPrueba(this.grafo, this.def) : null;
    this.cortesPaso = [];
    this.golpesPaso = [];
    this.cortesPrueba = [];
    this.ultimoCorte = null;
    this.guardarPoses(true);
  }

  /** F13: anota de qué pieza es un collider del vehículo. */
  private registrarCollider(uid: Uid, col: RAPIER.Collider): void {
    this.piezaDeCollider.set(col.handle, uid);
    const l = this.collidersDePieza.get(uid);
    if (l) l.push(col);
    else this.collidersDePieza.set(uid, [col]);
  }

  /**
   * F13 (BL-T13-CIERRE-A): lo del agua y la hélice para el vehículo recién armado (al empezar y al reaparecer): la μ sin clima de sus colliders, el muestreo de cada
   * pieza (`muestreoDePieza`, una vez) con el cuerpo que la lleva (una rueda de rayo, el de su apoyo), las hélices y la estimación «se hunde» para el aviso.
   */
  private armarF13(): void {
    this.friccionVehiculo = new Map();
    for (const c of this.cuerpos) for (const col of c.colliders) this.friccionVehiculo.set(col.handle, col.friction());
    this.piezasAgua = [];
    this.helices = [];
    this.seHundeAvisado = false;
    this.heliceFueraAvisado = false;
    this.fraccionSumergidaPaso = 0;
    const apoyoRueda = new Map(this.ruedas.map((r) => [r.uid, r.chasis]));
    if (this.aguas.length > 0) {
      for (const p of this.grafo.piezas) {
        const d = this.def(p.tipo);
        const m = d ? muestreoDePieza(d, p) : null;
        if (!m) continue;
        const cuerpo = apoyoRueda.get(p.uid) ?? this.cuerpoDePieza.get(p.uid);
        if (cuerpo === undefined || !this.cuerpos[cuerpo]?.cuerpo.isDynamic()) continue;
        this.piezasAgua.push({ uid: p.uid, muestreo: m, cuerpo, pos: new Vector3(...p.posicion), rot: cuaternionDe(p.rotacion) });
      }
      const est = estimarFlotacion(this.unido, this.def, densidadFluido(this.aguas[0]!)).vehiculo;
      this.faltaEmpujeKgEstimado = est.flota === false && est.masaAFlote.valor !== null ? Math.max(0, this.masaTotal - est.masaAFlote.valor) : null;
    }
    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    for (const p of this.grafo.piezas) {
      const d = this.def(p.tipo);
      const h = p.helice ?? d?.helice;
      const cuerpo = this.cuerpoDePieza.get(p.uid);
      if (!d || !h || cuerpo === undefined) continue;
      const q = cuaternionDe(p.rotacion);
      const centroLocal = new Vector3(...centroEnvolventeLocal(p)).applyQuaternion(q).add(new Vector3(...p.posicion));
      const motores: Uid[] = [];
      for (const u of this.grafo.uniones) {
        const otro = u.a.pieza === p.uid ? u.b.pieza : u.b.pieza === p.uid ? u.a.pieza : null;
        const po = otro !== null ? porUid.get(otro) : undefined;
        if (po && this.def(po.tipo)?.categoria === 'motor' && !motores.includes(po.uid)) motores.push(po.uid);
      }
      this.helices.push({
        uid: p.uid,
        cuerpo,
        centroLocal,
        ejeLocal: new Vector3(0, 0, 1).applyQuaternion(q),
        helice: h,
        inercia: inerciaHeliceKgM2(h) + INERCIA_EJE_HELICE_KGM2,
        omega: 0,
        motores,
        salida: null,
        parMotorNm: 0,
      });
    }
    this.aplicarFriccionClima();
  }

  /** F13 (D-115): la μ de los colliders del vehículo y del mundo por el multiplicador de fricción del clima (las ruedas, por el agarre). */
  private aplicarFriccionClima(): void {
    const k = multiplicadoresClima(this.sesionClima.clima).friccion;
    for (const mapa of [this.friccionMundo, this.friccionVehiculo]) {
      for (const [h, mu] of mapa) this.mundo.getCollider(h)?.setFriction(mu * k);
    }
  }

  /**
   * F13 (D-120): cambia el clima o el oleaje con la prueba en marcha (no se guarda en el grafo, D-11). Sin `f13` no hace nada.
   */
  fijarSesionClima(s: SesionClima): void {
    if (!this.f13) return;
    this.sesionClima = s;
    this.aplicarFriccionClima();
  }

  /** F13: el clima y el oleaje con que corre la física. */
  get clima(): SesionClima {
    return this.sesionClima;
  }

  /** s simulados desde que se armó la física: el tiempo de la ola (la escena dibuja `alturaOla` con este mismo). */
  get tiempoS(): number {
    return this.paso * PASO_FISICA_S;
  }

  /** F13: kg que le faltan al vehículo para flotar (estimación del taller en el agua del escenario), o null si flota o no hay agua. */
  get faltaEmpujeKg(): number | null {
    return this.faltaEmpujeKgEstimado;
  }

  /** F13: de 0 a 1, la parte del volumen del vehículo bajo el agua en el último paso. */
  get fraccionSumergida(): number {
    return this.fraccionSumergidaPaso;
  }

  /** F13: el estado de cada hélice (giro en rpm, empuje en N, sumergida de 0 a 1), para la interfaz y las pruebas. */
  estadosHelices(): { uid: Uid; rpm: number; empujeN: number; sumergida: number; centro: [number, number, number] | null; motivo?: string }[] {
    return this.helices.map((h) => ({
      uid: h.uid,
      centro: this.centroHelice(h),
      rpm: (h.omega * 60) / (2 * Math.PI),
      empujeN: h.salida?.empujeN ?? 0,
      sumergida: h.salida?.sumergida ?? 0,
      ...(h.salida?.motivo ? { motivo: h.salida.motivo } : {}),
    }));
  }

  private centroHelice(h: HeliceFisica): [number, number, number] | null {
    const c = this.cuerpos[h.cuerpo]?.cuerpo;
    if (!c) return null;
    const r = c.rotation();
    return aV3(h.centroLocal.clone().applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).add(aVec(c.translation())));
  }

  private mundoAgua(gravedadMs2: number): MundoAgua {
    return { aguas: this.aguas, oleaje: this.sesionClima.oleaje, tiempoS: this.tiempoS, gravedadMs2 };
  }

  /**
   * F13 (pedidos de BL-T13-AGUA): empuje y arrastre del agua por pieza (`fuerzasAgua`, 8 puntos por pieza), sumados en cada cuerpo como impulsos de este paso
   * (se reponen cada paso, como las demás fuerzas de la simulación). Da el aviso «Se hunde» cuando el vehículo que la estimación hunde ya está en el agua.
   */
  private aplicarAgua(dt: number, g: number, avisos: AvisoFisica[]): void {
    if (this.piezasAgua.length === 0) return;
    const lista: PiezaEnAgua[] = [];
    const cuerpoDe = new Map<Uid, RAPIER.RigidBody>();
    for (const pa of this.piezasAgua) {
      const c = this.cuerpos[pa.cuerpo]?.cuerpo;
      if (!c) continue;
      const r = c.rotation();
      const q = new Quaternion(r.x, r.y, r.z, r.w);
      const pos = pa.pos.clone().applyQuaternion(q).add(aVec(c.translation()));
      const rot = q.multiply(pa.rot);
      cuerpoDe.set(pa.uid, c);
      lista.push({
        uid: pa.uid,
        muestreo: pa.muestreo,
        posicion: aV3(pos),
        rotacion: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
        velocidadLineal: aV3(c.linvel()),
        velocidadAngular: aV3(c.angvel()),
        centroCuerpo: aV3(c.worldCom()),
      });
    }
    let volumen = 0;
    let sumergido = 0;
    for (const f of fuerzasAgua(lista, this.mundoAgua(g))) {
      const pa = this.piezasAgua.find((x) => x.uid === f.uid);
      if (pa) volumen += pa.muestreo.volumenM3;
      sumergido += f.volumenSumergidoM3;
      const c = cuerpoDe.get(f.uid);
      if (!c || f.fraccionSumergida <= 0) continue;
      c.applyImpulse({ x: f.fuerza[0] * dt, y: f.fuerza[1] * dt, z: f.fuerza[2] * dt }, true);
      c.applyTorqueImpulse({ x: f.par[0] * dt, y: f.par[1] * dt, z: f.par[2] * dt }, true);
    }
    this.fraccionSumergidaPaso = volumen > 0 ? Math.min(1, sumergido / volumen) : 0;
    // A8 (BL-P11): masa contra empuje. Sale una vez por prueba (y al reaparecer), cuando el vehículo que no flota tiene ya la mitad de su volumen en el agua.
    if (this.faltaEmpujeKgEstimado !== null && !this.seHundeAvisado && this.fraccionSumergidaPaso > 0.5) {
      this.seHundeAvisado = true;
      avisos.push('se-hunde');
    }
  }

  /** F13: el agua bajo el centro de una hélice (densidad y profundidad, con la ola) o el aire; y la velocidad vertical de la superficie ahí. */
  private fluidoEn(p: Vector3): { fluido: FluidoHelice; vyAgua: number } {
    for (const e of this.aguas) {
      if (!e.agua || !dentroDeAguaXZ(e, p.x, p.z) || p.y < e.posicion[1] - e.medidas[1] / 2) continue;
      const o = this.sesionClima.oleaje;
      const sup = superficieAgua(e, p.x, p.z, this.tiempoS, o);
      const vy = e.agua.conOleaje ? velocidadVerticalOla(p.x, p.z, this.tiempoS, o) : 0;
      return { fluido: { tipo: 'agua', densidadKgM3: densidadFluido(e), profundidadCentroM: sup - p.y }, vyAgua: vy };
    }
    return { fluido: { tipo: 'aire' }, vyAgua: 0 };
  }

  /**
   * F13 (pedidos de BL-T13-HELICE): el giro y el empuje de cada hélice. El par del motor llega por cable (un motor eléctrico unido a ella, con su orden de acelerar
   * y lo que le dio la red) o por el tren motriz (`parTrenDe`, como una rueda); el agua le pide `parPedidoNm` (la carga). El empuje va en el centro del disco y el par
   * de reacción al cuerpo. Con par y fuera del agua, el aviso A11 (una vez, hasta que vuelve a empujar).
   */
  private aplicarHelices(
    dt: number,
    ordenes: OrdenesPiezas,
    reparto: RepartoEnergia,
    parTrenDe: (uid: Uid) => number,
    avisos: AvisoFisica[],
  ): number {
    let potenciaW = 0;
    for (const h of this.helices) {
      const c = this.cuerpos[h.cuerpo]?.cuerpo;
      if (!c) continue;
      const r = c.rotation();
      const q = new Quaternion(r.x, r.y, r.z, r.w);
      const centro = h.centroLocal.clone().applyQuaternion(q).add(aVec(c.translation()));
      const eje = h.ejeLocal.clone().applyQuaternion(q);
      let parMotor = parTrenDe(h.uid);
      let omegaMax = Infinity;
      for (const m of h.motores) {
        const o = ordenes.ordenes.find((x) => x.pieza === m && x.tipo === 'acelerar');
        const p = this.grafo.piezas.find((x) => x.uid === m);
        const d = p && this.def(p.tipo);
        if (!d) continue;
        const rpm = d.stats.find((x) => x.clave === 'rpmMax')?.valor;
        if (rpm) omegaMax = Math.min(omegaMax, (rpm * 2 * Math.PI) / 60);
        if (!o || o.intensidad === 0) continue;
        const frac = (reparto.fracciones[m] ?? 0) * Math.min(1, Math.abs(o.intensidad));
        const parM = d.stats.find((x) => x.clave === 'par')?.valor ?? 0;
        const potM = d.stats.find((x) => x.clave === 'potencia')?.valor ?? 0;
        parMotor += Math.sign(o.intensidad) * frac * Math.min(parM, potM / Math.max(Math.abs(h.omega), 1));
      }
      const { fluido, vyAgua } = this.fluidoEn(centro);
      const vc = c.velocityAtPoint(v(centro));
      const f = fuerzasHelice(h.helice, aV3(eje), h.omega, [vc.x, vc.y - vyAgua, vc.z], fluido, { inerciaKgM2: h.inercia, dtS: dt });
      h.salida = f;
      h.parMotorNm = parMotor;
      h.omega += ((parMotor - f.parPedidoNm) / h.inercia) * dt;
      // Sin par del motor, el eje se frena solo (rozamiento de los cojinetes, estimado) además de lo que frena el agua.
      if (parMotor === 0) h.omega *= 1 - Math.min(1, 2 * dt);
      if (Number.isFinite(omegaMax)) h.omega = Math.max(-omegaMax, Math.min(omegaMax, h.omega));
      potenciaW += Math.abs(parMotor * h.omega);
      if (f.empujeN !== 0) c.applyImpulseAtPoint({ x: f.fuerzaN[0] * dt, y: f.fuerzaN[1] * dt, z: f.fuerzaN[2] * dt }, v(centro), true);
      if (f.parPedidoNm !== 0) c.applyTorqueImpulse({ x: f.parN[0] * dt, y: f.parN[1] * dt, z: f.parN[2] * dt }, true);
      if (parMotor !== 0 && f.motivo) {
        if (!this.heliceFueraAvisado) avisos.push('helice-fuera-del-agua');
        this.heliceFueraAvisado = true;
      } else if (f.empujeN !== 0) this.heliceFueraAvisado = false;
    }
    return potenciaW;
  }

  /**
   * F8 (BL-T8-VIA): pone la creación sobre la vía al empezar (y al reaparecer): cada cuerpo con ruedas de tren propias, con el centro de sus ruedas sobre la vía y mirando
   * por ella (así los vagones de un tren con rótulas empiezan cada uno en su tramo de curva); los cuerpos sin ruedas de tren, con el del chasis. El punto de partida es el
   * `inicio` del convoy, si el escenario lo trae, o el punto de aparición proyectado a la vía, corrido para que la creación quepa antes de un final.
   */
  private ponerEnVia(): void {
    const via = this.via!;
    const ap = this.escenario.apariciones[0] ?? { posicion: [0, 0, 0] as Vec3, rumboGrados: 0 };
    // F8 (BL-T8-ENGANCHE): con un convoy, cada creación empieza en su `inicio`; sin él, la creación sola empieza en el de la primera o en la aparición.
    const convoy: (CreacionEnVia | null)[] = this.creacionDe.size > 0 ? this.escenario.convoy!.creaciones : [this.escenario.convoy?.creaciones[0] ?? null];
    const primera = this.escenario.convoy?.creaciones[0]?.id ?? '';
    const creacionDeCuerpo = (id: number) => (this.creacionDe.size === 0 ? null : (this.creacionDe.get(this.cuerpos[id]!.piezas[0]!) ?? primera));
    const porCuerpo = new Map<number, RuedaFisica[]>();
    for (const r of this.ruedas) if (r.tren) porCuerpo.set(r.chasis, [...(porCuerpo.get(r.chasis) ?? []), r]);
    const poses = new Map<number, ReturnType<typeof poseEnVia>>();
    for (const c of convoy) {
      // Sin convoy armado (`creacionDe` vacío) todo es una sola creación, aunque su inicio salga del convoy.
      const id = this.creacionDe.size > 0 ? (c?.id ?? null) : null;
      const deEsta = (uid: Uid) => id === null || (this.creacionDe.get(uid) ?? primera) === id;
      const caja = cajaVehiculo({ ...this.grafo, piezas: this.grafo.piezas.filter((p) => deEsta(p.uid)) }, this.def);
      const origen = posicionInicial(via, c ? { inicio: c.inicio } : { cerca: ap.posicion, rumboGrados: ap.rumboGrados }, caja.isEmpty() ? 0 : -caja.min.z, caja.isEmpty() ? 0 : caja.max.z);
      if (!origen) continue;
      const cuerpos = [...porCuerpo].filter(([cid]) => creacionDeCuerpo(cid) === id);
      if (cuerpos.length === 0) continue;
      for (const [cid, ruedas] of cuerpos) poses.set(cid, poseEnVia(via, origen, ruedas));
      // Los cuerpos sin ruedas de tren de esta creación van con el de su chasis (o, en un vagón, con su primer cuerpo con ruedas).
      const base = poses.get(this.chasis) && creacionDeCuerpo(this.chasis) === id ? poses.get(this.chasis)! : poses.get(cuerpos[0]![0])!;
      for (const k of this.cuerpos) if (!poses.has(k.id) && creacionDeCuerpo(k.id) === id) poses.set(k.id, base);
    }
    if (poses.size === 0) return;
    for (const c of this.cuerpos) {
      if (!c.cuerpo.isDynamic() && !c.cuerpo.isKinematic()) continue;
      const p = poses.get(c.id);
      if (!p) continue;
      c.cuerpo.setTranslation(v(p.traslacion), true);
      c.cuerpo.setRotation({ x: p.rotacion.x, y: p.rotacion.y, z: p.rotacion.z, w: p.rotacion.w }, true);
      c.cuerpo.setLinvel(new RAPIER.Vector3(0, 0, 0), true);
      c.cuerpo.setAngvel(new RAPIER.Vector3(0, 0, 0), true);
    }
    for (const [id, ruedas] of porCuerpo) {
      const p = poses.get(id);
      if (!p) continue;
      for (const r of ruedas) {
        const desde = avanzarEnVia(via, p.pos, r.posLocal.z - p.centroZ).posicion;
        const centro = r.posLocal.clone().applyQuaternion(p.rotacion).add(p.traslacion);
        const seg = seguirEnVia(via, desde, [centro.x, centro.y, centro.z]);
        if (!seg) continue;
        const lado = Math.sign(new Vector3(...seg.muestra.izquierda).dot(centro.clone().sub(new Vector3(...seg.muestra.posicion)))) || 1;
        r.tren = { ...r.tren!, pos: seg.posicion, lado: lado as 1 | -1, enVia: true, tangente: seg.muestra.tangente };
        delete r.tren.motivo;
      }
    }
    this.colocarRuedas();
  }

  /**
   * F8 (BL-T8-ENGANCHE): los extremos de cada enganche del convoy. `delante` es el punto más adelantado de la creación (+Z de su marco), `atras` el más atrasado;
   * de lado, en el centro de sus ruedas de tren (el eje de la vía), y de alto, a la altura de su centro de masa (así tirar no la hace cabecear). El cuerpo es el de la
   * pieza más adelantada (o atrasada), o el de `pieza` si el enganche la elige. Las ruedas de rayo no cuentan: no tienen cuerpo que empujar.
   */
  private armarEnganches(): void {
    this.enganches = [];
    const convoy = this.escenario.convoy;
    if (!convoy || this.creacionDe.size === 0) return;
    const primera = convoy.creaciones[0]?.id ?? '';
    const rayo = new Set(this.ruedas.map((r) => r.uid));
    const extremo = (x: ExtremoEnganche): ExtremoFisico | null => {
      const piezas = this.grafo.piezas.filter((p) => (this.creacionDe.get(p.uid) ?? primera) === x.creacion);
      const solidas = piezas.filter((p) => !rayo.has(p.uid) && this.cuerpoDePieza.has(p.uid));
      if (solidas.length === 0) return null;
      const sub = { ...this.grafo, piezas };
      const caja = cajaVehiculo(sub, this.def);
      const signo = x.lado === 'delante' ? 1 : -1;
      const elegida = x.pieza ? solidas.find((p) => p.uid === x.pieza) : undefined;
      const pieza =
        elegida ??
        solidas.reduce((mejor, p) => {
          const d = this.def(p.tipo);
          const z = d ? centroDePieza(d, p).z * signo : -Infinity;
          const zm = this.def(mejor.tipo) ? centroDePieza(this.def(mejor.tipo)!, mejor).z * signo : -Infinity;
          return z > zm ? p : mejor;
        });
      const ruedasTren = this.ruedas.filter((r) => r.tren && (this.creacionDe.get(r.uid) ?? primera) === x.creacion);
      const centroX = ruedasTren.length > 0 ? ruedasTren.reduce((s2, r) => s2 + r.posLocal.x, 0) / ruedasTren.length : (caja.min.x + caja.max.x) / 2;
      const cm = centroDeMasa(sub, this.def);
      return {
        cuerpo: this.cuerpoDePieza.get(pieza.uid)!,
        punto: new Vector3(centroX, cm.y, signo > 0 ? caja.max.z : caja.min.z),
        afuera: new Vector3(0, 0, signo),
      };
    };
    for (const g of convoy.enganches) {
      const a = extremo(g.a);
      const b = extremo(g.b);
      if (a && b && a.cuerpo !== b.cuerpo) this.enganches.push({ e: new EnganchePrueba(g), a, b });
    }
  }

  /**
   * F8 (BL-T8-ENGANCHE): un paso de cada enganche. Mide la separación firmada entre los dos extremos (negativa si quedaron encimados) y su ritmo, y aplica la fuerza
   * del resorte a lo largo de la línea que los une, en los dos cuerpos (tira o empuja). Devuelve si alguno se soltó en este paso (aviso `enganche-suelto`).
   */
  private pasoEnganches(dt: number): boolean {
    this.soltadosPaso = [];
    for (const { e, a, b } of this.enganches) {
      const ca = this.cuerpos[a.cuerpo]?.cuerpo;
      const cb = this.cuerpos[b.cuerpo]?.cuerpo;
      if (!ca || !cb) continue;
      const enMundo = (c: RAPIER.RigidBody, local: Vector3) => {
        const q = c.rotation();
        return local.clone().applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(aVec(c.translation()));
      };
      const rotar = (c: RAPIER.RigidBody, local: Vector3) => {
        const q = c.rotation();
        return local.clone().applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w));
      };
      const pa = enMundo(ca, a.punto);
      const pb = enMundo(cb, b.punto);
      const afueraA = rotar(ca, a.afuera);
      // Se mide y se empuja a lo largo de la vía, sin la parte de arriba-abajo (la normal media de los dos cuerpos): dos creaciones con su centro de masa a distinta
      // altura no se levantan una a la otra al tirar.
      const arriba = rotar(ca, ARRIBA).add(rotar(cb, ARRIBA)).normalize();
      const d = pb.clone().sub(pa);
      d.addScaledVector(arriba, -d.dot(arriba));
      const largo = d.length();
      const signo = d.dot(afueraA) >= 0 ? 1 : -1;
      // La dirección del enganche: de A hacia afuera, por la línea entre los dos extremos (en una curva es la cuerda, no la tangente).
      const dir = largo > 1e-3 ? d.clone().multiplyScalar(signo / largo) : afueraA.clone().normalize();
      const separacion = signo * largo;
      const vRel = aVec(cb.velocityAtPoint(v(pb))).sub(aVec(ca.velocityAtPoint(v(pa))));
      const r = e.paso({ separacionM: separacion, ritmoMs: vRel.dot(dir), masaAKg: ca.mass(), masaBKg: cb.mass(), dt });
      if (r.seSolto) this.soltadosPaso.push({ id: e.id, fuerzaN: e.fuerzaAlSoltarN ?? 0, fuerzaMaxN: e.def.fuerzaMaxN });
      const f = r.fuerzaN !== 0 ? r.fuerzaN : (r.topeN ?? 0);
      if (f === 0) continue;
      // Positiva tira: A hacia B (a lo largo de `dir`) y B hacia A. Negativa (empuje o topes) los separa.
      const imp = dir.clone().multiplyScalar(f * dt);
      ca.applyImpulseAtPoint(v(imp), v(pa), true);
      cb.applyImpulseAtPoint(v(imp.clone().negate()), v(pb), true);
    }
    return this.soltadosPaso.length > 0;
  }

  /** F8: los enganches que se soltaron en el último paso, con la fuerza que los soltó y su máximo (en N): el aviso los dice con su cifra. */
  get enganchesSoltados(): readonly { id: string; fuerzaN: number; fuerzaMaxN: number }[] {
    return this.soltadosPaso;
  }

  /** F8: la masa de la creación que se maneja más la de las enganchadas a ella (la cadena entera), en kg. Sin convoy, la del vehículo. */
  /** F9: las creaciones enganchadas (en cadena) a la que se maneja, con ella; null sin convoy (todo es la creación que se maneja). */
  private cadenaManejada(): Set<string> | null {
    const convoy = this.escenario.convoy;
    if (!convoy || this.creacionDe.size === 0) return null;
    const estado = new Map(this.enganches.map((x) => [x.e.id, x.e.estado]));
    return cadenaEnganchada(convoy, convoy.creaciones[0]!.id, (id) => estado.get(id) === 'enganchado');
  }

  private masaEnganchadaKg(): number {
    const convoy = this.escenario.convoy;
    if (!convoy || this.creacionDe.size === 0) return this.masaTotal;
    const estado = new Map(this.enganches.map((x) => [x.e.id, x.e.estado]));
    const cadena = cadenaEnganchada(convoy, convoy.creaciones[0]!.id, (id) => estado.get(id) === 'enganchado');
    return [...cadena].reduce((s2, c) => s2 + (this.masaCreacion.get(c) ?? 0), 0);
  }

  /** F8: dónde está cada enganche en el mundo (sus dos extremos, en m) y su estado, para dibujar la barra y su chip (`src/render/enganche.ts`). */
  puntosEnganches(): { id: string; a: Vec3; b: Vec3; estado: EstadoEnganche }[] {
    return this.enganches.map(({ e, a, b }) => {
      const punto = (x: ExtremoFisico): Vec3 => {
        const c = this.cuerpos[x.cuerpo]!.cuerpo;
        const q = c.rotation();
        return aV3(x.punto.clone().applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(aVec(c.translation())));
      };
      return { id: e.id, a: punto(a), b: punto(b), estado: e.leer() };
    });
  }

  /** F8: el estado de cada enganche (`Telemetria.enganches`). */
  estadosEnganches(): EstadoEnganche[] {
    return this.enganches.map((x) => x.e.leer());
  }

  /** F8 (D-78): true si algún mecanismo armado a mano quedó rígido en esta prueba (fuera del banco y sin «Mecanismos en vivo»): la pantalla lo avisa. */
  get mecanismosQuedanRigidos(): boolean {
    return this.rigidosQuedan;
  }

  private guardarPoses(inicial = false): void {
    for (const c of this.cuerpos) {
      const t = c.cuerpo.translation();
      const r = c.cuerpo.rotation();
      const pose: Pose = { posicion: new Vector3(t.x, t.y, t.z), rotacion: new Quaternion(r.x, r.y, r.z, r.w) };
      if (!inicial) this.previas.set(c.id, this.actuales.get(c.id) ?? pose);
      else this.previas.set(c.id, pose);
      this.actuales.set(c.id, pose);
    }
  }

  /** F15 (D-130): cuántos cuerpos tiene el vehículo ahora (sube cuando algo se suelta); sus ids van de 0 a este número. */
  get cantidadCuerpos(): number {
    return this.cuerpos.length;
  }

  /**
   * F15 (D-130): escribe la pose de cada cuerpo tras el último paso, por su id, a partir de la pose `desde`: 3 números en `posiciones` y 4 (x, y, z, w) en
   * `rotaciones`. No crea objetos: la repetición lo llama en cada paso.
   */
  escribirPoses(posiciones: Float64Array, rotaciones: Float32Array, desde: number): void {
    for (let id = 0; id < this.cuerpos.length; id++) {
      const pose = this.actuales.get(id);
      if (!pose) continue;
      pose.posicion.toArray(posiciones, (desde + id) * 3);
      pose.rotacion.toArray(rotaciones, (desde + id) * 4);
    }
  }

  /** F15: las hélices de la prueba, en el orden de `escribirRpmHelices`. */
  get uidsHelices(): readonly Uid[] {
    return this.helices.map((h) => h.uid);
  }

  /** F15: las rpm de cada hélice (las de `estadosHelices`), sin crear objetos. */
  escribirRpmHelices(salida: Float64Array, desde: number): void {
    for (let i = 0; i < this.helices.length; i++) salida[desde + i] = (this.helices[i]!.omega * 60) / (2 * Math.PI);
  }

  /** F15: 9 números por enganche: sus dos extremos en el mundo (6, en m), la fuerza (N), la separación (m) y el estado (0 esperando, 1 enganchado, 2 suelto). */
  escribirEnganches(salida: Float64Array, desde: number): void {
    this.puntosEnganches().forEach(({ a, b, estado }, i) => {
      const o = desde + i * 9;
      salida.set(a, o);
      salida.set(b, o + 3);
      salida[o + 6] = estado.fuerzaN;
      salida[o + 7] = estado.separacionM;
      salida[o + 8] = estado.estado === 'suelto' ? 2 : estado.estado === 'enganchado' ? 1 : 0;
    });
  }

  /** Pose interpolada de cada cuerpo entre los dos últimos pasos (alfa de 0 a 1). */
  poseInterpolada(cuerpo: number, alfa: number): Pose | undefined {
    const a = this.previas.get(cuerpo);
    const b = this.actuales.get(cuerpo);
    if (!a || !b) return b;
    return { posicion: a.posicion.clone().lerp(b.posicion, alfa), rotacion: a.rotacion.clone().slerp(b.rotacion, alfa) };
  }

  cuerpoDe(pieza: Uid): number | undefined {
    return this.cuerpoDePieza.get(pieza);
  }

  get idChasis(): number {
    return this.chasis;
  }

  /** Vuelve a poner el vehículo en el punto de aparición. */
  /**
   * F17 (D-153): el cuerpo que sostiene al Eje `eje` en el que gira el engranaje `engranaje` por la junta `en`: otro que gira sobre la misma línea, que tiene además
   * alguna junta fuera de ella (un casquillo o un segundo engranaje en el mismo Eje no lo sostienen). null si el Eje no gira en nadie.
   */
  private soporteDelEje(juntas: JuntaAnotada[], en: JuntaAnotada, eje: number, engranaje: number): number | null {
    const enLinea = (x: JuntaAnotada): boolean => {
      if (x.desliza || Math.abs(x.eje.dot(en.eje)) < 0.99) return false;
      const fuera = x.ancla.clone().sub(en.ancla);
      return fuera.addScaledVector(en.eje, -fuera.dot(en.eje)).length() < 1e-3;
    };
    for (const x of juntas) {
      const otro = x.ca === eje ? x.cb : x.cb === eje ? x.ca : null;
      if (otro === null || otro === eje || otro === engranaje || !enLinea(x)) continue;
      if (juntas.some((y) => (y.ca === otro || y.cb === otro) && !enLinea(y)) && !this.grafo.piezas.some((q) => this.cuerpoDePieza.get(q.uid) === otro && this.def(q.tipo)?.acople)) return otro;
    }
    return null;
  }

  /**
   * BL-MEC parte 2 (D-40): los acoples del grafo (engranaje, correa) con el eje de cada pieza: la junta que la deja girar (o deslizar, una cremallera) respecto de
   * otro cuerpo, paralela a su propio eje. Una pieza sin esa junta no se acopla (el taller ya lo avisó al unir).
   */
  private armarAcoples(juntas: JuntaAnotada[]): Acoples | null {
    const entradas: EntradaAcople[] = [];
    const ejeDe = (uid: Uid, ejePieza: Vector3, desliza: boolean): EjeAcople | null => {
      const c = this.cuerpoDePieza.get(uid);
      const p = this.grafo.piezas.find((x) => x.uid === uid);
      if (c === undefined || !p) return null;
      const centro = new Vector3(...p.posicion);
      let mejor: { j: JuntaAnotada; d: number } | null = null;
      for (const j of juntas) {
        if ((j.ca !== c && j.cb !== c) || j.ca === j.cb || j.desliza !== desliza || Math.abs(j.eje.dot(ejePieza)) < 0.99) continue;
        const fuera = centro.clone().sub(j.ancla);
        fuera.addScaledVector(j.eje, -fuera.dot(j.eje));
        const d = desliza ? 0 : fuera.length();
        if (!mejor || d < mejor.d) mejor = { j, d };
      }
      if (!mejor) return null;
      let otro = mejor.j.ca === c ? mejor.j.cb : mejor.j.ca;
      // F17 (D-153): un engranaje chico suelto sobre un Eje que a su vez gira en su viga se mide contra la viga. Contra el Eje, el acople haría girar al Eje, que pesa
      // mucho menos, y el engranaje se quedaría quieto.
      if (!desliza && this.def(p.tipo)?.acople?.dientesAjustables) otro = this.soporteDelEje(juntas, mejor.j, otro, c) ?? otro;
      // El eje de la junta, con el sentido del eje de la pieza (la relación se mide sobre ese).
      const eje = mejor.j.eje.clone().multiplyScalar(Math.sign(mejor.j.eje.dot(ejePieza)));
      return { cuerpo: this.cuerpos[c]!.cuerpo, otro: this.cuerpos[otro]!.cuerpo, eje, ancla: mejor.j.ancla.clone(), desliza };
    };
    for (const u of this.grafo.uniones) {
      if (!esUnionAcople(u.tipo)) continue;
      const r = relacionAcople(this.grafo, this.def, u.a.pieza, u.b.pieza, u.tipo);
      if (!r.ok) continue;
      const a = ejeDe(u.a.pieza, r.ejeA, r.deslizaA);
      const b = ejeDe(u.b.pieza, r.ejeB, r.deslizaB);
      if (!a || !b) continue;
      // Con leva, la fuerza sobre el seguidor la limita el par de la leva sobre su excentricidad.
      const esfuerzoMaxB = r.perfil ? r.parMaxA / Math.max(0.01, Math.abs(r.perfil.amplitudM)) : Math.min(r.parMaxB, r.parMaxA / Math.abs(r.relacion));
      entradas.push({ uid: u.uid, a, b, relacion: r.relacion, esfuerzoMaxB, ...(r.perfil ? { perfil: r.perfil } : {}) });
    }
    // F6 (D-64): los escapes regulan el eje de su pieza; con la misma junta que buscaría un acople.
    const { escapes } = entradasEscape(this.grafo, this.def, (uid, eje) => ejeDe(uid, eje, false));
    return entradas.length > 0 || escapes.length > 0 ? new Acoples(entradas, escapes) : null;
  }

  /** Para pruebas y el banco: cuánto giró (o avanzó) cada lado de cada acople y su desfase. */
  estadosAcoples(): ReturnType<Acoples['estados']> {
    return this.acoples ? this.acoples.estados() : [];
  }

  /** F6, para pruebas: el giro, el desfase y si está parado cada escape. */
  estadosEscapes(): ReturnType<Acoples['estadosEscapes']> {
    return this.acoples ? this.acoples.estadosEscapes() : [];
  }

  /**
   * Reiniciar la prueba (R): el vehículo vuelve a su aparición y, con F12, los objetos a su lugar de salida (con sus avisos de nuevo). Una reaparición por
   * explosión o por salir del mapa (`reaparecerVehiculo`) no mueve los objetos.
   */
  reaparecer(): void {
    this.reaparecerVehiculo();
    this.objetos?.reiniciar();
    this.noArrastra?.reiniciar();
  }

  private reaparecerVehiculo(): void {
    for (const uid of this.cintasPieza) this.cintas?.quitar(uid);
    this.cintasPieza = [];
    for (const c of this.cuerpos) this.mundo.removeRigidBody(c.cuerpo);
    this.cuerpos = [];
    this.cuerpoDePieza.clear();
    this.ruedas = [];
    this.velAnterior.set(0, 0, 0);
    this.aceleracionG = 0;
    this.limitesPaso = [];
    this.usoPaso = new Map();
    this.usoRiel = new Map();
    this.limitesAvisados = new Set();
    this.aire = [];
    for (const e of this.ejesMotor) e.reiniciar();
    this.dino?.olvidar();
    this.angulosMotor.clear();
    this.finAvisado = false;
    this.fueraAvisado = false;
    this.estadoTren = null;
    this.armarVehiculo();
    this.propios.reiniciar();
    this.transmision?.reiniciar();
    this.revisarTransmision();
  }

  /** F19 (D-111): lo que se soltó corta la transmisión, o deja una rueda motriz sin suelo. Al empezar, por lo que ya venía suelto; después, con cada golpe. */
  private revisarTransmision(): void {
    if (!this.transmision) return;
    const sueltas = new Set(this.cortesPrueba.flatMap((c) => c.cuelga));
    this.transmision.revisarCortes((uid) => this.delVehiculo.has(uid) && !sueltas.has(uid), new Set(this.cortesPrueba.flatMap((c) => c.uniones)));
  }

  /** F19 (D-179): el modo y la marcha que manda la pantalla de manejo, a la transmisión de un motor o a todas. */
  fijarMarcha(m: MarchaPedida, motor?: Uid): void {
    this.transmision?.fijarMarcha(m, motor);
  }

  /**
   * F6: los motores de cilindros del banco, con su giro (rpm) y el ángulo de su cigüeñal (0 a 720°), para dibujarlos por dentro. Vacío fuera del banco.
   * Un motor anclado solo gira con su eje propio; uno con camino a las ruedas, con el giro de ellas por lo que multiplica el camino.
   */
  /** F6: el motor anclado solo que mide el dinamómetro, o null si en el banco no hay ninguno. */
  get uidDinamometro(): Uid | null {
    return this.dino?.eje.uid ?? null;
  }

  /** F6: olvida la curva medida por el dinamómetro (al empezar un barrido nuevo). */
  reiniciarDinamometro(): void {
    this.dino?.olvidar();
  }

  motoresBanco(): { uid: Uid; rpm: number; anguloGrados: number }[] {
    if (!this.escenario.banco || !this.plan) return [];
    const res = this.ejesMotor.map((e) => {
      const armado = this.giroArmados.de(e.uid);
      // El de uno armado empieza como se armó, no en 0.
      return { uid: e.uid, rpm: e.rpm, anguloGrados: armado ? ((armado.anguloGrados % 720) + 720) % 720 : e.anguloGrados };
    });
    for (const m of this.plan.motores) {
      if (m.ramas.length === 0) continue;
      res.push({ uid: m.uid, rpm: this.rpmDeMotorConRuedas(m), anguloGrados: this.angulosMotor.get(m.uid) ?? 0 });
    }
    return res;
  }

  /** F17: los motores armados a mano, con su ángulo y sus rpm. Vacío sin ninguno. */
  motoresArmados(): EstadoMotorArmado[] {
    return this.giroArmados.motores.map((m) => {
      const simulado = this.vaSimulado(m);
      return {
        uid: m.cinematica.uid,
        anguloGrados: m.anguloGrados,
        rpm: m.rpm,
        gira: m.rpm > 0,
        porFormula: !simulado,
        tope: simulado ? { rpm: RPM_TOPE_BANCO_ARMADO, mueve: m.mueve! } : null,
        roto: m.roto,
      };
    });
  }

  /** F24 (D-204): cómo está cada motor propio, con lo que le pasó desde la última vez. Cada suceso sale una sola vez: se pide una vez por cuadro. */
  tomarMotoresPropios(): EstadoMotorPropio[] {
    if (!this.propios.hay) return [];
    return this.propios.tomarEstados((uid) => {
      const rpm = this.transmision?.rpmDe(uid) ?? null;
      return rpm === null ? null : { rpm, lectura: this.transmision!.lecturaDe(uid) };
    }, this.velocidadMs);
  }
  /** F24 (D-208): lo que gasta cada motor propio, en L/h, para pedirle al tanque en el paso siguiente. */
  get gastosPropiosLh(): Record<Uid, number> {
    return this.propios.gastosLh;
  }
  private get velocidadMs(): number {
    const v = this.cuerpos[this.chasis]?.cuerpo.linvel();
    return v ? Math.hypot(v.x, v.y, v.z) : 0;
  }

  /** F17: las rpm de cada motor de cilindros de la prueba: de catálogo, armado a mano o del taller de motores. Vacío sin ninguno. */
  girosDeMotores(): { uid: Uid; rpm: number }[] {
    const armados = this.motoresArmados();
    const deEje = new Map(this.ejesMotor.map((e) => [e.uid, e.rpm]));
    const otros = (this.plan?.motores ?? []).filter((m) => m.resultado.cilindros.length > 0 && !armados.some((a) => a.uid === m.uid));
    return [
      ...otros.map((m) => ({ uid: m.uid, rpm: deEje.get(m.uid) ?? (m.ramas.length > 0 ? this.rpmDeMotorConRuedas(m) : 0) })),
      ...armados.map((m) => ({ uid: m.uid, rpm: m.rpm })),
      ...[...(this.transmision?.motores ?? [])].filter((uid) => !armados.some((a) => a.uid === uid) && (this.propios.motor(uid) || esMotorDeCilindros(this.grafo, this.def, uid))).map((uid) => ({ uid, rpm: this.transmision!.rpmDe(uid)! })),
      ...this.propios.sueltos,
    ];
  }

  /** F17: los ángulos entre los dos últimos pasos (alfa de 0 a 1), en grados, para dibujar. */
  anguloArmado(uid: Uid, alfa: number): number {
    const m = this.giroArmados.de(uid);
    return m ? m.previoGrados + (m.anguloGrados - m.previoGrados) * alfa : 0;
  }

  /** F17: los motores armados que van por fórmula, en el orden de `escribirAngulosArmados`. */
  get uidsArmados(): readonly Uid[] {
    return this.giroArmados.motores.filter((m) => !this.vaSimulado(m)).map((m) => m.cinematica.uid);
  }

  /** F17: el ángulo de cada motor de `uidsArmados`, en grados y sin dar la vuelta, sin crear objetos: la repetición lo llama en cada paso. */
  escribirAngulosArmados(salida: Float64Array, desde: number): void {
    let i = desde;
    for (const m of this.giroArmados.motores) if (!this.vaSimulado(m)) salida[i++] = m.anguloGrados;
  }

  /** F24: los motores propios, en el orden de `escribirMotoresPropios`. */
  get uidsPropios(): readonly Uid[] {
    return this.propios.uids;
  }
  /** F24: lo que la repetición guarda de cada uno en cada paso. */
  escribirMotoresPropios(salida: Float64Array, desde: number): void {
    this.propios.escribir(salida, desde, this.rpmPorTransmision);
  }
  private readonly rpmPorTransmision = (uid: Uid): number | null | undefined => this.transmision?.rpmDe(uid);

  private vaSimulado(m: { mueve: string | null }): boolean {
    return this.mecanismosVivos && m.mueve !== null;
  }

  /** La parte del combustible pedido que recibió un motor armado, de 0 a 1. */
  private combustibleArmado(uid: Uid, reparto: RepartoEnergia): number {
    return reparto.fraccionesCombustible?.[uid] ?? (this.armadosConTanque.has(uid) ? 1 : 0);
  }

  /** La rueda motriz que más gira, en rpm: el giro de un motor sin camino a las ruedas. */
  private rpmRuedaMotriz(): number {
    let mayor = 0;
    for (const r of this.ruedas) if (this.motrizPaso.has(r.uid) && !this.transmision?.ruedas.has(r.uid)) mayor = Math.max(mayor, (Math.abs(r.omega) * 60) / (2 * Math.PI));
    return mayor;
  }

  /**
   * F17 (D-150): suma el giro de este paso a cada motor armado, con las mismas rpm que lleva la telemetría: las de su eje en el banco; al manejar, las de sus ruedas por
   * lo que multiplica el camino o, sin camino, las de la rueda motriz, si tiene combustible. El que mueve algo más donde los mecanismos se mueven lo lee de la física.
   */
  private girarArmados(reparto: RepartoEnergia): void {
    if (this.giroArmados.motores.length === 0) return;
    const lecturas = this.combustion?.lecturas() ?? [];
    for (const m of this.giroArmados.motores) {
      const uid = m.cinematica.uid;
      if (this.vaSimulado(m)) {
        const l = lecturas.find((x) => x.uid === uid);
        m.previoGrados = m.anguloGrados;
        if (l) [m.anguloGrados, m.rpm] = [l.anguloGrados, l.rpm];
        continue;
      }
      const eje = this.ejesMotor.find((e) => e.uid === uid);
      const plan = this.plan?.motores.find((x) => x.uid === uid);
      const deTransmision = this.transmision?.rpmDe(uid) ?? null;
      let rpm = 0;
      if (deTransmision !== null) rpm = deTransmision;
      else if (eje) rpm = eje.rpm;
      else if (plan && plan.ramas.length > 0) rpm = this.rpmDeMotorConRuedas(plan);
      else if (!this.escenario.banco && this.combustibleArmado(uid, reparto) > 0) rpm = this.rpmRuedaMotriz();
      this.giroArmados.girar(m, rpm, PASO_FISICA_S);
    }
  }

  /**
   * F19 (D-172): el paso de las transmisiones armadas, con la carga y el suelo que ya se midieron en cada rueda. Deja en cada rueda motriz su giro propio; su par se lee después. Pone en
   * las que frenan el freno que pide la marcha (atrás en una hacia adelante).
   */
  private pasoTransmision(
    t: TransmisionesDePrueba,
    ordenes: OrdenesPiezas,
    ordenesDe: ReadonlyMap<Uid, ReadonlyMap<string, number>>,
    reparto: RepartoEnergia,
    enContacto: { r: RuedaFisica; vAdelante: number; carga: number; friccion: number; frenar: number }[],
    enElAire: { r: RuedaFisica; frenar: number }[],
    muDe: (r: RuedaFisica) => number,
    fin: { adelante: boolean; atras: boolean },
  ): void {
    for (const o of ordenes.ordenes) if (o.tipo === 'marcha' && o.marcha !== undefined) t.pedirMarcha(o.pieza, o.marcha);
    const ve = new Map<Uid, RuedaEnPrueba>();
    const inerciaKgM2 = (r: RuedaFisica) => 0.5 * r.masaPropiaKg * r.radio * r.radio;
    for (const c of enContacto) {
      if (!t.ruedas.has(c.r.uid)) continue;
      ve.set(c.r.uid, { sueloMs: c.vAdelante, radioM: c.r.radio, inerciaKgM2: inerciaKgM2(c.r), cargaN: c.carga, agarreMu: muDe(c.r) * c.friccion, frenoNm: 0 });
    }
    for (const { r } of enElAire) ve.set(r.uid, { sueloMs: 0, radioM: r.radio, inerciaKgM2: inerciaKgM2(r), cargaN: 0, agarreMu: 0, frenoNm: 0 });
    const pide = (motor: Uid) => {
      let mando = Math.max(-1, Math.min(1, ordenesDe.get(motor)?.get('acelerar') ?? 0));
      // F8: cerca del final de la vía el tren no acelera hacia allá.
      if ((mando > 0 && fin.adelante) || (mando < 0 && fin.atras)) mando = 0;
      return { mando, energia: this.energiaDeMotor(motor, reparto) };
    };
    const freno = (this.frenoDeMarcha = t.decidir(PASO_FISICA_S, pide, (uid) => ve.get(uid)));
    for (const c of [...enContacto, ...enElAire]) {
      if (freno > 0 && this.frenanConMarcha.has(c.r.uid)) c.frenar = Math.max(c.frenar, freno);
      const suya = ve.get(c.r.uid);
      if (suya) suya.frenoNm = PAR_FRENO_NM * Math.max(0, Math.min(1, c.frenar));
    }
    t.paso(PASO_FISICA_S, (uid) => ve.get(uid));
    for (const c of [...enContacto, ...enElAire]) {
      const s = t.salidaDe(c.r.uid);
      if (!s) continue;
      c.r.giroRad += (s.giro - c.r.omega) * PASO_FISICA_S;
      c.r.omega = s.giro;
    }
  }

  /** F24 (D-204, D-208): lo que los motores propios necesitan saber antes de este paso: si les llega combustible, el óxido nitroso y cuánto se frena. */
  private empezarPropios(ordenesDe: ReadonlyMap<Uid, ReadonlyMap<string, number>>, reparto: RepartoEnergia): void {
    if (!this.propios.hay) return;
    let freno = this.frenoDeMarcha;
    for (const o of ordenesDe.values()) freno = Math.max(freno, o.get('frenar') ?? 0);
    const suelto = (uid: Uid) => !this.delVehiculo.has(uid) || this.cortesPrueba.some((c) => c.cuelga.includes(uid));
    this.propios.empezarPaso((uid) => (suelto(uid) ? 'suelto' : (reparto.fraccionesCombustible?.[uid] ?? 1)), this.nitroso, freno);
  }

  /** F19: qué parte de la energía que pide recibe un motor con transmisión armada, de 0 a 1. */
  private energiaDeMotor(uid: Uid, reparto: RepartoEnergia): number {
    const armado = this.giroArmados.de(uid);
    if (armado) return armado.roto ? 0 : this.combustibleArmado(uid, reparto);
    const d = this.def(this.grafo.piezas.find((p) => p.uid === uid)?.tipo ?? '');
    if (d?.categoria === 'motor') return d.energia.consumoW > 0 ? (reparto.fracciones[uid] ?? 0) : 1;
    return reparto.fraccionesCombustible?.[uid] ?? 1;
  }

  private rpmDeMotorConRuedas(m: PlanTren['motores'][number]): number {
    const omegaDe = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
    const omega = m.ramas.reduce((suma, r) => suma + Math.abs(omegaDe.get(r.rueda) ?? 0) * r.ganancia, 0) / m.ramas.length;
    return (omega * 60) / (2 * Math.PI);
  }

  /** Un rayo hacia abajo del vehículo desde el anclaje de la rueda: distancia, normal y fricción del suelo. */
  private rayoDeRueda(r: RuedaFisica, origen: Vector3, abajo: Vector3): { d: number; normal: Vector3; friccion: number } | null {
    // Anclado a la mesa del banco (D-44), las ruedas no tocan el suelo: giran libres y se miden.
    if (this.anclado) return null;
    const rayo = new RAPIER.Ray(v(origen), v(abajo));
    const golpe = this.mundo.castRayAndGetNormal(rayo, r.recorrido + r.radio, true, undefined, GRUPO_RAYO);
    if (!golpe) return null;
    // BL-T12-ARREGLOS (pedido de BL-T12-CONTACTO): la μ del collider ya es la del material con `?f12` (contacto.ts); una cinta tiene el suyo en 0 (la lona la hace
    // `CintasFisica`), así que la rueda lee la μ de su lona.
    // F13: la rueda lee la μ del suelo sin el clima (su agarre ya lleva el factor del clima, `agarreConClima`).
    const lona = this.cintas?.friccionLona(golpe.collider);
    return { d: golpe.timeOfImpact, normal: aVec(golpe.normal), friccion: lona ?? this.friccionMundo.get(golpe.collider.handle) ?? golpe.collider.friction() };
  }

  /**
   * Un paso de física. Las órdenes de cabeceo y guiñada viajan en `ordenes` como las demás (D-27); sin ellas, el empuje sale recto.
   */
  avanzar(ordenes: OrdenesPiezas, reparto: RepartoEnergia): ResultadoPaso {
    const avisos: AvisoFisica[] = [];
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    const fuerzas: FuerzaPieza[] = [];
    const contactos: Contacto[] = [];
    const salidaRuedas: FuerzasRueda[] = [];
    if (!chasis) return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(0), avisos, ruedas: salidaRuedas, avisosActuador: [] };

    const com = chasis.worldCom();
    const cond = condicionesEn(this.escenario, com.y);
    this.mundo.gravity = new RAPIER.Vector3(0, -cond.gravedadMs2, 0);
    const dt = PASO_FISICA_S;
    this.aire = [];

    // Potencia y par disponibles: suma de motores, según lo que pidieron y lo que les dio la red.
    let potencia = 0;
    let par = 0;
    let omegaMax = Infinity;
    // F9 (BL-T9-VIA, D21): cuánto del motor pidió el acelerador (la fracción de su consumo, `demandaW / consumoW`). El par de arriba ya va escalado por ella;
    // las ruedas vuelven a multiplicar por su mando, así que con medio acelerador llegaba un cuarto del par (0,5²) y la locomotora no subía el 12,5 % con el eje
    // táctil a 0,5. `compensarAcelerador` deshace la primera escala cuando hay acelerador: la fuerza en la rueda queda lineal con el eje. A fondo (teclado) es 1 y nada cambia.
    let pideMotor = 0;
    let acelMotor = 0;
    const ordenesDe = new Map<Uid, Map<string, number>>();
    for (const o of ordenes.ordenes) {
      if (!ordenesDe.has(o.pieza)) ordenesDe.set(o.pieza, new Map());
      ordenesDe.get(o.pieza)!.set(o.tipo, o.intensidad);
      if (o.tipo !== 'acelerar') continue;
      const p = this.grafo.piezas.find((x) => x.uid === o.pieza);
      const d = p && this.def(p.tipo);
      if (!d || d.categoria !== 'motor' || this.transmision?.motores.has(o.pieza)) continue;
      const pide = d.energia.consumoW > 0 ? Math.min(1, o.demandaW / d.energia.consumoW) : 0;
      const frac = (reparto.fracciones[o.pieza] ?? 0) * pide;
      if (pide > 0) {
        pideMotor = Math.max(pideMotor, pide);
        acelMotor = Math.max(acelMotor, Math.min(1, Math.abs(o.intensidad)));
      }
      potencia += (d.stats.find((s) => s.clave === 'potencia')?.valor ?? 0) * frac;
      par += (d.stats.find((s) => s.clave === 'par')?.valor ?? 0) * frac;
      const rpm = d.stats.find((s) => s.clave === 'rpmMax')?.valor;
      if (rpm) omegaMax = Math.min(omegaMax, (rpm * 2 * Math.PI) / 60);
    }

    // Tren motriz (D-30): el par de los motores de cilindros, por el camino que los une a las ruedas o, sin caminos, en el montón común de arriba.
    let tren: SalidaTren | null = null;
    if (this.plan) {
      const acelerador: Record<Uid, number> = {};
      for (const m of this.plan.motores) acelerador[m.uid] = this.giroArmados.de(m.uid)?.roto ? 0 : (ordenesDe.get(m.uid)?.get('acelerar') ?? 0);
      const omegaRueda = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
      for (const h of this.helices) omegaRueda.set(h.uid, h.omega);
      tren = calcularTren(this.plan, { acelerador, combustible: reparto.fraccionesCombustible, omegaRueda });
      par += tren.implicito.parNm;
      potencia += tren.implicito.potenciaW;
      omegaMax = Math.min(omegaMax, tren.implicito.omegaMaxRadS);
    }
    const parTrenDe = (uid: Uid) => tren?.parRuedaNm.get(uid) ?? 0;
    // F13 (D-115): el agarre de cada rueda por el clima de la prueba (seco: el mismo). Sin `f13`, el de siempre.
    const muDe = (r: RuedaFisica) => (this.f13 ? agarreConClima(r.mu, this.sesionClima.clima) : r.mu);
    const compensarAcelerador = compensacionAcelerador(pideMotor, acelMotor);

    // F6 (BL-T6-BANCO): el cigüeñal de cada motor anclado solo, con el freno del dinamómetro si se lo pide (`OrdenPieza.cargaNm` en una orden `frenar` al motor).
    for (const e of this.ejesMotor) {
      const carga = ordenes.ordenes.find((o) => o.pieza === e.uid && o.tipo === 'frenar' && o.cargaNm !== undefined)?.cargaNm;
      if (carga !== undefined && e === this.dino?.eje) this.dinoActivo = true;
      const armado = this.giroArmados.de(e.uid);
      if (armado?.roto) {
        e.reiniciar();
        continue;
      }
      const combustible = armado ? this.combustibleArmado(e.uid, reparto) : (reparto.fraccionesCombustible?.[e.uid] ?? 1);
      e.avanzar(dt, { acelerador: ordenesDe.get(e.uid)?.get('acelerar') ?? 0, combustible, ...(carga !== undefined ? { cargaNm: carga } : {}) });
      if (e === this.dino?.eje) this.dino.registrar(dt, combustible);
    }
    if (this.escenario.banco && this.plan) {
      for (const m of this.plan.motores) {
        if (m.ramas.length === 0) continue;
        const grados = (this.rpmDeMotorConRuedas(m) * 360 * dt) / 60;
        this.angulosMotor.set(m.uid, ((this.angulosMotor.get(m.uid) ?? 0) + grados) % 720);
      }
    }
    const patinan: LimiteFisica[] = [];
    const uso = new Map<Uid, number>();
    const sumarUso = (uid: Uid, x: number) => {
      if (Number.isFinite(x) && x > 0) uso.set(uid, Math.max(uso.get(uid) ?? 0, x));
    };
    for (const u of tren?.usoCapacidad ?? []) sumarUso(u.uid, u.uso);

    const velChasis = aVec(chasis.linvel());
    const rapidezChasis = velChasis.length();
    const motrices = this.ruedas.filter((r) => ordenesDe.get(r.uid)?.has('acelerar'));
    this.motrizPaso = new Set(motrices.map((r) => r.uid));
    const n = Math.max(1, motrices.length);
    const paso = (VELOCIDAD_VOLANTE_GRADOS_S * Math.PI) / 180 * dt;
    let girarTotal = 0;
    let algunaEnSuelo = false;
    const impulsos: { cuerpo: RAPIER.RigidBody; impulso: Vector3; punto: Vector3 }[] = [];

    // F8 (BL-T8-VIA): antes del final de la vía (o de un tramo que no guía) el tren frena solo y no acelera hacia allá; si una rueda se pasa, un tope la devuelve.
    const fin = this.finCerca(chasis, cond.gravedadMs2);
    if (fin.frenar && !this.finAvisado) avisos.push('fin-de-via');
    this.finAvisado = fin.cerca ? this.finAvisado || fin.frenar : false;

    // Pasada 1: dirección, rayo y carga de cada rueda, con la velocidad del inicio del paso.
    interface Contacto1 {
      r: RuedaFisica;
      cuerpoApoyo: RAPIER.RigidBody;
      salida: FuerzasRueda;
      arriba: Vector3;
      punto: Vector3;
      normal: Vector3;
      friccion: number;
      adelante: Vector3;
      izquierda: Vector3;
      vAdelante: number;
      vLateral: number;
      carga: number;
      frenar: number;
      girar: number;
      mando: number;
      /** F8: la fuerza de la pestaña contra el riel, en N, a lo largo de `izquierda` (solo rueda de tren guiada); reemplaza el agarre lateral del neumático. */
      guiaN?: number;
    }
    const enContacto: Contacto1[] = [];
    /** F19: las ruedas motrices de una transmisión que no tocan el suelo: también frenan y giran. */
    const enElAire: { r: RuedaFisica; frenar: number }[] = [];
    for (const r of this.ruedas) {
      const cuerpoApoyo = this.cuerpos[r.chasis]?.cuerpo;
      if (!cuerpoApoyo) continue;
      const o = ordenesDe.get(r.uid);
      let acel = o?.get('acelerar') ?? 0;
      let girar = o?.get('girar') ?? 0;
      let frenar = o?.get('frenar') ?? 0;
      // F8: una rueda de tren sobre la vía no gira (la curva la da el riel); cerca del final no acelera hacia él y frena si va hacia él.
      if (r.tren?.pos) {
        girar = 0;
        if ((acel > 0 && fin.adelante) || (acel < 0 && fin.atras)) acel = 0;
        if (fin.frenar) frenar = 1;
      }
      girarTotal += girar;

      // Dirección: las ruedas delanteras giran hasta un ángulo que baja con la velocidad.
      const objetivo = this.conDireccion && r.delantera ? (-girar * anguloGiroEfectivoGrados(rapidezChasis, this.distanciaEjesM, this.agarreMinimo) * Math.PI) / 180 : 0;
      r.volanteRad += Math.max(-paso, Math.min(paso, objetivo - r.volanteRad));

      const t = aVec(cuerpoApoyo.translation());
      const qr = cuerpoApoyo.rotation();
      const q = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const arriba = ARRIBA.clone().applyQuaternion(q);
      // El anclaje está arriba del recorrido: con la compresión de reposo, la rueda queda donde el taller la dibuja.
      const ancla = r.posLocal.clone().addScaledVector(ARRIBA, r.recorrido - r.compresionReposo).applyQuaternion(q).add(t);
      // F8: una rueda de tren sobre la vía se apoya en su riel (y la pestaña la guía); fuera de la vía, en el suelo como cualquier rueda.
      const guia = r.tren?.pos ? this.guiaDeRueda(r, ancla, arriba, q, t) : null;
      const golpe = guia ? guia.golpe : this.rayoDeRueda(r, ancla, arriba.clone().negate());
      const compresion = golpe ? r.recorrido + r.radio - golpe.d : 0;
      const contacto = !!golpe && compresion > 0;
      const velCompresion = contacto && r.contacto ? Math.max(-3, Math.min(3, (compresion - r.compresion) / dt)) : 0;

      const salida: FuerzasRueda = {
        pieza: r.uid,
        enSuelo: contacto,
        suspensionN: 0,
        traccionN: 0,
        frenoN: 0,
        lateralN: 0,
        rodaduraN: 0,
        compresionM: Math.max(0, Math.min(r.recorrido, contacto ? compresion : 0)),
        anguloGiroGrados: (r.volanteRad * 180) / Math.PI,
        derrapa: false,
      };
      salidaRuedas.push(salida);

      if (contacto && golpe) {
        algunaEnSuelo = true;
        const punto = ancla.clone().addScaledVector(arriba, -golpe.d);
        const carga = fuerzaSuspensionN(compresion, velCompresion, r.recorrido, r.rigidez, r.amort);
        salida.suspensionN = carga;

        // Direcciones en el plano del suelo: adelante (con el giro de la rueda) y a la izquierda.
        const adelanteChasis = new Vector3(0, 0, 1).applyAxisAngle(ARRIBA, r.volanteRad).applyQuaternion(q);
        const adelante = guia ? guia.adelante : adelanteChasis.clone().addScaledVector(golpe.normal, -adelanteChasis.dot(golpe.normal));
        if (adelante.lengthSq() < 1e-6) adelante.set(0, 0, 1).applyQuaternion(q);
        adelante.normalize();
        const izquierda = guia ? guia.izquierda : new Vector3().crossVectors(golpe.normal, adelante).normalize();
        const vPunto = aVec(cuerpoApoyo.velocityAtPoint(v(punto)));
        const vAdelante = vPunto.dot(adelante);
        const guiaN = guia ? fuerzaGuiaN(guia.desvioLateralM, vPunto.dot(izquierda), r.masaRuedaKg, cond.gravedadMs2).fuerzaN : undefined;
        // F8: una rueda que se pasó del final de la vía: el tope la empuja de vuelta (nunca jala), así el tren no cae.
        if (guia && guia.sobranteFinM > 0) {
          const tope = fuerzaTopeN(guia.sobranteFinM, vPunto.dot(guia.haciaAfuera), r.masaRuedaKg);
          impulsos.push({ cuerpo: cuerpoApoyo, impulso: guia.haciaAfuera.clone().multiplyScalar(-tope * dt), punto: punto.clone() });
        }
        r.omega = vAdelante / r.radio;
        let mando = Math.max(-1, Math.min(1, acel + (this.conDireccion ? 0 : girar * DIFERENCIAL_GIRO * r.lado)));
        if (Math.abs(r.omega) >= omegaMax && Math.sign(r.omega) === Math.sign(mando)) mando = 0;
        enContacto.push({ r, cuerpoApoyo, salida, arriba, punto, normal: golpe.normal, friccion: golpe.friccion, adelante, izquierda, vAdelante, vLateral: vPunto.dot(izquierda), carga, frenar, girar, mando, ...(guiaN !== undefined ? { guiaN } : {}) });
        contactos.push({ cuerpo: r.cuerpo, punto: aV3(punto), normal: [golpe.normal.x, golpe.normal.y, golpe.normal.z] });
        r.compresion = compresion;
      } else {
        // F8: una rueda de tren apenas sobre el riel (menos que su pestaña) sigue sujeta de lado.
        if (guia && guia.pestanaToca) {
          const izq = guia.izquierda;
          const vLat = aVec(cuerpoApoyo.velocityAtPoint(v(ancla))).dot(izq);
          const f = fuerzaGuiaN(guia.desvioLateralM, vLat, r.masaRuedaKg, cond.gravedadMs2).fuerzaN;
          const cm = aVec(cuerpoApoyo.worldCom());
          impulsos.push({ cuerpo: cuerpoApoyo, impulso: izq.clone().multiplyScalar(f * dt), punto: ancla.clone().addScaledVector(arriba, Math.max(0, cm.clone().sub(ancla).dot(arriba))) });
        }
        // En el aire la rueda gira con el motor y se frena sola; el resorte se estira.
        const inercia = 0.5 * r.masaPropiaKg * r.radio * r.radio;
        if (this.transmision?.ruedas.has(r.uid)) enElAire.push({ r, frenar });
        const mando = Math.max(-1, Math.min(1, acel));
        const parMotor = mando !== 0 && potencia > 0 && Math.abs(r.omega) < omegaMax ? Math.min(1, Math.abs(mando) * compensarAcelerador) * Math.min(par / n, 1e9) : 0;
        if (parMotor > 0) r.omega += ((Math.sign(mando) * parMotor) / inercia) * dt;
        r.omega += (parTrenDe(r.uid) / inercia) * dt;
        r.parNm = parMotor + Math.abs(parTrenDe(r.uid));
        r.omega *= 1 - Math.min(1, (0.5 + 8 * Math.max(0, frenar)) * dt);
        r.compresion = 0;
        for (const tipo of ORDEN_FUERZAS_RUEDA) fuerzas.push({ pieza: r.uid, fuerza: [0, 0, 0], torque: [0, 0, 0], punto: aV3(ancla), tipo });
      }
      r.contacto = contacto;
      if (contacto) r.parNm = 0;
      r.giroRad += r.omega * dt;
    }

    this.empezarPropios(ordenesDe, reparto);
    if (this.transmision) this.pasoTransmision(this.transmision, ordenes, ordenesDe, reparto, enContacto, enElAire, muDe, fin);
    if (this.propios.hay) this.propios.terminarPaso(dt, (uid) => ordenesDe.get(uid)?.get('acelerar') ?? 0, this.velocidadMs);

    // Tracción: lo que pide el motor a cada rueda (par y potencia repartidos en partes iguales)...
    const pedida = new Map<Uid, number>();
    let pedidaTotal = 0;
    let cargaMotriz = 0;
    // F8 (BL-T8-ENGANCHE): las ruedas de tren guiadas llevan su propio montón. Sobre el riel no se gira con par distinto a cada lado (la curva la da la vía, `girar` vale 0),
    // así que el reparto en partes iguales del modo tanque no tiene razón de ser: se reparte según la carga de cada una, como un eje rígido. Sin esto, en una curva o en el
    // quiebre de una cuesta la rueda que lleva menos carga recibe lo mismo que las otras y pasa su agarre (el «111 %» del cierre de la tanda 3), aunque el tren entero no lo pase.
    let pedidaRiel = 0;
    let cargaRiel = 0;
    const enRiel = (c: { guiaN?: number }) => c.guiaN !== undefined;
    for (const c of enContacto) {
      let f = 0;
      if (c.mando !== 0 && potencia > 0) {
        const porRueda = Math.min(par / n, potencia / n / Math.max(Math.abs(c.r.omega), 1));
        f = (Math.sign(c.mando) * Math.min(1, Math.abs(c.mando) * compensarAcelerador) * porRueda) / c.r.radio;
      }
      pedida.set(c.r.uid, f);
      if (enRiel(c)) {
        pedidaRiel += f;
        if (f !== 0) cargaRiel += c.carga;
        continue;
      }
      pedidaTotal += f;
      if (f !== 0) cargaMotriz += c.carga;
    }
    // El par que llega por un camino de uniones no se reparte según la carga: es el de esa rueda (un eje rígido).

    // Pasada 2: fuerzas del neumático. Con dirección, la tracción total se reparte según la carga de cada rueda (así un carro
    // con el peso descentrado no se va de lado al acelerar); como tanque, cada rueda recibe lo suyo (par distinto a cada lado).
    // Lo que las fuerzas de todo el paso mueven al vehículo, como parte de lo que lo aceleran: Rapier las suma por partes dentro del paso, y las de las ruedas entran enteras al empezar.
    const partes = this.mundo.numSolverIterations;
    const medioPaso = (partes + 1) / (2 * partes);
    const sostieneMs2 = this.transmision ? enContacto.reduce((s, c) => s + c.carga, 0) / Math.max(1, this.ruedas.reduce((s, r) => s + r.masaRuedaKg, 0)) : 0;
    for (const c of enContacto) {
      const { r, cuerpoApoyo, salida, arriba, punto, adelante, izquierda } = c;
      const propia = pedida.get(r.uid) ?? 0;
      const porCable = enRiel(c)
        ? cargaRiel > 0 && propia !== 0
          ? (pedidaRiel * c.carga) / cargaRiel
          : propia
        : this.conDireccion && cargaMotriz > 0 && propia !== 0
          ? (pedidaTotal * c.carga) / cargaMotriz
          : propia;
      let traccionPedida = porCable + parTrenDe(r.uid) / r.radio;
      let frenoPedido = (PAR_FRENO_NM / r.radio) * Math.max(0, Math.min(1, c.frenar));
      // F19 (D-172): el par de una rueda motriz ya trae descontado su freno (la llanta frena girando). Aquí se separa lo que frena, que nunca echa el vehículo hacia atrás, de lo que
      // empuja; y con la rueda trabada y casi parado, todo el freno, para que se quede quieto en una cuesta.
      const motriz = this.transmision?.salidaDe(r.uid);
      if (motriz) {
        const f = motriz.parNm / r.radio;
        const trabada = Math.abs(c.vAdelante) < PARADO_CON_FRENO_MS && Math.abs(motriz.giro * r.radio) < PARADO_CON_FRENO_MS;
        const frena = c.frenar > 0 && f * c.vAdelante < 0;
        if (!(c.frenar > 0 && trabada)) frenoPedido = frena ? Math.abs(f) : 0;
        if (!frena && !(c.frenar > 0 && trabada)) traccionPedida += f;
      }
      // F19: parado y frenado en una cuesta, el freno cuenta también lo que el peso y la suspensión (que empuja hacia arriba del chasis, algo cabeceado) lo moverían en este paso. Con solo
      // la velocidad que trae, bajaría unos 4 cm por segundo.
      const quieta = this.transmision && c.frenar > 0 && Math.abs(c.vAdelante) < PARADO_CON_FRENO_MS && (!motriz || Math.abs(motriz.giro * r.radio) < PARADO_CON_FRENO_MS);
      const cae = quieta ? (sostieneMs2 * arriba.dot(adelante) - medioPaso * cond.gravedadMs2 * adelante.y) * dt : 0;
      // F8: tampoco el tren motriz empuja hacia el final de la vía cuando está cerca.
      if (r.tren?.pos && ((traccionPedida > 0 && fin.adelante) || (traccionPedida < 0 && fin.atras))) traccionPedida = 0;
      const f = fuerzasNeumatico({
        vAdelanteMs: c.vAdelante + cae,
        // F8: la rueda de tren guiada no derrapa de lado: la sostiene la pestaña (`guiaN`), no el agarre.
        vLateralMs: c.guiaN !== undefined ? 0 : c.vLateral,
        // F19: con la corrección entera, un chasis angosto se mece de un lado al otro en cada paso, y un diferencial abierto pierde la fuerza en la rueda que en ese paso carga menos.
        ...(this.transmision ? { correccionLateral: 0.25 } : {}),
        cargaN: c.carga,
        mu: muDe(r) * c.friccion,
        factorLateral: r.deLado * (this.conDireccion && !r.delantera ? FACTOR_AGARRE_LATERAL_TRASERO : 1),
        traccionPedidaN: traccionPedida,
        frenoPedidoN: frenoPedido,
        masaRuedaKg: r.masaRuedaKg,
        dt,
        rodadura: COEF_RODADURA,
      });
      // Uso del agarre de esta rueda: lo que pide el motor sobre lo que deja μ × carga (D-35). Pasa de 1 si patina.
      if (c.guiaN !== undefined) {
        // BL-T8-CIERRE (BL-F8-VIVO 2): sobre el riel, la carga de una rueda salta un paso o dos en cada unión de tramos (la suspensión rebota en el quiebre) y el uso
        // de ese paso llegaba a 200–250 % sin que la rueda patinara de verdad. El uso que se publica de una rueda de tren guiada es el sostenido (filtro de primer
        // orden de `TAU_USO_RIEL_S`); la fuerza de cada paso sigue topada por su agarre como siempre.
        const crudo = Math.abs(traccionPedida) > 1 && c.carga > 0 ? Math.abs(traccionPedida) / (muDe(r) * c.friccion * c.carga) : 0;
        const antes = this.usoRiel.get(r.uid) ?? 0;
        const suave = antes + (crudo - antes) * Math.min(1, dt / TAU_USO_RIEL_S);
        this.usoRiel.set(r.uid, suave);
        if (suave > 0.01) sumarUso(r.uid, suave);
      } else {
        this.usoRiel.delete(r.uid);
        if (Math.abs(traccionPedida) > 1 && c.carga > 0) sumarUso(r.uid, Math.abs(traccionPedida) / (muDe(r) * c.friccion * c.carga));
      }
      salida.traccionN = f.traccionN;
      r.parNm = Math.abs(f.traccionN) * r.radio;
      salida.frenoN = f.frenoN;
      salida.rodaduraN = f.rodaduraN;
      salida.lateralN = c.guiaN ?? f.lateralN * (this.conDireccion || c.girar === 0 ? 1 : AGARRE_LATERAL_SIN_DIRECCION);
      salida.derrapa = f.derrapa;
      // La rueda patina si el agarre (μ × carga) no deja pasar lo que pide el motor: se publica con su cifra, sin frenar y sin romper (D-17).
      // El par de una rueda motriz ya viene recortado por el suelo: lo que se compara con el agarre es lo que le pide el motor (BL-T19-ARREGLOS, H4).
      if (motriz?.patina && c.frenar <= 0) {
        const capacidadNm = Math.abs(f.traccionN) * r.radio;
        const pedidoNm = Math.max(motriz.pideNm, capacidadNm);
        patinan.push({ uid: r.uid, tipo: 'rueda-patina', pedidoNm, capacidadNm });
        if (capacidadNm > 0) sumarUso(r.uid, pedidoNm / capacidadNm);
      }
      else if (this.plan && c.frenar <= 0 && Math.abs(traccionPedida) > 1 && Math.abs(f.traccionN) < Math.abs(traccionPedida) * 0.999) {
        patinan.push({ uid: r.uid, tipo: 'rueda-patina', pedidoNm: Math.abs(traccionPedida) * r.radio, capacidadNm: Math.abs(f.traccionN + f.frenoN + f.rodaduraN) * r.radio });
      }

      // Las fuerzas del neumático actúan a la altura del centro de masa (un poco menos las laterales): sin cabeceo exagerado.
      const cm = aVec(cuerpoApoyo.worldCom());
      const altura = Math.max(0, cm.clone().sub(punto).dot(arriba));
      const puntoLong = punto.clone().addScaledVector(arriba, altura * ALTURA_FUERZA_LONGITUDINAL);
      // F8: la pestaña empuja a la altura del centro de masa: el riel guía la curva sin volcar el tren (a mucha velocidad se sale por el tope de la pestaña, no vuelca).
      const puntoLat = punto.clone().addScaledVector(arriba, altura * (c.guiaN !== undefined ? 1 : ALTURA_FUERZA_LATERAL));
      const fLong = adelante.clone().multiplyScalar(f.traccionN + f.frenoN + f.rodaduraN);
      const fLat = izquierda.clone().multiplyScalar(salida.lateralN);
      const fSusp = arriba.clone().multiplyScalar(c.carga);
      // Los impulsos se aplican al terminar con todas las ruedas: cada una ve la velocidad del inicio del paso, no la que dejó la anterior.
      impulsos.push(
        { cuerpo: cuerpoApoyo, impulso: fSusp.clone().multiplyScalar(dt), punto },
        { cuerpo: cuerpoApoyo, impulso: fLong.clone().multiplyScalar(dt), punto: puntoLong },
        { cuerpo: cuerpoApoyo, impulso: fLat.clone().multiplyScalar(dt), punto: puntoLat },
      );
      const en = (vec: Vector3, tipo: NonNullable<FuerzaPieza['tipo']>): FuerzaPieza => ({ pieza: r.uid, fuerza: [vec.x, vec.y, vec.z], torque: [0, 0, 0], punto: aV3(punto), tipo });
      fuerzas.push(en(fSusp, 'suspension'), en(adelante.clone().multiplyScalar(f.traccionN), 'traccion'), en(adelante.clone().multiplyScalar(f.frenoN), 'freno'), en(fLat, 'lateral'));
    }

    for (const i of impulsos) i.cuerpo.applyImpulseAtPoint(v(i.impulso), v(i.punto), true);
    // F8 (BL-T8-ENGANCHE): los enganches entre creaciones del convoy (tiran, empujan o se sueltan).
    if (this.enganches.length > 0 && this.pasoEnganches(dt)) avisos.push('enganche-suelto');

    // F8: el estado del tren (HUD y «Falta fuerza») y el aviso de una rueda que salió de la vía (una vez, hasta que todas vuelven).
    if (this.via && this.ruedas.some((r) => r.tren)) {
      this.estadoTren = this.calcularEstadoTren(chasis, salidaRuedas);
      const fuera = this.ruedas.some((r) => r.tren?.motivo === 'fuera-de-via');
      if (fuera && !this.fueraAvisado) avisos.push('fuera-de-via');
      this.fueraAvisado = fuera;
    }

    // F19: cuánto se le exige a cada pieza de la transmisión. El acople no: cuando patina va al 100 % y no le pasa nada.
    for (const x of this.transmision?.telemetria ?? []) for (const u of x.usos) if (u.papel !== 'acople') sumarUso(u.pieza, u.uso);

    // Telemetría del tren: lo que limita y lo que se detuvo. Un aviso sale una vez, cuando el límite empieza.
    this.limitesPaso = [...(tren?.limites ?? []), ...patinan];
    this.usoPaso = uso;
    this.sinCombustiblePaso = [...(tren?.sinCombustible ?? []), ...[...(this.transmision?.motores ?? []), ...this.propios.sueltos.map((m) => m.uid)].filter((uid) => reparto.fraccionesCombustible?.[uid] === 0)];
    this.sinCaminoPaso = tren?.sinCamino ?? [];
    const claves = new Set(this.limitesPaso.map((l) => `${l.tipo}:${l.uid}`));
    const nuevos = new Set<AvisoFisica>();
    for (const l of this.limitesPaso) if (!this.limitesAvisados.has(`${l.tipo}:${l.uid}`)) nuevos.add(l.tipo);
    avisos.push(...nuevos);
    this.limitesAvisados = claves;

    // Sin ruedas delanteras que giren, el carro gira como un tanque: un torque de guiñada ayuda al par distinto de cada lado.
    if (!this.conDireccion && algunaEnSuelo && girarTotal !== 0 && this.ruedas.length > 0) {
      const g = girarTotal / this.ruedas.length;
      const rot = chasis.rotation();
      const arriba = ARRIBA.clone().applyQuaternion(new Quaternion(rot.x, rot.y, rot.z, rot.w));
      chasis.applyTorqueImpulse(v(arriba.multiplyScalar(-g * AYUDA_GIRO_NM_POR_KG * this.masaTotal * dt)), true);
    }

    // Cohete: empuje de cada propulsor con energía, y el aire sobre el cuerpo, los conos y las aletas.
    // F13: el medio donde está el centro de masa (aire o agua, `densidadMedioEn`): un cohete que se hunde frena como en el agua.
    const rhoCohete = this.aguas.length > 0 ? densidadMedioEn(aV3(com), this.mundoAgua(cond.gravedadMs2), cond.densidadAireKgM3) : cond.densidadAireKgM3;
    if (this.cohete) this.aplicarCohete(ordenes, reparto, rhoCohete, fuerzas);

    // Arrastre: ½·ρ·Cd·A·v², contra la velocidad (D-9). Un cohete lo calcula aparte, por pieza (arriba).
    const vel = velChasis;
    const rapidez = rapidezChasis;
    if (!this.cohete && rapidez > 0.01 && this.cdA > 0) {
      const f = vel.clone().normalize().multiplyScalar(-0.5 * cond.densidadAireKgM3 * this.cdA * rapidez * rapidez);
      chasis.applyImpulse(v(f.clone().multiplyScalar(dt)), true);
      fuerzas.push({ pieza: this.cuerpos[this.chasis]!.piezas[0]!, fuerza: [f.x, f.y, f.z], torque: [0, 0, 0], punto: aV3(com) });
    }

    // Aletas de un vehículo de tierra y actuadores (D-39): el aire sobre cada aleta usa la orientación real de su cuerpo en este paso,
    // y los actuadores llevan lo que mueven al objetivo con la carga (peso y aire) ya conocida.
    if (this.aletasTierra.length > 0) this.aplicarAletasTierra(cond.densidadAireKgM3, fuerzas, cond.gravedadMs2);
    const avisosActuador = this.actuadores ? this.actuadores.avanzar(ordenes, reparto, this.aire, cond.gravedadMs2, dt) : [];
    for (const a of avisosActuador) if (!avisos.includes(a.aviso)) avisos.push(a.aviso);

    if (this.acoples) this.acoples.aplicar(dt, cond.gravedadMs2);
    if (this.combustion) this.aplicarCombustion(dt, ordenesDe, reparto);
    // F13 (BL-T13-CIERRE-A): el agua y las hélices, antes del paso (impulsos de este paso, como las ruedas).
    let potenciaHelices = 0;
    if (this.f13) {
      this.aplicarAgua(dt, cond.gravedadMs2, avisos);
      potenciaHelices = this.aplicarHelices(dt, ordenes, reparto, parTrenDe, avisos);
    }
    // F13 (pedido de BL-MJ-9): la potencia mecánica de los motores, par × ω de las ruedas motrices y de las hélices.
    this.potenciaMotorW = (this.transmision?.potenciaW ?? 0) + potenciaHelices + this.ruedas.reduce((suma, r) => suma + ((this.motrizPaso.has(r.uid) && !this.transmision?.ruedas.has(r.uid)) || parTrenDe(r.uid) !== 0 ? Math.abs(r.parNm * r.omega) : 0), 0);
    const t0 = performance.now();
    // F12: la lona empuja con los contactos del paso anterior y los cinemáticos van a donde deben estar al final de este paso (antes de `step`).
    this.cintas?.antesDelPaso();
    this.objetos?.antesDelPaso(PASO_FISICA_S);
    this.mundo.step(this.eventos ?? undefined);
    this.objetos?.despuesDelPaso();
    // F13 (BL-T13-CIERRE-B): los golpes de este paso; lo que se suelta pasa a su propio cuerpo antes de leer las poses.
    if (this.eventos) this.pasoDano(dt, avisos);
    if (this.vigia) this.vigilarArticulaciones(this.vigia, dt);
    if (this.cintas && this.noArrastra) this.noArrastra.seguir(this.cintas.lecturas(), PASO_FISICA_S);
    const ms = performance.now() - t0;
    this.paso++;

    // Fallos: explosión numérica o fuera del mapa → reaparece con aviso.
    const nv = chasis.linvel();
    const np = chasis.worldCom();
    const rap = Math.hypot(nv.x, nv.y, nv.z);
    if (!Number.isFinite(rap) || rap > (this.cohete ? VELOCIDAD_EXPLOSION_COHETE_MS : VELOCIDAD_EXPLOSION_MS)) {
      avisos.push('reaparicion-explosion');
      this.reaparecerVehiculo();
    } else if (Math.hypot(np.x, np.z) > this.escenario.limites.radioM || np.y < this.escenario.limites.alturaMinM) {
      avisos.push('reaparicion-borde');
      this.reaparecerVehiculo();
    } else {
      this.colocarRuedas();
    }
    if (ms > PASO_FISICA_S * 1000 * 0.5) avisos.push('paso-lento');
    this.girarArmados(reparto);
    this.guardarPoses();
    return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(ms), avisos, ruedas: salidaRuedas, avisosActuador };
  }


  /**
   * El aire sobre las aletas de un vehículo de tierra (el alerón de `RD-20`): la fuerza lateral contra la parte de la velocidad que cruza la placa
   * (½·ρ·CN·A·|v|·v_n) y, de canto, un arrastre contra la velocidad. La normal sale del cuerpo en que va la aleta, girado como esté en ESTE paso:
   * una aleta sobre una bisagra con motor, plegada casi no frena y desplegada sí. Cada fuerza se aplica en el punto de la aleta y queda anotada
   * como carga del actuador que la mueve.
   */
  private aplicarAletasTierra(rhoAire: number, fuerzas: FuerzaPieza[], g = GRAVEDAD_REF): void {
    if (rhoAire <= 0) return;
    const dt = PASO_FISICA_S;
    // F13 (pedido de BL-T13-AGUA): cada aleta lee el medio donde está (`densidadMedioEn`): sumergida, es un timón.
    const agua = this.aguas.length > 0 ? this.mundoAgua(g) : null;
    for (const a of this.aletasTierra) {
      const id = this.cuerpoDePieza.get(a.uid);
      const cuerpo = id === undefined ? undefined : this.cuerpos[id]?.cuerpo;
      if (!cuerpo) continue;
      const qr = cuerpo.rotation();
      const q = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const punto = a.posLocal.clone().applyQuaternion(q).add(aVec(cuerpo.translation()));
      const normal = a.normalLocal.clone().applyQuaternion(q).normalize();
      const rho = agua ? densidadMedioEn(aV3(punto), agua, rhoAire) : rhoAire;
      const vp = aVec(cuerpo.velocityAtPoint(v(punto)));
      const rapidez = vp.length();
      if (rapidez < 0.01) continue;
      const lateral = normal.clone().multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * rapidez * vp.dot(normal));
      const canto = vp.clone().multiplyScalar(-0.5 * rho * a.cdCanto * a.areaM2 * rapidez);
      const f = lateral.add(canto);
      // Un impulso nunca quita más cantidad de movimiento de la que lleva el cuerpo.
      const tope = (cuerpo.mass() * rapidez) / dt;
      if (f.length() > tope && tope > 0) f.multiplyScalar(tope / f.length());
      cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      this.aire.push({ cuerpo: cuerpo.handle, fuerza: f.clone(), punto });
      fuerzas.push({ pieza: a.uid, fuerza: [f.x, f.y, f.z], torque: [0, 0, 0], punto: aV3(punto), tipo: 'arrastre' });
    }
  }

  /** Pone el vehículo en marcha a esta velocidad (todos sus cuerpos, en m/s, marco del mundo): para pruebas y para el banco. */
  fijarVelocidad(vel: Vec3): void {
    for (const c of this.cuerpos) if (c.cuerpo.isDynamic()) c.cuerpo.setLinvel(v(vel), true);
    this.velAnterior.set(vel[0], vel[1], vel[2]);
  }

  /** Inercia de cabeceo y de guiñada con las piezas como masas puntuales alrededor del centro de masa (lo justo para el control arcade). */
  private calcularInerciaDeControl(dc: DatosCohete): void {
    const piezas = this.grafo.piezas.flatMap((p) => {
      const d = this.def(p.tipo);
      return d ? [{ m: masaPiezaKg(d, p), r: centroDePieza(d, p) }] : [];
    });
    const masa = piezas.reduce((s, x) => s + x.m, 0);
    if (masa <= 0) return;
    const centro = piezas.reduce((c, x) => c.addScaledVector(x.r, x.m), new Vector3()).divideScalar(masa);
    const alrededor = (eje: Vector3) => piezas.reduce((s, x) => {
      const r = x.r.clone().sub(centro);
      return s + x.m * (r.lengthSq() - r.dot(eje) ** 2);
    }, 0);
    const guinada = new Vector3().crossVectors(new Vector3(1, 0, 0), dc.ejeLocal);
    if (guinada.lengthSq() < 1e-6) guinada.set(0, 0, 1);
    this.inerciaCabeceo = Math.max(1, alrededor(new Vector3(1, 0, 0)));
    this.inerciaGuinada = Math.max(1, alrededor(guinada.normalize()));
  }

  /**
   * Fuerzas del cohete en un paso (contrato `fuerzas-de-piezas`):
   * - por propulsor: empuje en N a lo largo de su eje (girado por cabeceo y guiñada), solo con energía; `tipo: 'empuje'`;
   * - por cono, aleta y cuerpo: arrastre del aire (½·ρ·CdA·v²) y, en las aletas y el cuerpo, la fuerza lateral que alinea el cohete
   *   con su velocidad; `tipo: 'arrastre'`. El torque de cada fuerza sale de su brazo respecto del centro de masa.
   * Todo se aplica como impulso en el punto de la pieza: el torque que estabiliza (o desestabiliza) sale de la física, no de un truco.
   */
  private aplicarCohete(ordenes: OrdenesPiezas, reparto: RepartoEnergia, rho: number, fuerzas: FuerzaPieza[]): void {
    const dc = this.cohete!;
    const dt = PASO_FISICA_S;
    const principal = this.cuerpos[this.chasis];
    if (!principal) return;
    const com = aVec(principal.cuerpo.worldCom());
    const cuerpoDe = (uid: Uid) => this.cuerpos[this.cuerpoDePieza.get(uid) ?? -1]?.cuerpo;
    const registrar = (pieza: Uid, f: Vector3, punto: Vector3, tipo: 'empuje' | 'arrastre') => {
      const torque = new Vector3().crossVectors(punto.clone().sub(com), f);
      fuerzas.push({ pieza, fuerza: [f.x, f.y, f.z], torque: [torque.x, torque.y, torque.z], punto: aV3(punto), tipo });
    };
    const mundoDe = (cuerpo: RAPIER.RigidBody, local: Vector3) => {
      const qr = cuerpo.rotation();
      return local.clone().applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w)).add(aVec(cuerpo.translation()));
    };
    const rotarA = (cuerpo: RAPIER.RigidBody, local: Vector3) => {
      const qr = cuerpo.rotation();
      return local.clone().applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w));
    };

    // Empuje de cada propulsor: lo mandado (0 a 1), sin pasarse de lo que se pidió a la red, por la fracción que la red repartió: sin energía, 0.
    const mando = new Map<Uid, { cabeceo: number | null; guinada: number | null }>();
    for (const o of ordenes.ordenes) {
      if (o.tipo !== 'cabeceo' && o.tipo !== 'guinada') continue;
      const m = mando.get(o.pieza) ?? { cabeceo: null, guinada: null };
      const i = Math.max(-1, Math.min(1, o.intensidad));
      if (o.tipo === 'cabeceo') m.cabeceo = i;
      else m.guinada = i;
      mando.set(o.pieza, m);
    }
    const empujes = dc.propulsores.map((pr) => {
      const orden = ordenes.ordenes.find((o) => o.pieza === pr.uid && o.tipo === 'empujar');
      const nivel = orden ? Math.min(Math.max(0, orden.intensidad), pr.consumoW > 0 ? Math.max(0, orden.demandaW) / pr.consumoW : 0) : 0;
      return pr.empujeN * nivel * Math.max(0, Math.min(1, reparto.fracciones[pr.uid] ?? 0));
    });

    // Control (cabeceo y guiñada), arcade: el mando pide una velocidad de giro y el empuje se orienta (hasta el tope del cardán de cada
    // propulsor) para llevar el giro hasta ella; con el mando suelto, frena el giro. Sin empuje no hay control: el torque sale del empuje.
    const qPrincipal = principal.cuerpo.rotation();
    const rotacion = new Quaternion(qPrincipal.x, qPrincipal.y, qPrincipal.z, qPrincipal.w);
    const omega = aVec(principal.cuerpo.angvel());
    const ejeCabeceo = new Vector3(1, 0, 0).applyQuaternion(rotacion);
    const ejeGuinada = new Vector3().crossVectors(new Vector3(1, 0, 0), dc.ejeLocal);
    if (ejeGuinada.lengthSq() < 1e-6) ejeGuinada.set(0, 0, 1);
    ejeGuinada.normalize().applyQuaternion(rotacion);
    const brazos = dc.propulsores.map((pr, i) => {
      const cuerpo = cuerpoDe(pr.uid);
      if (!cuerpo) return 0;
      const dir = rotarA(cuerpo, pr.dirLocal);
      return mundoDe(cuerpo, pr.posLocal).sub(com).dot(dir); // distancia a lo largo del eje desde el centro de masa; negativa si el propulsor va detrás
    });
    const giro = (tipo: 'cabeceo' | 'guinada', eje: Vector3, inercia: number): number => {
      let topeNm = 0;
      let pedido = 0;
      let n = 0;
      dc.propulsores.forEach((pr, i) => {
        const c = mando.get(pr.uid)?.[tipo];
        if (c === null || c === undefined) return;
        topeNm += empujes[i]! * Math.abs(brazos[i]!) * Math.sin(pr.cardanRad);
        pedido += c;
        n++;
      });
      if (n === 0 || topeNm <= 0) return 0;
      const deseada = (pedido / n) * VELOCIDAD_GIRO_CONTROL_RAD_S;
      const necesario = (inercia * (deseada - omega.dot(eje))) / RESPUESTA_CONTROL_S;
      return Math.max(-1, Math.min(1, necesario / topeNm));
    };
    const fCabeceo = giro('cabeceo', ejeCabeceo, this.inerciaCabeceo);
    const fGuinada = giro('guinada', ejeGuinada, this.inerciaGuinada);

    dc.propulsores.forEach((pr, i) => {
      const cuerpo = cuerpoDe(pr.uid);
      if (!cuerpo) return;
      const m = mando.get(pr.uid);
      // Un propulsor detrás del centro de masa gira la nariz hacia donde empuja hacia el lado contrario; delante, al revés.
      const signo = (brazos[i] ?? 0) <= 0 ? 1 : -1;
      const cabeceo = m?.cabeceo === null || m?.cabeceo === undefined ? 0 : fCabeceo * signo;
      const guinada = m?.guinada === null || m?.guinada === undefined ? 0 : fGuinada * signo;
      const dir = rotarA(cuerpo, direccionEmpuje(pr.dirLocal, cabeceo, guinada, pr.cardanRad));
      const f = dir.multiplyScalar(empujes[i]!);
      const punto = mundoDe(cuerpo, pr.posLocal);
      if (empujes[i]! > 0) cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      registrar(pr.uid, f, punto, 'empuje');
    });
    if (rho <= 0) return;

    // Aire: contra la velocidad del punto de cada pieza. Un impulso nunca quita más cantidad de movimiento de la que lleva la velocidad.
    const masa = this.masaTotal;
    const aplicar = (cuerpo: RAPIER.RigidBody, pieza: Uid, f: Vector3, punto: Vector3, vRef: number) => {
      const tope = (masa * Math.abs(vRef)) / dt;
      if (f.length() > tope && tope > 0) f.multiplyScalar(tope / f.length());
      cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      registrar(pieza, f, punto, 'arrastre');
    };
    const principalCuerpo = principal.cuerpo;
    const eje = rotarA(principalCuerpo, dc.ejeLocal).normalize();
    const velEnEje = (cuerpo: RAPIER.RigidBody, punto: Vector3) => {
      const vp = aVec(cuerpo.velocityAtPoint(v(punto)));
      return { vp, ax: vp.dot(eje) };
    };

    // Cuerpo: arrastre de frente en el centro de masa y fuerza lateral en el centro de presión (la caja del cuerpo, sin aletas).
    const piezaCuerpo = principal.piezas[0]!;
    {
      const { vp, ax } = velEnEje(principalCuerpo, com);
      const fAx = eje.clone().multiplyScalar(-0.5 * rho * cdACuerpoM2(dc) * Math.abs(ax) * ax);
      if (cdACuerpoM2(dc) > 0) aplicar(principalCuerpo, piezaCuerpo, fAx, com, ax);
      const cp = mundoDe(principalCuerpo, dc.cpLocal);
      const v2 = velEnEje(principalCuerpo, cp);
      const lat = v2.vp.clone().addScaledVector(eje, -v2.ax);
      const vl = lat.length();
      if (vl > 1e-3 && dc.areaLateralM2 > 0) aplicar(principalCuerpo, piezaCuerpo, lat.multiplyScalar(-0.5 * rho * CN_CUERPO * dc.areaLateralM2 * vl), cp, vl);
      void vp;
    }
    for (const c of dc.conos) {
      const cuerpo = cuerpoDe(c.uid);
      if (!cuerpo) continue;
      const punto = mundoDe(cuerpo, c.posLocal);
      const { ax } = velEnEje(cuerpo, punto);
      aplicar(cuerpo, c.uid, eje.clone().multiplyScalar(-0.5 * rho * cdAConoM2(c) * Math.abs(ax) * ax), punto, ax);
    }
    for (const a of dc.aletas) {
      const cuerpo = cuerpoDe(a.uid);
      if (!cuerpo) continue;
      const punto = mundoDe(cuerpo, a.posLocal);
      const normal = rotarA(cuerpo, a.normalLocal).normalize();
      const { vp, ax } = velEnEje(cuerpo, punto);
      // Fuerza lateral: contra la parte de la velocidad que cruza la placa, y proporcional al ángulo (como una aleta de verdad:
      // ½·ρ·CN·A·|v|·v_n). Así, con el cohete apenas torcido, ya empuja de vuelta. Arrastre de canto: contra la parte a lo largo del eje.
      const vn = vp.dot(normal);
      const lateral = normal.clone().multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * vp.length() * vn);
      const canto = eje.clone().multiplyScalar(-0.5 * rho * cdAAletaM2(a) * Math.abs(ax) * ax);
      aplicar(cuerpo, a.uid, lateral.add(canto), punto, vp.length());
    }
  }

  /**
   * F8 (BL-T8-VIA): la guía de una rueda de tren en este paso. Sigue la vía desde donde estaba (`seguirEnVia`), apoya la rueda en el plano de su riel y mide su desvío.
   * null si salió de la vía (más lejos del riel que `TOLERANCIA_ANCHO_M`, o más alta que su pestaña): entonces rueda en el suelo como cualquier rueda.
   */
  private guiaDeRueda(
    r: RuedaFisica,
    ancla: Vector3,
    arriba: Vector3,
    q: Quaternion,
    t: Vector3,
  ): {
    golpe: { d: number; normal: Vector3; friccion: number };
    adelante: Vector3;
    izquierda: Vector3;
    desvioLateralM: number;
    pestanaToca: boolean;
    sobranteFinM: number;
    haciaAfuera: Vector3;
  } | null {
    const g = r.tren!;
    const via = this.via!;
    const centro = r.posLocal.clone().applyQuaternion(q).add(t);
    const seg = seguirEnVia(via, g.pos!, [centro.x, centro.y, centro.z]);
    if (!seg) {
      g.enVia = false;
      g.motivo = 'sin-via';
      return null;
    }
    // Una rueda muy lejos de la vía (descarrilada) deja de seguirla: su posición queda donde salió.
    const lejos = Math.hypot(...([0, 1, 2] as const).map((i) => [centro.x, centro.y, centro.z][i]! - seg.muestra.posicion[i]!)) > 2;
    if (lejos) {
      g.enVia = false;
      g.motivo = 'fuera-de-via';
      return null;
    }
    if (g.enVia) g.recorridoM += Math.abs(seg.avanceM);
    g.pos = seg.posicion;
    const tangente = new Vector3(...seg.muestra.tangente);
    const adelanteCuerpo = new Vector3(0, 0, 1).applyQuaternion(q);
    const adelante = tangente.clone().multiplyScalar(tangente.dot(adelanteCuerpo) >= 0 ? 1 : -1);
    g.tangente = [adelante.x, adelante.y, adelante.z];
    const abajo = arriba.clone().negate();
    const k = contactoConRiel(muestraSuavizada(via, seg.posicion, seg.muestra), g.lado, [ancla.x, ancla.y, ancla.z], [abajo.x, abajo.y, abajo.z]);
    // Se sale de la vía si queda de lado más lejos que la tolerancia. Más alta que su pestaña (en el quiebre de una cuesta, por ejemplo) sigue sobre su riel,
    // pero ya no la sujeta de lado (`pestanaToca`); si en el aire se corre más allá de la tolerancia, se sale.
    const alturaSobreRielM = k ? k.d - (r.recorrido + r.radio) : Infinity;
    if (!k || !ruedaEnRiel(k.desvioLateralM, 0, g.alturaPestanaM)) {
      if (k) g.desvioLateralM = k.desvioLateralM;
      g.enVia = false;
      g.motivo = 'fuera-de-via';
      return null;
    }
    g.desvioLateralM = k.desvioLateralM;
    const haciaFuera: 1 | -1 = seg.sobranteM >= 0 ? 1 : -1;
    const enFinal = Math.abs(seg.sobranteM) > 1e-3 && esFinal(via, seg.posicion, haciaFuera);
    if (enFinal) {
      g.enVia = false;
      g.motivo = motivoDeFinal(via, seg.posicion, this.haciaSinGuia);
    } else {
      g.enVia = true;
      delete g.motivo;
    }
    return {
      golpe: { d: k.d, normal: new Vector3(...k.normal), friccion: 1 },
      adelante,
      izquierda: new Vector3(...seg.muestra.izquierda),
      desvioLateralM: k.desvioLateralM,
      pestanaToca: alturaSobreRielM <= g.alturaPestanaM,
      sobranteFinM: enFinal ? Math.abs(seg.sobranteM) : 0,
      haciaAfuera: tangente.clone().multiplyScalar(haciaFuera),
    };
  }

  /**
   * F8: ¿hay un final de vía (o un tramo que no guía) cerca, adelante o atrás de la marcha? Se mira lo que el tren necesita para frenar a su velocidad
   * (`distanciaParaFrenarM`) desde cada rueda de tren sobre la vía. `frenar`: va hacia ese final.
   */
  private finCerca(chasis: RAPIER.RigidBody, g: number): { adelante: boolean; atras: boolean; frenar: boolean; cerca: boolean } {
    const nada = { adelante: false, atras: false, frenar: false, cerca: false };
    if (!this.via) return nada;
    // F9 (BL-T9-VIA): solo las ruedas del tren que se maneja y de lo enganchado a él; un vagón suelto que quedó cerca de un final no hace frenar a la locomotora.
    const cadena = this.cadenaManejada();
    const ruedas = this.ruedas.filter((r) => r.tren?.pos && r.tren.motivo !== 'fuera-de-via' && (!cadena || cadena.has(this.creacionDe.get(r.uid) ?? '')));
    if (ruedas.length === 0) return nada;
    const qr = chasis.rotation();
    const vF = aVec(chasis.linvel()).dot(new Vector3(0, 0, 1).applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w)));
    const mu = Math.min(...ruedas.map((r) => r.mu));
    const frenada = distanciaParaFrenarM(Math.abs(vF), mu, g);
    // Se mira desde la rueda más adelantada (hacia adelante) y desde la más atrasada (hacia atrás), medidas a lo largo del chasis: dos búsquedas por paso.
    const adelanteChasis = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w));
    const avance = (r: RuedaFisica) => {
      const c = this.cuerpos[r.chasis]!.cuerpo;
      const q = c.rotation();
      return r.posLocal.clone().applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(aVec(c.translation())).dot(adelanteChasis);
    };
    const orden = ruedas.map((r) => ({ r, z: avance(r) })).sort((a, b) => a.z - b.z);
    const finAdelante = finDentroDe(this.via, orden[orden.length - 1]!.r.tren!.pos!, 1, vF > 0 ? frenada : MARGEN_FIN_M);
    const finAtras = finDentroDe(this.via, orden[0]!.r.tren!.pos!, -1, vF < 0 ? frenada : MARGEN_FIN_M);
    const frenar = (!!finAdelante && vF > 0.05) || (!!finAtras && vF < -0.05);
    const hacia = vF >= 0 ? (finAdelante ?? finAtras) : (finAtras ?? finAdelante);
    if (hacia) this.motivoFin = motivoDeFinal(this.via, hacia, this.haciaSinGuia) === 'tramo-sin-guia' ? 'tramo-sin-guia' : 'fin-de-via';
    // El aviso se rearma solo cuando el tren queda más lejos del final que su distancia de frenada más `REARME_AVISO_FIN_M` (si no, al frenar en el borde de esa distancia se repetiría cada pocos pasos).
    const cerca =
      !!finAdelante ||
      !!finAtras ||
      (this.finAvisado &&
        (!!finDentroDe(this.via, orden[orden.length - 1]!.r.tren!.pos!, 1, (vF > 0 ? frenada : MARGEN_FIN_M) + REARME_AVISO_FIN_M) ||
          !!finDentroDe(this.via, orden[0]!.r.tren!.pos!, -1, (vF < 0 ? frenada : MARGEN_FIN_M) + REARME_AVISO_FIN_M)));
    return { adelante: !!finAdelante, atras: !!finAtras, frenar, cerca };
  }

  /** F8: el tren en este paso (`Telemetria.tren`): pendiente bajo el chasis en su marcha, tracción de sus ruedas de tren motrices, masa y ruedas en la vía. */
  private calcularEstadoTren(chasis: RAPIER.RigidBody, salidas: FuerzasRueda[]): EstadoTren {
    const trenes = this.ruedas.filter((r) => r.tren);
    const bajo = trenes.filter((r) => r.chasis === this.chasis && r.tren!.pos && r.tren!.motivo !== 'fuera-de-via');
    const qr = chasis.rotation();
    const vF = aVec(chasis.linvel()).dot(new Vector3(0, 0, 1).applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w)));
    let pendiente = 0;
    if (bajo.length > 0) {
      // F9 (BL-T9-VIA, D20): la pendiente de la vía bajo el centro de la creación (como dice `EstadoTren.pendientePct`), la del tramo exacto, sin suavizar: es la misma
      // cifra que el chip del tramo («Pendiente 12,5 %») mientras el centro del tren está sobre él. Antes era la media de las tangentes de las ruedas, que daba 6,2 %
      // con la mitad del tren en la cuesta. Se sigue la vía desde la rueda guiada más cercana al centro del chasis hasta el centro.
      const centro = aVec(chasis.worldCom());
      const adelante = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w));
      const enMundo = (r: RuedaFisica) => {
        const c = this.cuerpos[r.chasis]!.cuerpo;
        const q = c.rotation();
        return r.posLocal.clone().applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(aVec(c.translation()));
      };
      const cerca = bajo.map((r) => ({ r, d: enMundo(r).distanceToSquared(centro) })).sort((a, b) => a.d - b.d)[0]!.r;
      const seg = this.via ? seguirEnVia(this.via, cerca.tren!.pos!, [centro.x, centro.y, centro.z]) : null;
      const t = seg ? new Vector3(...seg.muestra.tangente) : bajo.reduce((acc, r) => acc.add(new Vector3(...r.tren!.tangente)), new Vector3());
      if (t.dot(adelante) < 0) t.multiplyScalar(-1);
      pendiente = pendientePct([t.x, t.y, t.z]) * (vF < -0.1 ? -1 : 1);
    }
    const porUid = new Map(salidas.map((s) => [s.pieza, s]));
    const traccion = trenes.filter((r) => this.motrizPaso.has(r.uid)).reduce((suma, r) => suma + (porUid.get(r.uid)?.traccionN ?? 0) + (porUid.get(r.uid)?.frenoN ?? 0), 0);
    return {
      pendientePct: Number.isFinite(pendiente) ? pendiente : 0,
      traccionN: traccion,
      masaTotalKg: this.masaEnganchadaKg(),
      ruedasEnVia: trenes.filter((r) => r.tren!.enVia).length,
      ruedasTren: trenes.length,
    };
  }

  /** F8: la guía de cada rueda de tren (`Telemetria.ruedasTren`). */
  private guiasRuedasTren(): GuiaRuedaTren[] {
    return this.ruedas
      .filter((r) => r.tren)
      .map((r) => {
        const g = r.tren!;
        const creacion = this.creacionDe.get(r.uid);
        return {
          uid: r.uid,
          ...(creacion !== undefined && creacion !== this.escenario.convoy?.creaciones[0]?.id ? { creacion } : {}),
          tramo: g.pos?.tramo ?? null,
          distanciaM: g.pos?.distanciaM ?? 0,
          recorridoM: g.recorridoM,
          desvioLateralM: g.desvioLateralM,
          enVia: g.enVia,
          ...(g.enVia ? {} : { motivo: g.motivo ?? 'sin-via' }),
        };
      });
  }

  /** Pone cada rueda de rayo donde la dejan la suspensión, la dirección y su giro (el dibujo lee estos cuerpos). */
  private colocarRuedas(): void {
    for (const r of this.ruedas) {
      const apoyo = this.cuerpos[r.chasis]?.cuerpo;
      const rueda = this.cuerpos[r.cuerpo]?.cuerpo;
      if (!apoyo || !rueda) continue;
      const t = aVec(apoyo.translation());
      const qr = apoyo.rotation();
      const qApoyo = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const centro = r.posLocal.clone().addScaledVector(ARRIBA, r.compresion - r.compresionReposo).applyQuaternion(qApoyo).add(t);
      const qRueda = qApoyo
        .clone()
        .multiply(new Quaternion().setFromAxisAngle(ARRIBA, r.volanteRad))
        .multiply(new Quaternion().setFromAxisAngle(r.eje, r.giroRad));
      const origen = centro.sub(r.posLocal.clone().applyQuaternion(qRueda));
      rueda.setTranslation(v(origen), false);
      rueda.setRotation({ x: qRueda.x, y: qRueda.y, z: qRueda.z, w: qRueda.w }, false);
    }
  }

  private estado(fuerzas: FuerzaPieza[], contactos: Contacto[]): EstadoFisico {
    const cuerpos: EstadoCuerpo[] = this.cuerpos.map((c) => {
      const t = c.cuerpo.translation();
      const r = c.cuerpo.rotation();
      return {
        id: c.id,
        piezas: c.piezas,
        posicion: aV3(t),
        rotacion: [r.x, r.y, r.z, r.w],
        velocidadLineal: aV3(c.cuerpo.linvel()),
        velocidadAngular: aV3(c.cuerpo.angvel()),
      };
    });
    return { paso: this.paso, tiempoS: this.paso * PASO_FISICA_S, cuerpos, fuerzas, contactos };
  }

  /** F6 tanda 3 (D-63): aplica el empuje de la combustión de los motores armados (fuerza sobre cada pistón, o par medio sobre el cigüeñal a mucho giro). */
  private aplicarCombustion(dt: number, ordenesDe: Map<Uid, Map<string, number>>, reparto: RepartoEnergia): void {
    const cuerpo = (pieza: Uid) => {
      const i = this.cuerpoDePieza.get(pieza);
      return i === undefined ? undefined : this.cuerpos[i]?.cuerpo;
    };
    const pose = (pieza: Uid): PoseCuerpo | undefined => {
      const c = cuerpo(pieza);
      if (!c) return undefined;
      const t = c.translation();
      const r = c.rotation();
      const w = c.angvel();
      return { posicion: new Vector3(t.x, t.y, t.z), rotacion: new Quaternion(r.x, r.y, r.z, r.w), velAngular: new Vector3(w.x, w.y, w.z) };
    };
    const inercia = (pieza: Uid, eje: Vector3): number => {
      const c = cuerpo(pieza);
      if (!c) return 0;
      const i = c.principalInertia();
      const q = c.principalInertiaLocalFrame();
      const r = c.rotation();
      const l = eje.clone().applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w).multiply(new Quaternion(q.x, q.y, q.z, q.w)).invert());
      return i.x * l.x * l.x + i.y * l.y * l.y + i.z * l.z * l.z;
    };
    const empujes = this.combustion!.paso(
      dt,
      pose,
      (uid) => (this.giroArmados.de(uid)?.roto ? 0 : Math.max(0, ordenesDe.get(uid)?.get('acelerar') ?? 0)),
      (uid) => reparto.fraccionesCombustible?.[uid],
    );
    // Un cigüeñal liviano (un motor chico sin volante) no gana de golpe más giro del que el lazo sigue en un paso.
    const freno = new Map([...new Set(empujes.map((e) => e.motor))].map((uid) => [uid, this.combustion!.freno(uid, empujes, pose, inercia, dt)]));
    for (const e of empujes) {
      const c = cuerpo(e.pieza);
      if (!c) continue;
      const k = freno.get(e.motor)! * dt;
      if (e.fuerza && e.punto) c.applyImpulseAtPoint(v(new Vector3(...e.fuerza).multiplyScalar(k)), v(e.punto), true);
      if (e.par) c.applyTorqueImpulse(v(new Vector3(...e.par).multiplyScalar(k)), true);
    }
  }

  /** Lo que mide el banco (D-44): rpm, par en N·m y potencia en kW de cada actuador y de cada rueda motriz (la que recibe la orden de acelerar). */
  private ejesBanco(): NonNullable<Telemetria['ejesBanco']> {
    const ejes = this.actuadores ? this.actuadores.ejesBanco(PASO_FISICA_S) : [];
    for (const l of this.combustion?.lecturas() ?? []) ejes.push({ uid: l.uid, rpm: l.rpm, parNm: l.parNm, potenciaKW: l.potenciaKW });
    for (const r of this.ruedas) {
      if (!this.motrizPaso.has(r.uid)) continue;
      const omega = Math.abs(r.omega);
      ejes.push({ uid: r.uid, rpm: (omega * 60) / (2 * Math.PI), parNm: r.parNm, potenciaKW: (r.parNm * omega) / 1000 });
    }
    // F6: el cigüeñal de cada motor anclado solo, con el par que da el motor en este paso.
    for (const e of this.ejesMotor) ejes.push({ uid: e.uid, rpm: e.rpm, parNm: e.parMotorNm, potenciaKW: (e.parMotorNm * e.omegaRadS) / 1000 });
    return ejes;
  }

  /**
   * Las rpm del motor que más gira, en rpm (F5, sensor `rpm` de la lógica). Es una estimación desde el giro de las ruedas, que es lo que la física calcula:
   * un motor de cilindros con camino a las ruedas gira lo que su rueda por lo que multiplica el camino (`ganancia`); cualquier otro motor, lo que gira su rueda motriz (la que recibió la orden de acelerar).
   * Un motor que no mueve ninguna rueda da 0.
   */
  private rpmMotor(): number {
    const aRpm = (omega: number) => (Math.abs(omega) * 60) / (2 * Math.PI);
    const omegaDe = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
    // F17: con solo motores armados y ninguno en marcha (sin combustible o con una pieza suelta), las ruedas giran pero ningún motor.
    const sinCamino = this.giroArmados.motores.filter((m) => !this.vaSimulado(m));
    const parados = !this.otrosMotores && sinCamino.length > 0 && sinCamino.every((m) => m.rpm === 0);
    // F19: con todos los motores en transmisiones armadas, ninguna rueda dice sus vueltas: las dicen ellos.
    let mayor = parados || this.todoPorTransmision ? 0 : this.rpmRuedaMotriz();
    for (const uid of this.transmision?.motores ?? []) mayor = Math.max(mayor, this.transmision!.rpmDe(uid)!);
    for (const m of this.propios.sueltos) mayor = Math.max(mayor, m.rpm);
    for (const e of this.ejesMotor) mayor = Math.max(mayor, e.rpm);
    for (const h of this.helices) if (h.parMotorNm !== 0) mayor = Math.max(mayor, aRpm(h.omega));
    // F6 (D-63): el cigüeñal de un motor armado que gira en el banco o con «Mecanismos en vivo».
    for (const l of this.combustion?.lecturas() ?? []) mayor = Math.max(mayor, l.rpm);
    for (const m of this.plan?.motores ?? []) {
      if (m.ramas.length === 0 || this.giroArmados.de(m.uid)?.roto) continue;
      const omega = m.ramas.reduce((suma, r) => suma + Math.abs(omegaDe.get(r.rueda) ?? 0) * r.ganancia, 0) / m.ramas.length;
      mayor = Math.max(mayor, aRpm(omega));
    }
    return mayor;
  }

  private telemetria(ms: number): Telemetria {
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    if (!chasis) return { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: ms };
    const tren: Pick<Telemetria, 'limites' | 'usoCapacidad' | 'sinCombustible' | 'sinCamino' | 'actuadores' | 'ejesBanco' | 'escapesBanco' | 'rpmMotor' | 'dinamometro'> = {};
    if (this.actuadores) tren.actuadores = this.actuadores.estados(PASO_FISICA_S);
    if (this.escenario.banco) tren.ejesBanco = this.ejesBanco();
    if (this.escenario.banco && this.acoples && this.acoples.cuantosEscapes > 0) tren.escapesBanco = this.acoples.escapesBanco();
    if (this.dino && this.dinoActivo) {
      const e = this.dino.eje;
      tren.dinamometro = { uid: e.uid, cargaNm: e.cargaPedidaNm, rpm: e.rpm, parNm: e.parMotorNm, potenciaKW: (e.parMotorNm * e.omegaRadS) / 1000, curvaMedida: this.dino.curvaMedida() };
    }
    if (this.limitesPaso.length > 0) tren.limites = this.limitesPaso.map((l) => ({ ...l }));
    if (this.usoPaso.size > 0) tren.usoCapacidad = [...this.usoPaso].map(([uid, uso]) => ({ uid, uso }));
    if (this.plan || this.transmision || this.propios.hay) {
      tren.sinCombustible = [...this.sinCombustiblePaso];
      tren.sinCamino = [...this.sinCaminoPaso];
    }
    if (this.conMotor) tren.rpmMotor = this.rpmMotor();
    const potencia: Pick<Telemetria, 'potenciaMotorKW'> = this.conMotor ? { potenciaMotorKW: this.potenciaMotorW / 1000 } : {};
    const via: Pick<Telemetria, 'ruedasTren' | 'tren'> = {};
    if (this.via && this.ruedas.some((r) => r.tren)) {
      via.ruedasTren = this.guiasRuedasTren();
      if (this.estadoTren) via.tren = { ...this.estadoTren };
    }
    const enganches: Pick<Telemetria, 'enganches'> = this.enganches.length > 0 ? { enganches: this.estadosEnganches() } : {};
    const lv = chasis.linvel();
    const vel = new Vector3(lv.x, lv.y, lv.z);
    const a = vel.clone().sub(this.velAnterior).length() / PASO_FISICA_S / GRAVEDAD_REF;
    this.aceleracionG = this.aceleracionG * 0.85 + a * 0.15;
    this.velAnterior.copy(vel);
    const r = chasis.rotation();
    const arriba = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w));
    return {
      velocidadKmh: vel.length() * 3.6,
      altitudM: chasis.worldCom().y,
      aceleracionG: this.aceleracionG,
      inclinacionGrados: (Math.acos(Math.max(-1, Math.min(1, arriba.y))) * 180) / Math.PI,
      tiempoPasoMs: ms,
      ...tren,
      ...via,
      ...enganches,
      ...potencia,
      ...(this.transmision ? { transmisiones: this.transmision.telemetria } : {}),
      ...(this.rigidasF19.length > 0 ? { articulacionesRigidas: this.rigidasF19 as ArticulacionRigida[] } : {}),
      ...(this.cortesPrueba.length > 0
        ? { soltadas: this.cortesPrueba.map((c) => ({ pieza: c.pieza, uniones: [...c.uniones], fuerzaN: c.fuerzaN, capacidadN: c.capacidadN, cuelga: [...c.cuelga] })) }
        : {}),
    };
  }

  /**
   * F12: los eventos nuevos de la cinta («no arrastra», A1) desde la última llamada, con el objeto que resbala si es un suelto (para la insignia «!»).
   */
  tomarEventosCinta(): EventoCinta[] {
    if (!this.noArrastra) return [];
    const evs = this.noArrastra.tomarEventos();
    if (!this.objetos) return evs;
    const porCollider = new Map<number, string>();
    for (const p of this.objetos.poses()) {
      const c = this.objetos.cuerpoDe(p.id);
      if (c) for (let i = 0; i < c.numColliders(); i++) porCollider.set(c.collider(i).handle, p.id);
    }
    return evs.map((e) => {
      const id = e.collider !== undefined ? porCollider.get(e.collider) : undefined;
      return id ? { ...e, id } : e;
    });
  }

  /** F12: la contacto por material de una pieza (solo con la bandera; sin ella, el agarre y rebote 0 de antes). */
  private contactoPieza(cd: RAPIER.ColliderDesc, d: DefinicionPieza, p: PiezaColocada): RAPIER.ColliderDesc {
    const r = this.opciones.f12 ? aplicarContacto(cd, contactoDePieza(d, p.material)) : cd;
    // F13 (BL-T13-CIERRE-B, D-116): cada pieza da su fuerza de contacto (un evento por par de colliders).
    return this.f13 ? r.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS) : r;
  }

  // ——— F13 (BL-T13-CIERRE-B, D-111, D-116, D-118): el daño en la prueba ———

  /** Lo que la prueba devuelve al taller (D-121): abolladuras y uniones cortadas en esta prueba; vacío sin `f13`. No toca el grafo (D-11). */
  danoDePrueba(): DanoDePrueba {
    const deGolpes = this.dano?.danoDePrueba() ?? { abolladuras: [], unionesRotas: [] };
    // F24 (D-207): los motores propios que se rompieron, con su causa.
    const motoresRotos = this.propios.rotos;
    const d = motoresRotos.length ? { ...deGolpes, motoresRotos } : deGolpes;
    // F19 (D-180): lo que se partió en la transmisión. El uid puede ser de una unión o de un giro: `aplicarDano` conoce los dos.
    const rotos = this.transmision?.tramosRotos ?? [];
    return rotos.length ? { ...d, unionesRotas: [...new Set([...d.unionesRotas, ...rotos])] } : d;
  }

  /** El resumen del daño (piezas sueltas con golpe contra capacidad, abolladas con su %); vacío sin `f13`. */
  resumenDano(): ResumenDano {
    return this.dano?.resumen() ?? { lineas: [] };
  }

  /** Los cortes del último paso (lo que se soltó en él), para el aviso «Se soltó». */
  get cortesDelPaso(): readonly CorteUniones[] {
    return this.cortesPaso;
  }

  /** Los golpes del último paso que abollaron o soltaron algo (la escena redibuja la abolladura de esas piezas). */
  get golpesDelPaso(): readonly EventoGolpe[] {
    return this.golpesPaso;
  }

  /** Todo lo que se soltó en esta prueba, en orden. */
  get cortesDeLaPrueba(): readonly CorteUniones[] {
    return this.cortesPrueba;
  }

  /** El estado de daño de una pieza (abolladura de 0 a 1 y punto local), o null sin `f13`. */
  estadoDanoDe(uid: Uid): { abolladura: number; punto?: Vec3; suelta: boolean } | null {
    return this.dano ? this.dano.estadoDe(uid) : null;
  }

  /**
   * Para las pruebas de punta a punta del daño (`tests/e2e/f13-dano.cjs`): un muro fijo del mundo en la prueba en marcha (caja con su centro y medidas, en m). No es
   * del escenario ni se guarda: se va con la prueba.
   */
  agregarMuroDePrueba(centro: Vec3, medidas: Vec3): void {
    const c = this.mundo.createCollider(
      RAPIER.ColliderDesc.cuboid(medidas[0] / 2, medidas[1] / 2, medidas[2] / 2).setTranslation(...centro).setFriction(0.6).setCollisionGroups(GRUPO_MUNDO),
    );
    if (this.f13) this.friccionMundo.set(c.handle, c.friction());
  }

  private golpesDePrueba: Uid[] = [];

  /** Para las pruebas de punta a punta (`tests/e2e/motor-dentro.cjs`): un golpe de 10 000 N a la pieza en el próximo paso. El daño decide qué uniones corta, como con uno de verdad. */
  golpearEnPrueba(uid: Uid): void {
    this.golpesDePrueba.push(uid);
  }

  /** Energía cinética de todos los cuerpos dinámicos del vehículo, en J (traslación y giro en los ejes principales). */
  energiaCineticaJ(): number {
    let e = 0;
    for (const c of this.cuerpos) {
      const b = c.cuerpo;
      if (!b.isDynamic()) continue;
      const vl = b.linvel();
      e += 0.5 * b.mass() * (vl.x * vl.x + vl.y * vl.y + vl.z * vl.z);
      const r = b.rotation();
      const pf = b.principalInertiaLocalFrame();
      const w = aVec(b.angvel()).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w).invert()).applyQuaternion(new Quaternion(pf.x, pf.y, pf.z, pf.w).invert());
      const I = b.principalInertia();
      e += 0.5 * (I.x * w.x * w.x + I.y * w.y * w.y + I.z * w.z * w.z);
    }
    return e;
  }

  /** Dónde está una pieza en el mundo: su `posicion` del grafo llevada por la pose de su cuerpo (todos los cuerpos nacen con el marco del vehículo). */
  private posicionPiezaMundo(uid: Uid): Vector3 | null {
    const p = this.grafo.piezas.find((x) => x.uid === uid);
    const c = this.cuerpos[this.cuerpoDePieza.get(uid) ?? -1]?.cuerpo;
    if (!p || !c) return null;
    const r = c.rotation();
    return new Vector3(...p.posicion).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).add(aVec(c.translation()));
  }

  /** Un punto del mundo en el marco local de una pieza (sin la escala del dibujo), con la pose de su cuerpo de ahora. */
  private aLocalDePieza(uid: Uid, punto: Vec3): Vec3 {
    const p = this.grafo.piezas.find((x) => x.uid === uid);
    const c = this.cuerpos[this.cuerpoDePieza.get(uid) ?? -1]?.cuerpo;
    if (!p || !c) return [0, 0, 0];
    const r = c.rotation();
    const l = new Vector3(...punto)
      .sub(aVec(c.translation()))
      .applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w).invert())
      .sub(new Vector3(...p.posicion))
      .applyQuaternion(cuaternionDe(p.rotacion).invert());
    return [l.x, l.y, l.z];
  }

  /** El punto de un contacto entre dos colliders: el promedio de los puntos del solver (en el mundo), o el centro del collider de la pieza si no hay. */
  private puntoDeContacto(pieza: RAPIER.Collider, otro: RAPIER.Collider | null): Vec3 {
    let n = 0;
    const s = new Vector3();
    if (otro) {
      this.mundo.contactPair(pieza, otro, (m) => {
        for (let i = 0; i < m.numSolverContacts(); i++) {
          const q = m.solverContactPoint(i);
          if (!q) continue;
          s.add(aVec(q));
          n++;
        }
      });
    }
    if (n > 0) return [s.x / n, s.y / n, s.z / n];
    return aV3(pieza.translation());
  }

  /** Lee los eventos de fuerza de contacto del paso, se los pasa a `DanoEnPrueba` y aplica sus cortes a la copia (D-116). */
  private pasoDano(dt: number, avisos: AvisoFisica[]): void {
    this.cortesPaso = [];
    this.golpesPaso = [];
    const contactos: ContactoPieza[] = this.golpesDePrueba.splice(0).map((pieza) => ({ pieza, fuerzaN: 1e4, punto: [0, 1, 0] }));
    this.eventos!.drainContactForceEvents((e) => {
      const f = e.totalForceMagnitude();
      if (!(f > 0)) return;
      const h1 = e.collider1();
      const h2 = e.collider2();
      for (const [h, o] of [
        [h1, h2],
        [h2, h1],
      ] as const) {
        const uid = this.piezaDeCollider.get(h);
        if (uid === undefined) continue;
        const col = this.mundo.getCollider(h);
        if (!col) continue;
        contactos.push({ pieza: uid, fuerzaN: f, punto: this.puntoDeContacto(col, this.mundo.getCollider(o) ?? null) });
      }
    });
    if (!this.dano) return;
    const r = this.dano.paso(contactos, (uid, punto) => this.aLocalDePieza(uid, punto), dt);
    this.golpesPaso = r.golpes;
    for (const c of r.cortes) {
      this.partir(c);
      this.cortesPaso.push(c);
      this.cortesPrueba.push(c);
    }
    if (r.cortes.length > 0) this.revisarTransmision();
    if (r.cortes.length > 0) this.giroArmados.revisar(new Set(this.cortesPrueba.flatMap((c) => c.uniones)), new Set(this.cortesPrueba.flatMap((c) => c.cuelga)));
    if (r.cortes.length > 0 && !avisos.includes('se-solto')) avisos.push('se-solto');
  }

  /** La copia de un collider para otro cuerpo: misma forma, lugar en el cuerpo, masa, contacto, grupos y eventos. */
  private copiaDeCollider(col: RAPIER.Collider): RAPIER.ColliderDesc {
    const t = col.translationWrtParent() ?? { x: 0, y: 0, z: 0 };
    const r = col.rotationWrtParent() ?? { x: 0, y: 0, z: 0, w: 1 };
    return new RAPIER.ColliderDesc(col.shape)
      .setTranslation(t.x, t.y, t.z)
      .setRotation(r)
      .setMass(col.mass())
      .setFriction(col.friction())
      .setRestitution(col.restitution())
      .setFrictionCombineRule(col.frictionCombineRule())
      .setRestitutionCombineRule(col.restitutionCombineRule())
      .setCollisionGroups(col.collisionGroups())
      .setActiveEvents(col.activeEvents());
  }

  /**
   * Aplica un corte a la copia (D-116): quita las juntas de las uniones cortadas y pasa lo que cuelga a un cuerpo nuevo por cada cuerpo que se parte, con la
   * velocidad que tenía cada punto (lineal y angular del cuerpo de antes). Una rueda de rayo que se suelta de su apoyo pasa a ser un cuerpo con su collider.
   * Mide la energía cinética y la posición de lo que cuelga antes y después (`ultimoCorte`, criterio 12).
   */
  private partir(corte: CorteUniones): void {
    const cuelga = new Set(corte.cuelga);
    const energiaAntesJ = this.energiaCineticaJ();
    const posAntes = new Map<Uid, Vector3>();
    const velAntes = new Map<Uid, Vector3>();
    const velocidadEn = (b: RAPIER.RigidBody, punto: Vector3): Vector3 => aVec(b.linvel()).add(aVec(b.angvel()).cross(punto.clone().sub(aVec(b.worldCom()))));
    for (const uid of cuelga) {
      const pos = this.posicionPiezaMundo(uid);
      const ruedaApoyo = this.apoyoDeRueda.get(uid);
      const b = this.cuerpos[this.cuerpoDePieza.get(ruedaApoyo !== undefined && this.ruedas.some((r) => r.uid === uid) ? ruedaApoyo : uid) ?? -1]?.cuerpo;
      if (pos) posAntes.set(uid, pos);
      if (pos && b) velAntes.set(uid, velocidadEn(b, pos));
    }

    // 1. Las juntas de las uniones cortadas.
    for (const id of corte.uniones) {
      const j = this.juntaDeUnion.get(id);
      if (!j) continue;
      this.mundo.removeImpulseJoint(j.junta, true);
      this.juntaDeUnion.delete(id);
    }

    // 2. Las ruedas de rayo que se sueltan de su apoyo: su cuerpo cinemático pasa a dinámico con su collider.
    for (const r of [...this.ruedas]) {
      if (!cuelga.has(r.uid)) continue;
      const apoyo = this.apoyoDeRueda.get(r.uid);
      if (apoyo !== undefined && cuelga.has(apoyo)) continue;
      const b = this.cuerpos[r.cuerpo]?.cuerpo;
      const p = this.grafo.piezas.find((x) => x.uid === r.uid);
      const d = p && this.def(p.tipo);
      if (!b || !p || !d) continue;
      const vel = velAntes.get(r.uid) ?? new Vector3();
      const bola = this.bolaDeRueda.get(r.uid);
      if (bola) {
        const apoyoB = bola.parent();
        this.mundo.removeCollider(bola, true);
        apoyoB?.recomputeMassPropertiesFromColliders();
        this.bolaDeRueda.delete(r.uid);
      }
      this.ruedas = this.ruedas.filter((x) => x.uid !== r.uid);
      b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      const c = colliderEscalado(d, p);
      const qp = cuaternionDe(p.rotacion);
      const radio = c.tipo === 'cilindro' ? c.radio : c.tipo === 'esfera' ? c.radio : Math.max(...c.medidas) / 2;
      const alto = c.tipo === 'cilindro' ? c.alto : 2 * radio;
      if (c.tipo === 'cilindro') {
        const ajuste = new Quaternion();
        if (c.eje === 'x') ajuste.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
        if (c.eje === 'z') ajuste.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
        qp.multiply(ajuste);
      }
      const cd = RAPIER.ColliderDesc.roundCylinder(Math.max(0.01, alto / 2 - 0.03), Math.max(0.01, radio - 0.03), 0.03)
        .setTranslation(...p.posicion)
        .setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w })
        .setMass(masaPiezaKg(d, p))
        .setFriction(r.mu)
        .setRestitution(0)
        .setCollisionGroups(GRUPO_VEHICULO);
      const col = this.mundo.createCollider(this.contactoPieza(cd, d, p), b);
      this.registrarCollider(r.uid, col);
      this.cuerpos[r.cuerpo]!.colliders.push(col);
      b.recomputeMassPropertiesFromColliders();
      b.setLinvel(v(vel), true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // 3. Cada cuerpo que queda partido: lo que cuelga pasa a un cuerpo nuevo con el mismo marco (los colliders conservan su lugar en el cuerpo).
    const porCuerpo = new Map<number, Uid[]>();
    for (const uid of cuelga) {
      if (this.ruedas.some((r) => r.uid === uid)) continue; // rueda de rayo que se va con su apoyo: la mueve su bola (abajo)
      const id = this.cuerpoDePieza.get(uid);
      if (id === undefined) continue;
      porCuerpo.set(id, [...(porCuerpo.get(id) ?? []), uid]);
    }
    const movidas = new Set<Uid>();
    for (const [id, uids] of porCuerpo) {
      const ca = this.cuerpos[id];
      if (!ca || !ca.cuerpo.isDynamic()) continue;
      // Todo el cuerpo cuelga: ya estaba separado por la junta que se quitó.
      if (ca.piezas.every((u) => uids.includes(u))) continue;
      const viejo = ca.cuerpo;
      const v0 = aVec(viejo.linvel());
      const w0 = aVec(viejo.angvel());
      const c0 = aVec(viejo.worldCom());
      const t = viejo.translation();
      const rot = viejo.rotation();
      const nuevo = this.mundo.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x, t.y, t.z).setRotation(rot).setAngularDamping(0.05).setLinearDamping(0).setCcdEnabled(true).setCanSleep(false),
      );
      const nuevoId = this.cuerpos.length;
      const colliders: RAPIER.Collider[] = [];
      const quitar = new Set<number>();
      for (const uid of uids) {
        const nuevos: RAPIER.Collider[] = [];
        for (const col of this.collidersDePieza.get(uid) ?? []) {
          const n = this.mundo.createCollider(this.copiaDeCollider(col), nuevo);
          const mu = this.friccionVehiculo.get(col.handle);
          if (mu !== undefined) this.friccionVehiculo.set(n.handle, mu);
          quitar.add(col.handle);
          this.piezaDeCollider.delete(col.handle);
          this.mundo.removeCollider(col, false);
          this.piezaDeCollider.set(n.handle, uid);
          nuevos.push(n);
        }
        this.collidersDePieza.set(uid, nuevos);
        colliders.push(...nuevos);
        this.cuerpoDePieza.set(uid, nuevoId);
        movidas.add(uid);
      }
      // Las bolas de masa de las ruedas de rayo que se apoyan en lo que se va.
      for (const r of this.ruedas) {
        const apoyo = this.apoyoDeRueda.get(r.uid);
        if (apoyo === undefined || !uids.includes(apoyo)) continue;
        const bola = this.bolaDeRueda.get(r.uid);
        if (bola) {
          const n = this.mundo.createCollider(this.copiaDeCollider(bola), nuevo);
          quitar.add(bola.handle);
          this.mundo.removeCollider(bola, false);
          this.bolaDeRueda.set(r.uid, n);
        }
        r.chasis = nuevoId;
      }
      ca.piezas = ca.piezas.filter((u) => !uids.includes(u));
      ca.colliders = ca.colliders.filter((c) => !quitar.has(c.handle));
      viejo.recomputeMassPropertiesFromColliders();
      nuevo.recomputeMassPropertiesFromColliders();
      // La misma velocidad que tenía cada punto: v + ω × (centro nuevo − centro de antes), en los dos cuerpos.
      const velEn = (b: RAPIER.RigidBody) => v0.clone().add(w0.clone().cross(aVec(b.worldCom()).sub(c0)));
      viejo.setLinvel(v(velEn(viejo)), true);
      viejo.setAngvel(v(w0), true);
      nuevo.setLinvel(v(velEn(nuevo)), true);
      nuevo.setAngvel(v(w0), true);
      this.cuerpos.push({ id: nuevoId, cuerpo: nuevo, piezas: uids, colliders });
      const pv = this.previas.get(id);
      const pa = this.actuales.get(id);
      if (pv) this.previas.set(nuevoId, { posicion: pv.posicion.clone(), rotacion: pv.rotacion.clone() });
      if (pa) this.actuales.set(nuevoId, { posicion: pa.posicion.clone(), rotacion: pa.rotacion.clone() });
      // El agua y las hélices leen el cuerpo de cada pieza.
      for (const pa2 of this.piezasAgua) if (uids.includes(pa2.uid) || this.ruedas.some((r) => r.uid === pa2.uid && r.chasis === nuevoId)) pa2.cuerpo = nuevoId;
      for (const h of this.helices) if (uids.includes(h.uid)) h.cuerpo = nuevoId;
    }

    // 4. Las juntas que sobreviven y tocan una pieza que cambió de cuerpo se rehacen entre los cuerpos de ahora.
    if (movidas.size > 0) {
      for (const [id, j] of this.juntaDeUnion) {
        if (!movidas.has(j.a) && !movidas.has(j.b)) continue;
        const ca = this.cuerpoDePieza.get(j.a);
        const cb = this.cuerpoDePieza.get(j.b);
        this.mundo.removeImpulseJoint(j.junta, true);
        if (ca === undefined || cb === undefined || ca === cb) {
          this.juntaDeUnion.delete(id);
          continue;
        }
        const nueva = this.mundo.createImpulseJoint(j.datos(), this.cuerpos[ca]!.cuerpo, this.cuerpos[cb]!.cuerpo, true);
        if (j.limites) (nueva as RAPIER.UnitImpulseJoint).setLimits(j.limites[0], j.limites[1]);
        j.junta = nueva;
      }
    }

    // 5. La medida (criterio 12): energía de todo el vehículo y posición y velocidad de lo que cuelga, antes y después.
    let saltoPosicionM = 0;
    let saltoVelocidadMs = 0;
    const va = new Vector3();
    const vd = new Vector3();
    let n = 0;
    for (const uid of cuelga) {
      const pos = this.posicionPiezaMundo(uid);
      const antes = posAntes.get(uid);
      if (pos && antes) saltoPosicionM = Math.max(saltoPosicionM, pos.distanceTo(antes));
      const b = this.cuerpos[this.cuerpoDePieza.get(this.ruedas.some((r) => r.uid === uid) ? (this.apoyoDeRueda.get(uid) ?? uid) : uid) ?? -1]?.cuerpo;
      const vAntes = velAntes.get(uid);
      if (pos && b && vAntes) {
        const vDespues = velocidadEn(b, pos);
        saltoVelocidadMs = Math.max(saltoVelocidadMs, vDespues.distanceTo(vAntes));
        va.add(vAntes);
        vd.add(vDespues);
        n++;
      }
    }
    this.ultimoCorte = {
      energiaAntesJ,
      energiaDespuesJ: this.energiaCineticaJ(),
      saltoPosicionM,
      saltoVelocidadMs,
      velocidadAntesMs: n > 0 ? va.length() / n : 0,
      velocidadDespuesMs: n > 0 ? vd.length() / n : 0,
    };
  }

  /** F19 (D-178): mide cuánto se abrió cada articulación viva en este paso y deja rígida, donde está, la que el vigía diga. Una que se cortó por un golpe ya no se mide. */
  private vigilarArticulaciones(vigia: VigiaVivas, dt: number): void {
    this.aperturasMm.clear();
    for (const viva of this.vivas) {
      const m = this.marcosDeUnion(viva.union);
      if (m) this.aperturasMm.set(viva.union, aperturaM(viva, m.a, m.b) * 1000);
    }
    const nuevas = vigia.paso(this.aperturasMm, dt);
    if (nuevas.length === 0) return;
    for (const { union } of nuevas) this.dejarRigida(union);
    const ya = new Set(nuevas.map((n) => n.union));
    this.vivas = this.vivas.filter((x) => !ya.has(x.union));
    this.rigidasF19 = [...this.rigidasF19, ...nuevas];
  }

  /** Dónde está el marco de cada cuerpo de una unión con junta, o null si ya no la tiene. */
  private marcosDeUnion(union: Uid): { a: Pose; b: Pose } | null {
    const j = this.juntaDeUnion.get(union);
    const a = j && this.cuerpos[this.cuerpoDePieza.get(j.a) ?? -1]?.cuerpo;
    const b = j && this.cuerpos[this.cuerpoDePieza.get(j.b) ?? -1]?.cuerpo;
    if (!a || !b) return null;
    const pose = (c: RAPIER.RigidBody): Pose => {
      const q = c.rotation();
      return { posicion: aVec(c.translation()), rotacion: new Quaternion(q.x, q.y, q.z, q.w) };
    };
    return { a: pose(a), b: pose(b) };
  }

  /**
   * F19 (D-178): cambia la junta de una unión por una fija en la pose que tienen ahora sus dos cuerpos: no los mueve, y al igualar sus velocidades solo puede quitar energía. Sigue en
   * `juntaDeUnion`, así que un golpe la corta y `partir` la rehace igual.
   */
  private dejarRigida(union: Uid): void {
    const j = this.juntaDeUnion.get(union);
    const m = this.marcosDeUnion(union);
    if (!j || !m) return;
    const aLocalB = m.b.rotacion.clone().invert();
    const origenA = v(m.a.posicion.clone().sub(m.b.posicion).applyQuaternion(aLocalB));
    const giroA = aLocalB.multiply(m.a.rotacion);
    j.datos = () => RAPIER.JointData.fixed(v([0, 0, 0]), { x: 0, y: 0, z: 0, w: 1 }, origenA, { x: giroA.x, y: giroA.y, z: giroA.z, w: giroA.w });
    delete j.limites;
    this.mundo.removeImpulseJoint(j.junta, true);
    j.junta = this.mundo.createImpulseJoint(j.datos(), this.cuerpos[this.cuerpoDePieza.get(j.a)!]!.cuerpo, this.cuerpos[this.cuerpoDePieza.get(j.b)!]!.cuerpo, true);
  }

  liberar(): void {
    this.mundo.free();
  }
}
