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
  /** Con qué nombre lo encuentran las pruebas en la hoja (`[data-kit]`), si el diseño le dio uno. */
  marca?: string;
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

/**
 * La caja de dos marchas (F19, D-177), como sale de armarla a mano en la mesa: dos ejes entre dos vigas, dos engranajes fijos al de entrada, dos que giran sueltos en el de salida y
 * el collarín entre ellos. Escrita aquí por lo mismo que el motor; una prueba comprueba que se reconoce y que da 2 : 1 y 1 : 1.
 */
function cajaDeDosMarchas(): GrafoVehiculo {
  const Y = 0.5;
  /** Los ejes van a lo largo de Z, a 150 mm uno del otro: a esa distancia engranan 16 con 32 y 24 con 24. */
  const [entrada, salida] = [-0.075, 0.075];
  /** El centro del lugar `n`, contado desde la viga de adelante: todo va de a 25 mm. */
  const z = (n: number) => Math.round((0.075 - n * 0.025) * 1e6) / 1e6;
  const de = (uid: string, tipo: string, x: number, zM: number, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: [x, Y, zM], rotacion: [0, 0, 0], enGrilla: false, conjunto: CONJUNTO, ...mas });
  const eje = (uid: string, x: number) => de(uid, 'eje-chico', x, 0, { rotacion: [0, 90, 0], medidas: { largo: 225 } });
  const engranaje = (uid: string, x: number, n: number, dientes: number) => de(uid, 'engranaje-chico', x, z(n), { medidas: { dientes } });
  /** Una pieza por su agujero en un eje: fija a él, o girando suelta. */
  const enEje = (uid: string, pieza: string, agujero: string, punto: string, suEje: string, suelta: Vec3 | null): Union => ({
    uid,
    tipo: suelta ? 'bisagra' : 'fija',
    a: { pieza, punto },
    b: { pieza: suEje, punto: 'x+' },
    ...(suelta ? { ancla: suelta, eje: [0, 0, 1] as Vec3, viva: true } : {}),
    conector: { a: { id: agujero, clase: 'agujero' }, b: { id: 'eje', clase: 'eje' }, ...(suelta ? {} : { fijoAlEje: true as const }) },
  });
  const engranan = (uid: string, a: string, b: string): Union => ({ uid, tipo: 'engranaje', a: { pieza: a, punto: 'z+' }, b: { pieza: b, punto: 'z+' } });
  return {
    nombre: 'Mi primera caja',
    piezas: [
      de('v1', 'viga-chica', 0, z(0)),
      eje('e1', entrada),
      eje('e2', salida),
      engranaje('n1', entrada, 1, 16),
      engranaje('n2', salida, 1, 32),
      engranaje('n3', entrada, 5, 24),
      engranaje('n4', salida, 5, 24),
      de('o1', 'collarin', salida, z(3)),
      de('v2', 'viga-chica', 0, z(6)),
      de('f1', 'brida-chica', entrada, z(-1)),
      de('f2', 'brida-chica', salida, z(7), { rotacion: [0, 180, 0] }),
    ],
    uniones: [
      enEje('u1', 'v1', 'agujero-0', 'agujero-0+', 'e1', [entrada, Y, z(0)]),
      enEje('u2', 'v1', 'agujero-3', 'agujero-3+', 'e2', [salida, Y, z(0)]),
      enEje('u3', 'v2', 'agujero-0', 'agujero-0+', 'e1', [entrada, Y, z(6)]),
      enEje('u4', 'v2', 'agujero-3', 'agujero-3+', 'e2', [salida, Y, z(6)]),
      enEje('u5', 'n1', 'agujero-0', 'z+', 'e1', null),
      enEje('u6', 'n2', 'agujero-0', 'z+', 'e2', [salida, Y, z(1)]),
      enEje('u7', 'n3', 'agujero-0', 'z+', 'e1', null),
      enEje('u8', 'n4', 'agujero-0', 'z+', 'e2', [salida, Y, z(5)]),
      enEje('u9', 'o1', 'agujero-0', 'z+', 'e2', null),
      enEje('u10', 'f1', 'agujero-0', 'z+', 'e1', null),
      enEje('u11', 'f2', 'agujero-0', 'z+', 'e2', null),
      engranan('u12', 'n1', 'n2'),
      engranan('u13', 'n3', 'n4'),
    ],
    cables: [],
    controles: [],
    conjuntos: [{ id: CONJUNTO, nombre: 'Mi primera caja', posicion: [0, Y, 0], rotacion: [0, 0, 0] }],
    kit: {
      etapas: [
        { id: 'ejes', nombre: 'Los ejes y sus engranajes', piezas: ['v1', 'e1', 'e2', 'n1', 'n2', 'n3', 'n4'] },
        { id: 'collarin', nombre: 'El collarín y las puntas', piezas: ['o1', 'v2', 'f1', 'f2'] },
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
  { id: 'kit-caja', nombre: 'Mi primera caja', miniatura: '┃◉┃▮┃◎┃\n┗━┻━┻━┛', ensena: 'Al terminar, cambia de marcha.', donde: 'En la mesa', marca: 'caja', crear: cajaDeDosMarchas },
  { id: 'kit-carro', nombre: 'Carro', miniatura: ' ▄▄▄▄\n●▀▀▀▀●', ensena: 'Al terminar, se puede manejar.', donde: 'En el taller', crear: carro },
];

export const kitDeFabrica = (id: string): KitDeFabrica | undefined => KITS_DE_FABRICA.find((k) => k.id === id);
