// Contrato del nodo `modelo-vehiculo` (MAPA.md, D-10): el grafo del vehículo y su JSON versionado.
import type { ConfiguracionMotorCilindros, EscapePieza, IdMaterial, MecanicaMotor, RangosRueda, TipoUnion } from './catalogo';
import { IDS_MATERIAL } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { LogicaVehiculo } from './logica';

// F5 (D-38): el nombre de una pieza y el validador de la lógica viven en sus archivos y se reexportan aquí, que es donde se busca todo lo del grafo.
export { nombrePieza, nombresDePiezas, nombrePiezaBienFormado, normalizarNombre, uidDePiezaPorNombre, LARGO_MAX_NOMBRE_PIEZA } from './nombres';
export { logicaBienFormada } from './logica';

export const VERSION_GRAFO = 1;
export const FORMATO_GRAFO = 'blocky.vehiculo';

/** Tamaño de la celda de la grilla, en m. */
export const CELDA_M = 0.5;

/** Parámetros de forma (`piezas-parametricas`, D-21). Solo piezas de estructura. */
export interface ParametrosForma {
  escala: Vec3;
  /** 0 = sin ahusado; 1 = la cara de arriba se reduce a un punto. */
  ahusado: number;
  densidadKgM3: number;
}

/**
 * Un punto de control de la forma esculpida (`esculpido-piezas`, D-29), en m, en el marco local de la pieza.
 * Las esquinas de la caja base son `v0`…`v7` (índice = arriba ? 4 : 0, +x ? 2 : 0, +z ? 1 : 0); los puntos sumados (en una arista o libres en una cara) se llaman `p1`, `p2`…
 */
export interface PuntoControl {
  id: string;
  posicion: Vec3;
  /** Solo en un punto sumado: los ids de los dos extremos de la arista en la que se sumó (al sumarlo). */
  arista?: [string, string];
  /**
   * BL-MOD (campo añadido, opcional): un punto libre dentro de una cara, que la parte en triángulos. Es el id de la cara de la caja base
   * (`x+`, `x-`, `y+`, `y-`, `z+`, `z-`). Un punto lleva `arista` o `cara`, nunca los dos.
   */
  cara?: string;
}

/**
 * Un hueco restado de la pieza (D-29): una caja o un cilindro alineados con los ejes de la pieza. Medidas y posición en m.
 * BL-MOD (variante añadida): `corte`, un corte plano que quita todo lo que queda del lado de `normal` (vector unitario, marco de la pieza)
 * del plano que pasa por `posicion`.
 */
export type Hueco =
  | { id: string; tipo: 'caja'; posicion: Vec3; medidas: Vec3 }
  | { id: string; tipo: 'cilindro'; posicion: Vec3; radio: number; largo: number; eje: 'x' | 'y' | 'z' }
  | { id: string; tipo: 'corte'; posicion: Vec3; normal: Vec3 };

/** La forma esculpida de una pieza de estructura: sus puntos de control y sus huecos. Ausente si la pieza tiene su forma de fábrica o solo parámetros. */
export interface Esculpido {
  puntos: PuntoControl[];
  huecos: Hueco[];
}

/**
 * Cómo se maneja un actuador colocado (D-39). `reposo` y `activo` van en la unidad de su actuador (grados en la bisagra con motor, m en el pistón)
 * y dentro de su recorrido. Con `alternar`, cada pulsación del botón del grupo lo lleva de una a otra; con `mantener`, va a `activo` mientras se sostiene
 * y vuelve a `reposo` al soltar.
 */
export interface ConfiguracionActuador {
  /** Grupo de acción, de 1 a 9 (botones `grupo1`…`grupo9`); null si ningún botón lo mueve. */
  grupo: number | null;
  modo: 'alternar' | 'mantener';
  reposo: number;
  activo: number;
  /**
   * Solo la bisagra con motor (BL-MEC, campo añadido, opcional): con él la bisagra gira sin tope, a `rpm` vueltas por minuto (el signo es el sentido), y no va de reposo a activo.
   * Con `alternar`, cada pulsación del botón la arranca o la para; con `mantener`, gira mientras se sostiene. Parada, sostiene donde quedó. `rpm` no pasa de la velocidad de la pieza.
   */
  giro?: { rpm: number };
}

/** Medida elegida para una rueda (D-43), en m, dentro de los `rangosRueda` de su definición. */
export interface ConfiguracionRueda {
  radioM: number;
  anchoM: number;
  /** BL-MOD parte 7 (aditivo): el radio de la llanta (el aro del centro), en % del radio de la rueda, de 0 a 85. Solo se ve: no cambia la física. Ausente: 60 %. */
  llantaPct?: number;
}

export interface PiezaColocada {
  uid: Uid;
  /** id de la `DefinicionPieza`. */
  tipo: string;
  /** Centro de la pieza en el marco del vehículo, en m. */
  posicion: Vec3;
  /** Rotación en grados, ángulos de Euler XYZ: al colocar, pasos de 15° (D-21, angle snapping); al mover un grupo, libre de 1 a 90° (D-49). */
  rotacion: Vec3;
  /** true si está en la grilla; false si se colocó libre (free placement). */
  enGrilla: boolean;
  parametros?: ParametrosForma;
  /**
   * Forma esculpida (D-29, campo opcional: un plano anterior sigue cargando). Con ella, la malla, el volumen y la masa salen de los
   * puntos y los huecos; `parametros` solo aporta la densidad (la escala y el ahusado quedaron horneados en los puntos).
   */
  esculpido?: Esculpido;
  /** Material elegido para la pieza (D-31). Si falta, la pieza sigue con su densidad de siempre (D-33: campo añadido, opcional). */
  material?: IdMaterial;
  /** Configuración del motor de cilindros de esta pieza (D-32). Si falta, la de su definición (D-33: campo añadido, opcional). */
  motor?: ConfiguracionMotorCilindros;
  /** Id del grupo soldado (D-25): las piezas con el mismo id se mueven y se quitan juntas y son un solo cuerpo en la física. Ausente si no está soldada. */
  soldadura?: string;
  /** Solo actuadores (D-39, D-33: campo añadido, opcional). Si falta: sin grupo, `alternar`, reposo en el mínimo del recorrido y activo en el máximo. */
  actuador?: ConfiguracionActuador;
  /** Solo ruedas con `rangosRueda` (D-43, campo añadido, opcional). Si falta, la medida del collider de su definición. */
  rueda?: ConfiguracionRueda;
  /**
   * El nombre que el jugador da a la pieza (F5, D-38, D-33: campo añadido, opcional), único en el vehículo; hasta 24 caracteres. La lógica y su texto citan la pieza por él.
   * Si falta, `nombrePieza` da uno estable por defecto: `<nombre del tipo> <n>`. Un nombre repetido o vacío se descarta al leer el plano.
   */
  nombre?: string;
  /**
   * Solo piezas con `acople.escape` (F6, D-40, D-33: campo añadido, opcional): el escape ajustado de esta pieza (largo del péndulo en m y dientes de la rueda de escape).
   * Si falta, el de su definición. Fuera de `RANGOS_ESCAPE`, la física lo recorta y avisa; mal armado, se descarta al leer el plano.
   */
  escape?: EscapePieza;
}

export interface ExtremoUnion {
  pieza: Uid;
  punto: string;
}

export interface Union {
  uid: Uid;
  tipo: TipoUnion;
  a: ExtremoUnion;
  b: ExtremoUnion;
  /**
   * BL-MEC (campos añadidos, opcionales; solo uniones móviles hechas con «Unir»). `ancla`: el punto de giro o de arranque, en m en el marco del vehículo tal como se armó;
   * si falta, la posición del punto `a`. `eje`: la dirección de la bisagra o de la corredera (vector unitario en el marco del vehículo); si falta, la normal del punto `a`.
   */
  ancla?: Vec3;
  eje?: Vec3;
  /** Solo `corredera`: [mínimo, máximo] de lo que se desliza la pieza `b` respecto de la `a`, en m, desde como se armó (0). mínimo ≤ 0 ≤ máximo. */
  recorrido?: [number, number];
}

/** Tope del recorrido de una corredera que acepta un archivo, en m. */
export const MAX_RECORRIDO_CORREDERA_M = 10;

/** ¿Son bien armados los campos BL-MEC de una unión (`ancla`, `eje`, `recorrido`)? Los que falten no cuentan. Valida la forma del dato, no si el lazo se puede cerrar. */
export function camposUnionBienFormados(u: Pick<Union, 'tipo' | 'ancla' | 'eje' | 'recorrido'>): boolean {
  if (u.ancla !== undefined && !esVec3(u.ancla)) return false;
  if (u.eje !== undefined && !(esVec3(u.eje) && Math.abs(Math.hypot(...u.eje) - 1) < 1e-3)) return false;
  if (u.recorrido !== undefined) {
    const r = u.recorrido;
    if (u.tipo !== 'corredera' || !Array.isArray(r) || r.length !== 2) return false;
    if (!esNumeroEn(r[0], -MAX_RECORRIDO_CORREDERA_M, 0) || !esNumeroEn(r[1], 0, MAX_RECORRIDO_CORREDERA_M) || !(r[1] > r[0])) return false;
  }
  return true;
}

/** Cable de energía de una fuente (batería o generador) a un consumidor. */
export interface Cable {
  uid: Uid;
  desde: Uid;
  hasta: Uid;
}

/** Acciones de manejo a las que se asigna una pieza activa. */
export type AccionControl = 'acelerar' | 'girar' | 'frenar' | 'empujar' | 'cabeceo' | 'alabeo' | 'guinada';

export interface AsignacionControl {
  pieza: Uid;
  accion: AccionControl;
  invertir: boolean;
}

export interface GrafoVehiculo {
  nombre: string;
  piezas: PiezaColocada[];
  uniones: Union[];
  cables: Cable[];
  controles: AsignacionControl[];
  /** Solo en el banco de pruebas (D-44): el uid de la pieza que queda fija a la mesa. Ausente fuera del banco o si no se eligió. */
  anclaBanco?: Uid;
  /**
   * La lógica programable del jugador (F5, D-38, D-33: campo añadido, opcional): un grafo de bloques que cita las piezas por `uid`. Solo cambia por `ModeloVehiculo`;
   * probar el vehículo no la modifica (D-11). Ausente si el vehículo no tiene lógica; un plano de F4 sigue cargando igual y `VERSION_GRAFO` no sube.
   */
  logica?: LogicaVehiculo;
}

/** Forma del JSON guardado. `version` sube cuando cambia el grafo; los planos viejos se migran al cargar. */
export interface GrafoSerializado {
  formato: typeof FORMATO_GRAFO;
  version: number;
  grafo: GrafoVehiculo;
}

/** Resultado de leer un JSON de vehículo. */
export type ResultadoLectura =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** Piezas cuyo tipo ya no está en el catálogo: se cargan como «pieza faltante», visibles. */
      faltantes: Uid[];
      /** Piezas cuya forma esculpida venía rota (puntos que no son números, huecos sin medidas…): se abren sin esculpir. */
      esculpidosDescartados?: Uid[];
      /**
       * Piezas cuyo material, motor (o solo su `mecanica`, F6), escape, actuador, medida de rueda o nombre venían mal armados (el nombre, también si estaba vacío o repetido: gana la primera pieza): se abren sin ese campo.
       * Si la lógica venía mal armada y se descartó entera, la lista lleva además `UID_LOGICA_DESCARTADA` (no es el uid de ninguna pieza).
       */
      camposDescartados?: Uid[];
      /** true si el plano traía una lógica mal armada: se abrió sin ella (`grafo.logica` ausente). Va junto a `UID_LOGICA_DESCARTADA` en `camposDescartados`. */
      logicaDescartada?: boolean;
      /** true si vino de una versión anterior y se migró. */
      migrado: boolean;
      /** true si no se pudo migrar: se abre en solo lectura con `motivo`. */
      soloLectura: boolean;
      motivo?: string;
    }
  | { ok: false; motivo: string };

/** Lo que `leerGrafo` añade a `camposDescartados` cuando descarta la lógica entera (F5): un marcador, no el uid de una pieza. */
export const UID_LOGICA_DESCARTADA = '#logica';

export function grafoVacio(nombre = 'Vehículo sin nombre'): GrafoVehiculo {
  return { nombre, piezas: [], uniones: [], cables: [], controles: [] };
}

const esVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100);
const esTexto = (t: unknown): t is string => typeof t === 'string' && t.length > 0 && t.length <= 16;

/** Tope de puntos de control y de huecos por pieza (el teléfono tiene que aguantar la malla y los colliders). */
export const MAX_PUNTOS_CONTROL = 24;
export const MAX_HUECOS = 4;
/** BL-MOD: tope de cortes planos por pieza (no cuentan entre los `MAX_HUECOS`: un corte no reparte el choque en más formas). */
export const MAX_CORTES = 6;

/**
 * ¿Es una forma esculpida bien armada? Valida solo la forma del dato (números finitos, ids únicos, ocho esquinas, medidas positivas);
 * si la forma geométrica es válida (sin caras invertidas) lo dice `construirEsculpido`.
 */
export function esculpidoBienFormado(x: unknown): x is Esculpido {
  if (!x || typeof x !== 'object') return false;
  const e = x as Partial<Esculpido>;
  if (!Array.isArray(e.puntos) || !Array.isArray(e.huecos)) return false;
  if (e.puntos.length < 8 || e.puntos.length > MAX_PUNTOS_CONTROL || e.huecos.length > MAX_HUECOS + MAX_CORTES) return false;
  if (e.huecos.filter((h) => h?.tipo === 'corte').length > MAX_CORTES || e.huecos.filter((h) => h?.tipo !== 'corte').length > MAX_HUECOS) return false;
  const ids = new Set<string>();
  for (const p of e.puntos) {
    if (!p || typeof p !== 'object' || !esTexto(p.id) || !esVec3(p.posicion) || ids.has(p.id)) return false;
    ids.add(p.id);
    if (p.arista !== undefined && !(Array.isArray(p.arista) && p.arista.length === 2 && p.arista.every(esTexto))) return false;
    if (p.cara !== undefined && !(esTexto(p.cara) && p.arista === undefined)) return false;
  }
  for (let i = 0; i < 8; i++) if (!ids.has(`v${i}`)) return false;
  const idsHueco = new Set<string>();
  for (const h of e.huecos) {
    if (!h || typeof h !== 'object' || !esTexto(h.id) || idsHueco.has(h.id) || !esVec3(h.posicion)) return false;
    idsHueco.add(h.id);
    if (h.tipo === 'caja') {
      if (!esVec3(h.medidas) || h.medidas.some((m) => !(m > 0))) return false;
    } else if (h.tipo === 'cilindro') {
      if (!(Number.isFinite(h.radio) && h.radio > 0 && Number.isFinite(h.largo) && h.largo > 0) || !['x', 'y', 'z'].includes(h.eje)) return false;
    } else if (h.tipo === 'corte') {
      if (!(esVec3(h.normal) && Math.abs(Math.hypot(...h.normal) - 1) < 1e-3)) return false;
    } else return false;
  }
  return true;
}

/** ¿Es un id de material de la tabla de D-31? */
export function materialBienFormado(x: unknown): x is IdMaterial {
  return typeof x === 'string' && (IDS_MATERIAL as readonly string[]).includes(x);
}

const esNumeroEn = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

/** Tope de cilindros que acepta un archivo (el rango del catálogo es 1–12; aquí solo se corta lo absurdo). */
const MAX_CILINDROS_ARCHIVO = 16;

/**
 * ¿Es la mecánica de un motor bien armada? (F6). Valida la forma del dato: los cuatro números finitos y dentro de un tope amplio que solo corta lo absurdo
 * (biela de 1 a 1000 mm, compresión de 1 a 30, λ de 0,1 a 5, avance de −90° a 90°). Fuera de `RANGOS_MECANICA` no es mal armada: el cálculo la recorta y avisa.
 */
export function mecanicaBienFormada(x: unknown): x is MecanicaMotor {
  if (!x || typeof x !== 'object') return false;
  const m = x as Partial<MecanicaMotor>;
  return esNumeroEn(m.largoBielaMm, 1, 1000) && esNumeroEn(m.compresion, 1, 30) && esNumeroEn(m.mezcla, 0.1, 5) && esNumeroEn(m.avanceGrados, -90, 90);
}

/** Tope del largo del péndulo y de los dientes que acepta un archivo (el rango de juego es `RANGOS_ESCAPE`, que la física recorta con aviso). */
const MAX_PENDULO_ARCHIVO_M = 100;
const MAX_DIENTES_ARCHIVO = 1000;

/** ¿Es el escape de una pieza bien armado? (F6, D-40). Largo positivo y finito (hasta 100 m) y dientes enteros de 1 a 1000; con `rangos` comprueba además que queden dentro. */
export function escapeBienFormado(x: unknown, rangos?: { largoPenduloM: [number, number]; dientes: [number, number] }): x is EscapePieza {
  if (!x || typeof x !== 'object') return false;
  const e = x as Partial<EscapePieza>;
  const largo = rangos?.largoPenduloM ?? [Number.MIN_VALUE, MAX_PENDULO_ARCHIVO_M];
  const dientes = rangos?.dientes ?? [1, MAX_DIENTES_ARCHIVO];
  return esNumeroEn(e.largoPenduloM, largo[0], largo[1]) && Number.isInteger(e.dientes) && esNumeroEn(e.dientes, dientes[0], dientes[1]);
}

/** ¿Es la configuración de un motor de cilindros bien armada? Valida la forma del dato (números finitos y acotados), no los rangos del catálogo. Con `mecanica` (F6), también ella. */
export function motorBienFormado(x: unknown): x is ConfiguracionMotorCilindros {
  if (!x || typeof x !== 'object') return false;
  const m = x as Partial<ConfiguracionMotorCilindros>;
  if (!Array.isArray(m.cilindros) || m.cilindros.length > MAX_CILINDROS_ARCHIVO) return false;
  if (m.material !== undefined && !materialBienFormado(m.material)) return false;
  if (m.mecanica !== undefined && !mecanicaBienFormada(m.mecanica)) return false;
  return m.cilindros.every(
    (c) =>
      !!c &&
      typeof c === 'object' &&
      esNumeroEn(c.posicionMm, 0, 10000) &&
      esNumeroEn(c.anguloBancadaGrados, -180, 180) &&
      esNumeroEn(c.diametroMm, 1, 1000) &&
      esNumeroEn(c.carreraMm, 1, 1000),
  );
}

/** Grupos de acción válidos (D-39): de 1 a 9, uno por botón `grupo1`…`grupo9`. */
export const GRUPO_MIN = 1;
export const GRUPO_MAX = 9;

/** Tope de las rpm del giro continuo que acepta un archivo (BL-MEC). */
const MAX_RPM_ARCHIVO = 10000;

/** Tope de lo que acepta un archivo en `reposo` y `activo` (grados o m): solo corta lo absurdo; el recorrido lo comprueba quien tiene el catálogo. */
const MAX_POSICION_ARCHIVO = 360;

/**
 * ¿Es la configuración de un actuador bien armada? (D-39). Valida la forma del dato: grupo entero de 1 a 9 o null, modo conocido y `reposo` y `activo` finitos.
 * Con `recorrido` (el de la definición) comprueba además que los dos queden dentro.
 */
export function actuadorBienFormado(x: unknown, recorrido?: [number, number]): x is ConfiguracionActuador {
  if (!x || typeof x !== 'object') return false;
  const a = x as Partial<ConfiguracionActuador>;
  if (!(a.grupo === null || (Number.isInteger(a.grupo) && (a.grupo as number) >= GRUPO_MIN && (a.grupo as number) <= GRUPO_MAX))) return false;
  if (a.modo !== 'alternar' && a.modo !== 'mantener') return false;
  const [min, max] = recorrido ?? [-MAX_POSICION_ARCHIVO, MAX_POSICION_ARCHIVO];
  if (a.giro !== undefined && !(a.giro && typeof a.giro === 'object' && esNumeroEn(a.giro.rpm, -MAX_RPM_ARCHIVO, MAX_RPM_ARCHIVO) && a.giro.rpm !== 0)) return false;
  return esNumeroEn(a.reposo, min, max) && esNumeroEn(a.activo, min, max);
}

/** La llanta de una rueda, en % de su radio (BL-MOD parte 7): sin elegir, 60 %; como mucho 85 % (queda goma a la vista). */
export const LLANTA_DEFECTO_PCT = 60;
export const LLANTA_MAX_PCT = 85;

/** Tope de radio y ancho que acepta un archivo, en m (el rango del catálogo es más estrecho). */
const MAX_MEDIDA_RUEDA_ARCHIVO = 5;

/**
 * ¿Es la medida de una rueda bien armada? (D-43). Valida radio y ancho positivos y finitos; con `rangos` (los de la definición) comprueba además que queden dentro.
 */
export function ruedaBienFormada(x: unknown, rangos?: RangosRueda): x is ConfiguracionRueda {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<ConfiguracionRueda>;
  const radio = rangos?.radioM ?? [Number.MIN_VALUE, MAX_MEDIDA_RUEDA_ARCHIVO];
  const ancho = rangos?.anchoM ?? [Number.MIN_VALUE, MAX_MEDIDA_RUEDA_ARCHIVO];
  if (r.llantaPct !== undefined && !esNumeroEn(r.llantaPct, 0, LLANTA_MAX_PCT)) return false;
  return esNumeroEn(r.radioM, radio[0], radio[1]) && esNumeroEn(r.anchoM, ancho[0], ancho[1]);
}
