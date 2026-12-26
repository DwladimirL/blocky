// Nodo `piezas-transmision` (F19): un chasis de escalera de 3 m con motor y cuatro ruedas, sin transmisión: el sitio para ponerla. Las tres vigas dejan 1,75 m entre el motor y las
// ruedas de atrás, y las cuatro piezas piden 1,25 m como poco. Lo abren `?ejemplo=chasis-escalera` y la galería.
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';

export const ID_EJEMPLO_ESCALERA = 'chasis-escalera';

/** Con qué motor sale: el de cilindros pide un tanque y el eléctrico una batería. Van delante del motor, con su cable. */
export type MotorEscalera = 'motor-cilindros' | 'motor-electrico';
const FUENTE = {
  'motor-cilindros': { tipo: 'tanque-combustible', punto: 'z-', posicion: [0, 0.35, 1.75], rotacion: [0, 0, 0] },
  'motor-electrico': { tipo: 'bateria', punto: 'base', posicion: [0, 0.35, 1.625], rotacion: [90, 0, 0] },
} satisfies Record<MotorEscalera, { tipo: string; punto: string; posicion: Vec3; rotacion: Vec3 }>;

const CHASIS_Y = 0.35;
const ARRIBA_Y = CHASIS_Y + 0.1;
/** Del centro de los dos motores a su cara de abajo. */
const MEDIO_MOTOR_M = { 'motor-cilindros': 0.25, 'motor-electrico': 0.15 } as const satisfies Record<MotorEscalera, number>;

export function chasisDeEscalera(motor: MotorEscalera = 'motor-cilindros'): GrafoVehiculo {
  const una = (uid: Uid, tipo: string, posicion: Vec3, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...mas });
  const fija = (uid: Uid, a: Uid, pa: string, b: Uid, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  const viga = (uid: Uid, z: number) => una(uid, 'bloque', [0, CHASIS_Y, z], { parametros: { escala: [1, 0.4, 2], ahusado: 0, densidadKgM3: 600 } });
  const ruedas = ([['r1', 'b1', 1, 1], ['r2', 'b1', -1, 1], ['r3', 'b3', 1, -1], ['r4', 'b3', -1, -1]] as const).map(([uid, viga, lado, z]) => ({ uid, viga, lado, z }));
  const f = FUENTE[motor];
  return {
    nombre: 'Chasis de escalera',
    piezas: [
      viga('b1', 1),
      viga('b2', 0),
      viga('b3', -1),
      una('m1', motor, [0, Math.round((ARRIBA_Y + MEDIO_MOTOR_M[motor]) * 1e4) / 1e4, 1]),
      ...ruedas.map((r) => una(r.uid, 'rueda', [0.375 * r.lado, CHASIS_Y, r.z], r.lado === 1 ? { rotacion: [0, 180, 0] } : {})),
      una('t1', f.tipo, [...f.posicion], { rotacion: [...f.rotacion] }),
    ],
    uniones: [
      fija('u1', 'b1', 'z-', 'b2', 'z+'),
      fija('u2', 'b2', 'z-', 'b3', 'z+'),
      fija('u3', 'b1', 'y+', 'm1', 'base'),
      ...ruedas.map((r, i): Union => ({ uid: `u${i + 4}`, tipo: 'bisagra', a: { pieza: r.viga, punto: r.lado === 1 ? 'x+' : 'x-' }, b: { pieza: r.uid, punto: 'eje' } })),
      fija('u8', 'b1', 'z+', 't1', f.punto),
    ],
    cables: [{ uid: 'c1', desde: 't1', hasta: 'm1' }],
    controles: [
      { pieza: 'm1', accion: 'acelerar', invertir: false },
      ...['r1', 'r2'].map((pieza) => ({ pieza, accion: 'girar' as const, invertir: false })),
      ...ruedas.map((r) => ({ pieza: r.uid, accion: 'frenar' as const, invertir: false })),
    ],
  };
}
