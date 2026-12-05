// Contrato del nodo `vistas-analisis` (F7, BL-T7-CONTRATOS; D-41, D-7, D-9, D-35): las tres capas de análisis que se dibujan sobre la creación.
// Aditivo (D-33): ningún contrato de antes cambia de nombre, de tipo ni de significado; un plano de F6 carga igual y `VERSION_GRAFO` no sube.
// Las capas son aproximaciones con lo que ya se calcula (D-41): sin elementos finitos ni simulación de flujo. Nada aquí conoce un vehículo de ejemplo.
// Solo tipos, constantes y funciones puras: el cálculo lo hace `src/vistas/` (BL-T7-DATOS) y el dibujo `src/render/` y `src/ui/` (BL-T7-CAPAS).
import type { DefinicionPieza } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import { nivelDeUso, UMBRAL_AMARILLO, type NivelMarca } from './diagnostico';
import type { BalanceCombustible, BalanceEnergia, RepartoEnergia } from './energia';
import type { BotonEntrada } from './entrada';
import type { EstadoFisico, FuerzaPieza, Telemetria } from './fisica';
import type { OrdenesPiezas } from './ordenes';
import type { GrafoVehiculo } from './vehiculo';

// — Estado de las capas —

/** Las tres capas (criterio 6 de F7): cada una se enciende y se apaga por separado. */
export type CapaVista = 'esfuerzo' | 'aire' | 'flujo';

/** Las capas en el orden en que se muestran sus botones y se leen sus teclas. */
export const CAPAS_VISTA = ['esfuerzo', 'aire', 'flujo'] as const satisfies readonly CapaVista[];

/**
 * Qué capas se ven y de dónde sale el aire (Wlady 1a y 2a, 2026-12-04).
 * - `encendidas`: las capas encendidas, sin repetir, en cualquier orden; vacía = ninguna (el costo vuelve a cero, criterio 7).
 * - `vientoKmh`: solo en el taller, la velocidad del túnel de viento en km/h, dentro de `RANGO_VIENTO_KMH`. En la prueba va ausente: el aire sale de la velocidad real.
 * - `origen`: `taller` (sin física: el aire sale del túnel y el esfuerzo y el flujo de lo que se puede calcular sin moverse) o `prueba` (de la física de cada paso).
 */
export interface EstadoVistas {
  encendidas: CapaVista[];
  vientoKmh?: number;
  origen: 'taller' | 'prueba';
}

/**
 * Hasta dónde se mueve el túnel de viento, en km/h ([mínimo, máximo]). De 0 (aire quieto: sin líneas ni centro de presión, y lo dice) a 300 km/h:
 * cubre un carro a fondo y un avión liviano despegando y en crucero. Más allá la aerodinámica simplificada (D-9, fuerzas con v²) deja de ser creíble
 * sin compresibilidad; un cohete más rápido se mira en la prueba, con su velocidad real.
 */
export const RANGO_VIENTO_KMH: [number, number] = [0, 300];

/** Velocidad con que arranca el túnel, en km/h: 100 es una velocidad de carretera y la de despegue de un avión liviano; con ella las fuerzas ya se ven (crecen con v²). */
export const VIENTO_POR_DEFECTO_KMH = 100;

/** Cuánto sube o baja el túnel con cada pulsación de `vientoSubir` / `vientoBajar`, en km/h (30 pasos de punta a punta del rango). */
export const PASO_VIENTO_KMH = 10;

/** El estado con que arranca cada modo: todo apagado; en el taller, el túnel en `VIENTO_POR_DEFECTO_KMH`. */
export function estadoVistasInicial(origen: EstadoVistas['origen']): EstadoVistas {
  return origen === 'taller' ? { encendidas: [], vientoKmh: VIENTO_POR_DEFECTO_KMH, origen } : { encendidas: [], origen };
}

/** Enciende la capa si está apagada y la apaga si está encendida. Puro: devuelve un estado nuevo. */
export function alternarCapa(estado: EstadoVistas, capa: CapaVista): EstadoVistas {
  const encendidas = estado.encendidas.includes(capa) ? estado.encendidas.filter((c) => c !== capa) : [...estado.encendidas, capa];
  return { ...estado, encendidas };
}

/** Mueve el túnel `pasos` veces `PASO_VIENTO_KMH` (negativo baja), recortado a `RANGO_VIENTO_KMH`. En la prueba no hace nada (no hay túnel). */
export function cambiarViento(estado: EstadoVistas, pasos: number): EstadoVistas {
  if (estado.origen !== 'taller') return estado;
  const actual = estado.vientoKmh ?? VIENTO_POR_DEFECTO_KMH;
  const nuevo = Math.min(RANGO_VIENTO_KMH[1], Math.max(RANGO_VIENTO_KMH[0], actual + pasos * PASO_VIENTO_KMH));
  return { ...estado, vientoKmh: nuevo };
}

// — Aviso de aproximación —

/** El texto corto que acompaña a cada capa encendida (criterio 6, D-41): dice que es una aproximación. BL-P5 decide dónde va. */
export const AVISO_APROXIMACION: Record<CapaVista, string> = {
  esfuerzo: 'Aproximación: uso de la capacidad de cada pieza entera, no una simulación de esfuerzos dentro de la pieza.',
  aire: 'Aproximación: líneas trazadas con las fuerzas de cada pieza, no una simulación del flujo de aire.',
  flujo: 'Aproximación: reparto de energía y combustible por cable en este paso, no una simulación de circuitos.',
};

// — Esfuerzo —

/**
 * El esfuerzo de una pieza (criterio 3). `uso` es la misma fracción que `Telemetria.usoCapacidad` y que `diagnostico-fallas` (D-35, D-45):
 * 1 = 100 % de lo que aguanta; 1,4 = se le pide el 140 % y limita. `null` = no se puede calcular (la pieza no tiene capacidad que medir):
 * entonces `motivo` dice por qué, en una línea para la pantalla, y la pieza sale en gris con «—», nunca en azul ni con 0.
 * Una pieza con capacidad pero sin carga en este paso lleva `uso: 0` (azul).
 */
export interface EsfuerzoPieza {
  uid: string;
  uso: number | null;
  motivo?: string;
  /**
   * F7 tanda 2 (BL-T7-DATOS, a pedido de BL-P5; aditivos y opcionales): las dos cifras de las que sale `uso` (`uso` = `pedido` ÷ `capacidad`), en `unidad`
   * (`N·m` para el par de una pieza del camino de fuerza o de una bisagra, `N` para un pistón). Sirven para el detalle también por debajo del 80 %, donde el
   * diagnóstico no da motivo. Ausentes si la fuente no las da (una rueda por su agarre, sin límite en este paso) o si `uso` es null.
   */
  pedido?: number;
  capacidad?: number;
  unidad?: string;
}

/**
 * Nombres de token de color de la capa de esfuerzo (el valor lo da BL-P5 en `src/estilo/tokens.css`, como `--<token>`; aquí nunca hex).
 * El amarillo y el rojo son los mismos tokens que ya usa el diagnóstico en la escena (`--diag-cerca`, `--diag-pasado`): así el rojo de la capa es el del diagnóstico.
 * `esfuerzo-bajo` (azul, uso 0) y `esfuerzo-sin-dato` (gris, sin capacidad) son nuevos: los pone BL-P5.
 * `esfuerzo-1`, `esfuerzo-2` y `esfuerzo-3` (F7 tanda 2, aditivos): los tramos de 20 a 40, 40 a 60 y 60 a 80 % de la rampa por tramos de `CapasAnalisis.md`
 * (`esfuerzo-bajo` queda de 0 a 20 %). No cambian los umbrales ni `nivel`: el amarillo y el rojo siguen donde los pone `nivelDeUso`.
 */
export type TokenEsfuerzo = 'esfuerzo-bajo' | 'esfuerzo-1' | 'esfuerzo-2' | 'esfuerzo-3' | 'diag-cerca' | 'diag-pasado' | 'esfuerzo-sin-dato';

/**
 * El color de una pieza: el tono es la mezcla de `desde` hacia `hasta` en la fracción `t` (0 = todo `desde`, 1 = todo `hasta`), en el espacio que elija el dibujo.
 * `nivel` es exactamente `nivelDeUso(uso)` (null por debajo del amarillo o sin dato).
 */
export interface ColorEsfuerzo {
  desde: TokenEsfuerzo;
  hasta: TokenEsfuerzo;
  t: number;
  nivel: NivelMarca | null;
}

/**
 * Color de la capa de esfuerzo según el uso. Puro.
 * - `null`, NaN o negativo: gris (`esfuerzo-sin-dato`), nivel null.
 * - de 0 a `UMBRAL_AMARILLO` (sin llegar): de azul (`esfuerzo-bajo`) hacia amarillo (`diag-cerca`), `t = uso ÷ UMBRAL_AMARILLO`.
 * - de `UMBRAL_AMARILLO` a 1 (sin llegar): amarillo pleno, nivel `amarillo` (como `nivelDeUso`).
 * - desde 1: rojo pleno (`diag-pasado`), nivel `rojo` (como `nivelDeUso`).
 * Así el amarillo y el rojo empiezan justo donde los marca el diagnóstico (criterio 3).
 */
export function colorEsfuerzo(uso: number | null): ColorEsfuerzo {
  if (uso === null || !Number.isFinite(uso) || uso < 0) return { desde: 'esfuerzo-sin-dato', hasta: 'esfuerzo-sin-dato', t: 0, nivel: null };
  const nivel = nivelDeUso(uso);
  if (nivel === 'rojo') return { desde: 'diag-pasado', hasta: 'diag-pasado', t: 1, nivel };
  if (nivel === 'amarillo') return { desde: 'diag-cerca', hasta: 'diag-cerca', t: 1, nivel };
  return { desde: 'esfuerzo-bajo', hasta: 'diag-cerca', t: uso / UMBRAL_AMARILLO, nivel: null };
}

// — Aire —

/**
 * Una línea de aire (streamline): la polilínea que sigue el aire al pasar por la creación.
 * - `puntos`: en m, en el marco del vehículo (X a la izquierda, Y arriba, Z adelante), del viento de frente hacia atrás; al menos 2 y como mucho `PUNTOS_MAX_LINEA_AIRE`.
 * - `desvio`: cuánto se aparta del viento libre, de 0 (recta) a 1 (se tuerce `DESVIO_MAX_GRADOS` o más en algún tramo), para el color.
 */
export interface LineaAire {
  puntos: Vec3[];
  desvio: number;
}

/**
 * La capa de aire de un paso (criterio 4).
 * - `lineas`: las líneas que se dibujan (`lineas.length === lineasDibujadas`).
 * - `centroPresion`: en m, marco del vehículo: el punto de aplicación de la suma de las fuerzas aerodinámicas por pieza (fórmula en `centroDePresion`).
 *   null si no hay piezas que den fuerza de aire o no hay velocidad; entonces `motivo` dice cuál de las dos.
 * - `sustentacionN` y `arrastreN`: la suma de esas fuerzas descompuesta según el viento, en N (fórmula en `descomponerAire`); 0 sin aire es un valor medido, no un «no se sabe».
 * - `lineasPedidas`: las que pidió el dibujo (`LINEAS_AIRE_POR_DEFECTO`, o menos si la fluidez cae); `lineasDibujadas`: las que salieron (≤ pedidas).
 * - `motivoLineas`: obligatorio si salieron menos de las pedidas con velocidad (criterio 7: «dibuja menos líneas y lo dice»).
 */
export interface CapaAire {
  lineas: LineaAire[];
  centroPresion: Vec3 | null;
  motivo?: string;
  sustentacionN: number;
  arrastreN: number;
  lineasPedidas: number;
  lineasDibujadas: number;
  motivoLineas?: string;
  /** F7 tanda 2 (aditivo, opcional): el centro de masa de la creación, en m y en el mismo marco, para decir dónde queda el centro de presión respecto de él. */
  centroMasa?: Vec3;
  /**
   * F7 tanda 2 (aditivo, opcional): la sustentación y el arrastre de cada pieza que da fuerza de aire, en N, con la misma descomposición que la suma
   * (`descomponerAire`); el arrastre del vehículo entero va con el uid de la pieza a la que lo anota la física. Su suma es `sustentacionN` y `arrastreN`.
   */
  porPieza?: { uid: string; sustentacionN: number; arrastreN: number }[];
}

/** Líneas de aire con que arranca la capa. Sin medir en el iPhone 12 (pregunta abierta del nodo, criterio 14): 24 cubre un vehículo de 3 × 3 m con una línea cada ≈ 0,6 m. */
export const LINEAS_AIRE_POR_DEFECTO = 24;

/** Lo menos que baja la capa si cae la fluidez: con menos de 6 líneas ya no se ve por dónde se desvía el aire. Por debajo, se apaga la capa y lo dice. */
export const LINEAS_AIRE_MIN = 6;

/** Tope de puntos por línea, para acotar el costo de dibujo (sin medir). */
export const PUNTOS_MAX_LINEA_AIRE = 64;

/** Ángulo de desvío que vale `desvio` = 1, en grados. */
export const DESVIO_MAX_GRADOS = 45;

/** Por debajo de esta suma de módulos de fuerza de aire, en N, no hay centro de presión (sin velocidad o sin piezas que den fuerza). */
export const FUERZA_AIRE_MIN_N = 0.01;

/**
 * ¿Es una fuerza del aire? Las que la física anota como `arrastre` o `sustentacion`, y la que no lleva `tipo` (el arrastre del vehículo entero sin propulsor,
 * en su centro de masa, D-9). Las de rueda, freno y empuje no lo son.
 */
export function esFuerzaAerodinamica(f: Pick<FuerzaPieza, 'tipo'>): boolean {
  return f.tipo === undefined || f.tipo === 'arrastre' || f.tipo === 'sustentacion';
}

/**
 * Centro de presión: media de los puntos de aplicación de cada fuerza de aire, ponderada por el módulo de su fuerza:
 *   CP = Σ |Fᵢ| · pᵢ ÷ Σ |Fᵢ|
 * Con fuerzas paralelas es exactamente el punto de aplicación de su suma (el momento coincide); con fuerzas en distintas direcciones es el promedio que
 * se dibuja (queda siempre entre las piezas que dan fuerza). Fuerzas y puntos en el mismo marco; lo devuelve en ese marco.
 * null si Σ |Fᵢ| < `FUERZA_AIRE_MIN_N`. Puro: lo usan BL-T7-DATOS y las pruebas.
 */
export function centroDePresion(fuerzas: readonly { fuerza: Vec3; punto: Vec3 }[]): Vec3 | null {
  let suma = 0;
  const c: Vec3 = [0, 0, 0];
  for (const f of fuerzas) {
    const m = Math.hypot(f.fuerza[0], f.fuerza[1], f.fuerza[2]);
    if (!Number.isFinite(m)) continue;
    suma += m;
    c[0] += m * f.punto[0];
    c[1] += m * f.punto[1];
    c[2] += m * f.punto[2];
  }
  if (suma < FUERZA_AIRE_MIN_N) return null;
  return [c[0] / suma, c[1] / suma, c[2] / suma];
}

/**
 * Descompone la suma de las fuerzas de aire según la velocidad del vehículo `velocidad` (m/s, mismo marco que las fuerzas):
 * - `arrastreN` = −ΣF · v̂ (positivo cuando frena);
 * - `sustentacionN` = ΣF · û, con û = el eje arriba del marco (Y) sin su parte a lo largo de v̂, normalizado (positivo hacia arriba; un alerón da negativo).
 *   Si la velocidad va casi a lo largo de Y (un cohete subiendo), û es el eje Z sin su parte a lo largo de v̂.
 * Sin velocidad (|v| < 0,01 m/s) devuelve 0 y 0. Hace falta porque la física de hoy anota la fuerza de una aleta (normal y de canto juntas) como `arrastre`.
 */
export function descomponerAire(fuerzas: readonly { fuerza: Vec3 }[], velocidad: Vec3): { sustentacionN: number; arrastreN: number } {
  const rapidez = Math.hypot(velocidad[0], velocidad[1], velocidad[2]);
  if (!(rapidez >= 0.01)) return { sustentacionN: 0, arrastreN: 0 };
  const v: Vec3 = [velocidad[0] / rapidez, velocidad[1] / rapidez, velocidad[2] / rapidez];
  const total: Vec3 = [0, 0, 0];
  for (const f of fuerzas) for (let i = 0; i < 3; i++) total[i]! += f.fuerza[i]!;
  const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sinV = (e: Vec3): Vec3 => {
    const k = punto(e, v);
    return [e[0] - k * v[0], e[1] - k * v[1], e[2] - k * v[2]];
  };
  let u = sinV([0, 1, 0]);
  if (Math.hypot(...u) < 1e-6) u = sinV([0, 0, 1]);
  const n = Math.hypot(...u);
  return { sustentacionN: punto(total, [u[0] / n, u[1] / n, u[2] / n]), arrastreN: -punto(total, v) };
}

// — Flujo —

/**
 * Un tramo de la capa de flujo: un cable con lo que pasa por él en este paso (criterio 5).
 * - `cable`, `desde`, `hasta`: los uid del `Cable` del grafo y de sus dos piezas (fuente → consumidor).
 * - `caudal`: ≥ 0. En W si la fuente es eléctrica (batería o generador, D-7); en L/h si es un tanque que alimenta un motor de cilindros (D-32).
 * - `motivo`: obligatorio si `caudal` es 0 (el consumidor sale quieto y dice por qué: fuente vacía, sin pedido, sin cable a una fuente con carga…).
 */
export interface TramoFlujo {
  cable: string;
  desde: string;
  hasta: string;
  caudal: number;
  unidad: 'W' | 'L/h';
  motivo?: string;
  /** F7 tanda 2 (aditivo, opcional): lo que pide el consumidor de este tramo, en la misma `unidad` («recibe 5 000 de 8 000 W»). Ausente si el tramo no llega a un consumidor. */
  pedido?: number;
}

/**
 * La capa de flujo de un paso. Regla (criterio 5): en cada fuente, la suma de `caudal` de sus tramos es lo que entrega ahora —
 * su producción en W si es eléctrica (lo que reparte `red-energia`), su gasto en L/h si es un tanque — dentro de `TOLERANCIA_FLUJO` (±1 %). Se comprueba con `erroresCuadreFlujo`.
 */
export interface CapaFlujo {
  tramos: TramoFlujo[];
}

/** Tolerancia del cuadre de cada fuente: ±1 % de lo que entrega (con 0,001 de piso para fuentes en 0). */
export const TOLERANCIA_FLUJO = 0.01;

/** Suma de lo que sale de cada fuente, por uid y unidad. Puro. */
export function salidaPorFuente(capa: CapaFlujo): Record<Uid, { caudal: number; unidad: TramoFlujo['unidad'] }> {
  const salida: Record<Uid, { caudal: number; unidad: TramoFlujo['unidad'] }> = {};
  for (const t of capa.tramos) {
    const s = (salida[t.desde] ??= { caudal: 0, unidad: t.unidad });
    s.caudal += t.caudal;
  }
  return salida;
}

/** Errores del cuadre (vacío si cuadra): cada fuente de `esperado` suma lo esperado (±1 %) y en su unidad; ninguna fuente sobra. */
export function erroresCuadreFlujo(capa: CapaFlujo, esperado: Record<Uid, { caudal: number; unidad: TramoFlujo['unidad'] }>): string[] {
  const errores: string[] = [];
  const salida = salidaPorFuente(capa);
  for (const [uid, e] of Object.entries(esperado)) {
    const s = salida[uid] ?? { caudal: 0, unidad: e.unidad };
    if (s.unidad !== e.unidad) errores.push(`«${uid}» sale en ${s.unidad} y se esperaba ${e.unidad}`);
    if (Math.abs(s.caudal - e.caudal) > Math.max(TOLERANCIA_FLUJO * Math.abs(e.caudal), 0.001)) errores.push(`de «${uid}» salen ${s.caudal} ${s.unidad} y entrega ${e.caudal} ${e.unidad}`);
  }
  for (const uid of Object.keys(salida)) if (!(uid in esperado)) errores.push(`«${uid}» no es una fuente esperada`);
  return errores;
}

// — Firmas del cálculo (las implementa BL-T7-DATOS en `src/vistas/`) —

/** Cómo el cálculo encuentra la definición de una pieza por su tipo (la misma forma que usa la física). */
export type BuscarDefinicion = (tipo: string) => DefinicionPieza | undefined;

/**
 * Esfuerzo de cada pieza del grafo, una entrada por pieza y en su orden. En la prueba, `telemetria` es la del paso (su `usoCapacidad` manda: la cifra es la
 * misma que dan el panel y el diagnóstico, ±1 %); en el taller va null y el cálculo dice lo que se puede saber quieto. Puro: no cambia el grafo (D-11).
 */
export type CalcularEsfuerzo = (grafo: GrafoVehiculo, def: BuscarDefinicion, telemetria: Telemetria | null) => EsfuerzoPieza[];

/**
 * Capa de aire. `estado`: el estado físico del paso en la prueba (sus `fuerzas` de aire mandan), null en el taller (el cálculo arma las fuerzas de aire
 * con las mismas fórmulas de la física y el viento de frente). `velocidadKmh`: la del túnel en el taller o la real en la prueba. `lineasPedidas`: entre
 * `LINEAS_AIRE_MIN` y `LINEAS_AIRE_POR_DEFECTO`. `densidadAireKgM3`: la del lugar (1,225 a nivel del mar si falta). Puro.
 */
export type CalcularAire = (
  grafo: GrafoVehiculo,
  def: BuscarDefinicion,
  estado: EstadoFisico | null,
  velocidadKmh: number,
  lineasPedidas: number,
  densidadAireKgM3?: number,
) => CapaAire;

/** Lo que la capa de flujo lee de un paso. Todo null en el taller (el cálculo puede suponer cada consumidor a su consumo nominal y decirlo en `motivo`). */
export interface DatosFlujo {
  reparto: RepartoEnergia | null;
  ordenes: OrdenesPiezas | null;
  balance: BalanceEnergia | null;
  combustible: BalanceCombustible | null;
}

/** Capa de flujo: un tramo por cable del grafo, en su orden. Puro. */
export type CalcularFlujo = (grafo: GrafoVehiculo, def: BuscarDefinicion, datos: DatosFlujo) => CapaFlujo;

// — Teclas propuestas (las pone BL-T7-CAPAS en `src/entrada/entrada.ts`) —

/**
 * Teclas propuestas (`KeyboardEvent.code`), libres hoy en el taller y en la prueba: G, H y J (seguidas en el teclado) alternan esfuerzo, aire y flujo;
 * − y + (fila de arriba y teclado numérico) bajan y suben el túnel, solo en el taller. Ninguna choca con las de `src/entrada/entrada.ts` a la fecha.
 */
export const TECLAS_VISTAS = {
  alternarCapaEsfuerzo: ['KeyG'],
  alternarCapaAire: ['KeyH'],
  alternarCapaFlujo: ['KeyJ'],
  vientoBajar: ['Minus', 'NumpadSubtract'],
  vientoSubir: ['Equal', 'NumpadAdd'],
} as const satisfies Partial<Record<BotonEntrada, readonly string[]>>;

/** El botón abstracto de cada capa. */
export const BOTON_CAPA: Record<CapaVista, BotonEntrada> = {
  esfuerzo: 'alternarCapaEsfuerzo',
  aire: 'alternarCapaAire',
  flujo: 'alternarCapaFlujo',
};

// — Validadores puros —

const esNumero = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const esTexto = (t: unknown): t is string => typeof t === 'string' && t.trim().length > 0;
const esVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(esNumero);
const esEnteroNoNeg = (n: unknown): n is number => esNumero(n) && Number.isInteger(n) && n >= 0;

/** Errores de un `EstadoVistas` (vacío si está bien). */
export function erroresEstadoVistas(x: EstadoVistas): string[] {
  const errores: string[] = [];
  if (x.origen !== 'taller' && x.origen !== 'prueba') errores.push(`origen «${String(x.origen)}» no es taller ni prueba`);
  if (!Array.isArray(x.encendidas)) errores.push('encendidas no es una lista');
  else {
    for (const c of x.encendidas) if (!CAPAS_VISTA.includes(c)) errores.push(`«${String(c)}» no es una capa`);
    if (new Set(x.encendidas).size !== x.encendidas.length) errores.push('una capa está encendida dos veces');
  }
  if (x.origen === 'taller') {
    if (!esNumero(x.vientoKmh) || x.vientoKmh < RANGO_VIENTO_KMH[0] || x.vientoKmh > RANGO_VIENTO_KMH[1]) errores.push(`el túnel va a ${String(x.vientoKmh)} km/h, fuera de ${RANGO_VIENTO_KMH[0]}–${RANGO_VIENTO_KMH[1]}`);
  } else if (x.vientoKmh !== undefined) errores.push('en la prueba no hay túnel: vientoKmh va ausente');
  return errores;
}

/** Errores de una lista de esfuerzos (vacío si está bien). */
export function erroresEsfuerzo(x: readonly EsfuerzoPieza[]): string[] {
  const errores: string[] = [];
  const vistos = new Set<string>();
  for (const e of x) {
    if (!esTexto(e.uid)) errores.push('un esfuerzo no tiene uid');
    else if (vistos.has(e.uid)) errores.push(`«${e.uid}» sale dos veces`);
    vistos.add(e.uid);
    if (e.uso === null) {
      if (!esTexto(e.motivo)) errores.push(`«${e.uid}» no tiene uso y no dice por qué`);
    } else if (!esNumero(e.uso) || e.uso < 0) errores.push(`el uso de «${e.uid}» no es un número ≥ 0`);
    for (const k of ['pedido', 'capacidad'] as const) if (e[k] !== undefined && (!esNumero(e[k]) || e[k]! < 0)) errores.push(`${k} de «${e.uid}» no es un número ≥ 0`);
    if ((e.pedido !== undefined || e.capacidad !== undefined) && !esTexto(e.unidad)) errores.push(`«${e.uid}» da pedido o capacidad sin unidad`);
  }
  return errores;
}

/** Errores de una capa de aire (vacío si está bien). */
export function erroresCapaAire(x: CapaAire): string[] {
  const errores: string[] = [];
  if (!esEnteroNoNeg(x.lineasPedidas)) errores.push('lineasPedidas no es un entero ≥ 0');
  if (!esEnteroNoNeg(x.lineasDibujadas)) errores.push('lineasDibujadas no es un entero ≥ 0');
  else if (x.lineasDibujadas > x.lineasPedidas) errores.push(`salieron ${x.lineasDibujadas} líneas de ${x.lineasPedidas} pedidas`);
  if (x.lineas.length !== x.lineasDibujadas) errores.push(`hay ${x.lineas.length} líneas y dice ${x.lineasDibujadas}`);
  x.lineas.forEach((l, i) => {
    if (l.puntos.length < 2 || l.puntos.length > PUNTOS_MAX_LINEA_AIRE) errores.push(`la línea ${i} tiene ${l.puntos.length} puntos (de 2 a ${PUNTOS_MAX_LINEA_AIRE})`);
    if (!l.puntos.every(esVec3)) errores.push(`la línea ${i} tiene un punto que no es [x, y, z]`);
    if (!esNumero(l.desvio) || l.desvio < 0 || l.desvio > 1) errores.push(`el desvío de la línea ${i} no va de 0 a 1`);
  });
  if (x.centroPresion === null) {
    if (!esTexto(x.motivo)) errores.push('no hay centro de presión y no dice por qué');
  } else if (!esVec3(x.centroPresion)) errores.push('el centro de presión no es [x, y, z]');
  if (!esNumero(x.sustentacionN)) errores.push('sustentacionN no es un número');
  if (!esNumero(x.arrastreN)) errores.push('arrastreN no es un número');
  if (x.centroMasa !== undefined && !esVec3(x.centroMasa)) errores.push('el centro de masa no es [x, y, z]');
  for (const p of x.porPieza ?? []) if (!esTexto(p.uid) || !esNumero(p.sustentacionN) || !esNumero(p.arrastreN)) errores.push(`la fuerza de aire de «${String(p.uid)}» no tiene uid o cifras`);
  if (esEnteroNoNeg(x.lineasDibujadas) && x.lineasDibujadas < x.lineasPedidas && x.centroPresion !== null && !esTexto(x.motivoLineas))
    errores.push('salieron menos líneas de las pedidas y no dice por qué');
  return errores;
}

/** Errores de una capa de flujo (vacío si está bien). Con `grafo`, además, cada tramo nombra un cable que existe, con sus mismas dos piezas. */
export function erroresCapaFlujo(x: CapaFlujo, grafo?: GrafoVehiculo): string[] {
  const errores: string[] = [];
  const vistos = new Set<string>();
  const unidadDe = new Map<string, string>();
  for (const t of x.tramos) {
    if (!esTexto(t.cable) || !esTexto(t.desde) || !esTexto(t.hasta)) errores.push('un tramo no tiene cable, desde o hasta');
    if (vistos.has(t.cable)) errores.push(`el cable «${t.cable}» sale dos veces`);
    vistos.add(t.cable);
    if (t.unidad !== 'W' && t.unidad !== 'L/h') errores.push(`«${t.cable}» va en «${String(t.unidad)}», ni W ni L/h`);
    const u = unidadDe.get(t.desde);
    if (u !== undefined && u !== t.unidad) errores.push(`la fuente «${t.desde}» sale en ${u} y en ${t.unidad}`);
    unidadDe.set(t.desde, t.unidad);
    if (!esNumero(t.caudal) || t.caudal < 0) errores.push(`el caudal de «${t.cable}» no es un número ≥ 0`);
    else if (t.caudal === 0 && !esTexto(t.motivo)) errores.push(`«${t.cable}» está quieto y no dice por qué`);
    if (t.pedido !== undefined && (!esNumero(t.pedido) || t.pedido < 0)) errores.push(`lo pedido por «${t.cable}» no es un número ≥ 0`);
    if (grafo) {
      const c = grafo.cables.find((k) => k.uid === t.cable);
      if (!c) errores.push(`el cable «${t.cable}» no está en el grafo`);
      else if (c.desde !== t.desde || c.hasta !== t.hasta) errores.push(`el cable «${t.cable}» va de «${c.desde}» a «${c.hasta}», no de «${t.desde}» a «${t.hasta}»`);
    }
  }
  return errores;
}
