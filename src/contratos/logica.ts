// Contrato del nodo `logica-programable` y de `lenguaje-dsl` (MAPA.md, D-37, D-38): la lógica del jugador como un grafo de bloques.
// Solo tipos, constantes y validadores puros. La lógica se guarda dentro del grafo del vehículo (`GrafoVehiculo.logica`, un campo añadido y opcional: un plano de F4 sigue cargando igual)
// y solo cambia por `ModeloVehiculo`. El intérprete (BL-T5-LOGICA) y el lenguaje de texto (BL-T5-LENGUAJE) viven en `src/logica/`.
//
// Ningún tipo de bloque, campo ni constante de este archivo conoce un objeto concreto: lo que mueva o mande el jugador, sea lo que sea, son datos (principio de generalidad).
import type { CategoriaPieza, DefinicionPieza } from './catalogo';
import { unidadActuador } from './catalogo';
import type { Uid } from './comunes';
import type { Telemetria } from './fisica';
import { BOTONES_GRUPO } from './entrada';
import { nombresDePiezas, normalizarNombre } from './nombres';
import type { TipoOrden } from './ordenes';
import type { PedidoMarcha } from './transmision';
import { pedidoMarchaBienFormado } from './transmision';
import type { GrafoVehiculo } from './vehiculo';

export const VERSION_LOGICA = 1;

/**
 * Cuántos bloques evalúa el intérprete en un paso de física antes de cortar el paso (D-38: nunca se cuelga el juego). Cada bloque se evalúa una vez por paso,
 * así que el tope es también cuánta lógica cabe: 512 deja sitio a unas 50 reglas de ~8 bloques (una regla típica: una o dos entradas, una o dos operaciones, una salida y a veces un número)
 * con holgura, y a un costo por bloque de unos 0,3 µs (sin medir) son ~0,15 ms por paso, bajo la meta de 0,5 ms del criterio 17 de F5.
 * Si una lógica tiene más, el paso se corta (`EstadoLogica.cortada`) y el HUD lo avisa; el tope se puede subir si la medición de BL-T5-LOGICA lo permite.
 */
export const TOPE_BLOQUES_POR_PASO = 512;

/** Lo más que acepta un plano guardado (no es el tope por paso: una lógica de hasta este tamaño se lee y se ve, y el intérprete la corta). Solo recorta lo absurdo. */
export const MAX_BLOQUES_ARCHIVO = 2048;
/** Lo más que hay de modos (`modos`). */
export const MAX_MODOS = 8;
/** Lo más que recibe un bloque en `entradas` (`y` y `o` son los que admiten varias). */
export const MAX_ENTRADAS_BLOQUE = 8;
/** Largo máximo del id de un bloque, de un modo y de una nota. */
export const LARGO_MAX_ID_BLOQUE = 32;
export const LARGO_MAX_MODO = 24;
export const LARGO_MAX_NOTA = 200;
/** Tope de los valores que acepta un archivo (umbrales, objetivos, constantes), en cualquier unidad: solo corta lo absurdo. */
export const MAX_VALOR_LOGICA = 1_000_000;
/** Tope de un retardo o de una rampa, en s. */
export const MAX_TIEMPO_S = 3600;
/** Margen con el que `comparar` dice que dos números son iguales (`=`), en la unidad de los dos, si el bloque no trae `tolerancia`. */
export const TOLERANCIA_IGUAL = 0.001;

// — Unidades y señales —

/** Unidad de un valor de la lógica; `''` es un número sin unidad (una intensidad de −1 a 1, un contador…). */
export const UNIDADES_LOGICA = ['', 'km/h', 'm', '°', 'g', 'rpm', '%', 's'] as const;
export type UnidadLogica = (typeof UNIDADES_LOGICA)[number];

/**
 * Lo que sale de un bloque: un sí/no (`logica`: encendido o apagado) o un número con su unidad. Dos entradas que se comparan o se eligen entre sí
 * tienen que traer la misma unidad; es lo que `validarLogica` llama «tipo de unidad que no casa».
 */
export type SenalLogica = { clase: 'logica' } | { clase: 'numero'; unidad: UnidadLogica };

/** La unidad de la posición de un actuador, en la unidad de la lógica: grados en una bisagra con motor, m en un pistón. */
export function unidadLogicaDeActuador(tipo: 'bisagra-motor' | 'piston'): UnidadLogica {
  return unidadActuador(tipo) === 'grados' ? '°' : 'm';
}

// — Los bloques —

export const FAMILIAS_BLOQUE = ['entrada', 'operacion', 'salida'] as const;
export type FamiliaBloque = (typeof FAMILIAS_BLOQUE)[number];

export const TIPOS_ENTRADA = ['tecla', 'modo-es', 'sensor', 'numero'] as const;
export const TIPOS_OPERACION = ['comparar', 'umbral', 'y', 'o', 'no', 'temporizador', 'rampa', 'elegir'] as const;
export const TIPOS_SALIDA = ['mover-actuador', 'mandar-pieza', 'cambiar-modo'] as const;
export const TIPOS_BLOQUE = [...TIPOS_ENTRADA, ...TIPOS_OPERACION, ...TIPOS_SALIDA] as const;
export type TipoBloque = (typeof TIPOS_BLOQUE)[number];

export function familiaDe(tipo: TipoBloque): FamiliaBloque {
  return (TIPOS_SALIDA as readonly string[]).includes(tipo) ? 'salida' : (TIPOS_ENTRADA as readonly string[]).includes(tipo) ? 'entrada' : 'operacion';
}

/** Nombre en español de cada tipo de bloque, para el editor y para los motivos de `validarLogica`. */
export const ETIQUETAS_BLOQUE: Record<TipoBloque, string> = {
  tecla: 'Tecla',
  'modo-es': 'Modo activo',
  sensor: 'Sensor',
  numero: 'Número',
  comparar: 'Comparar',
  umbral: 'Umbral',
  y: 'Y',
  o: 'O',
  no: 'No',
  temporizador: 'Temporizador',
  rampa: 'Rampa',
  elegir: 'Elegir',
  'mover-actuador': 'Mover actuador',
  'mandar-pieza': 'Mandar pieza',
  'cambiar-modo': 'Cambiar modo',
};

/** Cómo se lee una tecla (grupo 1 a 9, los mismos botones `grupo1`…`grupo9` de `entrada`). `pulsada`: encendida solo el paso en que baja; `mantenida`: mientras se sostiene; `alternada`: cada pulsación la enciende o la apaga (arranca apagada al empezar la prueba). */
export const MODOS_TECLA = ['pulsada', 'mantenida', 'alternada'] as const;
export type ModoTecla = (typeof MODOS_TECLA)[number];

/**
 * Lo que lee un sensor y de dónde sale (todo viene de la `Telemetria` y del estado de la prueba; ninguno modifica nada):
 * `velocidad` km/h · `altitud` m · `inclinacion` ° · `aceleracion` g · `rpm` rpm del motor que más gira (`Telemetria.rpmMotor`) · `energia` % de lo que queda
 * (`Telemetria.energiaFraccion` × 100) · `tiempo` s desde que empezó la prueba · `posicion` de un actuador, en ° o en m según su tipo · `llego` sí/no: el actuador está en su objetivo.
 * Un sensor sin dato (`rpm` sin motor, `energia` sin batería ni tanque, un actuador que no está en la física) no tiene valor: la lectura sale «—» con su motivo y lo que
 * depende de ella no se enciende; nunca se lee como 0.
 */
export const SENSORES_LOGICA = ['velocidad', 'altitud', 'inclinacion', 'aceleracion', 'rpm', 'energia', 'tiempo', 'posicion', 'llego'] as const;
export type SensorLogica = (typeof SENSORES_LOGICA)[number];

/** Unidad de cada sensor numérico que no depende de una pieza (`posicion` va en ° o en m según el actuador; `llego` es un sí/no). */
export const UNIDAD_DE_SENSOR: Record<Exclude<SensorLogica, 'posicion' | 'llego'>, UnidadLogica> = {
  velocidad: 'km/h',
  altitud: 'm',
  inclinacion: '°',
  aceleracion: 'g',
  rpm: 'rpm',
  energia: '%',
  tiempo: 's',
};

/**
 * F19 (D-179): el sensor de la marcha puesta: −1 la reversa, 0 el neutro, 1 en adelante las demás; sin unidad. Va aparte de `SENSORES_LOGICA` porque el editor, el texto y el
 * intérprete recorren esa lista entera y todavía no lo leen: una lógica que lo traiga no se abre. El bloque MANEJO lo suma a la lista y a `UNIDAD_DE_SENSOR` cuando lo lean.
 */
export const SENSOR_MARCHA = 'marcha';
export const UNIDAD_SENSOR_MARCHA: UnidadLogica = '';
/** Cómo se escribe en el texto de la lógica: `marcha = R`, `marcha sube`, `marcha baja`, `marcha a 4`. Las marchas se nombran con `nombreMarcha` y se leen con `leerMarcha`. */
export const PALABRAS_MARCHA = { nombre: 'marcha', subir: 'sube', bajar: 'baja', poner: 'a' } as const;

/** Lo que lee el sensor `marcha`: la puesta en la primera transmisión, o null con su motivo si no hay ninguna. Pura. */
export function leerSensorMarcha(t: Pick<Telemetria, 'transmisiones'>): { valor: number; motivo?: undefined } | { valor: null; motivo: string } {
  const primera = t.transmisiones?.[0];
  return primera ? { valor: primera.puesta } : { valor: null, motivo: 'sin caja de marchas' };
}

export const OPERADORES_COMPARAR = ['<', '>', '<=', '>=', '='] as const;
export type OperadorComparar = (typeof OPERADORES_COMPARAR)[number];

/** Todos los valores de `TipoOrden`; la lógica manda cualquiera de ellos menos `actuador` (para eso está `mover-actuador`). */
export const ORDENES_LOGICA = ['acelerar', 'frenar', 'girar', 'empujar', 'cabeceo', 'guinada', 'actuador', 'marcha'] as const satisfies readonly TipoOrden[];

interface BloqueBase<T extends TipoBloque, P> {
  /** Identifica al bloque dentro de la lógica (hasta `LARGO_MAX_ID_BLOQUE` caracteres de letras, números, `_`, `-` y `.`); los demás bloques lo citan en `entradas`. */
  id: string;
  tipo: T;
  parametros: P;
  /**
   * Los `id` de los bloques que alimentan a este, en el orden de sus ranuras (`RANURAS_BLOQUE`). `''` es una ranura sin conectar (una regla a medias en el editor): `validarLogica` lo dice.
   * Las entradas y los números no reciben nada.
   */
  entradas: string[];
  /** Comentario del jugador sobre este bloque (hasta `LARGO_MAX_NOTA` caracteres): el texto de la lógica no pierde sus comentarios (D-38). */
  nota?: string;
}

// Entradas (no reciben nada; entregan un valor)

/** `tecla`: sí/no. Lee el botón `grupo<grupo>` de `entrada`; nunca una tecla del teclado. */
export type BloqueTecla = BloqueBase<'tecla', { grupo: number; modo: ModoTecla }>;
/** `modo-es`: sí/no, encendido mientras el modo activo se llama `modo` (sin importar mayúsculas). */
export type BloqueModoEs = BloqueBase<'modo-es', { modo: string }>;
/** `sensor`: el valor que lee (ver `SENSORES_LOGICA`). `pieza` es el `uid` del actuador de `posicion` y `llego`; los demás sensores no la usan. */
export type BloqueSensor = BloqueBase<'sensor', { sensor: SensorLogica; pieza?: Uid }>;
/** `numero`: una constante, con su unidad. */
export type BloqueNumero = BloqueBase<'numero', { valor: number; unidad: UnidadLogica }>;

// Operaciones

/** `comparar`: sí/no. Entradas `[izquierda, derecha]`, números de la misma unidad: enciende si `izquierda <operador> derecha`. Con `=` se acepta un margen de `tolerancia` (por defecto `TOLERANCIA_IGUAL`). */
export type BloqueComparar = BloqueBase<'comparar', { operador: OperadorComparar; tolerancia?: number }>;
/**
 * `umbral`: sí/no, con histéresis para que no parpadee. Entrada `[valor]`, un número; `enciende` y `apaga` van en la unidad de ese número.
 * Con `enciende >= apaga` (subiendo): enciende cuando el valor pasa de `enciende` y apaga cuando baja de `apaga`; entre los dos, conserva lo que tenía.
 * Con `enciende < apaga` (bajando): enciende cuando el valor baja de `enciende` y apaga cuando sube de `apaga`. Empieza apagado.
 */
export type BloqueUmbral = BloqueBase<'umbral', { enciende: number; apaga: number }>;
/** `y`: sí/no, encendido si todas sus entradas (de 2 a `MAX_ENTRADAS_BLOQUE`, sí/no) lo están. */
export type BloqueY = BloqueBase<'y', Record<string, never>>;
/** `o`: sí/no, encendido si alguna de sus entradas (de 2 a `MAX_ENTRADAS_BLOQUE`, sí/no) lo está. */
export type BloqueO = BloqueBase<'o', Record<string, never>>;
/** `no`: sí/no, lo contrario de su única entrada (sí/no). */
export type BloqueNo = BloqueBase<'no', Record<string, never>>;
/**
 * `temporizador`: sí/no. Entrada `[señal]` (sí/no). Se enciende cuando la señal lleva encendida `retardoEncendidoS` y se apaga cuando lleva apagada `retardoApagadoS`, ambos en s
 * (0 = sin retardo en ese sentido). Una señal que cambia antes de cumplir el retardo no lo cambia.
 */
export type BloqueTemporizador = BloqueBase<'temporizador', { retardoEncendidoS: number; retardoApagadoS: number }>;
/**
 * `rampa`: un número, en la unidad de su entrada `[valor]`. Cada vez que el valor de la entrada cambia, la salida parte de donde está y llega al valor nuevo en `duracionS` s,
 * a velocidad constante (0 = salta). Empieza en el primer valor que recibe.
 */
export type BloqueRampa = BloqueBase<'rampa', { duracionS: number }>;
/** `elegir` (si / entonces / si no): un número. Entradas `[cuándo, entonces, siNo]`: `cuándo` es sí/no y los otros dos, números de la misma unidad; entrega `entonces` si `cuándo` está encendido y `siNo` si no. */
export type BloqueElegir = BloqueBase<'elegir', Record<string, never>>;

// Salidas (el orden de las salidas en `LogicaVehiculo.bloques` es su prioridad)

/**
 * `mover-actuador`: lleva una bisagra con motor o un pistón a un objetivo en la unidad del actuador (° o m, dentro de su recorrido) mientras `cuándo` esté encendida.
 * Entradas `[cuándo]` con el `objetivo` fijo en los parámetros, o `[cuándo, valor]` con el objetivo que dé un número (un sensor, una rampa, un elegir…); no los dos.
 * Con la entrada apagada la salida no manda y el actuador vuelve a lo que le diga el jugador con su botón de grupo (D-38).
 */
export type BloqueMoverActuador = BloqueBase<'mover-actuador', { pieza?: Uid; objetivo?: number }>;
/**
 * `mandar-pieza`: manda una orden a una pieza (un motor, una rueda, un propulsor…) con `intensidad` de −1 a 1 (`frenar`, de 0 a 1) mientras `cuándo` esté encendida.
 * Entradas `[cuándo]` con la `intensidad` fija en los parámetros, o `[cuándo, valor]` con la intensidad que dé un número sin unidad; no las dos. `orden` no puede ser `actuador`.
 * F19 (D-179): con la orden `marcha`, en vez de `intensidad` lleva `marcha` (subir, bajar o cuál poner), o el número de la marcha que dé el valor conectado. Subir y bajar actúan en el
 * flanco, como `cambiar-modo`: una marcha por cada vez que se enciende.
 */
export type BloqueMandarPieza = BloqueBase<'mandar-pieza', { pieza?: Uid; orden: TipoOrden; intensidad?: number; marcha?: PedidoMarcha }>;
/**
 * `cambiar-modo`: pasa al modo `a`, o al siguiente de `modos` (el último vuelve al primero) si no trae `a`. Actúa en el flanco: el paso en que su entrada `[cuándo]`
 * pasa de apagada a encendida, no mientras siga encendida.
 */
export type BloqueCambiarModo = BloqueBase<'cambiar-modo', { a?: string }>;

export type BloqueLogica =
  | BloqueTecla
  | BloqueModoEs
  | BloqueSensor
  | BloqueNumero
  | BloqueComparar
  | BloqueUmbral
  | BloqueY
  | BloqueO
  | BloqueNo
  | BloqueTemporizador
  | BloqueRampa
  | BloqueElegir
  | BloqueMoverActuador
  | BloqueMandarPieza
  | BloqueCambiarModo;

/**
 * La lógica de un vehículo: un grafo dirigido sin ciclos de bloques que se citan por `id` (forma canónica, D-38). El editor la puede mostrar como lista de reglas, como bloques
 * encajados o como nodos con cables sin cambiar este contrato.
 */
export interface LogicaVehiculo {
  /** Los modos que nombra el jugador (hasta `MAX_MODOS`, sin repetir ignorando mayúsculas). `modos[0]` es el modo con el que arranca la prueba; sin modos, no hay modo (`EstadoLogica.modo` es null). */
  modos: string[];
  /**
   * Los bloques, en cualquier orden salvo las salidas: **el orden de las salidas en esta lista es su prioridad**. Si dos salidas mandan a la misma pieza en el mismo paso, gana la última (D-38).
   * Una salida encendida manda sobre la acción directa del jugador sobre esa pieza; apagada, la pieza vuelve a la acción directa.
   */
  bloques: BloqueLogica[];
  /** Versión del formato de esta lógica; ausente es 1. Una lógica con una versión más nueva que `VERSION_LOGICA` no se lee (se descarta como una mal armada). */
  version?: number;
}

// — Ranuras de entrada —

export interface RanuraEntrada {
  /** Cómo se llama la ranura para el jugador. */
  nombre: string;
  clase: SenalLogica['clase'];
}

const COND: RanuraEntrada = { nombre: 'cuándo', clase: 'logica' };
const NUM = (nombre: string): RanuraEntrada => ({ nombre, clase: 'numero' });

/** Las ranuras de entrada de cada tipo, en orden. En `y` y `o`, de la tercera en adelante se repite la última; ver `ARIDAD_ENTRADAS`. */
export const RANURAS_BLOQUE: Record<TipoBloque, RanuraEntrada[]> = {
  tecla: [],
  'modo-es': [],
  sensor: [],
  numero: [],
  comparar: [NUM('izquierda'), NUM('derecha')],
  umbral: [NUM('valor')],
  y: [{ nombre: 'condición', clase: 'logica' }, { nombre: 'condición', clase: 'logica' }],
  o: [{ nombre: 'condición', clase: 'logica' }, { nombre: 'condición', clase: 'logica' }],
  no: [{ nombre: 'condición', clase: 'logica' }],
  temporizador: [{ nombre: 'señal', clase: 'logica' }],
  rampa: [NUM('valor')],
  elegir: [COND, NUM('entonces'), NUM('si no')],
  'mover-actuador': [COND, NUM('objetivo')],
  'mandar-pieza': [COND, NUM('intensidad')],
  'cambiar-modo': [COND],
};

/** Cuántas entradas lleva cada tipo: de `min` (las obligatorias) a `max`. */
export const ARIDAD_ENTRADAS: Record<TipoBloque, { min: number; max: number }> = {
  tecla: { min: 0, max: 0 },
  'modo-es': { min: 0, max: 0 },
  sensor: { min: 0, max: 0 },
  numero: { min: 0, max: 0 },
  comparar: { min: 2, max: 2 },
  umbral: { min: 1, max: 1 },
  y: { min: 2, max: MAX_ENTRADAS_BLOQUE },
  o: { min: 2, max: MAX_ENTRADAS_BLOQUE },
  no: { min: 1, max: 1 },
  temporizador: { min: 1, max: 1 },
  rampa: { min: 1, max: 1 },
  elegir: { min: 3, max: 3 },
  'mover-actuador': { min: 1, max: 2 },
  'mandar-pieza': { min: 1, max: 2 },
  'cambiar-modo': { min: 1, max: 1 },
};

/** La ranura `i` (desde 0) de un tipo, o `undefined` si el tipo no la tiene. */
export function ranuraDe(tipo: TipoBloque, i: number): RanuraEntrada | undefined {
  const r = RANURAS_BLOQUE[tipo];
  if (i < r.length) return r[i];
  return (tipo === 'y' || tipo === 'o') && i < ARIDAD_ENTRADAS[tipo].max ? r[r.length - 1] : undefined;
}

export function esSalida(b: BloqueLogica): boolean {
  return familiaDe(b.tipo) === 'salida';
}

// — Qué órdenes acepta cada pieza —

const ORDENES_POR_CATEGORIA: Partial<Record<CategoriaPieza, TipoOrden[]>> = {
  motor: ['acelerar'],
  'motor-cilindros': ['acelerar'],
  // F6 (D-63): el cilindro armado a mano recibe el acelerador como un motor.
  cilindro: ['acelerar'],
  rueda: ['acelerar', 'girar', 'frenar'],
  'rueda-tren': ['acelerar', 'girar', 'frenar'],
  propulsor: ['empujar', 'cabeceo', 'guinada'],
  mecanismo: ['actuador'],
};

/**
 * Las órdenes que acepta una pieza según su categoría (el mismo reparto que `controlesPorDefecto` de `manejo-vehiculo`: lo que el editor le asigna por defecto).
 * Un actuador acepta solo `actuador`, y esa se manda con `mover-actuador`. Una pieza sin acción (un bloque, una batería) no acepta ninguna.
 */
export function ordenesQueAcepta(d: DefinicionPieza): TipoOrden[] {
  // F19 (D-179): de la transmisión armada, solo la caja recibe órdenes.
  if (d.piezaTransmision?.papel === 'caja') return ['marcha'];
  return [...(ORDENES_POR_CATEGORIA[d.categoria] ?? [])];
}

// — Forma del dato (`logicaBienFormada`) —

/** El mismo tipo que `BuscarDef` de `src/vehiculo/geometria.ts`: de un id de tipo, su definición. Se repite aquí para que los contratos no dependan de ese nodo. */
export type BuscarDef = (tipo: string) => DefinicionPieza | undefined;

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const esNumero = (x: unknown, min = -MAX_VALOR_LOGICA, max = MAX_VALOR_LOGICA): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const sinControl = (t: string): boolean => {
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c < 32 || c === 127) return false;
  }
  return true;
};
const esModo = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0 && x.trim().length <= LARGO_MAX_MODO && sinControl(x);
const esPiezaOpcional = (x: unknown): boolean => x === undefined || (typeof x === 'string' && x.length <= 64);
const REGEX_ID = /^[A-Za-z0-9_.-]{1,32}$/;

const PARAMETROS_BIEN_FORMADOS: Record<TipoBloque, (p: Record<string, unknown>) => boolean> = {
  tecla: (p) => Number.isInteger(p.grupo) && (p.grupo as number) >= 1 && (p.grupo as number) <= BOTONES_GRUPO.length && (MODOS_TECLA as readonly unknown[]).includes(p.modo),
  'modo-es': (p) => esModo(p.modo),
  sensor: (p) => (SENSORES_LOGICA as readonly unknown[]).includes(p.sensor) && esPiezaOpcional(p.pieza),
  numero: (p) => esNumero(p.valor) && (UNIDADES_LOGICA as readonly unknown[]).includes(p.unidad),
  comparar: (p) => (OPERADORES_COMPARAR as readonly unknown[]).includes(p.operador) && (p.tolerancia === undefined || esNumero(p.tolerancia, 0)),
  umbral: (p) => esNumero(p.enciende) && esNumero(p.apaga),
  y: () => true,
  o: () => true,
  no: () => true,
  temporizador: (p) => esNumero(p.retardoEncendidoS, 0, MAX_TIEMPO_S) && esNumero(p.retardoApagadoS, 0, MAX_TIEMPO_S),
  rampa: (p) => esNumero(p.duracionS, 0, MAX_TIEMPO_S),
  elegir: () => true,
  'mover-actuador': (p) => esPiezaOpcional(p.pieza) && (p.objetivo === undefined || esNumero(p.objetivo)),
  'mandar-pieza': (p) => esPiezaOpcional(p.pieza) && (ORDENES_LOGICA as readonly unknown[]).includes(p.orden) && (p.intensidad === undefined || esNumero(p.intensidad, -1, 1)) && (p.marcha === undefined || (p.orden === 'marcha' && pedidoMarchaBienFormado(p.marcha))),
  'cambiar-modo': (p) => p.a === undefined || esModo(p.a),
};

/**
 * ¿Es una lógica bien armada? Valida solo la forma del dato: modos y bloques en listas, ids únicos y bien escritos, tipos conocidos, parámetros del tipo con números finitos y acotados,
 * entradas como texto, tamaño dentro de `MAX_BLOQUES_ARCHIVO`. No mira el sentido (si una entrada cita un bloque que no existe, si una pieza está en el vehículo, si hay ciclos): eso es `validarLogica`.
 */
export function logicaBienFormada(x: unknown): x is LogicaVehiculo {
  if (!esObjeto(x)) return false;
  if (x.version !== undefined && !(Number.isInteger(x.version) && (x.version as number) >= 1 && (x.version as number) <= VERSION_LOGICA)) return false;
  if (!Array.isArray(x.modos) || x.modos.length > MAX_MODOS || !Array.isArray(x.bloques) || x.bloques.length > MAX_BLOQUES_ARCHIVO) return false;
  const modos = new Set<string>();
  for (const m of x.modos) {
    if (!esModo(m)) return false;
    const n = normalizarNombre(m);
    if (modos.has(n)) return false;
    modos.add(n);
  }
  const ids = new Set<string>();
  for (const b of x.bloques) {
    if (!esObjeto(b) || typeof b.id !== 'string' || !REGEX_ID.test(b.id) || ids.has(b.id)) return false;
    ids.add(b.id);
    if (typeof b.tipo !== 'string' || !(TIPOS_BLOQUE as readonly string[]).includes(b.tipo)) return false;
    if (!esObjeto(b.parametros) || !PARAMETROS_BIEN_FORMADOS[b.tipo as TipoBloque](b.parametros)) return false;
    if (!Array.isArray(b.entradas) || b.entradas.length > MAX_ENTRADAS_BLOQUE) return false;
    for (const e of b.entradas) if (typeof e !== 'string' || (e !== '' && !REGEX_ID.test(e))) return false;
    if (b.nota !== undefined && !(typeof b.nota === 'string' && b.nota.length <= LARGO_MAX_NOTA)) return false;
  }
  return true;
}

// — Sentido (`validarLogica`) —

/**
 * Qué parámetro de un bloque tiene el problema, para que el editor marque esa ficha sin leer el motivo: la pieza (falta, ya no está, no es actuador, no recibe esa orden),
 * el objetivo o la intensidad (falta, fuera de recorrido, unidad del valor conectado), la orden, el modo, una entrada (falta, no existe, tipo o unidad que no casa)
 * o el bloque entero (identificador repetido, ciclo).
 */
export type CampoProblema = 'pieza' | 'objetivo' | 'intensidad' | 'orden' | 'modo' | 'entrada' | 'bloque';

/** Un problema de una lógica: el bloque donde está (`''` si es de la lógica entera), el motivo en español, para el jugador, y qué parámetro lo tiene (`campo`, aditivo en el cierre de la tanda 2 de F5). */
export interface ProblemaLogica {
  bloque: string;
  motivo: string;
  campo?: CampoProblema;
}

const textoUnidad = (u: UnidadLogica): string => (u === '' ? 'sin unidad' : u);
const textoSenal = (s: SenalLogica): string => (s.clase === 'logica' ? 'un sí/no' : s.unidad === '' ? 'un número sin unidad' : `un número en ${s.unidad}`);

/**
 * Los problemas de una lógica contra el vehículo y el catálogo: salida sin pieza, pieza que ya no está o que no es actuador (`mover-actuador`), objetivo fuera del recorrido,
 * orden que la pieza no recibe, entrada que falta o que cita un bloque inexistente, ciclo, modo que no existe, sí/no donde va un número (y al revés) y unidades que no casan.
 * Cada motivo habla en español, nombra las piezas por su nombre y dice qué arreglar. Una lógica con problemas no es inválida entera: el intérprete corre solo las salidas sin problema
 * (`salidasEjecutables`). Una lógica sin problemas devuelve una lista vacía.
 */
export function validarLogica(logica: LogicaVehiculo, grafo: GrafoVehiculo, def: BuscarDef): ProblemaLogica[] {
  const problemas: ProblemaLogica[] = [];
  const nombres = nombresDePiezas(grafo, def);
  const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const modos = new Set(logica.modos.map(normalizarNombre));
  const porId = new Map<string, BloqueLogica>();
  for (const b of logica.bloques) {
    if (porId.has(b.id)) problemas.push({ bloque: b.id, motivo: 'Hay otro bloque con el mismo identificador: uno de los dos sobra.', campo: 'bloque' });
    else porId.set(b.id, b);
  }

  const resumenSenal = new Map<string, SenalLogica | null>();
  const enCurso = new Set<string>();
  /** Lo que entrega un bloque, o null si no se puede saber (una salida, una pieza que falta, un ciclo). */
  const senalDe = (b: BloqueLogica): SenalLogica | null => {
    if (resumenSenal.has(b.id)) return resumenSenal.get(b.id)!;
    if (enCurso.has(b.id)) return null;
    enCurso.add(b.id);
    let s: SenalLogica | null = null;
    const primera = (i: number): SenalLogica | null => {
      const o = porId.get(b.entradas[i] ?? '');
      return o ? senalDe(o) : null;
    };
    switch (b.tipo) {
      case 'tecla':
      case 'modo-es':
      case 'comparar':
      case 'umbral':
      case 'y':
      case 'o':
      case 'no':
      case 'temporizador':
        s = { clase: 'logica' };
        break;
      case 'sensor': {
        if (b.parametros.sensor === 'llego') s = { clase: 'logica' };
        else if (b.parametros.sensor === 'posicion') {
          const d = b.parametros.pieza ? def(piezas.get(b.parametros.pieza)?.tipo ?? '') : undefined;
          s = d?.actuador ? { clase: 'numero', unidad: unidadLogicaDeActuador(d.actuador.tipo) } : null;
        } else s = { clase: 'numero', unidad: UNIDAD_DE_SENSOR[b.parametros.sensor] };
        break;
      }
      case 'numero':
        s = { clase: 'numero', unidad: b.parametros.unidad };
        break;
      case 'rampa': {
        const e = primera(0);
        s = e?.clase === 'numero' ? e : null;
        break;
      }
      case 'elegir': {
        const e = primera(1);
        s = e?.clase === 'numero' ? e : null;
        break;
      }
      default:
        s = null;
    }
    enCurso.delete(b.id);
    resumenSenal.set(b.id, s);
    return s;
  };

  /** La pieza `uid` y su definición; si no se puede usar, anota el problema y devuelve null. */
  const piezaDe = (b: BloqueLogica, uid: string | undefined): { nombre: string; d: DefinicionPieza } | null => {
    const E = ETIQUETAS_BLOQUE[b.tipo];
    if (!uid) {
      problemas.push({ bloque: b.id, motivo: `${E}: falta elegir la pieza.`, campo: 'pieza' });
      return null;
    }
    const p = piezas.get(uid);
    if (!p) {
      problemas.push({ bloque: b.id, motivo: `${E}: la pieza «${uid}» ya no está en el vehículo; elige otra.`, campo: 'pieza' });
      return null;
    }
    const nombre = nombres.get(uid) ?? uid;
    const d = def(p.tipo);
    if (!d) {
      problemas.push({ bloque: b.id, motivo: `${E}: «${nombre}» es de un tipo que ya no existe en el catálogo.`, campo: 'pieza' });
      return null;
    }
    return { nombre, d };
  };

  for (const b of logica.bloques) {
    const E = ETIQUETAS_BLOQUE[b.tipo];
    const dic = (motivo: string, campo: CampoProblema) => problemas.push({ bloque: b.id, motivo: `${E}: ${motivo}`, campo });

    // Entradas: cuántas, si existen y si traen lo que la ranura espera.
    const { min, max } = ARIDAD_ENTRADAS[b.tipo];
    if (b.entradas.length > max) dic(max === 0 ? 'este bloque no recibe entradas.' : `recibe ${b.entradas.length} entradas y solo admite ${max}.`, 'entrada');
    const recibidas: (SenalLogica | null)[] = [];
    for (let i = 0; i < Math.max(min, Math.min(b.entradas.length, max)); i++) {
      const ranura = ranuraDe(b.tipo, i);
      const origen = b.entradas[i] ?? '';
      if (origen === '') {
        if (i < min) dic(`falta conectar la entrada «${ranura?.nombre ?? i + 1}».`, 'entrada');
        recibidas.push(null);
        continue;
      }
      const fuente = porId.get(origen);
      if (!fuente) {
        dic(`la entrada «${ranura?.nombre ?? i + 1}» viene de un bloque que ya no existe.`, 'entrada');
        recibidas.push(null);
        continue;
      }
      if (esSalida(fuente)) {
        dic(`la entrada «${ranura?.nombre ?? i + 1}» no puede venir de una salida (${ETIQUETAS_BLOQUE[fuente.tipo]}).`, 'entrada');
        recibidas.push(null);
        continue;
      }
      const s = senalDe(fuente);
      recibidas.push(s);
      if (s && ranura && s.clase !== ranura.clase) {
        dic(`«${ranura.nombre}» espera ${ranura.clase === 'logica' ? 'un sí/no' : 'un número'} y recibe ${textoSenal(s)}.`, 'entrada');
      }
    }
    const num = (i: number): Extract<SenalLogica, { clase: 'numero' }> | null => (recibidas[i]?.clase === 'numero' ? (recibidas[i] as Extract<SenalLogica, { clase: 'numero' }>) : null);

    switch (b.tipo) {
      case 'modo-es':
        if (!modos.has(normalizarNombre(b.parametros.modo))) dic(`el modo «${b.parametros.modo}» no existe${logica.modos.length ? `; los modos son: ${logica.modos.join(', ')}` : ' (esta lógica no tiene modos)'}.`, 'modo');
        break;
      case 'sensor': {
        if (b.parametros.sensor === 'posicion' || b.parametros.sensor === 'llego') {
          const r = piezaDe(b, b.parametros.pieza);
          if (r && !r.d.actuador) dic(`«${r.nombre}» no es un actuador: solo una bisagra con motor o un pistón tiene posición.`, 'pieza');
        }
        break;
      }
      case 'comparar': {
        const a = num(0);
        const c = num(1);
        if (a && c && a.unidad !== c.unidad) dic(`compara ${textoUnidad(a.unidad)} con ${textoUnidad(c.unidad)}: las dos entradas tienen que estar en la misma unidad.`, 'entrada');
        break;
      }
      case 'elegir': {
        const a = num(1);
        const c = num(2);
        if (a && c && a.unidad !== c.unidad) dic(`«entonces» está en ${textoUnidad(a.unidad)} y «si no» en ${textoUnidad(c.unidad)}: tienen que estar en la misma unidad.`, 'entrada');
        break;
      }
      case 'mover-actuador': {
        const r = piezaDe(b, b.parametros.pieza);
        const dinamico = b.entradas.length >= 2;
        if (dinamico && b.parametros.objetivo !== undefined) dic('tiene un objetivo fijo y también uno que viene de un bloque: deja solo uno.', 'objetivo');
        if (!dinamico && b.parametros.objetivo === undefined) dic('falta el objetivo: escribe uno o conecta un valor.', 'objetivo');
        if (!r) break;
        if (!r.d.actuador) {
          dic(`«${r.nombre}» no es un actuador: solo una bisagra con motor o un pistón se mueve a una posición.`, 'pieza');
          break;
        }
        const unidad = unidadLogicaDeActuador(r.d.actuador.tipo);
        const [mn, mx] = r.d.actuador.recorrido;
        if (!dinamico && b.parametros.objetivo !== undefined && (b.parametros.objetivo < mn || b.parametros.objetivo > mx)) {
          dic(`el objetivo ${b.parametros.objetivo} ${unidad} queda fuera del recorrido de «${r.nombre}» (de ${mn} a ${mx} ${unidad}).`, 'objetivo');
        }
        const v = num(1);
        if (dinamico && v && v.unidad !== unidad) dic(`«${r.nombre}» se mueve en ${unidad} y el valor conectado está en ${textoUnidad(v.unidad)}.`, 'objetivo');
        break;
      }
      case 'mandar-pieza': {
        const r = piezaDe(b, b.parametros.pieza);
        const dinamico = b.entradas.length >= 2;
        if (b.parametros.orden === 'marcha') {
          if (dinamico && b.parametros.marcha !== undefined) dic('tiene una marcha fija y también una que viene de un bloque: deja solo una.', 'orden');
          if (!dinamico && b.parametros.marcha === undefined) dic('falta qué hacer con la marcha: subir, bajar o cuál poner.', 'orden');
          if (b.parametros.intensidad !== undefined) dic('una marcha no lleva intensidad.', 'intensidad');
        } else if (dinamico && b.parametros.intensidad !== undefined) dic('tiene una intensidad fija y también una que viene de un bloque: deja solo una.', 'intensidad');
        if (b.parametros.orden !== 'marcha' && !dinamico && b.parametros.intensidad === undefined) dic('falta la intensidad: escribe una de −1 a 1 o conecta un valor.', 'intensidad');
        if (b.parametros.orden === 'actuador') {
          dic('para mover un actuador a una posición usa «Mover actuador».', 'orden');
          break;
        }
        if (b.parametros.orden === 'frenar' && b.parametros.intensidad !== undefined && b.parametros.intensidad < 0) dic('frenar va de 0 a 1.', 'intensidad');
        const v = num(1);
        if (dinamico && v && v.unidad !== '') dic(`${b.parametros.orden === 'marcha' ? 'la marcha' : 'la intensidad'} es un número sin unidad y el valor conectado está en ${textoUnidad(v.unidad)}.`, 'intensidad');
        if (!r) break;
        const aceptadas = ordenesQueAcepta(r.d);
        if (!aceptadas.includes(b.parametros.orden)) {
          dic(
            aceptadas.length === 0
              ? `«${r.nombre}» no recibe órdenes.`
              : `«${r.nombre}» no recibe la orden «${b.parametros.orden}»; acepta: ${aceptadas.join(', ')}.`,
            'pieza',
          );
        }
        break;
      }
      case 'cambiar-modo': {
        if (b.parametros.a !== undefined) {
          if (!modos.has(normalizarNombre(b.parametros.a))) dic(`el modo «${b.parametros.a}» no existe${logica.modos.length ? `; los modos son: ${logica.modos.join(', ')}` : ' (esta lógica no tiene modos)'}.`, 'modo');
        } else if (logica.modos.length === 0) dic('no hay modos a los que pasar: crea al menos uno.', 'modo');
        break;
      }
      default:
        break;
    }
  }

  // Ciclos: cada bloque que forma parte de uno (componente fuertemente conexo de más de un bloque, o un bloque que se cita a sí mismo).
  for (const id of bloquesEnCiclo(porId)) problemas.push({ bloque: id, motivo: `${ETIQUETAS_BLOQUE[porId.get(id)!.tipo]}: forma parte de un ciclo (alguna de sus entradas vuelve a depender de él); rompe el círculo.`, campo: 'bloque' });
  return problemas;
}

/** Los `id` de los bloques que están en un ciclo de entradas (algoritmo de Tarjan), en el orden de `bloques`. */
function bloquesEnCiclo(porId: Map<string, BloqueLogica>): string[] {
  let siguiente = 0;
  const indice = new Map<string, number>();
  const bajo = new Map<string, number>();
  const pila: string[] = [];
  const enPila = new Set<string>();
  const enCiclo = new Set<string>();
  const visitar = (id: string): void => {
    indice.set(id, siguiente);
    bajo.set(id, siguiente);
    siguiente++;
    pila.push(id);
    enPila.add(id);
    for (const e of porId.get(id)!.entradas) {
      if (!porId.has(e)) continue;
      if (!indice.has(e)) {
        visitar(e);
        bajo.set(id, Math.min(bajo.get(id)!, bajo.get(e)!));
      } else if (enPila.has(e)) bajo.set(id, Math.min(bajo.get(id)!, indice.get(e)!));
      if (e === id) enCiclo.add(id);
    }
    if (bajo.get(id) === indice.get(id)) {
      const comp: string[] = [];
      let x: string;
      do {
        x = pila.pop()!;
        enPila.delete(x);
        comp.push(x);
      } while (x !== id);
      if (comp.length > 1) for (const c of comp) enCiclo.add(c);
    }
  };
  for (const id of porId.keys()) if (!indice.has(id)) visitar(id);
  return [...porId.keys()].filter((id) => enCiclo.has(id));
}

/** Los `id` de todos los bloques de los que depende `id`, directa o indirectamente (sin contar `id`), sin repetir y sin colgarse con ciclos. Es lo que alimenta a una salida. */
export function bloquesQueAlimentan(logica: LogicaVehiculo, id: string): string[] {
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  const vistos = new Set<string>();
  const pendientes = [...(porId.get(id)?.entradas ?? [])];
  while (pendientes.length) {
    const e = pendientes.pop()!;
    if (e === '' || vistos.has(e)) continue;
    const b = porId.get(e);
    if (!b) continue;
    vistos.add(e);
    pendientes.push(...b.entradas);
  }
  vistos.delete(id);
  return [...vistos];
}

/**
 * Las salidas que el intérprete puede correr: las que ni ellas ni nada de lo que las alimenta tiene un problema, en el orden de `bloques` (su prioridad).
 * Una regla a medias no corre, y las demás siguen corriendo.
 */
export function salidasEjecutables(logica: LogicaVehiculo, problemas: readonly ProblemaLogica[]): BloqueLogica[] {
  const malos = new Set(problemas.map((p) => p.bloque));
  return logica.bloques.filter((b) => esSalida(b) && !malos.has(b.id) && !bloquesQueAlimentan(logica, b.id).some((e) => malos.has(e)));
}

// — Lo que el intérprete publica —

/** Una salida en este paso. `decididaPor` son los `id` de los sensores (bloques `sensor`) que la alimentan y que aparecen en `lecturas`. */
export interface SalidaEstado {
  bloque: string;
  /** true si su entrada `cuándo` está encendida (y, por tanto, esta salida manda). */
  activa: boolean;
  /** El `uid` de la pieza a la que manda; ausente en `cambiar-modo`. */
  pieza?: Uid;
  /** Lo que manda: el objetivo en ° o m, o la intensidad de −1 a 1; ausente en `cambiar-modo`, o sin valor si es dinámico y no hay dato. */
  valor?: number;
  decididaPor: string[];
}

/** Lo que leyó un sensor en este paso. `valor` es null (y se muestra «—») si no hay dato, con `motivo` («sin motor», «sin batería ni tanque»…). */
export interface LecturaEstado {
  bloque: string;
  valor: number | null;
  /** La unidad del valor (`''` si no tiene). Un `llego` va como 0 o 1 con unidad `''`. */
  unidad: UnidadLogica;
  motivo?: string;
}

/** Quién ganó a quién sobre una pieza en este paso: `gana` y `pierde` son `id` de salidas, o `'directa'` si el que pierde es la acción directa del jugador (grupo o control). */
export interface MandoEstado {
  pieza: Uid;
  gana: string;
  pierde: string;
}

/**
 * Lo que el intérprete publica en cada paso para el monitor y el HUD (D-38): qué salida está activa, qué sensores la decidieron con su unidad,
 * si se cortó por el tope y quién ganó a quién. Solo se lee; no cambia nada.
 */
export interface EstadoLogica {
  paso: number;
  /** El modo activo, o null si la lógica no tiene modos. */
  modo: string | null;
  salidas: SalidaEstado[];
  lecturas: LecturaEstado[];
  /** true si este paso se cortó por pasar `TOPE_BLOQUES_POR_PASO`. */
  cortada: boolean;
  /** Cuántos bloques se evaluaron en este paso (de 0 a `TOPE_BLOQUES_POR_PASO`). */
  bloquesEvaluados: number;
  mandos: MandoEstado[];
  /** Lo que llevan dentro los bloques con memoria evaluados en este paso (umbral, temporizador, rampa), para que el monitor diga «esperando · 0,4 s» y no solo «apagada». Aditivo (cierre de la tanda 2 de F5). */
  internos?: InternoEstado[];
}

/**
 * Un bloque con memoria en este paso. `valor`: en `umbral` y `temporizador`, 1 o 0 (encendido o no, unidad `''`); en `rampa`, el valor por donde va, en la unidad de su entrada.
 * `null` (se muestra «—») si su entrada no tiene dato. `faltaS`: en `temporizador`, los s que faltan para cambiar mientras la señal espera su retardo; ausente si no espera.
 * `haciaValor`: en `rampa`, el valor al que va.
 */
export interface InternoEstado {
  bloque: string;
  tipo: 'umbral' | 'temporizador' | 'rampa';
  valor: number | null;
  unidad: UnidadLogica;
  faltaS?: number;
  haciaValor?: number;
}

// — Para el lenguaje de texto (`lenguaje-dsl`, D-37) —

/** Un error del texto, en español: línea y columna desde 1, qué pasa y, si se puede, cómo arreglarlo («¿quisiste decir «Aleta 1»?»). */
export interface ErrorTexto {
  linea: number;
  columna: number;
  mensaje: string;
  sugerencia?: string;
  /** Cuántos caracteres, desde `columna`, ocupa lo que está mal (para subrayarlo); ausente = hasta el final de la palabra. Aditivo (cierre de la tanda 2 de F5). */
  largo?: number;
  /** El texto que va en lugar de esos `largo` caracteres si el jugador acepta la sugerencia (por ejemplo `"Aleta 1"`); ausente si la sugerencia no es un reemplazo directo. Aditivo. */
  reemplazo?: string;
}

export type ResultadoTexto = { ok: true; logica: LogicaVehiculo } | { ok: false; errores: ErrorTexto[] };

/**
 * Del texto a los bloques. El texto cita las piezas por su nombre (`nombrePieza`); un nombre que no existe es un error con sugerencia por parecido y nunca crea nada. Con errores, la lógica que ya corre no cambia.
 * Lo implementa BL-T5-LENGUAJE; nunca ejecuta el texto como código (D-38).
 */
export type TextoABloques = (texto: string, grafo: GrafoVehiculo, def: BuscarDef) => ResultadoTexto;

/**
 * De los bloques al texto. `def` es opcional y sirve para dar nombre a las piezas que no tienen uno propio (`nombrePieza`): sin él, esas piezas se nombran con el id de su tipo.
 * Lo implementa BL-T5-LENGUAJE.
 */
export type BloquesATexto = (logica: LogicaVehiculo, grafo: GrafoVehiculo, def?: BuscarDef) => string;
