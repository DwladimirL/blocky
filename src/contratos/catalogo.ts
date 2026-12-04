// Contrato del nodo `catalogo-piezas` (MAPA.md): la tabla versionada de definiciones de pieza.
import type { Vec3 } from './comunes';

export const VERSION_CATALOGO = 1;

export type CategoriaPieza =
  | 'estructura'
  | 'rueda'
  | 'motor'
  | 'ala'
  | 'propulsor'
  | 'bateria'
  | 'generador'
  | 'cable'
  | 'control'
  | 'rueda-tren'
  | 'tanque'
  | 'motor-cilindros'
  | 'transmision'
  // F4 (D-39, D-42): actuadores (bisagra con motor, pistón) y piezas cámara.
  | 'mecanismo'
  | 'camara';

/** La acción que acepta la pieza (lo que `manejo-vehiculo` le puede ordenar). */
export type AccionPieza = 'girar' | 'empujar' | 'frenar' | 'ninguna';

/**
 * Cómo se unen dos piezas. `fija`: un solo cuerpo. `bisagra`: giran sobre un eje (unión revoluta). BL-MEC (campos añadidos): `corredera`, se deslizan a lo largo
 * de un eje dentro de un recorrido (unión prismática, guía lineal); `rotula`, giran libres alrededor de un punto (unión esférica). Ninguna lleva motor: lo da un actuador.
 */
export type TipoUnion = 'fija' | 'bisagra' | 'corredera' | 'rotula' | 'engranaje' | 'correa' | 'leva';

/** Las uniones móviles que se arman a mano con la herramienta «Unir» (BL-MEC). Un punto que admite `bisagra` admite también estas. */
export const UNIONES_LIBRES: readonly TipoUnion[] = ['bisagra', 'corredera', 'rotula'];

/**
 * BL-MEC parte 2 (D-40): uniones de acople. No juntan dos piezas por un punto: acoplan el giro de dos piezas que ya giran cada una sobre su eje.
 * `engranaje`: dos engranajes que se tocan (giran al revés) o un piñón y una cremallera (giro ↔ avance). `correa`: dos poleas o engranajes con una correa (giran igual).
 * Solo entre piezas con `acople`; no dependen de los puntos de unión.
 */
export const UNIONES_ACOPLE: readonly TipoUnion[] = ['engranaje', 'correa', 'leva'];
/** Las que acoplan: engranaje, correa y (parte 3) `leva`, una leva que gira y empuja a un seguidor que desliza en su guía. */
export type TipoAcople = 'engranaje' | 'correa' | 'leva';
export const esUnionAcople = (tipo: TipoUnion): tipo is TipoAcople => tipo === 'engranaje' || tipo === 'correa' || tipo === 'leva';

/** ¿Admite este punto ese tipo de unión? `corredera` y `rotula` entran donde entra `bisagra` (BL-MEC: no hace falta tocar el catálogo). */
export function admiteUnion(tipos: readonly TipoUnion[], tipo: TipoUnion): boolean {
  if (esUnionAcople(tipo)) return false; // los acoples van por la pieza (`acople`), no por un punto
  if (tipos.includes(tipo)) return true;
  return (tipo === 'corredera' || tipo === 'rotula') && tipos.includes('bisagra');
}

/** Forma del collider en el marco local de la pieza, con escala 1. Los cilindros van a lo largo del eje dado. */
export type FormaCollider =
  | { tipo: 'caja'; medidas: Vec3 }
  | { tipo: 'cilindro'; radio: number; alto: number; eje: 'x' | 'y' | 'z' }
  | { tipo: 'esfera'; radio: number };

/** Punto donde otra pieza puede unirse. `normal` apunta hacia afuera de la pieza. */
export interface PuntoUnion {
  id: string;
  posicion: Vec3;
  normal: Vec3;
  /** Qué tipos de unión admite este punto. */
  tipos: TipoUnion[];
}

/** Un stat propio de la pieza. Toda cifra lleva unidad (RD-10). */
export interface StatPieza {
  clave: string;
  nombre: string;
  valor: number;
  unidad: string;
}

/**
 * Masa: fija en kg, o paramétrica (D-19): volumen del collider escalado × densidad.
 * Los rangos dicen hasta dónde se puede ajustar cada parámetro (`piezas-parametricas`).
 */
export type MasaPieza =
  | { modo: 'fija'; kg: number }
  | {
      modo: 'parametrica';
      densidadKgM3: number;
      rangos: { escala: [number, number]; densidadKgM3: [number, number]; ahusado: [number, number] };
    };

/** Energía en W (D-7). Una batería declara también su capacidad en Wh. */
export interface EnergiaPieza {
  produccionW: number;
  consumoW: number;
  /** Solo baterías: energía almacenada en Wh. 0 en el resto. */
  capacidadWh: number;
}

// — Materiales y capacidad (D-31, `capacidad-carga`). Todo lo de este bloque es aditivo: una pieza sin estos campos sigue siendo válida. —

export const IDS_MATERIAL = ['madera', 'aluminio', 'acero', 'fibra'] as const;
export type IdMaterial = (typeof IDS_MATERIAL)[number];

/** Una fila de la tabla de materiales (D-31). La resistencia es el esfuerzo que aguanta el material, en MPa. */
export interface MaterialPieza {
  id: IdMaterial;
  nombre: string;
  densidadKgM3: number;
  resistenciaMPa: number;
}

/** Sección de una pieza, en m, perpendicular al eje por el que pasa el par o la carga. */
export type SeccionPieza = { forma: 'redonda'; diametroM: number } | { forma: 'rectangular'; anchoM: number; altoM: number };

/** Lo que una pieza aguanta según su material y su sección. Pasarse no la rompe (D-17): limita lo que transmite. */
export interface CapacidadPieza {
  parMaxNm: number;
  cargaMaxKg: number;
  /** Área de la sección, en m². */
  areaM2: number;
}

/** Cuánto de una capacidad se está usando (par en N·m o carga en kg). */
export interface UsoCapacidad {
  /** Lo que pide el vehículo, en las unidades de la capacidad. */
  pedido: number;
  /** Lo que aguanta la pieza, en las mismas unidades. */
  limite: number;
  /** Lo que la pieza deja pasar: el pedido, recortado al límite. */
  transmitido: number;
  /** De 0 a 1: la fracción del límite que se usa. Se queda en 1 (100 %) aunque se pida más. */
  uso: number;
  /** true si el pedido supera el límite y la pieza lo recorta. */
  limitada: boolean;
  /** pedido ÷ límite (5 = se pide cinco veces lo que aguanta); null si el límite es 0. */
  exceso: number | null;
}

// — Motor de cilindros (D-32, `motor-cilindros`). —

/** Un cilindro del motor. Lo único que se elige: dónde está, hacia dónde apunta y su tamaño. */
export interface CilindroMotor {
  /** Dónde está a lo largo del cigüeñal, en mm desde el extremo del bloque (el centro del cilindro). */
  posicionMm: number;
  /** Ángulo de la bancada respecto a la vertical, en grados y en pasos de 15° (0 = en línea; ±45° = V a 90°; ±90° = bóxer). */
  anguloBancadaGrados: number;
  diametroMm: number;
  carreraMm: number;
}

export interface ConfiguracionMotorCilindros {
  cilindros: CilindroMotor[];
  /** Material del bloque. Si falta, aluminio. */
  material?: IdMaterial;
}

/** Hasta dónde se puede mover cada elección (los rangos del catálogo). */
export interface RangosMotorCilindros {
  cilindros: [number, number];
  diametroMm: [number, number];
  carreraMm: [number, number];
  anguloBancadaGrados: [number, number];
  pasoAnguloGrados: number;
  /** Largo del bloque a lo largo del cigüeñal, en mm. */
  largoBloqueMm: number;
}

export type TipoAvisoMotor = 'recortado' | 'choca' | 'sobra';

export interface AvisoMotor {
  /** Posición del cilindro en la configuración que se pidió. */
  cilindro: number;
  tipo: TipoAvisoMotor;
  /** Una línea para la pantalla. */
  mensaje: string;
}

/** Lo que sale de armar un motor de cilindros. */
export interface ResultadoMotorCilindros {
  /** Los cilindros que quedaron, ya recortados; los que chocan o sobran no entran. */
  cilindros: CilindroMotor[];
  avisos: AvisoMotor[];
  cilindradaCm3: number;
  parMaxNm: number;
  potenciaKW: number;
  rpmMax: number;
  /** A plena carga, en L/h. */
  consumoLh: number;
  /** Al ralentí (sin carga), en L/h. */
  consumoRalentiLh: number;
  masaKg: number;
  /** Si el motor no da par, por qué. */
  motivoSinPar?: string;
}

/** Un tanque: cuánto combustible guarda (D-32). */
export interface CombustiblePieza {
  capacidadL: number;
}

/**
 * Solo piezas de transmisión (D-30): lo que hacen con el par que les llega. Un eje tiene relación 1; una caja de cambios de relación fija
 * multiplica el par por `relacion` y divide el giro por lo mismo (potencia igual, menos pérdidas que no se modelan).
 */
export interface TransmisionPieza {
  /** Par de salida ÷ par de entrada. 3 = triplica el par y baja el giro a un tercio. Mayor que 0. */
  relacion: number;
  /** Id del punto de unión por donde entra el par. Si falta, entra por cualquiera (relación hacia la rueda). */
  entrada?: string;
  /** Id del punto de unión por donde sale. Si el par entra por aquí, la relación se invierte (1 ÷ relación). */
  salida?: string;
}

// — Mecanismos, cámaras y ruedas de medida variable (F4). Todo aditivo: una pieza sin estos campos sigue siendo válida. —

/**
 * Un actuador (D-39): en la física, una unión revoluta (`bisagra-motor`) o prismática (`piston`) de Rapier con motor de posición y fuerza limitada.
 * Unidades según el tipo: en la bisagra, grados, N·m y °/s; en el pistón, m, N y m/s.
 */
export interface ActuadorPieza {
  tipo: 'bisagra-motor' | 'piston';
  /** [mínimo, máximo] de la posición: grados en la bisagra, m en el pistón. mínimo < máximo. */
  recorrido: [number, number];
  /** Lo más que empuja: N·m en la bisagra, N en el pistón. Si la carga pide más, no llega (aviso `actuador-sin-fuerza`). */
  esfuerzoMax: number;
  /** Lo más rápido que se mueve: °/s en la bisagra, m/s en el pistón. */
  velocidadMax: number;
  /** Lo que gasta mientras se mueve, en W (D-7). */
  consumoW: number;
}

/** Unidad de la posición de un actuador, según su tipo. */
export function unidadActuador(tipo: ActuadorPieza['tipo']): 'grados' | 'm' {
  return tipo === 'bisagra-motor' ? 'grados' : 'm';
}

/** Una pieza cámara (D-42): una vista que se coloca en el vehículo. */
export interface CamaraPieza {
  /** Campo de visión vertical, en grados (entre 10 y 150). */
  campoVisionGrados: number;
}

/** Hasta dónde se pueden ajustar el radio y el ancho de una rueda (D-43), en m. */
export interface RangosRueda {
  radioM: [number, number];
  anchoM: [number, number];
}

/**
 * Agujeros de una pieza de armar con agujeros (BL-MEC): una fila de agujeros cada `pasoM` a lo largo de `a lo largo`, centrada, que crece con el largo de la pieza.
 * Cada agujero es un punto de anclaje de «Unir»: tocar cerca de uno pega ahí el giro de la unión, con su eje en `eje`. No cambian los puntos de unión de fábrica.
 */
export interface AgujerosPieza {
  pasoM: number;
  aLoLargo: 'x' | 'y' | 'z';
  /** Eje del agujero (por donde pasa un eje o un pasador), en el marco de la pieza. */
  eje: 'x' | 'y' | 'z';
  radioM: number;
}

/** Módulo de los engranajes (BL-MEC parte 2), en m: radio primitivo = dientes × módulo ÷ 2. Con 0,025 m, un engranaje de 8 y uno de 24 engranan a 0,4 m: dos agujeros de viga. */
export const MODULO_ENGRANAJE_M = 0.025;

/**
 * Lo que acopla una pieza con otra (BL-MEC parte 2, D-40). `engranaje`: radio primitivo = dientes × `MODULO_ENGRANAJE_M` ÷ 2, gira sobre su eje Z local.
 * `polea`: solo con correa, de radio `radioM`, gira sobre su eje Z local. `cremallera`: se desliza a lo largo de su eje X local; los dientes en su cara +Y.
 * `parMaxNm`: el par que aguantan sus dientes; pasarse no la rompe (D-17): el acople patina hasta que la carga baja y después se pone al día.
 */
export interface AcoplePieza {
  clase: 'engranaje' | 'polea' | 'cremallera' | 'leva';
  /** Solo leva (BL-MEC parte 3): cuánto se corre su disco del eje de giro, en m, hacia su +X local. El seguidor sube y baja el doble. */
  excentricidadM?: number;
  /** Solo engranaje. */
  dientes?: number;
  /** Polea: su radio. Engranaje: se deduce de los dientes (si viene, debe coincidir). Cremallera: no aplica. */
  radioM?: number;
  parMaxNm: number;
}

export interface DefinicionPieza {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: CategoriaPieza;
  masa: MasaPieza;
  collider: FormaCollider;
  puntosUnion: PuntoUnion[];
  /** Como mucho 3 (RD-10). */
  stats: StatPieza[];
  energia: EnergiaPieza;
  accion: AccionPieza;
  /** Material por defecto (D-31). Sin él no se puede decir cuánto aguanta la pieza. */
  material?: IdMaterial;
  /** Materiales entre los que se puede elegir. Si falta, solo el de `material`. */
  materialesPermitidos?: IdMaterial[];
  /** Solo tanques (D-32). */
  combustible?: CombustiblePieza;
  /** Solo motores de cilindros: la configuración con la que se coloca. */
  motorCilindros?: ConfiguracionMotorCilindros;
  /** Solo piezas de transmisión (categoría `transmision`). */
  transmision?: TransmisionPieza;
  /** Solo actuadores (categoría `mecanismo`, D-39). */
  actuador?: ActuadorPieza;
  /** Solo piezas cámara (categoría `camara`, D-42). */
  camara?: CamaraPieza;
  /** Solo ruedas cuyo radio y ancho se ajustan (D-43). Si falta, la rueda tiene la medida de su collider. */
  rangosRueda?: RangosRueda;
  /** Solo piezas de armar con agujeros con agujeros (BL-MEC, campo añadido, opcional). */
  agujeros?: AgujerosPieza;
  /** Solo engranajes, poleas y cremalleras (BL-MEC parte 2, campo añadido, opcional). */
  acople?: AcoplePieza;
}

/** El radio primitivo de una pieza con acople, en m (null en una cremallera o sin acople). */
export function radioAcopleM(a: AcoplePieza | undefined): number | null {
  if (!a || a.clase === 'cremallera' || a.clase === 'leva') return null;
  if (a.clase === 'engranaje') return ((a.dientes ?? 0) * MODULO_ENGRANAJE_M) / 2;
  return a.radioM ?? null;
}

export interface CatalogoPiezas {
  version: number;
  piezas: DefinicionPieza[];
}

export interface ErrorCatalogo {
  piezaId: string;
  motivo: string;
}

export type ResultadoCatalogo =
  | { ok: true; catalogo: CatalogoPiezas; porId: Map<string, DefinicionPieza> }
  | { ok: false; errores: ErrorCatalogo[] };

export const MAX_STATS_POR_PIEZA = 3;

/** Errores de una sola definición (vacío si es válida). */
export function erroresDePieza(p: DefinicionPieza): string[] {
  const errores: string[] = [];
  if (!p.id) errores.push('sin id');
  if (p.stats.length > MAX_STATS_POR_PIEZA) errores.push(`tiene ${p.stats.length} stats; el máximo es ${MAX_STATS_POR_PIEZA}`);
  if (p.puntosUnion.length === 0) errores.push('no tiene puntos de unión');
  for (const s of p.stats) {
    if (!s.unidad || !s.unidad.trim()) errores.push(`el stat «${s.clave}» no tiene unidad`);
  }
  if (p.masa.modo === 'fija' && !(p.masa.kg > 0)) errores.push('masa fija no positiva');
  if (p.masa.modo === 'parametrica' && !(p.masa.densidadKgM3 > 0)) errores.push('densidad no positiva');
  if (p.combustible && !(p.combustible.capacidadL > 0)) errores.push('capacidad de combustible no positiva');
  if (p.categoria === 'transmision' && !p.transmision) errores.push('una pieza de transmisión necesita su `transmision` (relación)');
  if (p.transmision) {
    if (!(Number.isFinite(p.transmision.relacion) && p.transmision.relacion > 0)) errores.push('la relación de la transmisión no es positiva');
    for (const id of [p.transmision.entrada, p.transmision.salida]) {
      if (id !== undefined && !p.puntosUnion.some((u) => u.id === id)) errores.push(`el punto «${id}» de la transmisión no existe`);
    }
  }
  if (p.categoria === 'mecanismo' && !p.actuador) errores.push('un mecanismo necesita su `actuador`');
  if (p.actuador) for (const e of erroresDeActuador(p.actuador)) errores.push(e);
  if (p.agujeros && !(p.agujeros.pasoM > 0 && p.agujeros.radioM > 0 && p.agujeros.radioM < p.agujeros.pasoM / 2 && p.agujeros.aLoLargo !== p.agujeros.eje)) {
    errores.push('los agujeros necesitan paso y radio positivos (radio menor que medio paso) y un eje distinto de la fila');
  }
  if (p.acople) {
    const a = p.acople;
    if (!(Number.isFinite(a.parMaxNm) && a.parMaxNm > 0)) errores.push('el par máximo del acople no es positivo');
    if (a.clase === 'engranaje' && !(Number.isInteger(a.dientes) && a.dientes! >= 6)) errores.push('un engranaje necesita 6 dientes o más');
    if (a.clase === 'polea' && !(Number.isFinite(a.radioM) && a.radioM! > 0)) errores.push('una polea necesita su radio');
    if (a.clase === 'leva' && !(Number.isFinite(a.excentricidadM) && a.excentricidadM! > 0 && Number.isFinite(a.radioM) && a.radioM! > a.excentricidadM!)) {
      errores.push('una leva necesita su excentricidad y un radio mayor que ella');
    }
  }
  if (p.categoria === 'camara' && !p.camara) errores.push('una pieza cámara necesita su `camara` (campo de visión)');
  if (p.camara && !(Number.isFinite(p.camara.campoVisionGrados) && p.camara.campoVisionGrados >= 10 && p.camara.campoVisionGrados <= 150)) {
    errores.push('el campo de visión de la cámara no está entre 10° y 150°');
  }
  if (p.rangosRueda) {
    for (const [nombre, r] of [['radio', p.rangosRueda.radioM], ['ancho', p.rangosRueda.anchoM]] as const) {
      if (!esRango(r) || r[0] <= 0) errores.push(`el rango de ${nombre} de la rueda no es [mínimo, máximo] positivo`);
    }
  }
  if (p.material && p.materialesPermitidos && !p.materialesPermitidos.includes(p.material)) errores.push('el material por defecto no está entre los permitidos');
  for (const m of [p.material, ...(p.materialesPermitidos ?? [])]) {
    if (m !== undefined && !(IDS_MATERIAL as readonly string[]).includes(m)) errores.push(`material desconocido «${m}»`);
  }
  return errores;
}

const esRango = (r: unknown): r is [number, number] =>
  Array.isArray(r) && r.length === 2 && r.every((n) => typeof n === 'number' && Number.isFinite(n)) && r[0] < r[1];

/** Errores de la definición de un actuador (D-39): recorrido con mínimo menor que máximo y esfuerzo, velocidad y consumo positivos. */
export function erroresDeActuador(a: ActuadorPieza): string[] {
  const errores: string[] = [];
  if (a.tipo !== 'bisagra-motor' && a.tipo !== 'piston') errores.push(`tipo de actuador desconocido «${String(a.tipo)}»`);
  if (!esRango(a.recorrido)) errores.push('el recorrido del actuador no es [mínimo, máximo] con mínimo menor');
  if (!(Number.isFinite(a.esfuerzoMax) && a.esfuerzoMax > 0)) errores.push('el esfuerzo máximo del actuador no es positivo');
  if (!(Number.isFinite(a.velocidadMax) && a.velocidadMax > 0)) errores.push('la velocidad máxima del actuador no es positiva');
  if (!(Number.isFinite(a.consumoW) && a.consumoW >= 0)) errores.push('el consumo del actuador es negativo');
  return errores;
}

/**
 * Valida el catálogo al cargarlo (Fallos de `catalogo-piezas`): una definición con más de 3 stats,
 * sin puntos de unión o con un stat sin unidad se rechaza con el id de la pieza.
 * Si hay un solo error, no entra ninguna pieza: el catálogo no entra a medias.
 */
export function validarCatalogo(catalogo: CatalogoPiezas): ResultadoCatalogo {
  const errores: ErrorCatalogo[] = [];
  const porId = new Map<string, DefinicionPieza>();
  for (const p of catalogo.piezas) {
    for (const motivo of erroresDePieza(p)) errores.push({ piezaId: p.id || '(sin id)', motivo });
    if (porId.has(p.id)) errores.push({ piezaId: p.id, motivo: 'id repetido' });
    porId.set(p.id, p);
  }
  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, catalogo, porId };
}
