// Contrato del nodo `catalogo-piezas` (MAPA.md): la tabla versionada de definiciones de pieza.
import type { Uid, Vec3 } from './comunes';
import type { RuedaTrenPieza } from './rieles';
import { erroresDeRuedaTren } from './rieles';
import type { Conector } from './conectores';
import { erroresDeConectores } from './conectores';
import type { CollarinPieza, PiezaTransmision } from './transmision';
import { erroresDePiezaTransmision } from './transmision';
import type { MedidasMotorPropio } from './motor-propio';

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
  | 'camara'
  // F6 tanda 3 (D-63, aditivo): el cilindro de combustión del motor armado a mano. No es un motor por sí solo: lo es con su pistón, su biela y su manivela.
  | 'cilindro'
  // F13 (D-122, aditivo, BL-T13-CIERRE-A): la hélice de barco. Recibe par por su bisagra como una rueda y empuja solo en el agua (`src/fisica/helice.ts`).
  | 'helice'
  // F19 (D-174, aditivo): el acople, la caja de marchas, el cardán y el diferencial (`DefinicionPieza.piezaTransmision`). `transmision` sigue siendo la de las piezas simples.
  | 'transmision-armada'
  // F24 (D-202, D-209, aditivo): el motor que se armó en el taller de motores (`PiezaColocada.motorPropio`). Aparte de `motor-cilindros`, cuyos caminos no lo conocen (D-205).
  | 'motor-propio';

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
  /**
   * F12 (D-107, campo añadido, opcional): coeficiente de fricción del material al chocar, de 0 a 1. Ausente: la fricción de hoy (el agarre de la pieza),
   * y un vehículo sin materiales no cambia. La cifra de cada material la pone `src/catalogo/materiales.ts` con su fuente.
   */
  friccion?: number;
  /** F12 (D-107, campo añadido, opcional): coeficiente de rebote (restitución) del material, de 0 a 1. Ausente: 0, como hoy. Mayor que 1 se acota a 1. */
  rebote?: number;
}

// — Contacto entre materiales (F12, D-107, `contacto-materiales`). Aditivo: un material sin estas cifras choca como hoy. —

/**
 * Cómo se combinan las fricciones de dos superficies que se tocan: el promedio (`CoefficientCombineRule.Average` de Rapier, la de hoy, RD-58).
 * Fija para todos los colliders: no hay regla por material.
 */
export const REGLA_FRICCION = 'promedio' as const;
/** Cómo se combinan los rebotes de dos superficies: el mayor (`CoefficientCombineRule.Max` de Rapier), para que una pelota rebote igual sobre cualquier suelo. */
export const REGLA_REBOTE = 'maximo' as const;
export type ReglaCombinacion = 'promedio' | 'maximo';

/** El rebote de un material sin cifra (D-107): 0, como chocan hoy las piezas del vehículo. */
export const REBOTE_SIN_CIFRA = 0;

/** Acota un coeficiente de contacto (fricción o rebote) a [0, 1]; null si no es un número finito (sin cifra: «—» con su motivo, nunca 0). Pura. */
export function acotarCoeficiente(x: unknown): number | null {
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  return Math.min(1, Math.max(0, x));
}

/** Combina dos coeficientes con una regla (`REGLA_FRICCION` para la fricción, `REGLA_REBOTE` para el rebote). Pura. */
export function combinarCoeficientes(a: number, b: number, regla: ReglaCombinacion): number {
  return regla === 'promedio' ? (a + b) / 2 : Math.max(a, b);
}

/**
 * La fricción y el rebote con que choca una superficie de este material (D-107). Sin cifra en el material: la fricción es `agarreSinCifra` (la de hoy) y el rebote
 * `REBOTE_SIN_CIFRA`, con `sinCifra` true para que el panel lo diga. Las cifras fuera de [0, 1] se acotan. Pura.
 */
export function contactoDeMaterial(
  m: Pick<MaterialPieza, 'friccion' | 'rebote'> | undefined,
  agarreSinCifra: number,
): { friccion: number; rebote: number; sinCifra: { friccion: boolean; rebote: boolean } } {
  const f = acotarCoeficiente(m?.friccion);
  const r = acotarCoeficiente(m?.rebote);
  return { friccion: f ?? agarreSinCifra, rebote: r ?? REBOTE_SIN_CIFRA, sinCifra: { friccion: f === null, rebote: r === null } };
}

/** Una superficie que toca otra: sus coeficientes (los que usa la física) y, si se sabe, qué le falta y cómo se llama (para el motivo). */
export interface SuperficieContacto {
  friccion: number;
  rebote: number;
  /** Qué cifra no salió del material sino de lo de hoy (fricción = agarre, rebote 0). Ausente: las dos tienen cifra. */
  sinCifra?: { friccion: boolean; rebote: boolean };
  /** Nombre para el motivo («Aluminio», «el suelo»). Ausente: «una de las dos superficies». */
  nombre?: string;
}

/** Lo que resulta cuando dos superficies se tocan («Con lo que toca», M3 de `Materiales.md`). */
export interface ContactoEntre {
  /** Fricción del contacto con `REGLA_FRICCION` (el promedio), sin unidad. */
  friccion: number;
  /** Rebote del contacto con `REGLA_REBOTE` (el mayor), sin unidad. */
  rebote: number;
  /** true donde el resultado usa una cifra que falta en alguna de las dos: el panel muestra «—» con `motivo`, nunca el número como si fuera del material. */
  sinCifra: { friccion: boolean; rebote: boolean };
  /** Por qué falta la cifra, para mostrar junto a «—»; null si no falta nada. */
  motivo: string | null;
}

/** El motivo de una superficie sin cifra (A3 y M4 de `AvisosInteraccion.md`/`Materiales.md`), o null si trae las dos. Pura. */
export function motivoSinCifra(nombre: string, sinCifra: { friccion: boolean; rebote: boolean }): string | null {
  if (sinCifra.friccion && sinCifra.rebote) return `${nombre} aún no trae fricción ni rebote: choca como antes.`;
  if (sinCifra.friccion) return `${nombre} aún no trae fricción: agarra como antes.`;
  if (sinCifra.rebote) return `${nombre} aún no trae rebote: no rebota, como antes.`;
  return null;
}

/**
 * «Con lo que toca» (M3, D-107): la fricción (promedio) y el rebote (el mayor) de dos superficies que se tocan, qué cifra falta y su motivo. Con las reglas del
 * contrato, el rebote del contacto solo depende de una cifra faltante si esa superficie es la que manda (la del mayor); la fricción, de cualquiera de las dos. Pura.
 */
export function contactoEntre(a: SuperficieContacto, b: SuperficieContacto): ContactoEntre {
  const friccion = combinarCoeficientes(a.friccion, b.friccion, REGLA_FRICCION);
  const rebote = combinarCoeficientes(a.rebote, b.rebote, REGLA_REBOTE);
  const faltaF = (s: SuperficieContacto) => !!s.sinCifra?.friccion;
  const faltaR = (s: SuperficieContacto) => !!s.sinCifra?.rebote;
  const mandaR = (s: SuperficieContacto, otra: SuperficieContacto) => faltaR(s) && s.rebote >= otra.rebote;
  const sinCifra = { friccion: faltaF(a) || faltaF(b), rebote: mandaR(a, b) || mandaR(b, a) };
  const motivos: string[] = [];
  for (const [s, otra] of [[a, b], [b, a]] as const) {
    const m = motivoSinCifra(s.nombre ?? 'Una de las dos superficies', { friccion: faltaF(s), rebote: mandaR(s, otra) });
    if (m) motivos.push(m);
  }
  return { friccion, rebote, sinCifra, motivo: motivos.length ? motivos.join(' ') : null };
}

/** Errores de las cifras de contacto de un material (vacío si están bien o faltan, que es válido). Pura. */
export function erroresDeContactoMaterial(m: Pick<MaterialPieza, 'friccion' | 'rebote'>): string[] {
  const errores: string[] = [];
  for (const [nombre, v] of [['fricción', m.friccion], ['rebote', m.rebote]] as const) {
    if (v === undefined) continue;
    if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)) errores.push(`la ${nombre} del material no está entre 0 y 1`);
  }
  return errores;
}

/**
 * F12 (D-106, campo añadido, opcional): la pieza es una cinta transportadora. Su superficie de arriba corre a lo largo del +Z local de la pieza a la velocidad
 * elegida (`PiezaColocada.cinta`, en m/s; negativa, corre al revés). Lo que se apoya encima recibe un impulso tangente acotado por la fricción (`cinta-transportadora`).
 */
export interface CintaPieza {
  /** [mínimo, máximo] de la velocidad de superficie, en m/s. El mínimo puede ser negativo (la cinta corre al revés). */
  velocidadMs: [number, number];
  /** Velocidad con que se coloca, en m/s, dentro del rango. */
  porDefectoMs: number;
}

/** Errores de la `cinta` de una definición (vacío si es válida). Pura. */
export function erroresDeCintaPieza(c: CintaPieza): string[] {
  const errores: string[] = [];
  const r = c.velocidadMs;
  if (!(Array.isArray(r) && r.length === 2 && r.every((x) => Number.isFinite(x)) && r[0] < r[1])) errores.push('el rango de velocidad de la cinta no es [mínimo, máximo]');
  else if (!(Number.isFinite(c.porDefectoMs) && c.porDefectoMs >= r[0] && c.porDefectoMs <= r[1])) errores.push('la velocidad por defecto de la cinta no está dentro de su rango');
  return errores;
}

/**
 * F13 (D-122, campo añadido, opcional): la pieza es una hélice de barco, movida por el motor a través de su eje; empuja solo dentro del agua (fuera da 0 con motivo).
 * `diametroM`: el del disco de las palas; `pasoM`: lo que avanzaría en una vuelta sin resbalar. El empuje lo calcula BL-T13-HELICE (`src/fisica/helice.ts`).
 */
export interface HelicePieza {
  diametroM: number;
  pasoM: number;
}

/** Topes de una hélice que acepta el catálogo, en m (de un modelo de juguete a la de un remolcador). */
export const HELICE_DIAMETRO_MAX_M = 5;
export const HELICE_PASO_MAX_M = 10;

/** Errores de la `helice` de una definición (vacío si es válida): diámetro de más de 0 a `HELICE_DIAMETRO_MAX_M` y paso de más de 0 a `HELICE_PASO_MAX_M`. Pura. */
export function erroresDeHelice(h: HelicePieza): string[] {
  const errores: string[] = [];
  if (!(Number.isFinite(h.diametroM) && h.diametroM > 0 && h.diametroM <= HELICE_DIAMETRO_MAX_M)) errores.push(`el diámetro de la hélice no está entre 0 y ${HELICE_DIAMETRO_MAX_M} m`);
  if (!(Number.isFinite(h.pasoM) && h.pasoM > 0 && h.pasoM <= HELICE_PASO_MAX_M)) errores.push(`el paso de la hélice no está entre 0 y ${HELICE_PASO_MAX_M} m`);
  return errores;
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
  /**
   * El motor por dentro (F6, `mecanica-motor`, D-47; D-33: campo añadido, opcional). Sin él, el motor se calcula como antes de F6 (criterio 3: mismas cifras ±1 %).
   * Con él, la curva de par y potencia, el consumo y la detonación salen de estos cuatro parámetros. Uno fuera de `RANGOS_MECANICA` se recorta con aviso `recortado`.
   */
  mecanica?: MecanicaMotor;
}

// — Motor por dentro (F6, `mecanica-motor`, D-47). Todo aditivo: un motor sin `mecanica` se calcula como antes. —

/**
 * Lo que se elige del motor por dentro. Un solo juego por motor (todos sus cilindros comparten biela, compresión, mezcla y encendido).
 * - `largoBielaMm`: largo de la biela, de centro a centro, en mm. Con la carrera fija la relación biela ÷ carrera (λ del mecanismo = manivela ÷ biela = carrera ÷ (2 × biela)).
 * - `compresion`: relación de compresión, adimensional (10 = 10:1). Más alta, más par y más riesgo de detonar.
 * - `mezcla`: aire ÷ combustible respecto de la justa, como λ (1 = justa; menos de 1 = rica, más combustible; más de 1 = pobre).
 * - `avanceGrados`: avance de encendido, en grados de cigüeñal antes del punto muerto superior. Más avance, más par hasta un punto y más riesgo de detonar.
 * No depende de la pieza `motor-cilindros`: un motor armado a mano con piezas de BL-MEC y reconocido como tal (tanda 3, si se hace) llevará esta misma `MecanicaMotor`
 * y dará `PuntoCurvaMotor`, `DetonacionMotor` y `PoseCilindro` con estas mismas formas; dónde guarda su mecánica lo añade ese bloque, aditivo.
 */
export interface MecanicaMotor {
  largoBielaMm: number;
  compresion: number;
  mezcla: number;
  avanceGrados: number;
}

/**
 * Hasta dónde se puede mover cada parámetro de `MecanicaMotor` ([mínimo, máximo], en las unidades de su campo).
 * `relacionBielaCarrera`: biela ÷ carrera, adimensional; la biela tiene que cumplirla con cada cilindro del motor (si no, se recorta al valor posible más cercano, con aviso).
 */
export interface RangosMecanicaMotor {
  largoBielaMm: [number, number];
  relacionBielaCarrera: [number, number];
  compresion: [number, number];
  mezcla: [number, number];
  avanceGrados: [number, number];
}

/**
 * Rangos del motor por dentro. Biela: 1,6 a 2,2 veces la carrera (motores de calle y de carrera); con carreras de 40 a 120 mm (`RANGOS_MOTOR`), de 64 a 264 mm.
 * Compresión de 6:1 (motor viejo o turbo de mucha presión) a 14:1 (atmosférico de alta compresión). Mezcla de λ 0,8 (rica) a 1,2 (pobre). Avance de 0° a 40°.
 */
export const RANGOS_MECANICA: RangosMecanicaMotor = {
  largoBielaMm: [64, 264],
  relacionBielaCarrera: [1.6, 2.2],
  compresion: [6, 14],
  mezcla: [0.8, 1.2],
  avanceGrados: [0, 40],
};

/** Biela ÷ carrera con la que `mecanicaPorDefecto` arma la biela (la mitad del rango; motores de calle). */
export const RELACION_BIELA_CARRERA_DEFECTO = 1.8;

/**
 * Los valores de referencia: con ellos, el motor da las cifras de antes de F6 (par máximo, potencia, rpm máx. y consumo; criterio 3), así que la mecánica
 * solo cambia algo cuando el jugador se aparta de aquí. 144 mm = 1,8 × la carrera de 80 mm del motor del catálogo; 10:1, λ 1 y 15° son un motor de gasolina de calle
 * que no detona. Para un motor de otra carrera usa `mecanicaPorDefecto(config)`, que ajusta la biela.
 */
export const MECANICA_POR_DEFECTO: MecanicaMotor = { largoBielaMm: 144, compresion: 10, mezcla: 1, avanceGrados: 15 };

/**
 * La mecánica de referencia para un motor dado: `MECANICA_POR_DEFECTO` con la biela a 1,8 × la carrera más larga de sus cilindros, llevada a lo que cumple la
 * relación con todos (y a `RANGOS_MECANICA.largoBielaMm`). Sin cilindros, `MECANICA_POR_DEFECTO`. Pura.
 */
export function mecanicaPorDefecto(config: Pick<ConfiguracionMotorCilindros, 'cilindros'>): MecanicaMotor {
  const carreras = config.cilindros.map((c) => c.carreraMm).filter((c) => Number.isFinite(c) && c > 0);
  if (carreras.length === 0) return { ...MECANICA_POR_DEFECTO };
  const [rMin, rMax] = RANGOS_MECANICA.relacionBielaCarrera;
  const [bMin, bMax] = RANGOS_MECANICA.largoBielaMm;
  const minimo = Math.max(bMin, rMin * Math.max(...carreras));
  const maximo = Math.min(bMax, rMax * Math.min(...carreras));
  const pedido = RELACION_BIELA_CARRERA_DEFECTO * Math.max(...carreras);
  const largoBielaMm = minimo <= maximo ? Math.min(maximo, Math.max(minimo, pedido)) : Math.min(bMax, Math.max(bMin, pedido));
  return { ...MECANICA_POR_DEFECTO, largoBielaMm };
}

/** Un punto de la curva del motor a plena carga: a `rpm` vueltas por minuto, da `parNm` (N·m) y `potenciaKW` (kW) = par × rpm × 2π ÷ 60 ÷ 1000. */
export interface PuntoCurvaMotor {
  rpm: number;
  parNm: number;
  potenciaKW: number;
}

/** El giro del motor al ralentí, en rpm: donde empieza la curva. */
export const RPM_RALENTI = 800;

/** Cuántos puntos lleva `ResultadoMotorCilindros.curva`: de `RPM_RALENTI` a `rpmMax`, los dos incluidos, repartidos parejos (12 tramos). */
export const PUNTOS_CURVA_MOTOR = 13;

/** Las rpm del punto `i` (de 0 a `PUNTOS_CURVA_MOTOR` − 1) de la curva de un motor de `rpmMax`. Pura. */
export function rpmDePuntoCurva(i: number, rpmMax: number): number {
  return RPM_RALENTI + ((rpmMax - RPM_RALENTI) * i) / (PUNTOS_CURVA_MOTOR - 1);
}

/** Potencia de un punto de la curva, en kW, a partir del par (N·m) y las rpm. */
export const potenciaDeParKW = (parNm: number, rpm: number): number => (parNm * rpm * 2 * Math.PI) / 60 / 1000;

/** Qué causa la detonación: la compresión alta, el avance de más o la mezcla pobre. */
export type CausaDetonacion = 'compresion' | 'avance' | 'mezcla';

/**
 * El riesgo de detonación del motor (F6, D-17, D-35: falla sin romper). `ninguna`: nada. `leve`: avisa y baja un poco el par. `fuerte`: baja el par, el motor sale en rojo.
 * `causa`: la que más pesa (ausente con `ninguna`). `mensaje`: una línea para la pantalla, con qué bajar.
 */
export interface DetonacionMotor {
  nivel: 'ninguna' | 'leve' | 'fuerte';
  causa?: CausaDetonacion;
  mensaje: string;
}

/**
 * La posición de un cilindro a un ángulo del cigüeñal (F6, `mecanica-motor`; la anima `banco-pruebas`). Misma cinemática que `cifrasBielaManivela` sin desfase:
 * con r = carrera ÷ 2, L = biela y θ = ángulo del cigüeñal de ese cilindro desde su punto muerto superior, el bulón queda a x = r·cos θ + √(L² − r²·sin² θ) del eje del cigüeñal.
 * - `cilindro`: índice en `ResultadoMotorCilindros.cilindros` (los que entraron).
 * - `anguloCiguenalGrados`: θ de este cilindro, de 0 a 360 (0 = punto muerto superior).
 * - `pistonM`: lo que bajó el pistón desde el punto muerto superior, en m (0 arriba, la carrera abajo): (r + L) − x.
 * - `bielaAnguloGrados`: cuánto se inclina la biela respecto del eje del cilindro, en grados, asin(r·sin θ ÷ L); positivo hacia donde gira el cigüeñal.
 */
export interface PoseCilindro {
  cilindro: number;
  anguloCiguenalGrados: number;
  pistonM: number;
  bielaAnguloGrados: number;
}

/**
 * Firma (solo tipo): la pose de cada cilindro con el cigüeñal en `anguloCiguenalGrados`. La implementa BL-T6-MOTOR; la anima BL-T6-BANCO.
 * Desfase: el del encendido parejo de un motor de cuatro tiempos (`desfaseCilindroGrados`): el cilindro i va (720 ÷ n) × i grados detrás del primero; el orden de encendido es el de la lista.
 */
export type PosesMotor = (config: ConfiguracionMotorCilindros, anguloCiguenalGrados: number) => PoseCilindro[];

/**
 * Cuánto va el cilindro `i` de `n` detrás del primero, en grados de cigüeñal, de 0 a 360: (720 ÷ n) × i, módulo 360 (cuatro tiempos: una explosión cada 720 ÷ n grados).
 * Con 4 cilindros: 0, 180, 0, 180 (el de cuatro en línea de siempre); con 6: 0, 120, 240, 0, 120, 240. Pura.
 */
export function desfaseCilindroGrados(i: number, n: number): number {
  if (!(n > 0)) return 0;
  return (((720 / n) * i) % 360 + 360) % 360;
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

/** `detona` (F6): la combinación de compresión, avance y mezcla detona; el mensaje dice la causa. Va con `cilindro` 0 (es de todo el motor). */
export type TipoAvisoMotor = 'recortado' | 'choca' | 'sobra' | 'detona';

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
  /**
   * F6 (aditivo): la curva a plena carga, `PUNTOS_CURVA_MOTOR` puntos de `RPM_RALENTI` a `rpmMax` (ver `rpmDePuntoCurva`). La llena BL-T6-MOTOR solo con `mecanica`; sin ella, el par por rpm lo da `parACurvaNm`.
   * Ningún punto pasa de `parMaxNm` ni de `potenciaKW` (pueden quedar algo por debajo: los puntos van parejos y el pico puede caer entre dos). Vacía si el motor no da par
   * (con `motivoSinPar`). Ausente en lo calculado antes de F6.
   */
  curva?: PuntoCurvaMotor[];
  /** F6 (aditivo): el riesgo de detonación con la `mecanica` dada. Ausente sin `mecanica` (un motor de antes no detona). */
  detonacion?: DetonacionMotor;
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

// — Medidas ajustables (F17, D-149, D-151, D-153, BL-T17-CONTRATOS). Todo aditivo: ninguna pieza de antes las lleva. —

/** La unidad de una medida ajustable, como sale en pantalla. */
export type UnidadMedida = 'mm' | 'dientes' | '°';

/**
 * Una medida que se cambia con − y + en una pieza colocada. La elegida va en `PiezaColocada.medidas[id]`; ausente, vale `porDefecto`. Los valores posibles son
 * `min`, `min + paso`… hasta `max`.
 */
export interface MedidaAjustable {
  /** Único en la pieza: letras minúsculas sin tildes («largo», «diametro»). */
  id: string;
  /** Como lo lee el jugador: «Largo». */
  nombre: string;
  unidad: UnidadMedida;
  porDefecto: number;
  min: number;
  max: number;
  paso: number;
  /** Qué sube o baja al cambiarla (regla de las cifras): «Más larga pesa más y llega más lejos». */
  queCambia: string;
  /** La que cambian las teclas − y + sin elegir otra. Si ninguna lo dice, la primera. */
  principal?: true;
}

/** Las medidas elegidas de una pieza colocada: id de la medida → valor en su unidad. */
export type MedidasPieza = Record<string, number>;

/** Lo que cambia en una definición con las medidas elegidas (`DefinicionPieza.segunMedidas`). */
export type FormaSegunMedidas = Partial<Pick<DefinicionPieza, 'masa' | 'collider' | 'puntosUnion' | 'conectores' | 'agujeros' | 'cilindro' | 'stats'>>;

/** Tope de medidas ajustables por pieza. */
export const MAX_MEDIDAS_POR_PIEZA = 6;
/** Los dientes elegidos de un engranaje van en esta medida (D-153). */
export const ID_MEDIDA_DIENTES = 'dientes';
const ID_MEDIDA = /^[a-z][a-z0-9-]{0,23}$/;

/** ¿Es un id de medida que se puede guardar en un plano? Nunca un nombre propio de los objetos («constructor»). Pura. */
export function idMedidaBienFormado(x: unknown): x is string {
  return typeof x === 'string' && ID_MEDIDA.test(x) && !(x in Object.prototype);
}

/** Módulo de los engranajes chicos (D-153), en m: la cuarta parte del de hoy. La distancia entre dos ejes cae siempre en múltiplos de 12,5 mm. */
export const MODULO_ENGRANAJE_CHICO_M = 0.00625;
/** Los dientes de un engranaje chico: de 8 a 40, de 4 en 4. */
export const DIENTES_ENGRANAJE_CHICO: DientesAjustables = { min: 8, max: 40, paso: 4 };

/** Hasta dónde se cambian los dientes de un engranaje. */
export interface DientesAjustables {
  min: number;
  max: number;
  paso: number;
}

/**
 * Lo que acopla una pieza con otra (BL-MEC parte 2, D-40). `engranaje`: radio primitivo = dientes × `MODULO_ENGRANAJE_M` ÷ 2, gira sobre su eje Z local.
 * Con `moduloM` (F17), con ese módulo.
 * `polea`: solo con correa, de radio `radioM`, gira sobre su eje Z local. `cremallera`: se desliza a lo largo de su eje X local; los dientes en su cara +Y.
 * `parMaxNm`: el par que aguantan sus dientes; pasarse no la rompe (D-17): el acople patina hasta que la carga baja y después se pone al día.
 */
export interface AcoplePieza {
  clase: 'engranaje' | 'polea' | 'cremallera' | 'leva';
  /** Solo leva (BL-MEC parte 3): cuánto se corre su disco del eje de giro, en m, hacia su +X local. El seguidor sube y baja el doble. */
  excentricidadM?: number;
  /** Solo engranaje. Con `dientesAjustables`, los de fábrica. */
  dientes?: number;
  /** F17 (D-153, aditivo, opcional): solo engranaje, el módulo en m. Ausente: `MODULO_ENGRANAJE_M`, el de siempre. Dos engranajes solo engranan con el mismo. */
  moduloM?: number;
  /** F17 (D-153, aditivo, opcional): solo engranaje; sus dientes se eligen por pieza, en `PiezaColocada.medidas.dientes`. */
  dientesAjustables?: DientesAjustables;
  /** Polea: su radio. Engranaje: se deduce de los dientes (si viene, debe coincidir). Cremallera: no aplica. */
  radioM?: number;
  parMaxNm: number;
  /**
   * F6 (D-40, aditivo, opcional): solo `engranaje`. La pieza es además un escape: una rueda de escape de `dientes` dientes, frenada por un péndulo de `largoPenduloM` m,
   * que deja girar su eje un diente por cada período del péndulo (`periodoPenduloS`): 2π ÷ (`dientes` × período) rad/s, ni más ni menos.
   * Engrana con el resto por sus dientes de engranaje (`dientes` de arriba) con una unión `engranaje` de siempre: no hay unión nueva. Estos son los valores de fábrica;
   * cada pieza colocada los ajusta con `PiezaColocada.escape`.
   */
  escape?: EscapePieza;
}

// — Escape (F6, D-40, `trenes-engranajes`). —

/** Un escape: el largo del péndulo, en m, y los dientes de su rueda de escape (avanza un diente por período). */
export interface EscapePieza {
  largoPenduloM: number;
  dientes: number;
  /**
   * F7 (BL-T7-PULIR, aditivo y opcional): la vuelta que debería dar la rueda de escape, en s. Con ella el ajuste dice cuánto atrasa o adelanta el reloj
   * («Atrasa 5,4 s por minuto», `marchaDelEscape`). Ausente: `META_VUELTA_POR_DEFECTO_S` (un plano de F6 se lee igual).
   */
  metaVueltaS?: number;
}

/** La vuelta que se espera de la rueda de escape si la pieza no dice otra, en s (un minutero: una vuelta por minuto). */
export const META_VUELTA_POR_DEFECTO_S = 60;

/** Hasta dónde se ajusta un escape: el péndulo de 0,05 a 2 m (de 0,45 s a 2,84 s de período) y la rueda de 15 a 60 dientes (entero). */
export const RANGOS_ESCAPE: { largoPenduloM: [number, number]; dientes: [number, number] } = {
  largoPenduloM: [0.05, 2],
  dientes: [15, 60],
};

/** Gravedad con la que se calcula el péndulo si no se da otra, en m/s². */
export const GRAVEDAD_PENDULO_MS2 = 9.81;

/** Período de un péndulo simple de largo `largoM` (m) con gravedad `g` (m/s²), en s: T = 2π·√(L ÷ g). NaN si el largo o la gravedad no son positivos. Pura. */
export function periodoPenduloS(largoM: number, g: number = GRAVEDAD_PENDULO_MS2): number {
  if (!(largoM > 0) || !(g > 0)) return Number.NaN;
  return 2 * Math.PI * Math.sqrt(largoM / g);
}

/** Errores de un escape (vacío si está bien): largo y dientes dentro de `RANGOS_ESCAPE`, dientes entero. */
export function erroresDeEscape(e: EscapePieza): string[] {
  const errores: string[] = [];
  const [lMin, lMax] = RANGOS_ESCAPE.largoPenduloM;
  const [dMin, dMax] = RANGOS_ESCAPE.dientes;
  if (!(Number.isFinite(e?.largoPenduloM) && e.largoPenduloM >= lMin && e.largoPenduloM <= lMax)) errores.push(`el largo del péndulo no está entre ${lMin} y ${lMax} m`);
  if (!(Number.isInteger(e?.dientes) && e.dientes >= dMin && e.dientes <= dMax)) errores.push(`la rueda de escape no tiene entre ${dMin} y ${dMax} dientes`);
  return errores;
}

// — Motor armado a mano (F6 tanda 3, D-63, `reconocer-mecanismos` + `mecanica-motor`). Todo aditivo. —

/**
 * Lo que declara la pieza cilindro de combustión. Su pistón es otra pieza (un bloque, una varilla) unida al cilindro con «Unir → Corredera» en `puntoPiston`,
 * a lo largo del eje del cilindro (`ejeLocal`); con una biela y una manivela armadas con BL-MEC, `reconocer-mecanismos` lo reconoce como motor (`MotorArmado`).
 * - `diametroMm`: el diámetro de fábrica; se ajusta por pieza dentro de `rangoDiametroMm` (los de `RANGOS_MOTOR`).
 * La carrera no se elige: la da la manivela armada (2 × su radio). La biela tampoco: la da la biela armada.
 *
 * Ajuste por pieza: va en `PiezaColocada.motor` (el campo de siempre, sin cambiar el contrato del vehículo). En una pieza cilindro solo cuentan
 * `motor.cilindros[0].diametroMm` y `motor.mecanica` (compresión, mezcla y avance; su `largoBielaMm` no cuenta, lo da la biela armada) y `motor.material`;
 * lo demás lo pone el mecanismo. Si falta, el diámetro de fábrica y `MECANICA_POR_DEFECTO`.
 */
export interface CilindroCombustion {
  diametroMm: number;
  rangoDiametroMm: [number, number];
  /** Id del punto de unión donde va la corredera del pistón. */
  puntoPiston: string;
  /** Eje del cilindro en el marco de la pieza: el pistón se aleja del fondo hacia + este eje. */
  ejeLocal: 'x' | 'y' | 'z';
}

/** Un cilindro de un motor armado: qué piezas lo forman y lo que mide su biela-manivela. */
export interface CilindroArmado {
  /** La pieza cilindro de combustión. */
  cilindro: Uid;
  /** Las piezas del pistón, de la biela y de la manivela (cada una, un cuerpo: lo que la física mueve junto). */
  piston: Uid[];
  biela: Uid[];
  /** Carrera de la biela-manivela, en mm (2 × manivela si la guía pasa por el eje). */
  carreraMm: number;
  /** Largo de la biela, de pasador a bulón, en mm. */
  largoBielaMm: number;
  /** λ = manivela ÷ biela, adimensional. */
  lambda: number;
  /** Desfase de la guía respecto del eje del cigüeñal, en mm (0 si la guía pasa por el eje). */
  desfaseMm: number;
  /**
   * Ángulo del pasador de este cilindro en el cigüeñal, en grados de 0 a 360, medido desde el del primer cilindro en el sentido de la mano derecha sobre `MotorArmado.eje`.
   * Con un cigüeñal compartido, de él sale el orden de encendido.
   */
  anguloPasadorGrados: number;
  /** Dirección de la guía del pistón en el marco del vehículo (unitaria), del eje del cigüeñal hacia el pistón: el punto muerto superior es el pasador apuntando hacia aquí. */
  guia: Vec3;
  /** Dónde está el pasador de la manivela tal como se armó, en m en el marco del vehículo. */
  pasador: Vec3;
}

/**
 * Un motor armado a mano y reconocido (D-63): uno o más cilindros de combustión con su pistón, biela y manivela, sobre el mismo cigüeñal (la manivela que gira en la bancada).
 * `configuracion` es su motor paramétrico equivalente: con ella `calcularMotorCilindros` da su par, potencia, curva, consumo y detonación con las mismas fórmulas
 * que el motor por parámetros (criterio 9b de F6: mismas medidas, mismo par máximo ±5 %). Cada cilindro lleva su diámetro, la carrera de su manivela y la biela
 * del primero; la mecánica (compresión, mezcla, avance) es la del primer cilindro (un motor comparte una sola, como el paramétrico). Puro: es un dato.
 */
export interface MotorArmado {
  /** Las piezas del cigüeñal (el cuerpo de la manivela). */
  ciguenal: Uid[];
  /** Las piezas de la bancada (el cuerpo que no gira: el cilindro va pegado a ella). */
  bancada: Uid[];
  /** Eje y punto de giro del cigüeñal en el marco del vehículo (vector unitario; m). */
  eje: Vec3;
  ancla: Vec3;
  cilindros: CilindroArmado[];
  configuracion: ConfiguracionMotorCilindros;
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
  /** Solo piezas de transmisión simples (categoría `transmision`). Las de F19 llevan `piezaTransmision`. */
  transmision?: TransmisionPieza;
  /** Solo actuadores (categoría `mecanismo`, D-39). */
  actuador?: ActuadorPieza;
  /** Solo piezas cámara (categoría `camara`, D-42). */
  camara?: CamaraPieza;
  /** Solo ruedas cuyo radio y ancho se ajustan (D-43). Si falta, la rueda tiene la medida de su collider. */
  rangosRueda?: RangosRueda;
  /** Solo piezas de armar con agujeros con agujeros (BL-MEC, campo añadido, opcional). */
  agujeros?: AgujerosPieza;
  /**
   * F16 (D-137, D-138, campo añadido, opcional): los conectores de esta pieza a tamaño de fábrica, cuando no salen bien de `puntosUnion`, `agujeros` y la forma
   * (la varilla es una caja y su eje tiene otro radio). Con el campo, son estos y no los calculados; ausente, los calcula `conectores-piezas`.
   */
  conectores?: Conector[];
  /** Solo engranajes, poleas y cremalleras (BL-MEC parte 2, campo añadido, opcional). */
  acople?: AcoplePieza;
  /** Solo el cilindro de combustión del motor armado a mano (F6, D-63, campo añadido, opcional). */
  cilindro?: CilindroCombustion;
  /**
   * Solo ruedas de tren (categoría `rueda-tren`, F8, BL-T8-CONTRATOS, campo añadido, opcional): su pestaña (`src/contratos/rieles.ts`). Se une con bisagra como la rueda
   * de siempre y puede llevar `rangosRueda` y los stats `rigidez`, `recorrido` y `agarre` (sin `agarre`, `AGARRE_RIEL_MU`). La vía la guía si su plano medio cae a
   * `TOLERANCIA_ANCHO_M` del centro de un riel (`ANCHO_VIA_M`).
   */
  ruedaTren?: RuedaTrenPieza;
  /**
   * F10 (D-92, BL-P8 `Simetria.md`, campo añadido, opcional): cómo se refleja la pieza para el espejo y Volteado. Ausente: el que da `reflejoPorDefecto`
   * según su categoría (ver `ReflejoPieza`).
   */
  reflejo?: ReflejoPieza;
  /** F12 (D-106, campo añadido, opcional): la pieza es una cinta transportadora (`CintaPieza`). Su definición en el catálogo la pone BL-T12-CINTA. */
  cinta?: CintaPieza;
  /** F13 (D-122, campo añadido, opcional): la pieza es una hélice de barco (`HelicePieza`). Su definición en el catálogo la pone BL-T13-HELICE. */
  helice?: HelicePieza;
  /** F19 (D-174, campo añadido, opcional): qué pieza de la transmisión es (categoría `transmision-armada`), sus bridas y su configuración de fábrica. */
  piezaTransmision?: PiezaTransmision;
  /** F19 (D-177, campo añadido, opcional): la pieza es un collarín de caja armada en la mesa. */
  collarin?: CollarinPieza;
  /** F17 (D-149, D-151, campo añadido, opcional): las medidas que se cambian con − y +. Las de los dientes salen solas de `acople.dientesAjustables` (`medidasAjustablesDe`). */
  medidas?: MedidaAjustable[];
  /**
   * F17 (campo añadido, opcional): la forma, los puntos, los conectores y la masa que da la pieza con las medidas elegidas. Recibe todas, con las de fábrica en las que
   * faltan y siempre dentro de sus límites. Pura y con el mismo resultado para las mismas medidas. Se lee con `definicionConMedidas`, nunca directo.
   */
  segunMedidas?: (medidas: Readonly<MedidasPieza>) => FormaSegunMedidas;
  /**
   * F24 (D-209, campo añadido, opcional): la forma, los puntos, la brida y la masa que da el motor propio de la pieza. Solo mira lo que mide y pesa. Pura. Como `segunMedidas`, se lee con
   * `definicionConMedidas`, nunca directo; no cuenta como medida ajustable.
   */
  segunMotor?: (motor: Readonly<MedidasMotorPropio>) => FormaSegunMedidas;
}

/** Lo que las funciones de medidas leen de una pieza colocada. */
type ConMedidas = { medidas?: MedidasPieza; motorPropio?: MedidasMotorPropio };

/** Todas las medidas ajustables de una pieza, en su orden: las de su definición y, en un engranaje con `dientesAjustables`, sus dientes. Vacío si no se ajusta. Pura. */
export function medidasAjustablesDe(d: Pick<DefinicionPieza, 'medidas' | 'acople'> | undefined): MedidaAjustable[] {
  if (!d) return [];
  const medidas = [...(d.medidas ?? [])];
  const a = d.acople;
  if (a?.clase === 'engranaje' && a.dientesAjustables && !medidas.some((m) => m.id === ID_MEDIDA_DIENTES)) {
    medidas.push({
      id: ID_MEDIDA_DIENTES,
      nombre: 'Dientes',
      unidad: 'dientes',
      porDefecto: a.dientes ?? a.dientesAjustables.min,
      ...a.dientesAjustables,
      queCambia: 'Con más dientes es más grande y pesa más; movido por uno más chico, gira más lento y con más par.',
    });
  }
  return medidas;
}

/** La medida que cambian las teclas − y +: la `principal`, o la primera. undefined si la pieza no se ajusta. Pura. */
export function medidaPrincipal(d: Pick<DefinicionPieza, 'medidas' | 'acople'> | undefined): MedidaAjustable | undefined {
  const medidas = medidasAjustablesDe(d);
  return medidas.find((m) => m.principal) ?? medidas[0];
}

const enPaso = (m: Pick<MedidaAjustable, 'min' | 'paso'>, v: number): boolean => Math.abs((v - m.min) / m.paso - Math.round((v - m.min) / m.paso)) < 1e-6;

/** Por qué `v` no vale para esa medida, o null si vale: un número, dentro de sus límites y en su paso. Pura. */
export function problemaDeMedida(m: MedidaAjustable, v: unknown): string | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return `«${m.nombre}» no es un número`;
  if (v < m.min || v > m.max) return `«${m.nombre}» va de ${m.min} a ${m.max} ${m.unidad}`;
  if (!enPaso(m, v)) return `«${m.nombre}» va de ${m.paso} en ${m.paso} ${m.unidad}`;
  return null;
}

/** La medida elegida de una pieza, o la de fábrica si no la trae o no vale. Pura. */
export function medidaDe(m: MedidaAjustable, p: ConMedidas | undefined): number {
  const v = p?.medidas && Object.hasOwn(p.medidas, m.id) ? p.medidas[m.id] : undefined;
  return problemaDeMedida(m, v) === null ? v! : m.porDefecto;
}

/** Todas las medidas de una pieza, elegidas o de fábrica. Pura. */
export function medidasDe(d: Pick<DefinicionPieza, 'medidas' | 'acople'> | undefined, p: ConMedidas | undefined): MedidasPieza {
  return Object.fromEntries(medidasAjustablesDe(d).map((m) => [m.id, medidaDe(m, p)]));
}

/** `valor` llevado al paso y a los límites de la medida; `recortada` si se salía de los límites. Un valor que no es número da la de fábrica. Pura. */
export function acotarMedida(m: MedidaAjustable, valor: number): { valor: number; recortada: boolean } {
  if (!Number.isFinite(valor)) return { valor: m.porDefecto, recortada: true };
  const pasos = Math.min(Math.floor((m.max - m.min) / m.paso + 1e-6), Math.max(0, Math.round((valor - m.min) / m.paso)));
  return { valor: Math.round((m.min + pasos * m.paso) * 1e6) / 1e6, recortada: valor < m.min || valor > m.max };
}

/** Lo que pasa al pulsar − (`-1`) o + (`1`): la medida un paso más allá, y `recortada` si ya estaba en su límite. Pura. */
export function pasoDeMedida(m: MedidaAjustable, p: ConMedidas | undefined, sentido: 1 | -1): { valor: number; recortada: boolean } {
  return acotarMedida(m, medidaDe(m, p) + sentido * m.paso);
}

/**
 * La definición de una pieza con sus medidas elegidas: la misma si la pieza no se ajusta (todas las de antes de F17); si no, con lo que dé `segunMedidas`. La forma, los
 * puntos, los conectores y la masa de una pieza ajustable se leen de aquí. Pura.
 */
export function definicionConMedidas(d: DefinicionPieza, p: ConMedidas | undefined): DefinicionPieza {
  if (d.segunMotor && p?.motorPropio) return { ...d, ...d.segunMotor(p.motorPropio) };
  return d.segunMedidas ? { ...d, ...d.segunMedidas(medidasDe(d, p)) } : d;
}

/** Errores de las medidas ajustables de una definición (vacío si están bien). Pura. */
export function erroresDeMedidas(medidas: readonly MedidaAjustable[]): string[] {
  const errores: string[] = [];
  const ids = new Set<string>();
  if (medidas.length > MAX_MEDIDAS_POR_PIEZA) errores.push(`tiene ${medidas.length} medidas; el máximo es ${MAX_MEDIDAS_POR_PIEZA}`);
  if (medidas.filter((m) => m.principal).length > 1) errores.push('tiene más de una medida principal');
  for (const m of medidas) {
    const n = `la medida «${m.id}»`;
    if (!idMedidaBienFormado(m.id)) errores.push(`${n} tiene un id que no se puede guardar`);
    if (ids.has(m.id)) errores.push(`${n} está repetida`);
    ids.add(m.id);
    if (!m.nombre?.trim() || !m.queCambia?.trim()) errores.push(`${n} necesita su nombre y qué cambia`);
    if (!['mm', 'dientes', '°'].includes(m.unidad)) errores.push(`${n} no tiene una unidad conocida`);
    if (!esRango([m.min, m.max]) || !(Number.isFinite(m.paso) && m.paso > 0)) errores.push(`${n} necesita un mínimo menor que su máximo y un paso positivo`);
    else if (!enPaso(m, m.max)) errores.push(`${n} no llega a su máximo con su paso`);
    else if (problemaDeMedida(m, m.porDefecto) !== null) errores.push(`${n} trae de fábrica un valor que no vale`);
  }
  return errores;
}

/**
 * Cómo se refleja una pieza respecto del plano X = 0 del vehículo (F10, D-92). Siempre cambia la pose (`poseEspejada` de `vehiculo.ts`) y lleva la marca `espejada`; además:
 * - `forma`: solo se refleja el dibujo (escala −1 en X local); para una pieza simétrica no cambia nada que se vea (estructura, batería, tanque, cámara…).
 * - `giro`: tiene sentido de giro y la copia gira al revés, para que las dos empujen o avancen hacia el mismo lado: rueda, rueda de tren, motor, motor de cilindros,
 *   transmisión, propulsor con hélice y bisagra con motor (`ConfiguracionActuador.giro.rpm` cambia de signo; una rueda motriz invierte su par).
 * - `lado`: tiene lado (izquierda o derecha) y el dibujo y su fuerza se reflejan: un ala o un alerón con perfil, que empuja hacia el mismo lado que su gemela.
 */
export type ReflejoPieza = 'forma' | 'giro' | 'lado';

/** El reflejo de una pieza: el de su definición, o el de su categoría (rueda, rueda de tren, motor, motor de cilindros, transmisión, propulsor y mecanismo con giro: `giro`; ala: `lado`; el resto: `forma`). Pura. */
export function reflejoPorDefecto(d: Pick<DefinicionPieza, 'categoria' | 'reflejo'>): ReflejoPieza {
  if (d.reflejo) return d.reflejo;
  switch (d.categoria) {
    case 'rueda':
    case 'rueda-tren':
    case 'motor':
    case 'motor-cilindros':
    case 'transmision':
    case 'propulsor':
    case 'mecanismo':
    case 'helice':
    case 'motor-propio':
      return 'giro';
    case 'ala':
      return 'lado';
    default:
      return 'forma';
  }
}

/** El módulo de un engranaje, en m: el suyo o el de siempre. Pura. */
export function moduloDeAcopleM(a: AcoplePieza): number {
  return a.moduloM ?? MODULO_ENGRANAJE_M;
}

/** Los dientes de un engranaje colocado: los elegidos si se ajustan, o los de su definición. Pura. */
export function dientesDeAcople(a: AcoplePieza, p?: ConMedidas): number {
  const m = a.dientesAjustables ? medidasAjustablesDe({ acople: a })[0] : undefined;
  return m ? medidaDe(m, p) : (a.dientes ?? 0);
}

/** El radio primitivo de una pieza con acople, en m (null en una cremallera o sin acople). `p`, la pieza colocada, cuenta en un engranaje de dientes ajustables (F17). */
export function radioAcopleM(a: AcoplePieza | undefined, p?: ConMedidas): number | null {
  if (!a || a.clase === 'cremallera' || a.clase === 'leva') return null;
  if (a.clase === 'engranaje') return (dientesDeAcople(a, p) * moduloDeAcopleM(a)) / 2;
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
  if (p.conectores) errores.push(...erroresDeConectores(p.conectores));
  if (p.acople) {
    const a = p.acople;
    if (!(Number.isFinite(a.parMaxNm) && a.parMaxNm > 0)) errores.push('el par máximo del acople no es positivo');
    if (a.clase === 'engranaje' && !(Number.isInteger(a.dientes) && a.dientes! >= 6)) errores.push('un engranaje necesita 6 dientes o más');
    // F17 (D-153, aditivo): ninguna pieza de antes lleva `moduloM` ni `dientesAjustables`.
    if ((a.moduloM !== undefined || a.dientesAjustables) && a.clase !== 'engranaje') errores.push('solo un engranaje lleva módulo o dientes ajustables');
    if (a.moduloM !== undefined && !(Number.isFinite(a.moduloM) && a.moduloM > 0)) errores.push('el módulo del engranaje no es positivo');
    if (a.dientesAjustables) {
      const { min, max, paso } = a.dientesAjustables;
      if (![min, max, paso].every(Number.isInteger) || min < 6) errores.push('los dientes ajustables son enteros, de 6 o más');
      if (p.medidas?.some((m) => m.id === ID_MEDIDA_DIENTES)) errores.push('los dientes ajustables ya son una medida: no se repiten en `medidas`');
    }
    if (a.clase === 'polea' && !(Number.isFinite(a.radioM) && a.radioM! > 0)) errores.push('una polea necesita su radio');
    if (a.clase === 'leva' && !(Number.isFinite(a.excentricidadM) && a.excentricidadM! > 0 && Number.isFinite(a.radioM) && a.radioM! > a.excentricidadM!)) {
      errores.push('una leva necesita su excentricidad y un radio mayor que ella');
    }
    if (a.escape) {
      if (a.clase !== 'engranaje') errores.push('solo un engranaje puede ser escape');
      for (const e of erroresDeEscape(a.escape)) errores.push(e);
    }
  }
  if (p.motorCilindros?.mecanica) for (const e of erroresDeMecanica(p.motorCilindros.mecanica)) errores.push(e);
  if (p.categoria === 'cilindro' && !p.cilindro) errores.push('un cilindro de combustión necesita su `cilindro` (diámetro y punto del pistón)');
  if (p.cilindro) {
    const c = p.cilindro;
    if (!esRango(c.rangoDiametroMm) || c.rangoDiametroMm[0] <= 0) errores.push('el rango de diámetro del cilindro no es [mínimo, máximo] positivo');
    else if (!(c.diametroMm >= c.rangoDiametroMm[0] && c.diametroMm <= c.rangoDiametroMm[1])) errores.push('el diámetro del cilindro no está dentro de su rango');
    const punto = p.puntosUnion.find((u) => u.id === c.puntoPiston);
    if (!punto) errores.push(`el punto «${c.puntoPiston}» del pistón no existe`);
    else if (!admiteUnion(punto.tipos, 'corredera')) errores.push(`el punto «${c.puntoPiston}» del pistón no admite corredera`);
  }
  // F8 (aditivo): ninguna pieza de antes es `rueda-tren` (la categoría existía sin piezas), así que ninguna pieza de antes cambia de válida a inválida.
  if (p.categoria === 'rueda-tren' && !p.ruedaTren) errores.push('una rueda de tren necesita su `ruedaTren` (alto de la pestaña)');
  if (p.ruedaTren) {
    if (p.categoria !== 'rueda-tren') errores.push('solo una pieza de categoría `rueda-tren` lleva `ruedaTren`');
    for (const e of erroresDeRuedaTren(p.ruedaTren)) errores.push(e);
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
  // F12 (D-106, aditivo): ninguna pieza de antes lleva `cinta`, así que ninguna cambia de válida a inválida.
  if (p.cinta) for (const e of erroresDeCintaPieza(p.cinta)) errores.push(e);
  // F13 (D-122, aditivo): ninguna pieza de antes lleva `helice`.
  if (p.helice) for (const e of erroresDeHelice(p.helice)) errores.push(e);
  // F19 (D-174, D-177, aditivo): ninguna pieza de antes lleva `piezaTransmision` ni `collarin`.
  if ((p.categoria === 'transmision-armada') !== (p.piezaTransmision !== undefined)) errores.push('una pieza de categoría `transmision-armada` lleva `piezaTransmision`, y solo ella');
  if (p.piezaTransmision) errores.push(...erroresDePiezaTransmision(p.piezaTransmision, (p.conectores ?? []).filter((c) => c.clase === 'brida').map((c) => c.id)));
  if (p.collarin && !(p.collarin.carreraM > 0 && p.collarin.parMaxNm > 0 && Number.isFinite(p.collarin.carreraM + p.collarin.parMaxNm))) errores.push('un collarín necesita su carrera y su par máximo positivos');
  // F17 (D-149, D-151, aditivo): ninguna pieza de antes lleva `medidas`.
  const ajustables = medidasAjustablesDe(p);
  if (ajustables.length) errores.push(...erroresDeMedidas(ajustables));
  if (p.segunMedidas && !ajustables.length) errores.push('da una forma según sus medidas, pero no tiene medidas que ajustar');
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

/** Errores de una `MecanicaMotor` (vacío si está bien): los cuatro números finitos y dentro de `RANGOS_MECANICA` (la relación con la carrera la recorta el cálculo). */
export function erroresDeMecanica(m: MecanicaMotor): string[] {
  const errores: string[] = [];
  const campos: [keyof MecanicaMotor, string, string][] = [
    ['largoBielaMm', 'el largo de la biela', 'mm'],
    ['compresion', 'la relación de compresión', ':1'],
    ['mezcla', 'la mezcla (λ)', ''],
    ['avanceGrados', 'el avance de encendido', '°'],
  ];
  for (const [campo, nombre, unidad] of campos) {
    const [min, max] = RANGOS_MECANICA[campo];
    const v = m?.[campo];
    if (!(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max)) errores.push(`${nombre} no está entre ${min} y ${max}${unidad ? ' ' + unidad : ''}`);
  }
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
