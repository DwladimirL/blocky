// Datos de ejemplo de las vistas de análisis (F7, `src/contratos/vistas.ts`): sirven a BL-T7-DATOS y BL-T7-CAPAS para trabajar sin la otra.
// Son datos de prueba, no casos especiales: el cálculo y el dibujo no deben reconocer estos vehículos (criterio 9 de F7).
import type { BalanceCombustible, BalanceEnergia, RepartoEnergia } from '../energia';
import type { FuerzaPieza, Telemetria } from '../fisica';
import type { GrafoVehiculo, Union } from '../vehiculo';
import type { CapaAire, CapaFlujo, EsfuerzoPieza, EstadoVistas, TramoFlujo } from '../vistas';
import { CARRO_EJEMPLO } from './vehiculo';
import { TELEMETRIA_EJEMPLO } from './fisica';

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

// — Estado —

/** Las tres capas encendidas en el taller con el túnel a 100 km/h. */
export const VISTAS_TALLER_EJEMPLO: EstadoVistas = { encendidas: ['esfuerzo', 'aire', 'flujo'], vientoKmh: 100, origen: 'taller' };

/** Solo la capa de aire en la prueba: sin túnel, el aire sale de la velocidad real. */
export const VISTAS_PRUEBA_EJEMPLO: EstadoVistas = { encendidas: ['aire'], origen: 'prueba' };

// — 1. Esfuerzo: un carro con un eje al 95 % y una pieza sin capacidad calculable —

/**
 * El carro de ejemplo con un eje de transmisión (`x1`) sobre `b1` y una pieza cuyo tipo ya no está en el catálogo (`z1`, «pieza faltante»):
 * sin su definición no hay material ni sección, así que su capacidad no se puede calcular.
 */
export const CARRO_ESFUERZO_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con eje cargado',
  piezas: [
    ...CARRO_EJEMPLO.piezas,
    { uid: 'x1', tipo: 'eje-transmision', posicion: [0.25, 0.55, 0.5], rotacion: [0, 0, 0], enGrilla: false },
    { uid: 'z1', tipo: 'pieza-que-ya-no-existe', posicion: [-0.25, 0.75, -0.5], rotacion: [0, 0, 0], enGrilla: true },
  ],
  uniones: [...CARRO_EJEMPLO.uniones, fija('u14', 'b1', 'y+', 'x1', 'y-')],
};

/** La telemetría de un paso a fondo: el eje al 95 % de su par máximo, el motor al 60 % y las ruedas delanteras al 50 % de su agarre. */
export const TELEMETRIA_ESFUERZO_EJEMPLO: Telemetria = {
  ...TELEMETRIA_EJEMPLO,
  usoCapacidad: [
    { uid: 'x1', uso: 0.95 },
    { uid: 'm1', uso: 0.6 },
    { uid: 'r1', uso: 0.5 },
    { uid: 'r2', uso: 0.5 },
  ],
};

/**
 * Lo que debe dar `CalcularEsfuerzo` con ese carro y esa telemetría, una entrada por pieza y en su orden: las del camino de fuerza con la cifra de la telemetría
 * (la misma del panel y del diagnóstico), las que tienen capacidad pero no cargan en 0 (azul) y `z1` sin dato, con su motivo (gris con «—»).
 * `x1` al 95 % sale amarillo, como en el diagnóstico (`nivelDeUso(0,95)`).
 */
export const ESFUERZO_CARRO_EJEMPLO: EsfuerzoPieza[] = [
  ...['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map((uid) => ({ uid, uso: 0 })),
  { uid: 'r1', uso: 0.5 },
  { uid: 'r2', uso: 0.5 },
  { uid: 'r3', uso: 0 },
  { uid: 'r4', uso: 0 },
  { uid: 'm1', uso: 0.6 },
  { uid: 'e1', uso: 0 },
  { uid: 'x1', uso: 0.95 },
  { uid: 'z1', uso: null, motivo: 'Su tipo ya no está en el catálogo: sin material ni sección no se sabe cuánto aguanta.' },
];

/**
 * F7 tanda 2 (BL-T7-DATOS, a pedido de BL-P5): el mismo carro con el eje pasado, para ver el rojo. El motor pide al eje 3 918 N·m y el eje de aluminio
 * aguanta 3 498 N·m: lo usa al 112 % y el motor se ahoga (D-17: limita, no rompe). Va en rojo, como en el diagnóstico (`nivelDeUso(1,12)`).
 */
export const TELEMETRIA_EJE_PASADO_EJEMPLO: Telemetria = {
  ...TELEMETRIA_EJEMPLO,
  limites: [{ uid: 'x1', tipo: 'motor-ahogado', pedidoNm: 3918, capacidadNm: 3498 }],
  usoCapacidad: [
    { uid: 'x1', uso: 3918 / 3498 },
    { uid: 'm1', uso: 0.6 },
    { uid: 'r1', uso: 0.5 },
    { uid: 'r2', uso: 0.5 },
  ],
};

/** Lo que debe dar `CalcularEsfuerzo` con el carro del eje pasado: como `ESFUERZO_CARRO_EJEMPLO`, con `x1` al 112 % y sus cifras para el detalle. */
export const ESFUERZO_EJE_PASADO_EJEMPLO: EsfuerzoPieza[] = ESFUERZO_CARRO_EJEMPLO.map((e) =>
  e.uid === 'x1' ? { uid: 'x1', uso: 3918 / 3498, pedido: 3918, capacidad: 3498, unidad: 'N·m' } : e,
);

// — 2. Aire: un avión con dos alas y una aleta de cola a 100 km/h —

/**
 * Un fuselaje de cinco bloques a lo largo de Z, dos alas (aletas `w1` y `w2`, de 0,5 × 0,5 m) con 15° de incidencia, adelante, y una aleta vertical (`f1`) en la cola.
 * Rotaciones: `w1` [-105, 0, 0] y `w2` [-105, 180, 0] dejan la normal de cada placa a 15° de la vertical, inclinada hacia atrás; `f1` [0, 90, 0] la deja a lo largo de X.
 */
export const AVION_EJEMPLO: GrafoVehiculo = {
  nombre: 'Avión de dos alas',
  piezas: [
    ...([0.5, 0, -0.5, -1, -1.5] as const).map((z, i) => ({ uid: `b${i + 1}`, tipo: 'bloque', posicion: [0, 0.25, z] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true })),
    { uid: 'w1', tipo: 'aleta', posicion: [0.5, 0.25, 0.5], rotacion: [-105, 0, 0], enGrilla: false },
    { uid: 'w2', tipo: 'aleta', posicion: [-0.5, 0.25, 0.5], rotacion: [-105, 180, 0], enGrilla: false },
    { uid: 'f1', tipo: 'aleta', posicion: [0, 0.75, -1.5], rotacion: [0, 90, 0], enGrilla: false },
  ],
  uniones: [
    fija('u1', 'b1', 'z-', 'b2', 'z+'),
    fija('u2', 'b2', 'z-', 'b3', 'z+'),
    fija('u3', 'b3', 'z-', 'b4', 'z+'),
    fija('u4', 'b4', 'z-', 'b5', 'z+'),
    fija('u5', 'b1', 'x+', 'w1', 'x-'),
    fija('u6', 'b1', 'x-', 'w2', 'x-'),
    fija('u7', 'b5', 'y+', 'f1', 'x-'),
  ],
  cables: [],
  controles: [],
};

/** Velocidad del ejemplo, en km/h (la del túnel por defecto). Aire a nivel del mar: 1,225 kg/m³. */
export const VELOCIDAD_AVION_KMH = 100;
/** La velocidad del avión en el marco del vehículo, en m/s: de frente (+Z). */
export const VELOCIDAD_AVION_MS: [number, number, number] = [0, 0, 100 / 3.6];

/**
 * Las fuerzas de aire del avión a 100 km/h, en N y en el marco del vehículo, hechas a mano con las fórmulas de la física para una aleta de tierra
 * (`aplicarAletasTierra`: normal −½·ρ·CN·A·|v|·(v·n)·n y de canto −½·ρ·Cd·A·|v|·v) con CN 2, Cd de canto 0,05 y A 0,25 m²:
 * - q = ½ · 1,225 · (27,78 m/s)² = 472,61 Pa.
 * - cada ala: normal q·CN·A·sen 15° = 61,16 N a lo largo de (0; cos 15°; −sen 15°) → 59,08 N arriba y 15,83 N atrás; de canto q·0,05·0,25 = 5,91 N atrás; total (0; 59,08; −21,74).
 * - aleta de cola: de frente al viento por su canto (v·n = 0): solo 5,91 N atrás.
 * - el vehículo entero: 20 N atrás en su centro de masa (0; 0,3; −0,4), sin `tipo` (valor dado para el ejemplo; la física lo saca del CdA del vehículo).
 */
export const FUERZAS_AIRE_AVION_EJEMPLO: FuerzaPieza[] = [
  { pieza: 'w1', fuerza: [0, 59.076, -21.737], torque: [0, 0, 0], punto: [0.5, 0.25, 0.5], tipo: 'arrastre' },
  { pieza: 'w2', fuerza: [0, 59.076, -21.737], torque: [0, 0, 0], punto: [-0.5, 0.25, 0.5], tipo: 'arrastre' },
  { pieza: 'f1', fuerza: [0, 0, -5.908], torque: [0, 0, 0], punto: [0, 0.75, -1.5], tipo: 'arrastre' },
  { pieza: 'b1', fuerza: [0, 0, -20], torque: [0, 0, 0], punto: [0, 0.3, -0.4] },
];

/**
 * La capa de aire esperada (sin líneas: la forma de las líneas la decide BL-T7-DATOS).
 * - Centro de presión, Σ|F|·p ÷ Σ|F| con |F| de 62,95 N por ala, 5,91 N en la cola y 20 N del cuerpo (Σ 151,81 N):
 *   x = 0 (simétrico); y = (2·62,95·0,25 + 5,91·0,75 + 20·0,3) ÷ 151,81 = 0,276 m; z = (2·62,95·0,5 − 5,91·1,5 − 20·0,4) ÷ 151,81 = 0,304 m.
 * - Sustentación: 2 · 59,08 = 118,15 N. Arrastre: 2 · 21,74 + 5,91 + 20 = 69,38 N.
 */
export const CAPA_AIRE_AVION_EJEMPLO: CapaAire = {
  lineas: [],
  centroPresion: [0, 0.276, 0.304],
  sustentacionN: 118.15,
  arrastreN: 69.38,
  lineasPedidas: 0,
  lineasDibujadas: 0,
};

/** El mismo avión quieto: sin velocidad no hay centro de presión, y lo dice. */
export const CAPA_AIRE_QUIETO_EJEMPLO: CapaAire = {
  lineas: [],
  centroPresion: null,
  motivo: 'Sin viento: a 0 km/h el aire no empuja ninguna pieza.',
  sustentacionN: 0,
  arrastreN: 0,
  lineasPedidas: 24,
  lineasDibujadas: 0,
};

/** Una capa con líneas, recortada a 6 de 24 porque la fluidez cayó (criterio 7): dice por qué. */
export const CAPA_AIRE_RECORTADA_EJEMPLO: CapaAire = {
  ...CAPA_AIRE_AVION_EJEMPLO,
  lineas: Array.from({ length: 6 }, (_, i) => ({
    puntos: [
      [-1.25 + i * 0.5, 0.25, 3],
      [-1.25 + i * 0.5, 0.25 + (Math.abs(-1.25 + i * 0.5) < 1 ? 0.15 : 0), 0.5],
      [-1.25 + i * 0.5, 0.25, -3],
    ] as [number, number, number][],
    desvio: Math.abs(-1.25 + i * 0.5) < 1 ? 0.4 : 0,
  })),
  lineasPedidas: 24,
  lineasDibujadas: 6,
  motivoLineas: 'Menos líneas (6 de 24) para no bajar de 60 FPS.',
};

// — 3. Flujo: una batería con dos motores y un tanque con su motor de cilindros —

/** Batería `e1` (10 000 W) que alimenta dos motores eléctricos de 8000 W (`m1`, `m2`) y un tanque `t1` que alimenta un motor de cilindros `mc1`. */
export const RED_FLUJO_EJEMPLO: GrafoVehiculo = {
  nombre: 'Red de batería y tanque',
  piezas: [
    ...([-0.5, 0, 0.5] as const).map((x, i) => ({ uid: `b${i + 1}`, tipo: 'bloque', posicion: [x, 0.25, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true })),
    { uid: 'e1', tipo: 'bateria', posicion: [0, 0.625, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'm1', tipo: 'motor-electrico', posicion: [-0.5, 0.65, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'm2', tipo: 'motor-electrico', posicion: [0.5, 0.65, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 't1', tipo: 'tanque-combustible', posicion: [0, 0.65, -0.5], rotacion: [0, 0, 0], enGrilla: false },
    { uid: 'mc1', tipo: 'motor-cilindros', posicion: [0, 0.75, 0.5], rotacion: [0, 0, 0], enGrilla: false },
  ],
  uniones: [
    fija('u1', 'b1', 'x+', 'b2', 'x-'),
    fija('u2', 'b2', 'x+', 'b3', 'x-'),
    fija('u3', 'b2', 'y+', 'e1', 'base'),
    fija('u4', 'b1', 'y+', 'm1', 'base'),
    fija('u5', 'b3', 'y+', 'm2', 'base'),
  ],
  cables: [
    { uid: 'c1', desde: 'e1', hasta: 'm1' },
    { uid: 'c2', desde: 'e1', hasta: 'm2' },
    { uid: 'c3', desde: 't1', hasta: 'mc1' },
  ],
  controles: [],
};

/** Los dos motores piden 8000 W cada uno (16 000 W) y la batería da 10 000 W: reparto proporcional (D-7), 0,625 a cada uno. */
export const REPARTO_FLUJO_EJEMPLO: RepartoEnergia = { paso: 1, fracciones: { m1: 0.625, m2: 0.625 }, sinEnergia: [], fraccionesCombustible: { mc1: 1 } };

export const BALANCE_FLUJO_EJEMPLO: BalanceEnergia = {
  produccionW: 10000,
  consumoW: 10000,
  faltanteW: 6000,
  cargaWh: { e1: 480 },
  cargaTotalWh: 480,
  capacidadTotalWh: 500,
};

/** El motor de cilindros gasta 12 L/h y el tanque los da. */
export const COMBUSTIBLE_FLUJO_EJEMPLO: BalanceCombustible = { consumoLh: 12, faltanteLh: 0, litros: { t1: 55 }, litrosTotal: 55, capacidadTotalL: 60, sinCombustible: [] };

const tramo = (cable: string, desde: string, hasta: string, caudal: number, unidad: TramoFlujo['unidad']): TramoFlujo => ({ cable, desde, hasta, caudal, unidad });

/** La capa de flujo esperada: 5000 W por cada cable de la batería (suma 10 000 W = su producción) y 12 L/h del tanque (= su gasto). */
export const CAPA_FLUJO_EJEMPLO: CapaFlujo = {
  tramos: [tramo('c1', 'e1', 'm1', 5000, 'W'), tramo('c2', 'e1', 'm2', 5000, 'W'), tramo('c3', 't1', 'mc1', 12, 'L/h')],
};

/** Lo que entrega cada fuente en ese paso, para comprobar el cuadre (±1 %): la producción de la batería y el gasto del tanque. */
export const SALIDA_FUENTES_FLUJO_EJEMPLO: Record<string, { caudal: number; unidad: TramoFlujo['unidad'] }> = {
  e1: { caudal: BALANCE_FLUJO_EJEMPLO.produccionW, unidad: 'W' },
  t1: { caudal: COMBUSTIBLE_FLUJO_EJEMPLO.consumoLh, unidad: 'L/h' },
};

/** La misma red con la batería vacía: los dos motores eléctricos salen quietos y dicen por qué; el tanque sigue igual. */
export const CAPA_FLUJO_BATERIA_VACIA_EJEMPLO: CapaFlujo = {
  tramos: [
    { ...tramo('c1', 'e1', 'm1', 0, 'W'), motivo: 'La batería está vacía (0 Wh): el motor no recibe energía.' },
    { ...tramo('c2', 'e1', 'm2', 0, 'W'), motivo: 'La batería está vacía (0 Wh): el motor no recibe energía.' },
    tramo('c3', 't1', 'mc1', 12, 'L/h'),
  ],
};
