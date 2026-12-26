// Contrato del nodo `simulacion-fisica` (MAPA.md, D-5, D-17): estado de cada paso y telemetría.
import type { PuntoCurvaMotor } from './catalogo';
import type { Quat, Uid, Vec3 } from './comunes';
import type { EstadoEnganche, EstadoTren, GuiaRuedaTren } from './rieles';
import type { TelemetriaTransmision } from './transmision';
import type { ArticulacionRigida } from './vivos';

export interface EstadoCuerpo {
  id: number;
  /** Piezas que forman este cuerpo (compound body: las unidas fijas van juntas). */
  piezas: Uid[];
  posicion: Vec3;
  rotacion: Quat;
  velocidadLineal: Vec3;
  velocidadAngular: Vec3;
}

export interface FuerzaPieza {
  pieza: Uid;
  /** En N, marco del mundo. */
  fuerza: Vec3;
  /** En N·m, marco del mundo. */
  torque: Vec3;
  punto: Vec3;
  /**
   * Qué fuerza de la rueda es (D-24), o del cohete (D-26: `empuje` del propulsor, `arrastre` del aire sobre cuerpo, cono o aleta). Ausente en el arrastre del aire de un vehículo sin propulsor.
   * `sustentacion` (F7, BL-T7-CONTRATOS, aditivo): la parte de la fuerza del aire perpendicular al viento, para quien la anote aparte. Hoy la física anota la fuerza
   * de una aleta (normal y de canto juntas) como `arrastre`; la capa de aire la separa con `descomponerAire` (`src/contratos/vistas.ts`).
   */
  tipo?: 'suspension' | 'traccion' | 'freno' | 'lateral' | 'empuje' | 'arrastre' | 'sustentacion';
}

export interface Contacto {
  cuerpo: number;
  punto: Vec3;
  normal: Vec3;
}

export interface EstadoFisico {
  paso: number;
  tiempoS: number;
  cuerpos: EstadoCuerpo[];
  fuerzas: FuerzaPieza[];
  contactos: Contacto[];
}

export interface Telemetria {
  velocidadKmh: number;
  altitudM: number;
  aceleracionG: number;
  inclinacionGrados: number;
  /** Lo que tardó el último paso de física, en ms. */
  tiempoPasoMs: number;
  /**
   * Lo que limita al tren motriz en este paso (D-31, D-17: limita, no rompe). `motor-ahogado`: `uid` es la pieza del camino que menos aguanta
   * (el eje, la caja o el propio motor) y el motor baja a lo que ella aguanta. `rueda-patina`: `uid` es la rueda y el agarre (μ × carga) no alcanza.
   * `pedidoNm` y `capacidadNm` van en N·m, en esa pieza. Ausente (o vacío) si nada limita.
   */
  limites?: { uid: string; tipo: 'motor-ahogado' | 'rueda-patina'; pedidoNm: number; capacidadNm: number }[];
  /** Motores de cilindros sin combustible en este paso: se detienen y dan 0 de par (D-32). Ausente si no hay motores de cilindros. */
  sinCombustible?: string[];
  /** Motores de cilindros sin camino de transmisión a ninguna rueda (D-30): no mueven el vehículo. Ausente si no hay motores de cilindros. */
  sinCamino?: string[];
  /** Estado de cada actuador en este paso (D-39). Ausente si el vehículo no tiene actuadores. */
  actuadores?: EstadoActuador[];
  /**
   * Cuánto de lo que aguanta usa cada pieza del camino de fuerza en este paso (D-35, D-45): `uso` es una fracción (0,9 = 90 %; 1,4 = se le pide el 140 %
   * y limita). Lleva las piezas del tren motriz (por su par máximo) y las ruedas motrices (por su agarre, μ × carga). Ausente si ninguna pieza carga.
   */
  usoCapacidad?: { uid: string; uso: number }[];
  /** Revoluciones por minuto del motor que más gira (F5, sensor `rpm` de la lógica), en rpm. Ausente sin motor. Lo llena BL-T5-LOGICA. */
  rpmMotor?: number;
  /** Lo que queda de la energía del vehículo, de 0 a 1 (F5, sensor `energia` de la lógica, que lo lee en %). Ausente sin batería ni tanque. Lo llena BL-T5-LOGICA. */
  energiaFraccion?: number;
  /** Solo en el banco de pruebas (D-44): lo que mide el freno en cada eje frenado. Ausente fuera del banco. */
  ejesBanco?: { uid: string; rpm: number; parNm: number; potenciaKW: number }[];
  /**
   * Solo en el banco (F6, D-40): cada escape del vehículo. `uid`: la pieza con escape. `periodoS`: el período de su péndulo en este paso, en s (sale de `periodoPenduloS`
   * con su largo ya recortado y la gravedad del lugar). `dientesAvanzados`: dientes que avanzó su rueda desde que empezó la prueba (entero, sube uno por período).
   * Ausente fuera del banco o sin escapes. Lo llena BL-T6-RELOJ.
   */
  escapesBanco?: { uid: string; periodoS: number; dientesAvanzados: number }[];
  /**
   * Solo en el banco con dinamómetro (F6, `EscenarioMundo.banco.dinamometro`): el freno variable sobre el motor anclado.
   * `uid`: el motor medido. `cargaNm`: el par que pide el freno (N·m, la orden `OrdenPieza.cargaNm`). `rpm`, `parNm` y `potenciaKW`: lo que da el motor en este paso.
   * `curvaMedida`: los puntos que ya midió en esta prueba, uno por cada rpm de la curva calculada donde el motor quedó estable (`rpmDePuntoCurva`), ordenados por rpm;
   * vacía si todavía no midió ninguno o si el motor no tiene combustible (entonces el motivo va en `Telemetria.sinCombustible`). Lo llena BL-T6-BANCO.
   */
  dinamometro?: { uid: string; cargaNm: number; rpm: number; parNm: number; potenciaKW: number; curvaMedida: PuntoCurvaMotor[] };
  /**
   * F8 (BL-T8-CONTRATOS, aditivo): la guía de cada rueda de tren en este paso (tramo, distancia, recorrido, desvío lateral y si salió de la vía; `GuiaRuedaTren`
   * en `src/contratos/rieles.ts`). Ausente si la prueba no tiene vía o el vehículo no tiene ruedas de tren. Lo llena BL-T8-VIA.
   */
  ruedasTren?: GuiaRuedaTren[];
  /**
   * F8 (aditivo): cada enganche entre creaciones de la prueba (estado, fuerza que transmite en N y su máximo; `EstadoEnganche`). Ausente sin convoy.
   * Va en la telemetría de la creación que se maneja. Lo llena BL-T8-ENGANCHE.
   */
  enganches?: EstadoEnganche[];
  /**
   * F8 (aditivo, lo pide BL-P6 para el HUD del tren y «Falta fuerza»): pendiente bajo la creación en %, tracción de sus ruedas de tren en N, masa total enganchada en kg
   * y cuántas ruedas de tren guía la vía (`EstadoTren`). Ausente sin vía o sin ruedas de tren. Lo llena BL-T8-VIA (la masa con enganches, BL-T8-ENGANCHE).
   */
  tren?: EstadoTren;
  /**
   * F13 (aditivo, lo pide BL-MJ-9 para la telemetría): la potencia mecánica que entregan los motores en este paso (par × ω, sumada), en kW. Ausente sin motor.
   * Lo llena BL-T13-CIERRE-A.
   */
  potenciaMotorKW?: number;
  /**
   * F13 (BL-T13-CIERRE-B, aditivo): lo que se soltó en esta prueba por un golpe (D-116), en orden: la pieza golpeada, la unión que la sostenía (la más débil de
   * las que se cortaron), el golpe y lo que aguantaban las uniones, en N, y todas las piezas que quedaron sueltas. Ausente sin `?f13` o sin nada suelto.
   */
  soltadas?: SoltadaPrueba[];
  /** F19 (D-172, D-179, D-180, aditivo): marcha, vueltas, patinaje, uso y roturas de cada transmisión armada, una por motor. Ausente sin ninguna. */
  transmisiones?: TelemetriaTransmision[];
  /** F19 (D-178, aditivo): las articulaciones que quedaron rígidas al empezar o durante esta prueba, con su pieza y su razón. Se suman y no salen: las que llegan con `se-abrio` son las que quedaron rígidas durante ella. Ausente sin ninguna. */
  articulacionesRigidas?: ArticulacionRigida[];
}

/** F13 (BL-T13-CIERRE-B): una pieza que se soltó en la prueba por un golpe, con su cifra (golpe contra capacidad). */
export interface SoltadaPrueba {
  pieza: string;
  uniones: string[];
  fuerzaN: number;
  capacidadN: number;
  cuelga: string[];
}

/**
 * Un actuador en marcha (D-39). Unidades según `unidad`: en grados, °/s y N·m en una bisagra con motor; en m, m/s y N en un pistón.
 * `esfuerzo` es lo que está haciendo y `esfuerzoMax` lo más que puede: si la carga pide más, no llega (`llego` false, aviso `actuador-sin-fuerza`).
 */
export interface EstadoActuador {
  uid: string;
  unidad: 'grados' | 'm';
  posicion: number;
  objetivo: number;
  velocidad: number;
  esfuerzo: number;
  esfuerzoMax: number;
  /** Lo que pide la carga solo para sostenerse (peso y aire sobre lo que mueve), en N·m o N, en la misma unidad que `esfuerzo`. Si pasa de `esfuerzoMax`, no llega. */
  esfuerzoPedido?: number;
  /** true si la posición está en el objetivo (dentro de la tolerancia de la física). */
  llego: boolean;
}

/** Un límite del tren motriz (una entrada de `Telemetria.limites`). */
export type LimiteFisica = NonNullable<Telemetria['limites']>[number];

/** Avisos que la simulación da a la interfaz. `motor-ahogado` y `rueda-patina` salen una vez, cuando empieza el límite. */
export type AvisoFisica =
  | 'reaparicion-explosion'
  | 'reaparicion-borde'
  | 'paso-lento'
  | 'motor-ahogado'
  | 'rueda-patina'
  // F4 (D-39): el actuador no tiene fuerza para mover su carga, se le pidió un objetivo fuera de su recorrido (se recorta) o no le llega energía.
  | 'actuador-sin-fuerza'
  | 'objetivo-recortado'
  | 'actuador-sin-energia'
  // F8 (BL-T8-VIA, `AvisoVia` de `src/contratos/rieles.ts`, aditivo): el tren llegó al final de la vía (o a un tramo que no guía) y frena; una rueda de tren salió de la vía.
  | 'fin-de-via'
  | 'fuera-de-via'
  // F8 (BL-T8-ENGANCHE, `AvisoVia`, aditivo): un enganche entre creaciones pasó su fuerza máxima y se soltó (no se rompe, D-17; se vuelve a enganchar al tocarse).
  | 'enganche-suelto'
  // F13 (BL-T13-CIERRE-A, pedido de BL-T13-CONTRATOS, aditivo): el vehículo está en el agua y pesa más de lo que el agua puede sostener (A8 de BL-P11); una hélice
  // con par está fuera del agua y no empuja (A11).
  | 'se-hunde'
  | 'helice-fuera-del-agua'
  // F13 (BL-T13-CIERRE-B, A9 de BL-P11, aditivo): un golpe pasó lo que aguanta una unión y lo que colgaba de ella se soltó (D-111, D-116). El texto con la cifra
  // (golpe contra capacidad, en N) sale del resumen del daño de la prueba.
  | 'se-solto';
