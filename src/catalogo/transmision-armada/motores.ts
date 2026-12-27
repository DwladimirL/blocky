// Nodo `piezas-transmision` (F19, D-174): la brida por donde un motor da su giro a un acople. La ganan el eléctrico, el de cilindros y, en uno armado a mano, su volante y su cigüeñal. Es
// un conector más: las caras, los puntos y las uniones de antes no cambian.
import type { DefinicionPieza, MedidasPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { Conector } from '../../contratos/conectores';
import { CONECTORES_MOTOR, TIPO_DE_PAPEL } from '../../contratos/motor-chico';
import { brida } from './piezas';

/** El id de la brida de cualquier motor. */
export const BRIDA_MOTOR = 'giro';

/** El eje del motor eléctrico va algo por debajo de su centro: así un motor sobre el chasis queda cerca de la altura de las ruedas. */
const EJE_ELECTRICO_M = -0.05;
const RADIO_CHICO_M = 0.02;

const conBrida = (d: DefinicionPieza, b: Conector, propio: boolean): DefinicionPieza => ({
  ...d,
  conectores: [...(d.conectores ?? []), b],
  ...(propio ? { puntosUnion: [...d.puntosUnion, { id: b.punto, posicion: b.posicion, normal: b.eje, tipos: ['fija' as const] }] } : {}),
});

/** Una pieza de motor chica: la brida va en la cara de afuera, que se corre con sus medidas. */
function chicaConBrida(d: DefinicionPieza, donde: (f: Pick<DefinicionPieza, 'conectores' | 'collider'>) => { posicion: Vec3; punto: string }): DefinicionPieza {
  const con = (f: Pick<DefinicionPieza, 'conectores' | 'puntosUnion' | 'collider'>): Pick<DefinicionPieza, 'conectores' | 'puntosUnion'> => {
    const { posicion, punto } = donde(f);
    const b = brida(BRIDA_MOTOR, posicion, [1, 0, 0], punto, RADIO_CHICO_M);
    const falta = !f.puntosUnion.some((p) => p.id === punto);
    return { conectores: [...(f.conectores ?? []), b], puntosUnion: falta ? [...f.puntosUnion, { id: punto, posicion, normal: b.eje, tipos: ['fija' as const] }] : f.puntosUnion };
  };
  const segun = d.segunMedidas!;
  return {
    ...d,
    ...con(d),
    segunMedidas: (m: Readonly<MedidasPieza>) => {
      const f = segun(m);
      return { ...f, ...con({ ...d, ...f }) };
    },
  };
}

/** La definición con su brida, o la misma si no es de un motor. Pura. */
export function conBridaDeMotor(d: DefinicionPieza): DefinicionPieza {
  if (d.id === 'motor-electrico' && d.collider.tipo === 'caja') return conBrida(d, brida(BRIDA_MOTOR, [0, EJE_ELECTRICO_M, -d.collider.medidas[2] / 2], [0, 0, -1]), true);
  // La punta de atrás del cigüeñal: el mismo punto `z-` donde ya se unía un eje.
  if (d.id === 'motor-cilindros' && d.collider.tipo === 'caja') return conBrida(d, brida(BRIDA_MOTOR, [0, 0, -d.collider.medidas[2] / 2], [0, 0, -1], 'z-'), false);
  if (d.id === TIPO_DE_PAPEL.volante) return chicaConBrida(d, (f) => ({ posicion: [f.collider.tipo === 'cilindro' ? f.collider.alto / 2 : 0, 0, 0], punto: BRIDA_MOTOR }));
  if (d.id === TIPO_DE_PAPEL.ciguenal) return chicaConBrida(d, (f) => ({ posicion: f.conectores!.find((c) => c.id === CONECTORES_MOTOR.ciguenal.punta2)!.posicion, punto: CONECTORES_MOTOR.ciguenal.punta2 }));
  return d;
}
