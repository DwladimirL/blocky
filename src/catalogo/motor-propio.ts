// Nodo `motor-propio` (F24, D-209, BL-T24-CONTRATOS): la pieza del motor que se armó en el taller de motores. Mide y pesa lo que diga su copia (`PiezaColocada.motorPropio`), a tamaño real.
// Marco local: el centro de su caja; el giro sale por atrás (`z-`), a la altura del cigüeñal, y se apoya por abajo en cuatro puntos.
import type { DefinicionPieza, FormaSegunMedidas, PuntoUnion } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import { ID_PIEZA_MOTOR_PROPIO, type MedidasMotorPropio } from '../contratos/motor-propio';
import { BRIDA_MOTOR } from './transmision-armada/motores';
import { brida } from './transmision-armada/piezas';

/** La caja de choque va en pasos de 0,05 m, hacia arriba: nunca más chica que el motor. */
const PASO_CAJA_M = 0.05;
const RADIO_BRIDA_M = 0.06;
/** Dónde van los apoyos, desde el centro: a esta parte del medio lado. */
const APOYO = 0.6;
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4 || 0;

/** Lo que mide la caja de choque, en m. Pura. */
export const cajaDeChoqueM = (cajaM: Readonly<Vec3>): Vec3 => cajaM.map((x) => r4(Math.ceil(x / PASO_CAJA_M - 1e-6) * PASO_CAJA_M)) as Vec3;

/** La forma, el peso y por dónde se une un motor con esas medidas. Pura. */
export function formaMotorPropio(m: Readonly<MedidasMotorPropio>): FormaSegunMedidas & Pick<DefinicionPieza, 'masa' | 'collider' | 'puntosUnion'> {
  const [x, y, z] = cajaDeChoqueM(m.cajaM);
  const giro = brida(BRIDA_MOTOR, [0, r4(Math.min(y, m.ciguenalM) - y / 2), -z / 2], [0, 0, -1], BRIDA_MOTOR, Math.min(RADIO_BRIDA_M, x / 2));
  const apoyo = (id: string, sx: number, sz: number): PuntoUnion => ({ id, posicion: [r4((sx * APOYO * x) / 2), -y / 2, r4((sz * APOYO * z) / 2)], normal: [0, -1, 0], tipos: ['fija'] });
  return {
    masa: { modo: 'fija', kg: m.masaKg },
    collider: { tipo: 'caja', medidas: [x, y, z] },
    conectores: [giro],
    puntosUnion: [
      { id: giro.punto, posicion: giro.posicion, normal: giro.eje, tipos: ['fija'] },
      apoyo('apoyo-1', 1, 1),
      apoyo('apoyo-2', -1, 1),
      apoyo('apoyo-3', 1, -1),
      apoyo('apoyo-4', -1, -1),
    ],
  };
}

/** Una pieza sin motor, o con uno que no se pudo leer: la caja de un V8 mediano. */
const SIN_MOTOR: MedidasMotorPropio = { cajaM: [0.7, 0.4, 0.6], ciguenalM: 0.15, masaKg: 200 };

export const PIEZA_MOTOR_PROPIO: DefinicionPieza = {
  id: ID_PIEZA_MOTOR_PROPIO,
  nombre: 'Tu motor',
  descripcion: 'El motor que armaste en el taller de motores, a su tamaño real, con su fuerza y su sonido. Mueve las ruedas con un acople, una caja, un cardán y un diferencial.',
  categoria: 'motor-propio',
  ...formaMotorPropio(SIN_MOTOR),
  stats: [],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  segunMotor: formaMotorPropio,
};
