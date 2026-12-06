// Datos de ejemplo de los contratos de F10 (colocar y seleccionar, BL-T10-CONTRATOS) sobre el carro de ejemplo (`CARRO_EJEMPLO`: b1–b6 chasis, r1–r4 ruedas,
// m1 motor, e1 batería), para que ENCAJE, SIMETRIA, TECNICO, SELECCION y MISPIEZAS trabajen cada uno sin los demás.
import type { Vec3 } from '../comunes';
import type { MiPieza } from '../ensambles';
import { miPiezaDesde } from '../ensambles';
import type { PlanoGuardado } from '../planos';
import type { CajaSeleccion, Seleccion, ValoresTecnicos } from '../seleccion';
import { seleccionPorCaja } from '../seleccion';
import type { GrafoSerializado, GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';
import { FORMATO_GRAFO, poseEspejada, PUNTO_LIBRE, VERSION_GRAFO } from '../vehiculo';
import { ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO } from './ensambles';
import { CARRO_EJEMPLO } from './vehiculo';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;

// — Encaje en un punto libre (D-90) —

/**
 * El bloque delantero izquierdo `b1` esculpido en cuña: las esquinas de arriba adelante (`v5`, `v7`) bajan 0,2 m, así que su cara de arriba es una rampa
 * de y = +0,25 (atrás) a y = +0,05 (adelante) en su marco local. Su caja sigue siendo la de 0,5 m (la que mide hoy `unionesPorContacto`, RD-57).
 */
export const CHASIS_CUNA_ESCULPIDO_F10: PiezaColocada = {
  uid: 'b1',
  tipo: 'bloque',
  posicion: [0.25, 0.25, 0.5],
  rotacion: [0, 0, 0],
  enGrilla: true,
  esculpido: {
    puntos: [
      { id: 'v0', posicion: [-0.25, -0.25, -0.25] },
      { id: 'v1', posicion: [-0.25, -0.25, 0.25] },
      { id: 'v2', posicion: [0.25, -0.25, -0.25] },
      { id: 'v3', posicion: [0.25, -0.25, 0.25] },
      { id: 'v4', posicion: [-0.25, 0.25, -0.25] },
      { id: 'v5', posicion: [-0.25, 0.05, 0.25] },
      { id: 'v6', posicion: [0.25, 0.25, -0.25] },
      { id: 'v7', posicion: [0.25, 0.05, 0.25] },
    ],
    huecos: [],
  },
};

/** La normal de la rampa de `b1` (hacia afuera, marco del vehículo): perpendicular a (0, −0,2, 0,5). */
export const NORMAL_RAMPA_F10: Vec3 = [0, r4(0.5 / Math.hypot(0.5, 0.2)), r4(0.2 / Math.hypot(0.5, 0.2))];
/** El punto de la rampa donde se apoya el foco, en el marco del vehículo: el centro de la rampa (local (0, 0,15, 0)). */
export const ANCLA_RAMPA_F10: Vec3 = [0.25, 0.4, 0.5];
/** El giro del foco para que su cara de abajo (`y-`) mire a la rampa: alrededor de X, atan(0,2 / 0,5) ≈ 21,8°. */
const GIRO_FOCO_GRADOS = r4((Math.atan2(0.2, 0.5) * 180) / Math.PI);

/** Un bloque `f1` de 0,25 m (escala ½) apoyado sobre la rampa esculpida, fuera de la grilla, con su centro a 0,125 m (medio lado) del ancla por la normal. */
export const FOCO_EN_RAMPA_F10: PiezaColocada = {
  uid: 'f1',
  tipo: 'bloque',
  posicion: [0.25, r4(0.4 + 0.125 * NORMAL_RAMPA_F10[1]), r4(0.5 + 0.125 * NORMAL_RAMPA_F10[2])],
  rotacion: [GIRO_FOCO_GRADOS, 0, 0],
  enGrilla: false,
  parametros: { escala: [0.5, 0.5, 0.5], ahusado: 0, densidadKgM3: 200 },
};

/** La unión fija en un punto libre de la rampa (D-90): `b1` por `PUNTO_LIBRE` con su normal; el foco por su punto del catálogo `y-`. */
export const UNION_FIJA_LIBRE_F10: Union = {
  uid: 'u20',
  tipo: 'fija',
  a: { pieza: 'b1', punto: PUNTO_LIBRE, normal: NORMAL_RAMPA_F10 },
  b: { pieza: 'f1', punto: 'y-' },
  ancla: ANCLA_RAMPA_F10,
};

/**
 * La rueda `r1` unida al costado de la cuña `b1` en un punto libre (criterio 14 de F10): una bisagra (la rueda gira) cuyo extremo del chasis es `PUNTO_LIBRE`
 * en x = +0,5 (la cara `x+` de `b1`), con el eje de la rueda (`eje`) del catálogo. Reemplaza a `u8` del carro de ejemplo.
 */
export const UNION_RUEDA_LIBRE_F10: Union = {
  uid: 'u8',
  tipo: 'bisagra',
  a: { pieza: 'b1', punto: PUNTO_LIBRE, normal: [1, 0, 0] },
  b: { pieza: 'r1', punto: 'eje' },
  ancla: [0.5, 0.25, 0.5],
};

/** El carro de ejemplo con el chasis esculpido en cuña, la rueda `r1` en un punto libre y un foco `f1` sobre la rampa: lo que arma ENCAJE. */
export const CARRO_CHASIS_ESCULPIDO_F10: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con chasis esculpido',
  piezas: [...CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? CHASIS_CUNA_ESCULPIDO_F10 : p)), FOCO_EN_RAMPA_F10],
  uniones: [...CARRO_EJEMPLO.uniones.map((u) => (u.uid === 'u8' ? UNION_RUEDA_LIBRE_F10 : u)), UNION_FIJA_LIBRE_F10],
};

/** Una unión en un punto libre mal armada: sin `ancla` no dice dónde une (al leer el plano se quita entera, `unionesDescartadas`). */
export const UNION_LIBRE_SIN_ANCLA_F10: Union = { uid: 'u21', tipo: 'fija', a: { pieza: 'b2', punto: PUNTO_LIBRE }, b: { pieza: 'f1', punto: 'x+' } };

// — Simetría (D-92) —

/** Un alerón `k1` sobre la cola izquierda (sobre `b6`), girado 15° en Y. */
export const ALERON_IZQUIERDO_F10: PiezaColocada = { uid: 'k1', tipo: 'bloque', posicion: [-0.25, 0.75, -0.5], rotacion: [0, 15, 0], enGrilla: false, gemela: 'k2' };

/** Su gemela `k2`, del otro lado del plano X = 0: la pose de `poseEspejada` (x y giro en Y con el signo cambiado) y la marca `espejada`. */
export const ALERON_DERECHO_F10: PiezaColocada = {
  uid: 'k2',
  tipo: 'bloque',
  posicion: poseEspejada(ALERON_IZQUIERDO_F10).posicion,
  rotacion: poseEspejada(ALERON_IZQUIERDO_F10).rotacion,
  enGrilla: false,
  espejada: true,
  gemela: 'k1',
};

/** El carro de ejemplo con el par de alerones gemelos `k1` (izquierda) y `k2` (derecha, espejada): lo que usa SIMETRIA. */
export const CARRO_GEMELAS_F10: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con alerones gemelos',
  piezas: [...CARRO_EJEMPLO.piezas, ALERON_IZQUIERDO_F10, ALERON_DERECHO_F10],
  uniones: [
    ...CARRO_EJEMPLO.uniones,
    { uid: 'u30', tipo: 'fija', a: { pieza: 'b6', punto: 'y+' }, b: { pieza: 'k1', punto: 'y-' } },
    { uid: 'u31', tipo: 'fija', a: { pieza: 'b5', punto: 'y+' }, b: { pieza: 'k2', punto: 'y-' } },
  ],
};

/** Gemelas rotas, una de cada (`problemasGemelas`): `k1` apunta a una pieza que no existe, `k2` a sí misma. */
export const CARRO_GEMELAS_ROTAS_F10: GrafoVehiculo = {
  ...CARRO_GEMELAS_F10,
  piezas: CARRO_GEMELAS_F10.piezas.map((p) => (p.uid === 'k1' ? { ...p, gemela: 'k9' } : p.uid === 'k2' ? { ...p, gemela: 'k2' } : p)),
};

// — Selección amplia (D-93) —

/** Una caja en el mundo que abarca la mitad delantera del carro (centros con z de 0,25 a 1 m). */
export const CAJA_DELANTERA_F10: Extract<CajaSeleccion, { marco: 'mundo' }> = { marco: 'mundo', desde: [-1, 0, 0.25], hasta: [1, 1, 1] };

/** Lo que elige esa caja en el carro de ejemplo: `varias` con b1, b2, r1, r2 en el orden del grafo. */
export const SELECCION_CAJA_DELANTERA_F10: Seleccion = seleccionPorCaja(CAJA_DELANTERA_F10, CARRO_EJEMPLO);

// — Modo técnico (D-91) —

/** Lo que muestra el modo técnico para el foco `f1` (posición en mm, giro en décimas de grado, tamaño en mm). */
export const VALORES_TECNICOS_FOCO_F10: ValoresTecnicos = { posicionMm: [250, 516, 546], giroDecimas: [218, 0, 0], tamanoMm: [250, 250, 250] };

/** Lo que escribe el jugador fuera de rango: la posición pasa del tope, el giro da más de una vuelta y el tamaño baja de 1 mm. */
export const VALORES_TECNICOS_FUERA_F10: ValoresTecnicos = { posicionMm: [250_000, 0, -3], giroDecimas: [3700, -1800, 0], tamanoMm: [0, 500, 500] };

// — «Mis piezas» (D-94) —

/** El motor con su caja de los ejemplos de ensambles, como sale en el catálogo en «Mis piezas». */
export const MI_PIEZA_MOTOR_Y_CAJA_F10: MiPieza = miPiezaDesde(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO);

// — Plano —

/** El carro con todo lo de F10 (cuña, rueda y foco en puntos libres, alerones gemelos), serializado, para la ida y vuelta del plano. */
export const CARRO_F10_EJEMPLO: GrafoVehiculo = {
  ...CARRO_CHASIS_ESCULPIDO_F10,
  nombre: 'Carro de F10',
  piezas: [...CARRO_CHASIS_ESCULPIDO_F10.piezas, ALERON_IZQUIERDO_F10, ALERON_DERECHO_F10],
  uniones: [...CARRO_CHASIS_ESCULPIDO_F10.uniones, ...CARRO_GEMELAS_F10.uniones.filter((u) => u.uid === 'u30' || u.uid === 'u31')],
};

export const CARRO_F10_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_F10_EJEMPLO };

export const PLANO_F10_EJEMPLO: PlanoGuardado = {
  id: 'plano-f10',
  nombre: 'Carro de F10',
  creado: '2026-12-06T13:00:00.000-08:00',
  actualizado: '2026-12-06T13:00:00.000-08:00',
  miniatura: null,
  vehiculo: CARRO_F10_EJEMPLO_JSON,
};
