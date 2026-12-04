// Datos de ejemplo de `logica`: tres lógicas, cada una sobre un vehículo de ejemplo, para que las sesiones de la tanda 2 (intérprete, lenguaje y editor) trabajen sin las demás.
// Son datos: ningún tipo de bloque ni campo trata a una pieza u objeto como caso especial.
import type { EstadoLogica, LogicaVehiculo } from '../logica';
import type { Telemetria } from '../fisica';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';
import { CARRO_EJEMPLO } from './vehiculo';

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const pieza = (uid: string, tipo: string, posicion: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });

// — 1. Un carro con una aleta que se mueve —

/**
 * El carro de ejemplo con una bisagra con motor (`a1`, «Aleta», de −90° a 90°) detrás, sobre `b6`, que mueve una placa (`b7`); la batería la alimenta por un cable.
 * Sirve de vehículo de la lógica de dos modos de `LOGICA_DOS_MODOS_EJEMPLO`.
 */
export const VEHICULO_CON_ALETA_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con aleta de ejemplo',
  piezas: [...CARRO_EJEMPLO.piezas, pieza('a1', 'bisagra-motor', [-0.25, 0.625, -0.5], { nombre: 'Aleta' }), pieza('b7', 'bloque', [-0.25, 1, -0.5])],
  uniones: [...CARRO_EJEMPLO.uniones, fija('u14', 'b6', 'y+', 'a1', 'base'), fija('u15', 'a1', 'salida', 'b7', 'y-')],
  cables: [...CARRO_EJEMPLO.cables, { uid: 'c2', desde: 'e1', hasta: 'a1' }],
};

/**
 * Dos modos, «normal» y «sport». Dos reglas sobre la misma pieza:
 * «tecla 2 (alternada) o modo sport → Aleta a 30°» y «velocidad > 200 km/h, con histéresis a 190 → Aleta a 70°».
 * La segunda va después, así que si las dos están encendidas gana ella (prioridad por orden).
 */
export const LOGICA_DOS_MODOS_EJEMPLO: LogicaVehiculo = {
  modos: ['normal', 'sport'],
  bloques: [
    { id: 'tecla2', tipo: 'tecla', parametros: { grupo: 2, modo: 'alternada' }, entradas: [] },
    { id: 'es-sport', tipo: 'modo-es', parametros: { modo: 'sport' }, entradas: [] },
    { id: 'o1', tipo: 'o', parametros: {}, entradas: ['tecla2', 'es-sport'] },
    { id: 'abre', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 30 }, entradas: ['o1'], nota: 'Despliegue suave' },
    { id: 'veloz', tipo: 'sensor', parametros: { sensor: 'velocidad' }, entradas: [] },
    { id: 'rapido', tipo: 'umbral', parametros: { enciende: 200, apaga: 190 }, entradas: ['veloz'] },
    { id: 'frena', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 70 }, entradas: ['rapido'], nota: 'Freno aerodinámico' },
  ],
};

// — 2. Un brazo de tornamesa, bisagra y pistón —

/**
 * El carro de ejemplo con un brazo de tres actuadores en fila sobre `b6`: una bisagra con motor «Tornamesa» (`a1`), otra «Codo» (`a2`) y un pistón «Extensión» (`p1`),
 * unidos por bloques (`b7`, `b8`, `b9`). La batería los alimenta a los tres por cables.
 */
export const BRAZO_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con brazo de ejemplo',
  piezas: [
    ...CARRO_EJEMPLO.piezas,
    pieza('a1', 'bisagra-motor', [-0.25, 0.625, -0.5], { nombre: 'Tornamesa' }),
    pieza('b7', 'bloque', [-0.25, 1, -0.5]),
    pieza('a2', 'bisagra-motor', [-0.25, 1.375, -0.5], { nombre: 'Codo' }),
    pieza('b8', 'bloque', [-0.25, 1.75, -0.5]),
    pieza('p1', 'piston', [-0.25, 2.25, -0.5], { nombre: 'Extensión' }),
    pieza('b9', 'bloque', [-0.25, 2.75, -0.5]),
  ],
  uniones: [
    ...CARRO_EJEMPLO.uniones,
    fija('u14', 'b6', 'y+', 'a1', 'base'),
    fija('u15', 'a1', 'salida', 'b7', 'y-'),
    fija('u16', 'b7', 'y+', 'a2', 'base'),
    fija('u17', 'a2', 'salida', 'b8', 'y-'),
    fija('u18', 'b8', 'y+', 'p1', 'base'),
    fija('u19', 'p1', 'punta', 'b9', 'y-'),
  ],
  cables: [...CARRO_EJEMPLO.cables, { uid: 'c2', desde: 'e1', hasta: 'a1' }, { uid: 'c3', desde: 'e1', hasta: 'a2' }, { uid: 'c4', desde: 'e1', hasta: 'p1' }],
};

/**
 * Una secuencia con una tecla: «tecla 5 (alternada) → Tornamesa a 45°; cuando llega, Codo a −30°; 1 s después, Extensión a 0,3 m».
 * Sin modos. Al apagar la tecla las tres salidas se apagan y cada actuador vuelve a lo que diga su acción directa.
 */
export const LOGICA_BRAZO_EJEMPLO: LogicaVehiculo = {
  modos: [],
  bloques: [
    { id: 'tecla5', tipo: 'tecla', parametros: { grupo: 5, modo: 'alternada' }, entradas: [] },
    { id: 'gira', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 45 }, entradas: ['tecla5'], nota: 'Primero la base' },
    { id: 'llego-gira', tipo: 'sensor', parametros: { sensor: 'llego', pieza: 'a1' }, entradas: [] },
    { id: 'listo-gira', tipo: 'y', parametros: {}, entradas: ['tecla5', 'llego-gira'] },
    { id: 'dobla', tipo: 'mover-actuador', parametros: { pieza: 'a2', objetivo: -30 }, entradas: ['listo-gira'] },
    { id: 'espera', tipo: 'temporizador', parametros: { retardoEncendidoS: 1, retardoApagadoS: 0 }, entradas: ['listo-gira'] },
    { id: 'extiende', tipo: 'mover-actuador', parametros: { pieza: 'p1', objetivo: 0.3 }, entradas: ['espera'] },
  ],
};

// — 3. Modos que cambian solos y órdenes a piezas —

/** El carro de ejemplo con nombres propios en el motor y la batería (las ruedas conservan sus nombres por defecto: «Rueda 1»…). */
export const CARRO_CON_NOMBRES_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con nombres de ejemplo',
  piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'm1' ? { ...p, nombre: 'Motor' } : p.uid === 'e1' ? { ...p, nombre: 'Batería' } : p)),
};

/**
 * Dos modos, «eco» y «turbo», y órdenes directas a piezas (`mandar-pieza`) y a los modos (`cambiar-modo`):
 * «tecla 3 pulsada → modo siguiente»; «energía < 15 % (apaga al pasar 25 %) → modo eco»;
 * «tecla 4 mantenida → Motor acelera, a 1 en turbo y a 0,4 en eco, con una rampa de 0,5 s»; «sin tecla 4 y a menos de 5 km/h → Rueda 1 frena a tope».
 */
export const LOGICA_MODOS_Y_ORDENES_EJEMPLO: LogicaVehiculo = {
  modos: ['eco', 'turbo'],
  bloques: [
    { id: 'tecla3', tipo: 'tecla', parametros: { grupo: 3, modo: 'pulsada' }, entradas: [] },
    { id: 'siguiente', tipo: 'cambiar-modo', parametros: {}, entradas: ['tecla3'] },
    { id: 'energia', tipo: 'sensor', parametros: { sensor: 'energia' }, entradas: [] },
    { id: 'poca', tipo: 'umbral', parametros: { enciende: 15, apaga: 25 }, entradas: ['energia'] },
    { id: 'a-eco', tipo: 'cambiar-modo', parametros: { a: 'eco' }, entradas: ['poca'] },
    { id: 'tecla4', tipo: 'tecla', parametros: { grupo: 4, modo: 'mantenida' }, entradas: [] },
    { id: 'es-turbo', tipo: 'modo-es', parametros: { modo: 'turbo' }, entradas: [] },
    { id: 'a-tope', tipo: 'numero', parametros: { valor: 1, unidad: '' }, entradas: [] },
    { id: 'tranquilo', tipo: 'numero', parametros: { valor: 0.4, unidad: '' }, entradas: [] },
    { id: 'segun-modo', tipo: 'elegir', parametros: {}, entradas: ['es-turbo', 'a-tope', 'tranquilo'] },
    { id: 'suave', tipo: 'rampa', parametros: { duracionS: 0.5 }, entradas: ['segun-modo'] },
    { id: 'acelera', tipo: 'mandar-pieza', parametros: { pieza: 'm1', orden: 'acelerar' }, entradas: ['tecla4', 'suave'] },
    { id: 'velocidad', tipo: 'sensor', parametros: { sensor: 'velocidad' }, entradas: [] },
    { id: 'cinco', tipo: 'numero', parametros: { valor: 5, unidad: 'km/h' }, entradas: [] },
    { id: 'despacio', tipo: 'comparar', parametros: { operador: '<' }, entradas: ['velocidad', 'cinco'] },
    { id: 'sin-tecla4', tipo: 'no', parametros: {}, entradas: ['tecla4'] },
    { id: 'quieto', tipo: 'y', parametros: {}, entradas: ['despacio', 'sin-tecla4'] },
    { id: 'frena', tipo: 'mandar-pieza', parametros: { pieza: 'r1', orden: 'frenar', intensidad: 1 }, entradas: ['quieto'] },
  ],
};

/** Los tres ejemplos con su vehículo, para recorrerlos en pruebas y en el editor. */
export const EJEMPLOS_LOGICA: { id: string; grafo: GrafoVehiculo; logica: LogicaVehiculo }[] = [
  { id: 'dos-modos', grafo: VEHICULO_CON_ALETA_EJEMPLO, logica: LOGICA_DOS_MODOS_EJEMPLO },
  { id: 'brazo', grafo: BRAZO_EJEMPLO, logica: LOGICA_BRAZO_EJEMPLO },
  { id: 'modos-y-ordenes', grafo: CARRO_CON_NOMBRES_EJEMPLO, logica: LOGICA_MODOS_Y_ORDENES_EJEMPLO },
];

/** El vehículo de `LOGICA_DOS_MODOS_EJEMPLO` con su lógica ya guardada dentro (`GrafoVehiculo.logica`), como lo guarda `ModeloVehiculo`. */
export const VEHICULO_CON_LOGICA_EJEMPLO: GrafoVehiculo = { ...VEHICULO_CON_ALETA_EJEMPLO, logica: LOGICA_DOS_MODOS_EJEMPLO };

// — Lo que publica el intérprete y lo que lee —

/** Telemetría con los dos sensores nuevos de F5 (`rpmMotor`, `energiaFraccion`): 201 km/h, un motor a 5 400 rpm y el 62 % de la energía. */
export const TELEMETRIA_SENSORES_EJEMPLO: Telemetria = {
  velocidadKmh: 201,
  altitudM: 3.2,
  aceleracionG: 0.4,
  inclinacionGrados: 1.5,
  tiempoPasoMs: 1.1,
  rpmMotor: 5400,
  energiaFraccion: 0.62,
};

/** Lo que publicaría el intérprete con `LOGICA_DOS_MODOS_EJEMPLO` a 201 km/h en modo normal: la regla de velocidad manda (70°) y le gana a la de la tecla, que está apagada. */
export const ESTADO_LOGICA_EJEMPLO: EstadoLogica = {
  paso: 1200,
  modo: 'normal',
  salidas: [
    { bloque: 'abre', activa: false, pieza: 'a1', valor: 30, decididaPor: [] },
    { bloque: 'frena', activa: true, pieza: 'a1', valor: 70, decididaPor: ['veloz'] },
  ],
  lecturas: [{ bloque: 'veloz', valor: 201, unidad: 'km/h' }],
  cortada: false,
  bloquesEvaluados: 7,
  mandos: [],
};

/** Un paso en que las dos reglas mandan a la misma pieza: gana la última de la lista y el monitor dice a quién le ganó. */
export const ESTADO_LOGICA_CONFLICTO_EJEMPLO: EstadoLogica = {
  paso: 1300,
  modo: 'sport',
  salidas: [
    { bloque: 'abre', activa: true, pieza: 'a1', valor: 30, decididaPor: [] },
    { bloque: 'frena', activa: true, pieza: 'a1', valor: 70, decididaPor: ['veloz'] },
  ],
  lecturas: [{ bloque: 'veloz', valor: 215, unidad: 'km/h' }],
  cortada: false,
  bloquesEvaluados: 7,
  mandos: [{ pieza: 'a1', gana: 'frena', pierde: 'abre' }],
};
