// Datos de ejemplo de los contratos de F20, F22 y F23 (relaciones, aspecto, cotas y pasos, BL-T20-CONTRATOS), para trabajar un frente sin los demás.
import type { PasosPieza, PasoPieza, ReferenciaPaso } from '../pasos';
import { huellaDeMalla, type Cota, type PlanoCara, type Rasgo } from '../rasgos';
import type { RelacionPosicion } from '../relaciones';
import type { GrafoVehiculo, PiezaColocada } from '../vehiculo';
import { PLANO_ARRIBA_EJEMPLO, RASGO_HUECO_EJEMPLO } from './f16';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO, CARA_ARRIBA_CAJA } from './malla';
import { CARRO_EJEMPLO } from './vehiculo';

/** Una relación de cada tipo, entre los tres bloques del carro de ejemplo; la última, apagada. */
export const RELACIONES_EJEMPLO: RelacionPosicion[] = [
  { id: 'rel1', tipo: 'coincidente', a: { pieza: 'b1', clase: 'cara', puntoMm: [0, 0, 250], direccion: [0, 0, 1] }, b: { pieza: 'b2', clase: 'cara', puntoMm: [0, 0, -250], direccion: [0, 0, -1] }, sentido: -1, union: 'u1' },
  { id: 'rel2', tipo: 'concentrica', a: { pieza: 'r1', clase: 'eje', puntoMm: [0, 0, 0], direccion: [1, 0, 0] }, b: { pieza: 'r2', clase: 'eje', puntoMm: [0, 0, 0], direccion: [1, 0, 0] }, sentido: 1 },
  { id: 'rel3', tipo: 'distancia', a: { pieza: 'b1', clase: 'cara', puntoMm: [0, 250, 0], direccion: [0, 1, 0], caraMalla: CARA_ARRIBA_CAJA }, b: { pieza: 'b2', clase: 'punto', puntoMm: [250, 250, 250] }, sentido: 1, distanciaM: 0 },
  { id: 'rel4', tipo: 'paralela', a: { pieza: 'b1', clase: 'arista', puntoMm: [250, 250, 0], direccion: [0, 0, 1] }, b: { pieza: 'b2', clase: 'arista', puntoMm: [250, 250, 0], direccion: [0, 0, 1] }, sentido: 1 },
  { id: 'rel5', tipo: 'angulo', a: { pieza: 'b1', clase: 'cara', puntoMm: [0, 250, 0], direccion: [0, 1, 0] }, b: { pieza: 'r1', clase: 'eje', puntoMm: [0, 0, 0], direccion: [1, 0, 0] }, sentido: 1, anguloGrados: 90, apagada: true },
];

/** El dibujo de las cotas: dos círculos iguales y un rectángulo en la cara de arriba. */
export const DIBUJO_CON_COTAS_EJEMPLO: Rasgo[] = [
  {
    ...RASGO_HUECO_EJEMPLO,
    cotas: [
      { id: 'k1', tipo: 'largo', a: { rasgo: 'r1', parte: 'lado', indice: 0 }, valor: 200 },
      { id: 'k2', tipo: 'centrado', a: { rasgo: 'r1', parte: 'centro' }, b: { parte: 'centro' } },
    ],
  },
  {
    id: 'r2',
    plano: PLANO_ARRIBA_EJEMPLO,
    centroMm: [-150, 0],
    giroGrados: 0,
    forma: { tipo: 'circulo', radioMm: 20 },
    hondoMm: 50,
    cotas: [
      { id: 'k3', tipo: 'radio', a: { rasgo: 'r2', parte: 'borde' }, valor: 20 },
      { id: 'k4', tipo: 'igual', a: { rasgo: 'r2', parte: 'borde' }, b: { rasgo: 'r3', parte: 'borde' } },
      { id: 'k5', tipo: 'espejo', a: { rasgo: 'r2', parte: 'centro' }, b: { rasgo: 'r3', parte: 'centro' }, eje: 'u' },
      { id: 'k6', tipo: 'distancia', a: { rasgo: 'r2', parte: 'centro' }, b: { parte: 'lado', enMm: [-250, 0] }, valor: 100 },
      { id: 'k7', tipo: 'distancia', a: { rasgo: 'r2', parte: 'centro' }, b: { rasgo: 'r3', parte: 'centro' }, valor: 300, eje: 'u', soloLee: true },
    ] satisfies Cota[],
  },
  { id: 'r3', plano: PLANO_ARRIBA_EJEMPLO, centroMm: [150, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 20 }, hondoMm: 50 },
];

const ARRIBA: ReferenciaPaso = { clase: 'cara', puntoMm: [0, 250, 0], direccion: [0, 1, 0], caraMalla: CARA_ARRIBA_CAJA };
const BORDE: ReferenciaPaso = { clase: 'arista', puntoMm: [250, 250, 0], direccion: [0, 0, 1], aristaMalla: '1-2' };
const DE_PIE: PlanoCara = { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] };

/** Un paso de cada tipo, bien armados. Las medidas son de muestra: nadie los ha rehecho sobre una pieza. */
export const PASOS_DE_CADA_TIPO_EJEMPLO: PasoPieza[] = [
  { id: 'p1', tipo: 'girar', plano: DE_PIE, perfilMm: [[50, -40], [200, -40], [200, 40], [50, 40]], eje: { puntoMm: [0, 0], direccion: [0, 1] }, grados: 360 },
  ...DIBUJO_CON_COTAS_EJEMPLO.map((rasgo): PasoPieza => ({ id: rasgo.id, tipo: 'dibujo', rasgo, caraMalla: CARA_ARRIBA_CAJA })),
  { id: 'p2', tipo: 'repetir', que: 'r2', patron: { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 5 }, saltadas: [3] },
  { id: 'p3', tipo: 'repetir', patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm: 36.5, cantidad: 3, segunda: { direccion: [0, 0, 1], pasoMm: 40, cantidad: 2 } }, apagado: true },
  { id: 'p4', tipo: 'extruir', caras: [ARRIBA], distanciaMm: -20, atravesar: true, margenMm: 5 },
  { id: 'p5', tipo: 'bisel', aristas: [BORDE], anchoMm: 8, segmentos: 3 },
  { id: 'p6', tipo: 'corte', puntoMm: [0, 100, 0], normal: [0, 1, 0] },
  { id: 'p7', tipo: 'bucle', arista: BORDE, cortes: 1, dondePct: 25 },
  { id: 'p8', tipo: 'vaciar', abiertas: [{ ...ARRIBA, de: 'p4', entera: true }], espesorMm: 6 },
];

/** El hueco de `BLOQUE_CON_HUECO_EJEMPLO` como pasos: la malla es la que producen. */
export const PASOS_HUECO_EJEMPLO: PasosPieza = { base: BLOQUE_MALLA_EJEMPLO, lista: [{ id: 'r1', tipo: 'dibujo', rasgo: RASGO_HUECO_EJEMPLO, caraMalla: CARA_ARRIBA_CAJA }], huella: huellaDeMalla(BLOQUE_CON_HUECO_EJEMPLO) };

/** El carro de ejemplo con todo lo nuevo: `b1` con pasos, color y acabado, y las cinco relaciones. */
export const CARRO_F20_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro de F20',
  piezas: CARRO_EJEMPLO.piezas.map((p): PiezaColocada => (p.uid === 'b1' ? { ...p, malla: BLOQUE_CON_HUECO_EJEMPLO, pasos: PASOS_HUECO_EJEMPLO, color: 'azul', acabado: 'pintura' } : p)),
  relaciones: RELACIONES_EJEMPLO,
};
