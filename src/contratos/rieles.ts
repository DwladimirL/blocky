// Contrato del nodo `rieles` (D-14, RD-3; F8, BL-T8-CONTRATOS): la vía que coloca el jugador, la guía de la rueda de tren y el enganche entre creaciones.
// Aditivo (D-33, D-57): ningún plano cambia y `VERSION_GRAFO` sigue en 1. La vía se guarda aparte de los planos (`ViaGuardada`).
// Tipos, constantes y funciones puras (geometría y validadores). La física de la guía es de BL-T8-VIA; el editor, de BL-T8-EDITOR-VIA;
// el trazo libre en pantalla, de BL-T8-TRAZO; la física del enganche, de BL-T8-ENGANCHE.
// Ejes y rumbo como en todo el juego: X a la izquierda, Y arriba, Z adelante; el rumbo es el giro alrededor de Y en grados, y 90° lleva +Z hacia +X (gira a la izquierda).
import type { BotonEntrada } from './entrada';
import type { Uid, Vec3 } from './comunes';

/**
 * La celda de la grilla, en m: la misma que `CELDA_M` de `src/contratos/vehiculo.ts` (lo comprueba `tests/unit/contratos-f8/`). No se importa de allí porque
 * `vehiculo.ts` → `catalogo.ts` → `rieles.ts` cerraría un ciclo de módulos que deja `CELDA_M` sin valor al cargar.
 */
export const CELDA_VIA_M = 0.5;
const CELDA_M = CELDA_VIA_M;

// — Medidas de la vía —

/**
 * Ancho de vía, entre los centros de los dos rieles, en m (que es la distancia entre los planos medios de las dos ruedas de un eje).
 * 1,25 m: es lo que da un chasis de 2 celdas (1 m) con una rueda de 0,25 m de ancho unida a cada costado (centros a ±0,625 m), igual que el carro de siempre.
 * Así cualquier creación armada en la grilla calza sin medir. Se descartó el ancho real de 1,435 m: no cae en la grilla de 0,5 m con ninguna rueda del catálogo.
 */
export const ANCHO_VIA_M = 1.25;

/**
 * Lo más que el plano medio de una rueda de tren puede quedar del centro de su riel (±`ANCHO_VIA_M` / 2) para que la vía la guíe, en m.
 * Más lejos, la rueda está fuera de la vía (`GuiaRuedaTren.motivo = 'fuera-de-via'`): rueda como una rueda normal, sin guía.
 */
export const TOLERANCIA_ANCHO_M = 0.15;

/**
 * Radio mínimo de una curva, en m (horizontal y también en el trazo libre).
 * 3 m: un vagón de 2 ejes separados 1,5 m (3 celdas) en un radio de 3 m tiene su centro desviado b²/(8R) ≈ 0,09 m del riel, dentro de `TOLERANCIA_ANCHO_M`;
 * más cerrado, las ruedas de un mismo cuerpo no pueden quedar todas sobre la vía y el tren se sale sin que el jugador sepa por qué.
 */
export const RADIO_MIN_M = 3;

/**
 * Pendiente máxima de la vía, en % (desnivel ÷ avance horizontal × 100).
 * 20 %: con acero sobre acero (`AGARRE_RIEL_MU` 0,35) un tren con todas sus ruedas motrices sube hasta ~35 %; 20 % deja margen para arrastrar vagones
 * sin motrices. Una vía más empinada es un fallo con su motivo, no un tren que patina sin explicación; debajo de 20 %, si no sube, sale «Falta fuerza» (D-36).
 */
export const PENDIENTE_MAX_PCT = 20;

/** El agarre (μ) de una rueda de tren sobre el riel, acero sobre acero, si su pieza no declara el stat `agarre`. */
export const AGARRE_RIEL_MU = 0.35;

/** El cambio de inclinación más brusco que se acepta entre dos tramos unidos, en grados: el de pasar de plano a la pendiente máxima (atan 0,20 ≈ 11,3°). */
export const CAMBIO_INCLINACION_MAX_GRADOS = (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI;

// — Tramos fijos —

/** Los ángulos de una curva fija van en pasos de 15°, de 15° a 90° (con signo: positivo gira a la izquierda). */
export const PASO_ANGULO_CURVA_GRADOS = 15;
export const ANGULO_CURVA_MAX_GRADOS = 90;
/** El largo de un recto y el avance de una pendiente van en pasos de `CELDA_M`, de 0,5 a 20 m. */
export const RANGO_LARGO_TRAMO_M: [number, number] = [CELDA_M, 20];
/** El radio de una curva fija va en pasos de `CELDA_M`, de `RADIO_MIN_M` a 30 m. */
export const RANGO_RADIO_CURVA_M: [number, number] = [RADIO_MIN_M, 30];
/** El desnivel de una pendiente va en pasos de 0,25 m (media celda), con signo (positivo sube). La altura de un tramo en la grilla usa el mismo paso. */
export const PASO_DESNIVEL_M = CELDA_M / 2;

// — Conexión —

/** Dos extremos se unen si quedan a esta distancia o menos, en m. */
export const TOLERANCIA_CONEXION_M = 0.05;
/** …y si sus rumbos siguen la misma línea con esta diferencia o menos, en grados (en planta). La inclinación se mide aparte (`CAMBIO_INCLINACION_MAX_GRADOS`). */
export const TOLERANCIA_CONEXION_GRADOS = 5;

// — Trazo libre —

/** Puntos de control de un tramo libre: de 2 a 64. */
export const RANGO_PUNTOS_LIBRE: [number, number] = [2, 64];
/** Muestras por segmento de la curva libre para medir su largo, su radio y su pendiente (y para muestrearla). */
export const MUESTRAS_POR_SEGMENTO = 16;
/**
 * El radio de una curva libre se mide con el círculo por tres puntos de la curva separados `MEDIA_CUERDA_RADIO_M` m a lo largo de ella (una cuerda de 2 m, el largo
 * de un vagón corto), no con la curvatura en un punto. Razón (cierre de la tanda 4 de F8): la Catmull-Rom con la tangente de punta hacia el segundo punto (la que
 * deja unir un trazo a un tramo sin quiebre) se cierra de más en el primer y el último segmento: puntos exactos sobre un arco de 4 m daban 2,2 m en un punto, menos de
 * 1 m de largo que ninguna rueda de tren siente. Con la cuerda de 2 m, ese arco mide 3,7 m y una curva de verdad cerrada (radio 1,1 m) sigue midiendo ≈ 1,1 m.
 */
export const MEDIA_CUERDA_RADIO_M = 1;

/** Tramos de una vía: hasta 500 (el criterio 15 de F8 mide la guía con 200). */
export const MAX_TRAMOS_VIA = 500;

/**
 * La forma de un tramo, en su marco local (origen en su inicio, Z adelante, X a la izquierda).
 * - `recto`: `largoM` en m.
 * - `curva`: arco horizontal de `radioM` m y `anguloGrados` (pasos de 15°, positivo a la izquierda).
 * - `pendiente`: recta de `largoM` m de avance horizontal que sube `desnivelM` m (negativo baja), con pendiente constante.
 * - `libre`: curva *spline* Catmull-Rom centrípeta (α = 0,5) que pasa por `puntos`, en m en el marco local; el primero es [0, 0, 0] y su tangente de salida
 *   va del primero al segundo (para seguir un tramo sin quiebre, el segundo punto va sobre +Z).
 */
export type FormaTramo =
  | { tipo: 'recto'; largoM: number }
  | { tipo: 'curva'; radioM: number; anguloGrados: number }
  | { tipo: 'pendiente'; largoM: number; desnivelM: number }
  | { tipo: 'libre'; puntos: Vec3[] };

export type TipoTramo = FormaTramo['tipo'];

/**
 * Un tramo colocado en el mundo. `posicion`: su inicio, en m, en el marco del mundo; `rumboGrados`: hacia dónde sale.
 * Un tramo fijo va en la grilla (X y Z en pasos de `CELDA_M`, Y en pasos de `PASO_DESNIVEL_M`, rumbo en pasos de 15°) **o** pegado al extremo de otro tramo
 * (entonces su pose es la de ese extremo, que puede no caer en la grilla después de una curva de 15° o de un tramo libre). Un tramo libre puede ir donde sea.
 */
export interface TramoVia {
  id: string;
  forma: FormaTramo;
  posicion: Vec3;
  rumboGrados: number;
}

/** Una vía: los tramos que el jugador colocó. Las conexiones no se guardan: salen de la geometría (`conexionesDeVia`). */
export interface Via {
  id: string;
  nombre: string;
  tramos: TramoVia[];
}

export type LadoTramo = 'inicio' | 'fin';

/** Un extremo de un tramo, con su pose en el mundo. `direccion` apunta hacia afuera del tramo (unitario). */
export interface ExtremoTramo {
  tramo: string;
  lado: LadoTramo;
  posicion: Vec3;
  direccion: Vec3;
}

export interface RefExtremo {
  tramo: string;
  lado: LadoTramo;
}

/** Dos extremos unidos: el tren pasa del uno al otro. Un extremo se une con uno solo (los desvíos no entran en F8). */
export interface ConexionVia {
  a: RefExtremo;
  b: RefExtremo;
}

// — Fallos —

export type TipoFalloVia = 'no-conecta' | 'curva-cerrada' | 'pendiente-excesiva' | 'forma-invalida';

/** Lo que se le dice al jugador de cada fallo, antes de la cifra. */
export const TEXTO_FALLO_VIA: Record<TipoFalloVia, string> = {
  'no-conecta': 'no conecta',
  'curva-cerrada': 'curva muy cerrada',
  'pendiente-excesiva': 'pendiente excesiva',
  'forma-invalida': 'forma no válida',
};

/**
 * La cifra de un fallo, para el chip de la vía (BL-P6 `ModoVia.md`: «No conecta · 0,4 m»): `valor` con su `unidad` y el `limite` que no cumple, en la misma unidad.
 * `no-conecta`: el hueco en m al extremo más cercano (o el giro en ° si el hueco ya está dentro de la tolerancia); `curva-cerrada`: el radio en m; `pendiente-excesiva`:
 * la pendiente en % (o el cambio de inclinación en ° de una unión). Ausente en `forma-invalida` y en «no conecta» sin ningún otro tramo cerca.
 */
export interface CifraFalloVia {
  valor: number;
  unidad: 'm' | '°' | '%';
  limite: number;
}

/** Un tramo con un fallo queda marcado y no guía (criterio 9 de F8). `motivo` empieza por `TEXTO_FALLO_VIA[tipo]` y lleva la cifra con su unidad. */
export interface FalloVia {
  tramo: string;
  tipo: TipoFalloVia;
  motivo: string;
  /** F8 (aditivo, para el diseño de BL-P6): la misma cifra del motivo, como número. */
  cifra?: CifraFalloVia;
}

// — Posición sobre la vía y muestreo —

/** Dónde está algo sobre la vía: el tramo, la distancia desde su inicio en m (0 … largo) y el sentido de marcha (+1 hacia el fin, −1 hacia el inicio). */
export interface PosicionEnVia {
  tramo: string;
  distanciaM: number;
  sentido: 1 | -1;
}

/** Lo que hay en un punto de la vía: la posición del centro de la vía en el mundo, la tangente en el sentido del tramo (unitaria) y su izquierda (horizontal, unitaria). */
export interface MuestraVia {
  posicion: Vec3;
  tangente: Vec3;
  izquierda: Vec3;
}

/** La vía lista para muestrear muchas veces por paso: geometría de cada tramo, conexiones y fallos calculados una vez (`prepararVia`). */
export interface ViaPreparada {
  via: Via;
  /** Largo de cada tramo a lo largo de la vía, en m. */
  largos: Map<string, number>;
  conexiones: ConexionVia[];
  fallos: FalloVia[];
  /** Los tramos que guían: los que no tienen fallos y (F9) los trazos libres que guían en parte (`rangosGuia`). */
  guian: Set<string>;
  /**
   * F9 (BL-T9-VIA, aditivo, «guía por segmento»): en un trazo libre cuyo único fallo es de radio o de pendiente en algunos segmentos, los rangos que sí guían,
   * en m desde el inicio del tramo, ordenados y sin solaparse. Solo esos segmentos dejan de guiar: el tren se para antes de ellos (como en un final de vía) y los
   * demás guían. Ausente o sin el tramo: el tramo guía entero (si está en `guian`) o no guía.
   */
  rangosGuia?: Map<string, [number, number][]>;
}

// — Rueda de tren (catálogo y física) —

/**
 * Lo que declara una pieza de categoría `rueda-tren` (`DefinicionPieza.ruedaTren`, aditivo). Se une con bisagra como la rueda de siempre; la vía la guía
 * si su plano medio cae a `TOLERANCIA_ANCHO_M` o menos del centro de un riel.
 */
export interface RuedaTrenPieza {
  /** Alto de la pestaña, en m (de más de 0 a 0,1): si la rueda sube más que esto sobre el riel, se sale de la vía (`motivo = 'fuera-de-via'`). */
  alturaPestanaM: number;
}

export const ALTURA_PESTANA_MAX_M = 0.1;

/** Por qué una rueda de tren no está guiada en este paso. */
export type MotivoSinGuia = 'sin-via' | 'fuera-de-via' | 'fin-de-via' | 'tramo-sin-guia';

/**
 * La guía de una rueda de tren en un paso (`Telemetria.ruedasTren`, F8, aditivo). La llena BL-T8-VIA.
 * `tramo` y `distanciaM`: dónde está sobre la vía (null y 0 si no está sobre ninguna); `recorridoM`: lo que avanzó sobre la vía desde que empezó la prueba (m, siempre ≥ 0);
 * `desvioLateralM`: del plano medio de la rueda al centro de su riel, en m (positivo hacia la izquierda de la vía); `enVia`: la vía la guía en este paso.
 */
export interface GuiaRuedaTren {
  uid: Uid;
  /** La creación de la rueda cuando hay varias en la prueba (`CreacionEnVia.id`). Ausente: la creación que se maneja. */
  creacion?: string;
  tramo: string | null;
  distanciaM: number;
  recorridoM: number;
  desvioLateralM: number;
  enVia: boolean;
  /** Solo si `enVia` es false. `fin-de-via`: llegó al último extremo y el tren frena ahí (no cae, nodo `rieles`). */
  motivo?: MotivoSinGuia;
}

/**
 * Avisos de la vía para la interfaz. No están en `AvisoFisica` porque `src/manejo/prueba.ts` lo usa como `Record` completo:
 * los suma BL-T8-VIA allí y en `AvisoFisica` junto con su texto (pedido en la entrega de BL-T8-CONTRATOS).
 */
export type AvisoVia = 'fin-de-via' | 'fuera-de-via' | 'enganche-suelto';

/**
 * El tren en un paso, para el HUD (BL-P6 `TrenEnVia.md`: Velocidad · Tracción · Pendiente) y para «Falta fuerza» (`Telemetria.tren`, F8, aditivo). Lo llena BL-T8-VIA
 * (y `masaTotalKg` con enganches, BL-T8-ENGANCHE). `pendientePct`: la de la vía bajo el centro de la creación que se maneja, en % con signo (positiva sube en su sentido de marcha);
 * `traccionN`: la suma de la fuerza de tracción de sus ruedas de tren motrices sobre el riel, en N (negativa frena); `masaTotalKg`: la de la creación más la de las enganchadas a ella
 * (cadena entera), en kg; `ruedasEnVia` y `ruedasTren`: cuántas de sus ruedas de tren guía la vía en este paso y cuántas tiene.
 */
export interface EstadoTren {
  pendientePct: number;
  traccionN: number;
  masaTotalKg: number;
  ruedasEnVia: number;
  ruedasTren: number;
}

// — Varias creaciones sobre la vía y enganche (opción 4b, tanda 4) —

/**
 * Una creación puesta sobre la vía en la prueba. `plano`: el id del `PlanoGuardado` de donde sale su copia (D-11: la prueba arma una copia, el plano no cambia),
 * o null para la creación que está en el taller. `inicio`: dónde queda el centro de la creación sobre la vía y hacia dónde mira (su +Z sigue `sentido`).
 */
export interface CreacionEnVia {
  id: string;
  plano: string | null;
  inicio: PosicionEnVia;
}

/** Un lado de una creación para engancharla: `delante` es su punto más adelantado sobre la vía (+Z de la creación), `atras` el más atrasado. `pieza`: si se elige una pieza concreta. */
export interface ExtremoEnganche {
  creacion: string;
  lado: 'delante' | 'atras';
  pieza?: Uid;
}

/**
 * Un enganche entre dos creaciones. Se engancha solo cuando los dos extremos quedan a `DISTANCIA_ENGANCHE_M` o menos (enganche automático, como el de una maqueta).
 * Transmite tracción y empuje hasta `fuerzaMaxN` (N); más que eso, se suelta (no se rompe: D-17) con el aviso `enganche-suelto`, y vuelve a engancharse al tocarse.
 */
export interface EngancheCreaciones {
  id: string;
  a: ExtremoEnganche;
  b: ExtremoEnganche;
  fuerzaMaxN: number;
}

export const DISTANCIA_ENGANCHE_M = 0.3;
/** Fuerza máxima de un enganche si no se elige otra, en N: 50 kN, más que lo que tira una locomotora de 2 t con todas las ruedas motrices (0,35 × 2000 × 9,81 ≈ 6,9 kN) con holgura. */
export const FUERZA_ENGANCHE_DEFECTO_N = 50000;
export const RANGO_FUERZA_ENGANCHE_N: [number, number] = [1000, 500000];

/** El tren de la prueba: qué creaciones van sobre la vía y cómo se enganchan (`EscenarioMundo.convoy`). La primera es la que se maneja. */
export interface ConvoyEnVia {
  creaciones: CreacionEnVia[];
  enganches: EngancheCreaciones[];
}

/**
 * Un enganche en un paso (`Telemetria.enganches`, F8, aditivo). La llena BL-T8-ENGANCHE.
 * `fuerzaN`: la que transmite, en N (positiva tira, negativa empuja); `separacionM`: entre sus dos extremos, en m.
 */
export interface EstadoEnganche {
  id: string;
  estado: 'esperando' | 'enganchado' | 'suelto';
  fuerzaN: number;
  fuerzaMaxN: number;
  separacionM: number;
}

// — Guardado —

export const FORMATO_VIA = 'blocky.via';
export const VERSION_VIA = 1;

/** Forma del JSON de una vía. Va aparte de los planos (como los ensambles, D-48): un plano no cambia por tener vía. */
export interface ViaSerializada {
  formato: typeof FORMATO_VIA;
  version: number;
  via: Via;
}

/** Una vía guardada en el navegador (almacén aparte de los planos) o exportada a .json. Fechas en ISO 8601. */
export interface ViaGuardada {
  id: string;
  nombre: string;
  creado: string;
  actualizado: string;
  via: ViaSerializada;
}

export type ResultadoLecturaVia = { ok: true; via: Via } | { ok: false; motivo: string };

// — Entrada: teclas propuestas para el modo «Vía» (las pone BL-T8-EDITOR-VIA en `src/entrada/entrada.ts`) —

/**
 * Teclas propuestas (`KeyboardEvent.code`) para el modo «Vía», que es aparte del taller y de la prueba: Intro coloca el tramo, R lo gira 15°,
 * Supr o Retroceso lo quita, F cambia la forma (recto → curva → pendiente → libre) y N añade un punto al trazo libre. V entra o sale del modo «Vía» (BL-P6: también desde la prueba).
 */
export const TECLAS_VIA = {
  viaColocarTramo: ['Enter', 'NumpadEnter'],
  viaGirar: ['KeyR'],
  viaQuitar: ['Delete', 'Backspace'],
  viaCambiarForma: ['KeyF'],
  viaAnadirPunto: ['KeyN'],
  modoVia: ['KeyV'],
} as const satisfies Partial<Record<BotonEntrada, readonly string[]>>;

// ———————————————————————————— Funciones puras ————————————————————————————

const RAD = Math.PI / 180;
const EPS = 1e-6;

const sumar = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const restar = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const escalar = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const punto = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const largo = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unitario = (a: Vec3): Vec3 => {
  const l = largo(a);
  return l > EPS ? escalar(a, 1 / l) : [0, 0, 1];
};
const fmt = (n: number, dec = 1): string => (Math.round(n * 10 ** dec) / 10 ** dec).toString().replace('.', ',');

/** Gira un vector del marco del tramo al del mundo (rumbo alrededor de Y). */
function girarY(v: Vec3, rumboGrados: number): Vec3 {
  const c = Math.cos(rumboGrados * RAD);
  const s = Math.sin(rumboGrados * RAD);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** La izquierda horizontal de una tangente (Y × t, unitaria). */
function izquierdaDe(t: Vec3): Vec3 {
  const h: Vec3 = [t[2], 0, -t[0]];
  return largo(h) > EPS ? unitario(h) : [1, 0, 0];
}

/** Rumbo en planta de una dirección, en grados (0 = +Z, 90 = +X). */
export function rumboDe(d: Vec3): number {
  return Math.atan2(d[0], d[2]) / RAD;
}

/** Inclinación de una dirección, en grados (positiva sube). */
function inclinacionDe(d: Vec3): number {
  return Math.atan2(d[1], Math.hypot(d[0], d[2])) / RAD;
}

const difAngulo = (a: number, b: number): number => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// — Curva libre: Catmull-Rom centrípeta, como polilínea por largo —

interface Polilinea {
  puntos: Vec3[];
  /** Largo acumulado hasta cada punto, en m. */
  acumulado: number[];
}

const cachePolilinea = new WeakMap<object, Polilinea>();

function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const nudo = (a: Vec3, b: Vec3) => Math.max(Math.sqrt(largo(restar(b, a))), EPS);
  const t0 = 0;
  const t1 = t0 + nudo(p0, p1);
  const t2 = t1 + nudo(p1, p2);
  const t3 = t2 + nudo(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const lerp = (a: Vec3, b: Vec3, ta: number, tb: number): Vec3 => sumar(escalar(a, (tb - t) / (tb - ta)), escalar(b, (t - ta) / (tb - ta)));
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/** La curva libre como polilínea en el marco local (`MUESTRAS_POR_SEGMENTO` por segmento). Puntos fantasma en los extremos: se prolonga la recta del primer y último segmento. */
function polilineaLibre(puntos: Vec3[]): Polilinea {
  const guardada = cachePolilinea.get(puntos);
  if (guardada) return guardada;
  const n = puntos.length;
  const salida: Vec3[] = [];
  if (n >= 2) {
    const ext: Vec3[] = [sumar(puntos[0]!, restar(puntos[0]!, puntos[1]!)), ...puntos, sumar(puntos[n - 1]!, restar(puntos[n - 1]!, puntos[n - 2]!))];
    for (let i = 0; i < n - 1; i++) {
      for (let k = 0; k < MUESTRAS_POR_SEGMENTO; k++) salida.push(catmullRom(ext[i]!, ext[i + 1]!, ext[i + 2]!, ext[i + 3]!, k / MUESTRAS_POR_SEGMENTO));
    }
    salida.push(puntos[n - 1]!);
  } else if (n === 1) salida.push(puntos[0]!);
  const acumulado = [0];
  for (let i = 1; i < salida.length; i++) acumulado.push(acumulado[i - 1]! + largo(restar(salida[i]!, salida[i - 1]!)));
  const poli = { puntos: salida, acumulado };
  cachePolilinea.set(puntos, poli);
  return poli;
}

/** Largo de un tramo a lo largo de la vía, en m. */
export function largoTramoM(t: TramoVia): number {
  const f = t.forma;
  switch (f.tipo) {
    case 'recto':
      return f.largoM;
    case 'curva':
      return f.radioM * Math.abs(f.anguloGrados) * RAD;
    case 'pendiente':
      return Math.hypot(f.largoM, f.desnivelM);
    case 'libre': {
      const p = polilineaLibre(f.puntos);
      return p.acumulado[p.acumulado.length - 1] ?? 0;
    }
  }
}

/** Posición y tangente en el marco local del tramo a `s` m de su inicio (recortado a 0 … largo). */
function muestraLocal(t: TramoVia, s: number): { p: Vec3; d: Vec3 } {
  const f = t.forma;
  const L = largoTramoM(t);
  const u = Math.min(Math.max(s, 0), L);
  switch (f.tipo) {
    case 'recto':
      return { p: [0, 0, u], d: [0, 0, 1] };
    case 'curva': {
      const signo = f.anguloGrados >= 0 ? 1 : -1;
      const fi = u / f.radioM;
      return { p: [signo * f.radioM * (1 - Math.cos(fi)), 0, f.radioM * Math.sin(fi)], d: [signo * Math.sin(fi), 0, Math.cos(fi)] };
    }
    case 'pendiente': {
      const k = L > EPS ? u / L : 0;
      return { p: [0, f.desnivelM * k, f.largoM * k], d: unitario([0, f.desnivelM, f.largoM]) };
    }
    case 'libre': {
      const poli = polilineaLibre(f.puntos);
      const pts = poli.puntos;
      const acc = poli.acumulado;
      if (pts.length < 2) return { p: pts[0] ?? [0, 0, 0], d: [0, 0, 1] };
      let lo = 0;
      let hi = acc.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (acc[m]! <= u) lo = m;
        else hi = m;
      }
      const tramoLargo = acc[hi]! - acc[lo]!;
      const k = tramoLargo > EPS ? (u - acc[lo]!) / tramoLargo : 0;
      const d = unitario(restar(pts[hi]!, pts[lo]!));
      return { p: sumar(pts[lo]!, escalar(restar(pts[hi]!, pts[lo]!), k)), d };
    }
  }
}

/** Lo que hay a `distanciaM` m del inicio de un tramo (recortado a su largo), en el marco del mundo. La tangente va en el sentido del tramo (de inicio a fin). */
export function muestrearTramo(t: TramoVia, distanciaM: number): MuestraVia {
  const { p, d } = muestraLocal(t, distanciaM);
  const tangente = girarY(d, t.rumboGrados);
  return { posicion: sumar(t.posicion, girarY(p, t.rumboGrados)), tangente, izquierda: izquierdaDe(tangente) };
}

/** Los dos extremos de un tramo, con su dirección hacia afuera. */
export function extremosDeTramo(t: TramoVia): [ExtremoTramo, ExtremoTramo] {
  const ini = muestrearTramo(t, 0);
  const fin = muestrearTramo(t, largoTramoM(t));
  return [
    { tramo: t.id, lado: 'inicio', posicion: ini.posicion, direccion: escalar(ini.tangente, -1) },
    { tramo: t.id, lado: 'fin', posicion: fin.posicion, direccion: fin.tangente },
  ];
}

/** ¿Se unen estos dos extremos? Cerca (`TOLERANCIA_CONEXION_M`) y mirándose en planta (`TOLERANCIA_CONEXION_GRADOS`). La inclinación no cuenta aquí. */
export function extremosSeUnen(a: ExtremoTramo, b: ExtremoTramo): boolean {
  if (largo(restar(a.posicion, b.posicion)) > TOLERANCIA_CONEXION_M) return false;
  return difAngulo(rumboDe(a.direccion), rumboDe(b.direccion) + 180) <= TOLERANCIA_CONEXION_GRADOS;
}

/** Las uniones entre tramos de la vía. Un extremo se une con uno solo: si dos más llegan al mismo extremo, vale la del tramo que va antes en la lista. */
export function conexionesDeVia(via: Via): ConexionVia[] {
  const extremos = via.tramos.flatMap(extremosDeTramo);
  const usados = new Set<string>();
  const clave = (e: RefExtremo) => `${e.tramo}\u0000${e.lado}`;
  const conexiones: ConexionVia[] = [];
  for (let i = 0; i < extremos.length; i++) {
    const a = extremos[i]!;
    if (usados.has(clave(a))) continue;
    for (let j = i + 1; j < extremos.length; j++) {
      const b = extremos[j]!;
      if (b.tramo === a.tramo || usados.has(clave(b))) continue;
      if (!extremosSeUnen(a, b)) continue;
      conexiones.push({ a: { tramo: a.tramo, lado: a.lado }, b: { tramo: b.tramo, lado: b.lado } });
      usados.add(clave(a));
      usados.add(clave(b));
      break;
    }
  }
  return conexiones;
}

/** Los extremos de la vía que no se unen con ningún otro (con su posición y su dirección hacia afuera): donde se encaja el tramo siguiente y donde termina la vía. */
export function extremosLibres(via: Via): ExtremoTramo[] {
  const ocupados = new Set(conexionesDeVia(via).flatMap((c) => [`${c.a.tramo}\u0000${c.a.lado}`, `${c.b.tramo}\u0000${c.b.lado}`]));
  return via.tramos.flatMap(extremosDeTramo).filter((e) => !ocupados.has(`${e.tramo}\u0000${e.lado}`));
}

const multiplo = (x: number, paso: number) => Math.abs(x / paso - Math.round(x / paso)) < 1e-6;

/** Errores de forma de un tramo (vacío si está bien formado): números, pasos y rangos. No mira la vía entera. */
export function erroresDeForma(t: TramoVia): string[] {
  const e: string[] = [];
  const f = t.forma;
  const finito = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  if (!t.id) e.push('el tramo no tiene id');
  if (!(Array.isArray(t.posicion) && t.posicion.length === 3 && t.posicion.every(finito))) e.push('la posición no es [x, y, z] en m');
  if (!finito(t.rumboGrados)) e.push('el rumbo no es un número');
  const enRango = (n: number, [a, b]: [number, number]) => n >= a - EPS && n <= b + EPS;
  switch (f?.tipo) {
    case 'recto':
      if (!(finito(f.largoM) && enRango(f.largoM, RANGO_LARGO_TRAMO_M) && multiplo(f.largoM, CELDA_M))) e.push(`el largo no va de ${fmt(RANGO_LARGO_TRAMO_M[0])} a ${fmt(RANGO_LARGO_TRAMO_M[1])} m en pasos de ${fmt(CELDA_M)} m`);
      break;
    case 'curva':
      if (!(finito(f.radioM) && f.radioM > 0 && f.radioM <= RANGO_RADIO_CURVA_M[1] + EPS && multiplo(f.radioM, CELDA_M))) e.push(`el radio no va en pasos de ${fmt(CELDA_M)} m hasta ${fmt(RANGO_RADIO_CURVA_M[1])} m`);
      if (!(finito(f.anguloGrados) && f.anguloGrados !== 0 && Math.abs(f.anguloGrados) <= ANGULO_CURVA_MAX_GRADOS && multiplo(f.anguloGrados, PASO_ANGULO_CURVA_GRADOS))) {
        e.push(`el ángulo no va de ${PASO_ANGULO_CURVA_GRADOS}° a ${ANGULO_CURVA_MAX_GRADOS}° en pasos de ${PASO_ANGULO_CURVA_GRADOS}°`);
      }
      break;
    case 'pendiente':
      if (!(finito(f.largoM) && enRango(f.largoM, RANGO_LARGO_TRAMO_M) && multiplo(f.largoM, CELDA_M))) e.push(`el avance no va de ${fmt(RANGO_LARGO_TRAMO_M[0])} a ${fmt(RANGO_LARGO_TRAMO_M[1])} m en pasos de ${fmt(CELDA_M)} m`);
      if (!(finito(f.desnivelM) && f.desnivelM !== 0 && multiplo(f.desnivelM, PASO_DESNIVEL_M))) e.push(`el desnivel no va en pasos de ${fmt(PASO_DESNIVEL_M, 2)} m (y no es 0)`);
      break;
    case 'libre': {
      const ps = f.puntos;
      if (!Array.isArray(ps) || ps.length < RANGO_PUNTOS_LIBRE[0] || ps.length > RANGO_PUNTOS_LIBRE[1]) e.push(`un tramo libre lleva de ${RANGO_PUNTOS_LIBRE[0]} a ${RANGO_PUNTOS_LIBRE[1]} puntos`);
      else if (!ps.every((p) => Array.isArray(p) && p.length === 3 && p.every(finito))) e.push('un punto no es [x, y, z] en m');
      else {
        if (largo(ps[0]!) > EPS) e.push('el primer punto de un tramo libre es [0, 0, 0] (el inicio del tramo)');
        for (let i = 1; i < ps.length; i++) if (largo(restar(ps[i]!, ps[i - 1]!)) < CELDA_M / 5) e.push(`los puntos ${i} y ${i + 1} están a menos de ${fmt(CELDA_M / 5)} m`);
      }
      break;
    }
    default:
      e.push('forma desconocida');
  }
  return e;
}

/** La curva más cerrada de un tramo (radio en m; Infinity si es recto) y su pendiente más fuerte (en %, valor absoluto). */
export function medidasDeTramo(t: TramoVia): { radioMinM: number; pendienteMaxPct: number } {
  const f = t.forma;
  switch (f.tipo) {
    case 'recto':
      return { radioMinM: Infinity, pendienteMaxPct: 0 };
    case 'curva':
      return { radioMinM: f.radioM, pendienteMaxPct: 0 };
    case 'pendiente':
      return { radioMinM: Infinity, pendienteMaxPct: (Math.abs(f.desnivelM) / f.largoM) * 100 };
    case 'libre': {
      // Radio: el del círculo por los puntos a ±`MEDIA_CUERDA_RADIO_M` m (recortados a las puntas) de cada muestra; pendiente: la de cada muestra a la siguiente.
      const poli = polilineaLibre(f.puntos);
      const pts = poli.puntos;
      let radioMinM = Infinity;
      let pendienteMaxPct = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = restar(pts[i]!, pts[i - 1]!);
        const h = Math.hypot(d[0], d[2]);
        if (h > EPS) pendienteMaxPct = Math.max(pendienteMaxPct, (Math.abs(d[1]) / h) * 100);
        else if (Math.abs(d[1]) > EPS) pendienteMaxPct = Infinity;
      }
      const H = MEDIA_CUERDA_RADIO_M;
      const total = poli.acumulado[poli.acumulado.length - 1] ?? 0;
      const en = (s: number): Vec3 => muestraLocal(t, Math.min(Math.max(s, 0), total)).p;
      for (let i = 0; i < pts.length; i++) {
        const s0 = poli.acumulado[i]!;
        const p1 = en(s0 - H);
        const p2 = pts[i]!;
        const p3 = en(s0 + H);
        const a = largo(restar(p2, p1));
        const b = largo(restar(p3, p2));
        const c = largo(restar(p3, p1));
        if (a < EPS || b < EPS) continue;
        const u = restar(p2, p1);
        const v = restar(p3, p1);
        const cruz = largo([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
        if (cruz > 1e-9) radioMinM = Math.min(radioMinM, (a * b * c) / (2 * cruz));
      }
      return { radioMinM, pendienteMaxPct };
    }
  }
}

const enGrilla = (t: TramoVia) =>
  multiplo(t.posicion[0], CELDA_M) && multiplo(t.posicion[2], CELDA_M) && multiplo(t.posicion[1], PASO_DESNIVEL_M) && multiplo(t.rumboGrados, PASO_ANGULO_CURVA_GRADOS);

/**
 * Los fallos de una vía (vacío si todo guía). Por tramo: `forma-invalida` (números fuera de paso o de rango, o un tramo fijo fuera de la grilla sin estar pegado a otro);
 * `curva-cerrada` (radio bajo `RADIO_MIN_M`); `pendiente-excesiva` (sobre `PENDIENTE_MAX_PCT`, o una unión que cambia la inclinación más que `CAMBIO_INCLINACION_MAX_GRADOS`);
 * `no-conecta` (en una vía de dos o más tramos, un tramo que no se une con ninguno, o que llega a un extremo ya ocupado: los desvíos no entran en F8).
 * Una vía de un solo tramo es válida: tiene dos finales de vía.
 */
export function validarVia(via: Via): FalloVia[] {
  const fallos: FalloVia[] = [];
  const falla = (tramo: string, tipo: TipoFalloVia, detalle: string, cifra?: CifraFalloVia) =>
    fallos.push({ tramo, tipo, motivo: `${TEXTO_FALLO_VIA[tipo]}: ${detalle}`, ...(cifra ? { cifra } : {}) });
  const ids = new Set<string>();
  const sanos: TramoVia[] = [];
  if (via.tramos.length > MAX_TRAMOS_VIA) falla(via.tramos[MAX_TRAMOS_VIA]!.id, 'forma-invalida', `la vía pasa de ${MAX_TRAMOS_VIA} tramos`);
  for (const t of via.tramos) {
    const errores = erroresDeForma(t);
    if (ids.has(t.id)) errores.push(`el id «${t.id}» está repetido`);
    ids.add(t.id);
    if (errores.length > 0) {
      falla(t.id, 'forma-invalida', errores.join('; '));
      continue;
    }
    sanos.push(t);
  }
  const extremos = new Map(sanos.map((t) => [t.id, extremosDeTramo(t)]));
  const todos = [...extremos.values()].flat();
  const conexiones = conexionesDeVia({ ...via, tramos: sanos });
  const unidos = new Set(conexiones.flatMap((c) => [c.a.tramo, c.b.tramo]));
  const ocupados = new Set(conexiones.flatMap((c) => [`${c.a.tramo}\u0000${c.a.lado}`, `${c.b.tramo}\u0000${c.b.lado}`]));
  for (const t of sanos) {
    const propios = extremos.get(t.id)!;
    if (t.forma.tipo !== 'libre' && !enGrilla(t)) {
      const pegado = todos.some((e) => e.tramo !== t.id && largo(restar(e.posicion, t.posicion)) <= TOLERANCIA_CONEXION_M);
      if (!pegado) falla(t.id, 'forma-invalida', 'un tramo fijo va en la grilla (pasos de 0,5 m y de 15°) o pegado al extremo de otro tramo');
    }
    const m = medidasDeTramo(t);
    if (m.radioMinM < RADIO_MIN_M - 1e-3) falla(t.id, 'curva-cerrada', `radio de ${fmt(m.radioMinM)} m; el mínimo es ${fmt(RADIO_MIN_M)} m`, { valor: m.radioMinM, unidad: 'm', limite: RADIO_MIN_M });
    if (m.pendienteMaxPct > PENDIENTE_MAX_PCT + 1e-3) {
      if (Number.isFinite(m.pendienteMaxPct)) falla(t.id, 'pendiente-excesiva', `${fmt(m.pendienteMaxPct)} %; el máximo es ${fmt(PENDIENTE_MAX_PCT)} %`, { valor: m.pendienteMaxPct, unidad: '%', limite: PENDIENTE_MAX_PCT });
      else falla(t.id, 'pendiente-excesiva', `sube en vertical; el máximo es ${fmt(PENDIENTE_MAX_PCT)} %`);
    }
    if (sanos.length >= 2 && !unidos.has(t.id)) {
      // El extremo ajeno más cercano, para decir cuánto falta.
      let mejor: { d: number; otro: ExtremoTramo; giro: number } | null = null;
      for (const p of propios) {
        for (const e of todos) {
          if (e.tramo === t.id) continue;
          const d = largo(restar(p.posicion, e.posicion));
          if (!mejor || d < mejor.d) mejor = { d, otro: e, giro: difAngulo(rumboDe(p.direccion), rumboDe(e.direccion) + 180) };
        }
      }
      if (!mejor) falla(t.id, 'no-conecta', 'no toca ningún otro tramo');
      else if (mejor.d > TOLERANCIA_CONEXION_M) {
        falla(t.id, 'no-conecta', `queda a ${fmt(mejor.d, 2)} m de «${mejor.otro.tramo}»; se unen a ${fmt(TOLERANCIA_CONEXION_M, 2)} m o menos`, { valor: mejor.d, unidad: 'm', limite: TOLERANCIA_CONEXION_M });
      } else if (ocupados.has(`${mejor.otro.tramo}\u0000${mejor.otro.lado}`) && mejor.giro <= TOLERANCIA_CONEXION_GRADOS) {
        falla(t.id, 'no-conecta', `el extremo de «${mejor.otro.tramo}» ya está unido a otro tramo (los desvíos no están en F8)`);
      } else {
        falla(t.id, 'no-conecta', `llega a «${mejor.otro.tramo}» girado ${fmt(mejor.giro)}°; se unen con ${TOLERANCIA_CONEXION_GRADOS}° o menos`, { valor: mejor.giro, unidad: '°', limite: TOLERANCIA_CONEXION_GRADOS });
      }
    }
  }
  for (const c of conexiones) {
    const ea = extremos.get(c.a.tramo)!.find((e) => e.lado === c.a.lado)!;
    const eb = extremos.get(c.b.tramo)!.find((e) => e.lado === c.b.lado)!;
    const cambio = Math.abs(inclinacionDe(ea.direccion) + inclinacionDe(eb.direccion));
    if (cambio > CAMBIO_INCLINACION_MAX_GRADOS + 1e-3) {
      falla(c.b.tramo, 'pendiente-excesiva', `la unión con «${c.a.tramo}» cambia la inclinación ${fmt(cambio)}°; el máximo es ${fmt(CAMBIO_INCLINACION_MAX_GRADOS)}°`, {
        valor: cambio,
        unidad: '°',
        limite: CAMBIO_INCLINACION_MAX_GRADOS,
      });
    }
  }
  return fallos;
}

/**
 * F9 (BL-T9-VIA, guía por segmento): los rangos de un tramo libre que guían, en m desde su inicio, midiendo cada segmento (entre dos puntos seguidos) con las mismas
 * muestras y límites que `medidasDeTramo` y `validarVia`: un segmento no guía si en alguna de sus muestras el radio queda bajo `RADIO_MIN_M` o la pendiente pasa de
 * `PENDIENTE_MAX_PCT`. null si no es un tramo libre o si todos sus segmentos guían; vacío si ninguno guía.
 */
export function rangosQueGuian(t: TramoVia): [number, number][] | null {
  if (t.forma.tipo !== 'libre' || erroresDeForma(t).length > 0) return null;
  const poli = polilineaLibre(t.forma.puntos);
  const pts = poli.puntos;
  const acc = poli.acumulado;
  const segmentos = t.forma.puntos.length - 1;
  const malo = new Array<boolean>(segmentos).fill(false);
  const seg = (k: number) => Math.min(segmentos - 1, Math.floor(k / MUESTRAS_POR_SEGMENTO));
  for (let k = 1; k < pts.length; k++) {
    const d = restar(pts[k]!, pts[k - 1]!);
    const h = Math.hypot(d[0], d[2]);
    const pct = h > EPS ? (Math.abs(d[1]) / h) * 100 : Math.abs(d[1]) > EPS ? Infinity : 0;
    if (pct > PENDIENTE_MAX_PCT + 1e-3) malo[seg(k - 1)] = true;
  }
  const H = MEDIA_CUERDA_RADIO_M;
  const total = acc[acc.length - 1] ?? 0;
  const en = (x: number): Vec3 => muestraLocal(t, Math.min(Math.max(x, 0), total)).p;
  for (let k = 0; k < pts.length; k++) {
    const p1 = en(acc[k]! - H);
    const p2 = pts[k]!;
    const p3 = en(acc[k]! + H);
    const a = largo(restar(p2, p1));
    const b = largo(restar(p3, p2));
    const c = largo(restar(p3, p1));
    if (a < EPS || b < EPS) continue;
    const u = restar(p2, p1);
    const v = restar(p3, p1);
    const cruz = largo([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (cruz > 1e-9 && (a * b * c) / (2 * cruz) < RADIO_MIN_M - 1e-3) malo[seg(k)] = true;
  }
  if (!malo.some(Boolean)) return null;
  const rangos: [number, number][] = [];
  for (let i = 0; i < segmentos; i++) {
    if (malo[i]) continue;
    const desde = acc[i * MUESTRAS_POR_SEGMENTO]!;
    const hasta = acc[Math.min((i + 1) * MUESTRAS_POR_SEGMENTO, acc.length - 1)]!;
    const ultimo = rangos[rangos.length - 1];
    if (ultimo && Math.abs(ultimo[1] - desde) < EPS) ultimo[1] = hasta;
    else rangos.push([desde, hasta]);
  }
  return rangos;
}

/** F9: ¿la distancia `distanciaM` del tramo cae en un hueco sin guía de un trazo que guía en parte? Los bordes de un rango guían. */
function enHueco(prep: ViaPreparada, tramo: string, distanciaM: number): boolean {
  const r = prep.rangosGuia?.get(tramo);
  return !!r && !r.some(([a, b]) => distanciaM >= a - EPS && distanciaM <= b + EPS);
}

/** La vía lista para la física y el dibujo: largos, conexiones entre los tramos que guían, fallos, qué tramos guían y (F9) qué parte guía de cada trazo libre. */
export function prepararVia(via: Via): ViaPreparada {
  const fallos = validarVia(via);
  const conFallo = new Set(fallos.map((f) => f.tramo));
  // F9: un trazo libre cuyos únicos fallos son de radio o de pendiente en sus segmentos (no de unión, forma ni conexión) guía en los segmentos que cumplen.
  const rangosGuia = new Map<string, [number, number][]>();
  for (const t of via.tramos) {
    if (t.forma.tipo !== 'libre' || !conFallo.has(t.id)) continue;
    const suyos = fallos.filter((f) => f.tramo === t.id);
    if (!suyos.every((f) => (f.tipo === 'curva-cerrada' || f.tipo === 'pendiente-excesiva') && f.cifra?.unidad !== '°')) continue;
    const r = rangosQueGuian(t);
    if (r && r.length > 0) rangosGuia.set(t.id, r);
  }
  const guian = new Set(via.tramos.filter((t) => !conFallo.has(t.id) || rangosGuia.has(t.id)).map((t) => t.id));
  const deGuia = via.tramos.filter((t) => guian.has(t.id));
  const largos = new Map(deGuia.map((t) => [t.id, largoTramoM(t)]));
  const prep: ViaPreparada = { via, largos, conexiones: [], fallos, guian, ...(rangosGuia.size > 0 ? { rangosGuia } : {}) };
  // Un extremo que cae en un segmento sin guía no se une con el tramo vecino: para el vecino es un final (`tramo-sin-guia`).
  const extremoGuia = (r: RefExtremo) => !enHueco(prep, r.tramo, r.lado === 'inicio' ? 0 : largos.get(r.tramo)!);
  prep.conexiones = conexionesDeVia({ ...via, tramos: deGuia }).filter((c) => extremoGuia(c.a) && extremoGuia(c.b));
  return prep;
}

/** Lo que hay en una posición de la vía, o null si el tramo no existe o no guía (F9: o si cae en un segmento que no guía). La tangente sigue el sentido de marcha. */
export function muestrearVia(prep: ViaPreparada, pos: PosicionEnVia): MuestraVia | null {
  if (!prep.guian.has(pos.tramo)) return null;
  if (enHueco(prep, pos.tramo, pos.distanciaM)) return null;
  const t = prep.via.tramos.find((x) => x.id === pos.tramo)!;
  const m = muestrearTramo(t, pos.distanciaM);
  return pos.sentido === 1 ? m : { posicion: m.posicion, tangente: escalar(m.tangente, -1), izquierda: escalar(m.izquierda, -1) };
}

/**
 * Avanza `avanceM` m (negativo: retrocede) sobre la vía desde `desde`, pasando de tramo por sus conexiones. Si llega a un extremo sin conexión, se queda en él
 * con `finDeVia` true (el tren frena ahí: no cae). Cuesta O(tramos recorridos); es lo que usa la física en cada paso.
 */
export function avanzarEnVia(prep: ViaPreparada, desde: PosicionEnVia, avanceM: number): { posicion: PosicionEnVia; finDeVia: boolean } {
  let pos = { ...desde };
  let resto = avanceM * pos.sentido;
  for (let vueltas = 0; vueltas <= prep.via.tramos.length + 1; vueltas++) {
    const L = prep.largos.get(pos.tramo);
    if (L === undefined) return { posicion: pos, finDeVia: true };
    const d = pos.distanciaM + resto;
    // F9: en un trazo que guía en parte, el borde de un segmento sin guía es un final (el tren se para antes).
    const rangos = prep.rangosGuia?.get(pos.tramo);
    if (rangos) {
      const r = rangos.find(([a, b]) => pos.distanciaM >= a - EPS && pos.distanciaM <= b + EPS);
      if (!r) return { posicion: pos, finDeVia: true };
      if (d < r[0] - EPS && r[0] > EPS) return { posicion: { ...pos, distanciaM: r[0] }, finDeVia: true };
      if (d > r[1] + EPS && r[1] < L - EPS) return { posicion: { ...pos, distanciaM: r[1] }, finDeVia: true };
    }
    if (d >= -EPS && d <= L + EPS) return { posicion: { ...pos, distanciaM: Math.min(Math.max(d, 0), L) }, finDeVia: false };
    const lado: LadoTramo = d > L ? 'fin' : 'inicio';
    const sobra = d > L ? d - L : -d;
    const c = prep.conexiones.find((x) => (x.a.tramo === pos.tramo && x.a.lado === lado) || (x.b.tramo === pos.tramo && x.b.lado === lado));
    if (!c) return { posicion: { ...pos, distanciaM: lado === 'fin' ? L : 0 }, finDeVia: true };
    const otro = c.a.tramo === pos.tramo && c.a.lado === lado ? c.b : c.a;
    // Signo del avance en el tramo nuevo: entra por su inicio hacia el fin (+) o por su fin hacia el inicio (−). El sentido de marcha relativo se conserva.
    const avanzaba = (lado === 'fin') === (pos.sentido === 1);
    const entraPorInicio = otro.lado === 'inicio';
    const sentidoNuevo: 1 | -1 = (entraPorInicio ? 1 : -1) * (avanzaba ? 1 : -1) as 1 | -1;
    const Lo = prep.largos.get(otro.tramo)!;
    pos = { tramo: otro.tramo, distanciaM: entraPorInicio ? 0 : Lo, sentido: sentidoNuevo };
    resto = entraPorInicio ? sobra : -sobra;
  }
  return { posicion: pos, finDeVia: true };
}

/**
 * El punto de la vía (de los tramos que guían) más cercano a `p`, con su desvío lateral en m (positivo a la izquierda de la vía, en el sentido del tramo) y su altura sobre ella.
 * Busca en todos los tramos cada 0,1 m y afina: sirve para poner una creación sobre la vía o recuperarla; en marcha, la física sigue con `avanzarEnVia`. null si nada guía.
 */
export function proyectarEnVia(prep: ViaPreparada, p: Vec3): { posicion: PosicionEnVia; desvioLateralM: number; alturaM: number; distanciaM: number } | null {
  let mejor: { tramo: TramoVia; s: number; d2: number } | null = null;
  for (const t of prep.via.tramos) {
    if (!prep.guian.has(t.id)) continue;
    const L = prep.largos.get(t.id)!;
    const n = Math.max(1, Math.ceil(L / 0.1));
    for (let i = 0; i <= n; i++) {
      const s = (L * i) / n;
      if (enHueco(prep, t.id, s)) continue;
      const q = muestrearTramo(t, s).posicion;
      const d2 = punto(restar(p, q), restar(p, q));
      if (!mejor || d2 < mejor.d2) mejor = { tramo: t, s, d2 };
    }
  }
  if (!mejor) return null;
  // Afinado: proyecta sobre la tangente local dos veces.
  const L = prep.largos.get(mejor.tramo.id)!;
  // F9: en un trazo que guía en parte, el afinado no sale del rango que guía donde cayó la búsqueda.
  const s0 = mejor.s;
  const [lo, hi] = prep.rangosGuia?.get(mejor.tramo.id)?.find(([a, b]) => s0 >= a - EPS && s0 <= b + EPS) ?? [0, L];
  let s = mejor.s;
  for (let k = 0; k < 2; k++) {
    const m = muestrearTramo(mejor.tramo, s);
    s = Math.min(Math.max(s + punto(restar(p, m.posicion), m.tangente), lo), hi);
  }
  const m = muestrearTramo(mejor.tramo, s);
  const r = restar(p, m.posicion);
  return {
    posicion: { tramo: mejor.tramo.id, distanciaM: s, sentido: 1 },
    desvioLateralM: punto(r, m.izquierda),
    alturaM: r[1],
    distanciaM: largo(r),
  };
}

/**
 * Pone `nuevo` en la vía. Con `en`, su inicio se pega a ese extremo y sale hacia afuera de él (posición y rumbo del extremo; la inclinación la da su forma).
 * Devuelve una vía nueva (no cambia la de entrada); si el id ya existe o `en` no existe, devuelve la misma vía.
 */
export function unirTramo(via: Via, nuevo: TramoVia, en?: RefExtremo): Via {
  if (via.tramos.some((t) => t.id === nuevo.id)) return via;
  let tramo = nuevo;
  if (en) {
    const base = via.tramos.find((t) => t.id === en.tramo);
    if (!base) return via;
    const e = extremosDeTramo(base).find((x) => x.lado === en.lado)!;
    const rumbo = rumboDe(e.direccion);
    const redondo = Math.round(rumbo / PASO_ANGULO_CURVA_GRADOS) * PASO_ANGULO_CURVA_GRADOS;
    tramo = { ...nuevo, posicion: [...e.posicion] as Vec3, rumboGrados: Math.abs(rumbo - redondo) < 1e-6 ? redondo : rumbo };
  }
  return { ...via, tramos: [...via.tramos, tramo] };
}

/** Quita un tramo. Devuelve una vía nueva (la misma si no estaba). Los vecinos quedan con un final de vía donde estaba. */
export function quitarTramo(via: Via, id: string): Via {
  if (!via.tramos.some((t) => t.id === id)) return via;
  return { ...via, tramos: via.tramos.filter((t) => t.id !== id) };
}

// — Rueda de tren —

/** Errores de la parte de rueda de tren de una pieza (vacío si está bien). */
export function erroresDeRuedaTren(r: RuedaTrenPieza): string[] {
  const h = r?.alturaPestanaM;
  return typeof h === 'number' && Number.isFinite(h) && h > 0 && h <= ALTURA_PESTANA_MAX_M ? [] : [`la pestaña de la rueda de tren no mide de más de 0 a ${fmt(ALTURA_PESTANA_MAX_M)} m`];
}

// — Convoy —

/**
 * Errores de un convoy sobre una vía (vacío si se puede probar): ids, que cada creación empiece en un tramo que guía y dentro de su largo, que cada enganche una dos
 * creaciones distintas por lados libres y con una fuerza máxima en su rango. `planoExiste` comprueba el plano de cada creación (null: la del taller, siempre existe).
 */
export function erroresConvoy(prep: ViaPreparada, convoy: ConvoyEnVia, planoExiste: (id: string) => boolean = () => true): string[] {
  const e: string[] = [];
  if (convoy.creaciones.length === 0) e.push('el convoy no tiene creaciones');
  const ids = new Set<string>();
  for (const c of convoy.creaciones) {
    if (ids.has(c.id)) e.push(`la creación «${c.id}» está repetida`);
    ids.add(c.id);
    if (c.plano !== null && !planoExiste(c.plano)) e.push(`el plano «${c.plano}» de «${c.id}» no existe`);
    const L = prep.largos.get(c.inicio.tramo);
    if (L === undefined) e.push(`«${c.id}» empieza en «${c.inicio.tramo}», que no está en la vía o no guía`);
    else if (!(c.inicio.distanciaM >= 0 && c.inicio.distanciaM <= L)) e.push(`«${c.id}» empieza fuera de «${c.inicio.tramo}» (de 0 a ${fmt(L, 2)} m)`);
    if (c.inicio.sentido !== 1 && c.inicio.sentido !== -1) e.push(`el sentido de «${c.id}» no es 1 ni −1`);
  }
  const lados = new Set<string>();
  const idsEng = new Set<string>();
  for (const g of convoy.enganches) {
    if (idsEng.has(g.id)) e.push(`el enganche «${g.id}» está repetido`);
    idsEng.add(g.id);
    for (const x of [g.a, g.b]) {
      if (!ids.has(x.creacion)) e.push(`el enganche «${g.id}» cita «${x.creacion}», que no está en el convoy`);
      const k = `${x.creacion}\u0000${x.lado}`;
      if (lados.has(k)) e.push(`el lado ${x.lado} de «${x.creacion}» ya tiene enganche`);
      lados.add(k);
    }
    if (g.a.creacion === g.b.creacion) e.push(`el enganche «${g.id}» une «${g.a.creacion}» consigo misma`);
    const [fmin, fmax] = RANGO_FUERZA_ENGANCHE_N;
    if (!(Number.isFinite(g.fuerzaMaxN) && g.fuerzaMaxN >= fmin && g.fuerzaMaxN <= fmax)) e.push(`la fuerza máxima de «${g.id}» no va de ${fmin} a ${fmax} N`);
  }
  return e;
}

// — Guardado —

export function serializarVia(via: Via): ViaSerializada {
  return { formato: FORMATO_VIA, version: VERSION_VIA, via: structuredClone(via) };
}

/** Forma de una vía leída de un archivo (no su geometría: eso lo dice `validarVia`, y una vía con fallos se carga igual, marcada). */
export function viaBienFormada(v: unknown): v is Via {
  if (!v || typeof v !== 'object') return false;
  const x = v as Via;
  if (typeof x.id !== 'string' || typeof x.nombre !== 'string' || !Array.isArray(x.tramos)) return false;
  const tipos: readonly string[] = ['recto', 'curva', 'pendiente', 'libre'];
  return x.tramos.every((t) => t && typeof t.id === 'string' && t.forma && tipos.includes(t.forma.tipo) && Array.isArray(t.posicion) && typeof t.rumboGrados === 'number');
}

/** Lee el JSON de una vía (texto u objeto). Una versión más nueva que la del juego no se carga (con su motivo). */
export function leerVia(datos: unknown): ResultadoLecturaVia {
  let obj: unknown = datos;
  if (typeof datos === 'string') {
    try {
      obj = JSON.parse(datos);
    } catch {
      return { ok: false, motivo: 'el archivo no es JSON' };
    }
  }
  const s = obj as Partial<ViaSerializada> | null;
  if (!s || s.formato !== FORMATO_VIA) return { ok: false, motivo: 'el archivo no es una vía de Blocky' };
  if (typeof s.version !== 'number' || s.version > VERSION_VIA) return { ok: false, motivo: `la vía es de una versión más nueva (${String(s.version)}) que la del juego (${VERSION_VIA})` };
  if (!viaBienFormada(s.via)) return { ok: false, motivo: 'la vía está mal formada' };
  return { ok: true, via: structuredClone(s.via) };
}
