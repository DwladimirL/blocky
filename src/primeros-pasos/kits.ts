// Primeros pasos · los kits de fábrica (F18, PA-30): los vehículos que se arman por etapas desde «Kits y ejemplos». Cada uno es un vehículo normal, ya terminado, con sus etapas
// (D-159). Puro: sin DOM. Abrir uno lo hace `ctx.kit` (`src/arranque/kit.ts`).
import { CARRO_EJEMPLO } from '../contratos/ejemplos/vehiculo';
import type { Vec3 } from '../contratos/comunes';
import { CONECTORES_MOTOR as K, TIPO_DE_PAPEL, type PapelMotor } from '../contratos/motor-chico';
import { PUNTO_LIBRE, type GrafoVehiculo, type PiezaColocada, type Union } from '../contratos/vehiculo';

export interface KitDeFabrica {
  id: string;
  nombre: string;
  /** Miniatura de texto, como las de los ejemplos. */
  miniatura: string;
  /** Una línea: qué sale. */
  ensena: string;
  donde: 'En la mesa' | 'En el taller';
  /** El vehículo terminado, con sus etapas. Cada llamada da una copia nueva. */
  crear: () => GrafoVehiculo;
}

const CONJUNTO = 'conjunto-1';
const EJE_X: Vec3 = [1, 0, 0];

/**
 * El motor de un cilindro con las medidas de fábrica, como sale de la guía del motor paso a paso: el bloque sobre su tanque y todo en un conjunto, para armarlo en la mesa. Está
 * escrito aquí, y no calculado, para que el kit no cambie si cambia el encaje; una prueba comprueba que gira.
 */
function motorDeUnCilindro(): GrafoVehiculo {
  const de = (uid: string, papel: PapelMotor, y: number, x = 0): PiezaColocada => ({ uid, tipo: TIPO_DE_PAPEL[papel], posicion: [x, y, 0], rotacion: [0, 0, 0], enGrilla: false, conjunto: CONJUNTO });
  const gira = (y: number) => ({ ancla: [0, y, 0] as Vec3, eje: EJE_X });
  const union = (uid: string, tipo: Union['tipo'], a: [string, string], b: [string, string], mas: Partial<Union>): Union => ({ uid, tipo, a: { pieza: a[0], punto: a[1] }, b: { pieza: b[0], punto: b[1] }, ...mas });
  return {
    nombre: 'Motor de un cilindro',
    piezas: [
      de('m1', 'bloque', 0.415),
      de('m2', 'ciguenal', 0.38),
      de('m3', 'biela', 0.455),
      de('m4', 'piston', 0.505),
      de('m5', 'culata', 0.55),
      de('m6', 'volante', 0.38, 0.0625),
      { uid: 't1', tipo: 'tanque-combustible', posicion: [0, 0.15, 0], rotacion: [0, 0, 0], enGrilla: false, conjunto: CONJUNTO },
    ],
    uniones: [
      union('u1', 'bisagra', ['m1', K.bloque.apoyo], ['m2', K.ciguenal.munon], { ...gira(0.38), conector: { a: { id: K.bloque.apoyo, clase: 'agujero' }, b: { id: K.ciguenal.munon, clase: 'eje' } } }),
      union('u2', 'bisagra', ['m2', K.ciguenal.munequilla], ['m3', K.biela.pie], { ...gira(0.405), conector: { a: { id: K.ciguenal.munequilla, clase: 'eje' }, b: { id: K.biela.pie, clase: 'agujero' } } }),
      union('u3', 'corredera', ['m1', K.bloque.cilindro], ['m4', K.piston.costado], { ancla: [0, 0.475, 0], eje: [0, 1, 0], recorrido: [-0.065, 0.005], conector: { a: { id: K.bloque.cilindro, clase: 'camisa' }, b: { id: K.piston.costado, clase: 'embolo' } } }),
      union('u4', 'bisagra', ['m3', K.biela.cabeza], ['m4', K.piston.bulon], { ...gira(0.505), conector: { a: { id: K.biela.cabeza, clase: 'agujero' }, b: { id: K.piston.bulon, clase: 'eje' } } }),
      union('u5', 'fija', ['m1', K.bloque.tapa], ['m5', K.culata.base], { conector: { a: { id: 'boton-tapa1', clase: 'boton' }, b: { id: 'base-base1', clase: 'boton' } } }),
      union('u6', 'fija', ['m2', K.ciguenal.punta2], ['m6', K.volante.cubo], { conector: { a: { id: 'boton-punta-22', clase: 'boton' }, b: { id: 'base-cubo18', clase: 'boton' } } }),
      { uid: 'u7', tipo: 'fija', a: { pieza: 't1', punto: PUNTO_LIBRE, normal: [0, 1, 0] }, b: { pieza: 'm1', punto: 'base' }, ancla: [0, 0.3, 0] },
    ],
    cables: [{ uid: 'c1', desde: 't1', hasta: 'm1' }],
    controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
    conjuntos: [{ id: CONJUNTO, nombre: 'Motor de un cilindro', posicion: [0, 0.415, 0], rotacion: [0, 0, 0] }],
    kit: {
      etapas: [
        { id: 'gira', nombre: 'Lo que gira', piezas: ['m1', 'm2', 'm3', 'm4'] },
        { id: 'cierra', nombre: 'Cerrarlo y darle combustible', piezas: ['m5', 'm6', 't1'] },
      ],
    },
  };
}

/** El carro de ejemplo, por etapas. */
const carro = (): GrafoVehiculo => ({
  ...structuredClone(CARRO_EJEMPLO),
  nombre: 'Carro',
  kit: {
    etapas: [
      { id: 'piso', nombre: 'El piso', piezas: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] },
      { id: 'mueve', nombre: 'Lo que lo mueve', piezas: ['r1', 'r2', 'r3', 'r4', 'm1', 'e1'] },
    ],
  },
});

/** Los kits que trae el juego (PA-30, opción b). */
export const KITS_DE_FABRICA: readonly KitDeFabrica[] = [
  { id: 'kit-motor', nombre: 'Motor de un cilindro', miniatura: ' ┃▓┃\n ┗◎┛', ensena: 'Al terminar, gira en el banco.', donde: 'En la mesa', crear: motorDeUnCilindro },
  { id: 'kit-carro', nombre: 'Carro', miniatura: ' ▄▄▄▄\n●▀▀▀▀●', ensena: 'Al terminar, se puede manejar.', donde: 'En el taller', crear: carro },
];

export const kitDeFabrica = (id: string): KitDeFabrica | undefined => KITS_DE_FABRICA.find((k) => k.id === id);
