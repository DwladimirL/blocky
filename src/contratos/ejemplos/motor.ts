// Datos de ejemplo de F6: el motor por dentro (`mecanica-motor`) y el escape (`trenes-engranajes`, D-40), para que BL-T6-MOTOR, BL-T6-RELOJ y BL-T6-BANCO trabajen sin los demás.
// Son datos: ningún sistema los trata como caso aparte.
import type { ConfiguracionMotorCilindros, DefinicionPieza, EscapePieza, PuntoCurvaMotor } from '../catalogo';
import { MECANICA_POR_DEFECTO, MODULO_ENGRANAJE_M } from '../catalogo';
import type { GrafoSerializado, GrafoVehiculo } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';

/** Un motor de 4 cilindros en línea de 80 × 80 mm (el del catálogo, 1608,5 cm³) con su mecánica de referencia: biela 144 mm, 10:1, λ 1 y 15° de avance. */
export const MOTOR_4_CON_MECANICA_EJEMPLO: ConfiguracionMotorCilindros = {
  cilindros: [0, 1, 2, 3].map((i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 })),
  material: 'aluminio',
  mecanica: { ...MECANICA_POR_DEFECTO },
};

/**
 * La curva esperada de `MOTOR_4_CON_MECANICA_EJEMPLO`, calculada a mano, en 3 de sus 13 puntos (`rpmDePuntoCurva` 0, 6 y 12), para que BL-T6-MOTOR la contraste.
 * Cifras de antes de F6 (que la mecánica de referencia debe dar igual): par máximo 176,93 N·m (1,6085 L × 100 N·m/L × 1,1), rpm máx. 7500 (20 m/s de pistón con 80 mm),
 * potencia máxima 111,17 kW a 6000 rpm (0,8 × rpm máx.).
 * Forma de la curva (propuesta del contrato; BL-T6-MOTOR puede afinarla si dice por qué y pone al día estos puntos): el par sube en línea del 75 % al ralentí al 100 %
 * a la mitad de las rpm máx., queda en el 100 % hasta el 80 % de las rpm máx. (donde está la potencia máxima de antes) y baja en línea al 70 % en las rpm máx.
 * - 800 rpm: 0,75 × 176,93 = 132,70 N·m → 11,12 kW.
 * - 4150 rpm (pasado 3750, la mitad): 176,93 N·m → 76,89 kW.
 * - 7500 rpm: 0,70 × 176,93 = 123,85 N·m → 97,27 kW.
 * Tolerancia propuesta: ±1 % (criterio 3).
 */
export const CURVA_MOTOR_4_A_MANO: PuntoCurvaMotor[] = [
  { rpm: 800, parNm: 132.7, potenciaKW: 11.12 },
  { rpm: 4150, parNm: 176.93, potenciaKW: 76.89 },
  { rpm: 7500, parNm: 123.85, potenciaKW: 97.27 },
];

/** Cifras de antes de F6 del mismo motor (sin `mecanica`), para comprobar el criterio 3. */
export const CIFRAS_MOTOR_4_ANTES_F6 = { parMaxNm: 176.93, potenciaKW: 111.17, rpmMax: 7500, cilindradaCm3: 1608.5 } as const;

/** El mismo motor con una mecánica que detona fuerte por compresión (14:1 con 35° de avance y mezcla pobre): para las pruebas de «fallar sin romper». */
export const MOTOR_4_DETONA_EJEMPLO: ConfiguracionMotorCilindros = {
  ...MOTOR_4_CON_MECANICA_EJEMPLO,
  mecanica: { largoBielaMm: 144, compresion: 14, mezcla: 1.15, avanceGrados: 35 },
};

/** Un escape de péndulo de 0,994 m (período ≈ 2,000 s con g = 9,81 m/s²) con una rueda de 30 dientes: su eje da una vuelta por minuto. */
export const ESCAPE_EJEMPLO: EscapePieza = { largoPenduloM: 0.994, dientes: 30 };

/** Una pieza escape de ejemplo: un engranaje de 16 dientes (engrana con los de BL-MEC) que lleva el escape de arriba. */
export const PIEZA_ESCAPE_EJEMPLO: DefinicionPieza = {
  id: 'escape',
  nombre: 'Escape',
  descripcion: 'Rueda de escape con péndulo: deja girar su eje un diente por cada ida y vuelta del péndulo. Ajusta el largo del péndulo y los dientes.',
  categoria: 'estructura',
  masa: { modo: 'fija', kg: 1.5 },
  collider: { tipo: 'cilindro', radio: (16 * MODULO_ENGRANAJE_M) / 2, alto: 0.1, eje: 'z' },
  puntosUnion: [
    { id: 'z+', posicion: [0, 0, 0.05], normal: [0, 0, 1], tipos: ['fija', 'bisagra'] },
    { id: 'z-', posicion: [0, 0, -0.05], normal: [0, 0, -1], tipos: ['fija', 'bisagra'] },
  ],
  stats: [{ clave: 'periodo', nombre: 'Período del péndulo', valor: 2, unidad: 's' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  acople: { clase: 'engranaje', dientes: 16, parMaxNm: 20, escape: { largoPenduloM: 0.994, dientes: 30 } },
};

/** Un grafo con un motor de cilindros con mecánica y un escape ajustado (0,5 m, 20 dientes) sobre un bloque: para la ida y vuelta del plano. */
export const VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO: GrafoVehiculo = {
  nombre: 'Motor por dentro y escape',
  piezas: [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'mc1', tipo: 'motor-cilindros', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true, motor: MOTOR_4_CON_MECANICA_EJEMPLO },
    { uid: 'x1', tipo: 'escape', posicion: [0.5, 0.75, 0], rotacion: [0, 0, 0], enGrilla: false, escape: { largoPenduloM: 0.5, dientes: 20 } },
  ],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'mc1', punto: 'base' } }],
  cables: [],
  controles: [],
};

export const VEHICULO_MOTOR_Y_ESCAPE_JSON: GrafoSerializado = { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO };
