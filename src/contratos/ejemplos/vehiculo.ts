// Datos de ejemplo de `GrafoVehiculo`: el carro de la rebanada (chasis 2 × 3, 4 ruedas, motor, batería y un cable).
import type { AccionControl, AsignacionControl, GrafoSerializado, GrafoVehiculo, Union } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';

const bloques: [string, number, number][] = [
  ['b1', 0.25, 0.5],
  ['b2', -0.25, 0.5],
  ['b3', 0.25, 0],
  ['b4', -0.25, 0],
  ['b5', 0.25, -0.5],
  ['b6', -0.25, -0.5],
];

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bisagra = (uid: string, a: string, pa: string, b: string): Union => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: 'eje' } });
const controles = (pieza: string, acciones: AccionControl[]): AsignacionControl[] => acciones.map((accion) => ({ pieza, accion, invertir: false }));

export const CARRO_EJEMPLO: GrafoVehiculo = {
  nombre: 'Carro de ejemplo',
  piezas: [
    ...bloques.map(([uid, x, z]) => ({ uid, tipo: 'bloque', posicion: [x, 0.25, z] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true })),
    { uid: 'r1', tipo: 'rueda', posicion: [0.625, 0.25, 0.5], rotacion: [0, 180, 0], enGrilla: true },
    { uid: 'r2', tipo: 'rueda', posicion: [-0.625, 0.25, 0.5], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'r3', tipo: 'rueda', posicion: [0.625, 0.25, -0.5], rotacion: [0, 180, 0], enGrilla: true },
    { uid: 'r4', tipo: 'rueda', posicion: [-0.625, 0.25, -0.5], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'm1', tipo: 'motor-electrico', posicion: [-0.25, 0.65, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'e1', tipo: 'bateria', posicion: [0.25, 0.625, 0], rotacion: [0, 0, 0], enGrilla: true },
  ],
  uniones: [
    fija('u1', 'b1', 'x-', 'b2', 'x+'),
    fija('u2', 'b3', 'x-', 'b4', 'x+'),
    fija('u3', 'b5', 'x-', 'b6', 'x+'),
    fija('u4', 'b1', 'z-', 'b3', 'z+'),
    fija('u5', 'b3', 'z-', 'b5', 'z+'),
    fija('u6', 'b2', 'z-', 'b4', 'z+'),
    fija('u7', 'b4', 'z-', 'b6', 'z+'),
    bisagra('u8', 'b1', 'x+', 'r1'),
    bisagra('u9', 'b2', 'x-', 'r2'),
    bisagra('u10', 'b5', 'x+', 'r3'),
    bisagra('u11', 'b6', 'x-', 'r4'),
    fija('u12', 'b4', 'y+', 'm1', 'base'),
    fija('u13', 'b3', 'y+', 'e1', 'base'),
  ],
  cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
  controles: [
    ...controles('m1', ['acelerar']),
    ...(['r1', 'r2', 'r3', 'r4'] as const).flatMap((r) => controles(r, ['acelerar', 'girar', 'frenar'])),
  ],
};

export const CARRO_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: CARRO_EJEMPLO };

/**
 * El carro de ejemplo con lo de F4 (D-39, D-42, D-43, D-44): una bisagra con motor (`a1`, grupo 1, de 0° a 90°) que levanta una puerta (`b7`),
 * una cámara (`k1`) mirando adelante, las ruedas de 0,4 m de radio y anclado a la mesa del banco por `b3`.
 */
export const PUERTA_EJEMPLO: GrafoVehiculo = {
  ...CARRO_EJEMPLO,
  nombre: 'Carro con puerta de ejemplo',
  piezas: [
    ...CARRO_EJEMPLO.piezas.map((p) => (p.tipo === 'rueda' ? { ...p, rueda: { radioM: 0.4, anchoM: 0.25 } } : p)),
    { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90 } },
    { uid: 'b7', tipo: 'bloque', posicion: [-0.25, 1, -0.5], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'k1', tipo: 'camara', posicion: [0.25, 0.6, -0.5], rotacion: [0, 0, 0], enGrilla: false },
  ],
  uniones: [...CARRO_EJEMPLO.uniones, fija('u14', 'b6', 'y+', 'a1', 'base'), fija('u15', 'a1', 'salida', 'b7', 'y-'), fija('u16', 'b5', 'y+', 'k1', 'base')],
  cables: [...CARRO_EJEMPLO.cables, { uid: 'c2', desde: 'e1', hasta: 'a1' }],
  anclaBanco: 'b3',
};

export const PUERTA_EJEMPLO_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: PUERTA_EJEMPLO };
