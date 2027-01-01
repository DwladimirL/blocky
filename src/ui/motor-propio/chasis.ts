// F24 (`MotorPropio.md`, M7) · «Un chasis con ruedas»: cuatro tramos de chasis (4 m), cuatro ruedas y un tanque, sin motor ni transmisión. Un metro más que el de escalera: en 3 m no caben un
// motor grande, su caja y su cardán.
import { chasisDeEscalera } from '../../catalogo/transmision-armada/ejemplo';
import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';

export const NOMBRE_CHASIS = 'Chasis con ruedas';
const TRAMOS_Z = [1.5, 0.5, -0.5, -1.5] as const;
const EJE_M = 1.5;

/** Uno nuevo cada vez. Pura. */
export function chasisConRuedas(): GrafoVehiculo {
  const de = chasisDeEscalera();
  const copia = (uid: string, otro: string, [x, z]: [number, number]): PiezaColocada => {
    const p = structuredClone(de.piezas.find((q) => q.uid === otro)!);
    return { ...p, uid, posicion: [x, p.posicion[1], z] as Vec3 };
  };
  const ruedas = ([['r1', 'b1', 1, 1], ['r2', 'b1', -1, 1], ['r3', 'b4', 1, -1], ['r4', 'b4', -1, -1]] as const).map(([uid, tramo, lado, z]) => ({ uid, tramo, lado, z }));
  const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  return {
    nombre: NOMBRE_CHASIS,
    piezas: [
      ...TRAMOS_Z.map((z, i) => copia(`b${i + 1}`, 'b1', [0, z])),
      ...ruedas.map((r) => copia(r.uid, r.uid, [0.375 * r.lado, EJE_M * r.z])),
      copia('t1', 't1', [0, EJE_M + 0.75]),
    ],
    uniones: [
      ...TRAMOS_Z.slice(1).map((_, i) => fija(`u${i + 1}`, `b${i + 1}`, 'z-', `b${i + 2}`, 'z+')),
      ...ruedas.map((r, i): Union => ({ uid: `u${i + 4}`, tipo: 'bisagra', a: { pieza: r.tramo, punto: r.lado === 1 ? 'x+' : 'x-' }, b: { pieza: r.uid, punto: 'eje' } })),
      fija('u8', 'b1', 'z+', 't1', 'z-'),
    ],
    cables: [],
    controles: [
      ...['r1', 'r2'].map((pieza) => ({ pieza, accion: 'girar' as const, invertir: false })),
      ...ruedas.map((r) => ({ pieza: r.uid, accion: 'frenar' as const, invertir: false })),
    ],
  };
}
