// Ejemplo «Mi primer motor» (F6 tanda 3, D-63): un motor de un cilindro armado a mano con piezas comunes y uniones de «Unir» (D-52). Datos del contrato
// `catalogo` (`MotorArmado`): con él se prueba el reconocimiento, la combustión y el criterio 9b sin el resto del juego. No es un caso especial en ningún lado
// (criterio 10): cualquier armado igual se reconoce igual.
// Marco del vehículo: el cigüeñal gira sobre X a la altura `EJE_MOTOR_Y`; el pistón sube y baja a lo largo de Y. Se arma en el punto muerto superior (θ = 0).
// El cilindro va boca abajo, encima del pistón, pegado a una columna de la bancada; un tanque cableado le da combustible.
import type { ConfiguracionMotorCilindros, MecanicaMotor } from '../catalogo';
import type { Vec3 } from '../comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';

export const ID_EJEMPLO_MOTOR = 'primer-motor';

/** Altura del eje del cigüeñal y x de la línea del cilindro, en m. */
export const EJE_MOTOR_Y = 0.75;
export const LINEA_MOTOR_X = 0.32;
/** Medidas de fábrica del ejemplo: manivela de 0,05 m (carrera 100 mm), biela de 0,2 m (2 × carrera) y el diámetro de fábrica del cilindro. */
export const MANIVELA_PRIMER_MOTOR_M = 0.05;
export const BIELA_PRIMER_MOTOR_M = 0.2;
export const DIAMETRO_PRIMER_MOTOR_MM = 80;

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const bisagra = (uid: string, a: string, pa: string, b: string, pb: string, ancla: Vec3): Union => ({ uid, tipo: 'bisagra', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb }, ancla, eje: [1, 0, 0] });
const bloque = (uid: string, nombre: string, posicion: Vec3, lado: Vec3, densidadKgM3 = 2700): PiezaColocada => ({
  uid,
  tipo: 'bloque',
  nombre,
  posicion,
  rotacion: [0, 0, 0],
  enGrilla: false,
  parametros: { escala: [lado[0] / 0.5, lado[1] / 0.5, lado[2] / 0.5], ahusado: 0, densidadKgM3 },
});

export interface OpcionesPrimerMotor {
  /** Radio de la manivela (del eje al pasador), en m. La carrera es el doble. */
  radioM?: number;
  /** Largo de la biela (del pasador al bulón), en m. */
  largoBielaM?: number;
  /** Diámetro del cilindro, en mm (`PiezaColocada.motor`). */
  diametroMm?: number;
  /** Compresión, mezcla y avance del cilindro. */
  mecanica?: Omit<MecanicaMotor, 'largoBielaMm'>;
  /** Sin tanque (para el aviso de «no arranca»). */
  sinTanque?: boolean;
}

/**
 * El grafo de «Mi primer motor»: bancada `b1` (ancla del banco) y `b2`, columna `s1` con el cilindro `k1` boca abajo, manivela `c1` (un volante de acero) que gira
 * en la bancada, biela `d1` y pistón `p1` en la corredera del cilindro; tanque `t1` cableado al cilindro.
 */
export function primerMotor(op: OpcionesPrimerMotor = {}): GrafoVehiculo {
  const r = op.radioM ?? MANIVELA_PRIMER_MOTOR_M;
  const L = op.largoBielaM ?? BIELA_PRIMER_MOTOR_M;
  const x = LINEA_MOTOR_X;
  const O: Vec3 = [x, EJE_MOTOR_Y, 0];
  const pasador: Vec3 = [x, EJE_MOTOR_Y + r, 0];
  const bulon: Vec3 = [x, EJE_MOTOR_Y + r + L, 0];
  // El cilindro: su boca (punto `piston`, a 0,08 m del centro) queda 0,07 m arriba de la cara de arriba del pistón en el punto muerto superior.
  const yCilindro = bulon[1] + 0.1 + 0.07 + 0.08;
  const piezas: PiezaColocada[] = [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', nombre: 'Bancada', posicion: [0, EJE_MOTOR_Y, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 's1', tipo: 'bloque', nombre: 'Columna', posicion: [0, yCilindro, 0], rotacion: [0, 0, 0], enGrilla: false },
    {
      uid: 'k1',
      tipo: 'cilindro-combustion',
      nombre: 'Cilindro',
      posicion: [0.25 + 0.07, yCilindro, 0],
      rotacion: [180, 0, 0],
      enGrilla: false,
      ...(op.diametroMm !== undefined || op.mecanica
        ? {
            motor: {
              cilindros: [{ posicionMm: 0, anguloBancadaGrados: 0, diametroMm: op.diametroMm ?? DIAMETRO_PRIMER_MOTOR_MM, carreraMm: 2 * r * 1000 }],
              ...(op.mecanica ? { mecanica: { largoBielaMm: L * 1000, ...op.mecanica } } : {}),
            },
          }
        : {}),
    },
    // El volante: un cubo de acero de 0,15 m centrado en el eje (lleva el pasador adentro, a r del eje).
    bloque('c1', 'Manivela', [x + 0.08, EJE_MOTOR_Y, 0], [0.15, 0.15, 0.15], 7850),
    bloque('d1', 'Biela', [x, EJE_MOTOR_Y + r + L / 2, 0], [0.04, L, 0.04], 7850),
    bloque('p1', 'Pistón', [x, bulon[1] + 0.05, 0], [0.08, 0.1, 0.08], 2700),
  ];
  const uniones: Union[] = [
    fija('u0', 'b1', 'y+', 'b2', 'y-'),
    fija('u1', 'b2', 'y+', 's1', 'y-'),
    fija('u2', 's1', 'x+', 'k1', 'x-'),
    // Cigüeñal en la bancada, pasador (manivela–biela) y bulón (biela–pistón): bisagras sobre X hechas con «Unir».
    bisagra('u3', 'b2', 'x+', 'c1', 'x-', O),
    bisagra('u4', 'c1', 'y+', 'd1', 'y-', pasador),
    bisagra('u5', 'd1', 'y+', 'p1', 'y-', bulon),
    // La guía del pistón: la corredera del cilindro, a lo largo de Y; el pistón baja hasta la carrera y un poco más.
    { uid: 'u6', tipo: 'corredera', a: { pieza: 'k1', punto: 'piston' }, b: { pieza: 'p1', punto: 'y+' }, ancla: bulon, eje: [0, 1, 0], recorrido: [-(2 * r + 0.05), 0.05] },
  ];
  const cables: GrafoVehiculo['cables'] = [];
  if (!op.sinTanque) {
    piezas.push({ uid: 't1', tipo: 'tanque-combustible', nombre: 'Tanque', posicion: [0, EJE_MOTOR_Y, -0.5], rotacion: [0, 0, 0], enGrilla: false });
    uniones.push(fija('u7', 'b2', 'z-', 't1', 'z+'));
    cables.push({ uid: 'k1c', desde: 't1', hasta: 'k1' });
  }
  return { nombre: 'Mi primer motor', piezas, uniones, cables, controles: [{ pieza: 'k1', accion: 'acelerar', invertir: false }], anclaBanco: 'b1' };
}

/** El motor paramétrico con las mismas medidas que «Mi primer motor» de fábrica (criterio 9b): un cilindro de 80 mm × 100 mm con biela de 200 mm y la mecánica de referencia. */
export const MOTOR_PARAMETRICO_COMO_PRIMER_MOTOR: ConfiguracionMotorCilindros = {
  material: 'aluminio',
  cilindros: [{ posicionMm: 100, anguloBancadaGrados: 0, diametroMm: DIAMETRO_PRIMER_MOTOR_MM, carreraMm: 2 * MANIVELA_PRIMER_MOTOR_M * 1000 }],
  mecanica: { largoBielaMm: BIELA_PRIMER_MOTOR_M * 1000, compresion: 10, mezcla: 1, avanceGrados: 15 },
};
