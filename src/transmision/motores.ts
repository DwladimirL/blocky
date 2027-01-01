// Nodo `transmision-armada` (F19, D-181): cualquier motor visto desde la transmisión. El de cilindros, el armado a mano y el eléctrico dan lo mismo: par según vueltas y gas, inercia y corte. Puro.
import { calcularMotorCilindros } from '../catalogo/motor/calculo';
import { parACurvaNm } from '../catalogo/motor/mecanica';
import { RPM_RALENTI, type ResultadoMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { MotorDeTransmision } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { cifrasDePieza, enCurva, motivoSinFuerza, type CifrasMotorPropio } from '../motor-propio/puerto';
import { inerciaMotorKgM2 } from '../fisica/dinamometro';
import { configuracionDeMotorPieza, type BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { grafoSinBridas } from './arbol';

const RAD_S = Math.PI / 30;
/** Lo que retiene un motor de cilindros sin gas, como parte de su par máximo: parado y lo que suma hasta el corte. Supuesto. */
const RETIENE = 0.06;
const RETIENE_AL_CORTE = 0.12;
/** Uno eléctrico casi no retiene: solo el roce de sus rodamientos. Supuesto. */
const ROCE_ELECTRICO = 0.01;
/** Justo antes del corte el par baja a cero en esta parte de las vueltas, y no de golpe: así el motor se queda en el corte sin temblar. */
const FRANJA_CORTE = 0.02;

/** Lo que hace falta de un motor para ponerle piezas a su medida. */
export interface DatosMotor {
  parMaxNm: number;
  rpmCorte: number;
  potenciaMaxW: number;
}

/** Las cifras del motor de cilindros con ese uid, de catálogo o armado a mano (el uid de su primer cilindro); null si no lo es. */
export function resultadoDeMotor(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): ResultadoMotorCilindros | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (p && d?.categoria === 'motor-cilindros') return calcularMotorCilindros(configuracionDeMotorPieza(d, p));
  if (!p || d?.categoria === 'motor') return null;
  const armado = motoresArmados(grafoSinBridas(grafo), def).find((m) => m.cilindros[0]?.cilindro === uid);
  return armado ? calcularMotorCilindros(armado.configuracion) : null;
}

function electrico(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): DatosMotor | null {
  const d = def(grafo.piezas.find((x) => x.uid === uid)?.tipo ?? '');
  if (d?.categoria !== 'motor') return null;
  const stat = (clave: string) => d.stats.find((s) => s.clave === clave)?.valor ?? 0;
  return { parMaxNm: stat('par'), rpmCorte: stat('rpmMax'), potenciaMaxW: stat('potencia') };
}

/** F24: las cifras del motor propio de esa pieza si da fuerza; null si no lleva, si está roto, si no enciende o si su código no ha bajado. */
function propio(grafo: GrafoVehiculo, uid: Uid): CifrasMotorPropio | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  return p && motivoSinFuerza(p) === null ? cifrasDePieza(p) : null;
}

/** El par más alto, el corte y la potencia de un motor; ceros si no da par. */
export function datosDeMotor(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): DatosMotor {
  const e = electrico(grafo, def, uid);
  if (e) return e;
  // Uno roto mide lo mismo: su transmisión no cambia de tamaño por eso.
  const c = cifrasDePieza(grafo.piezas.find((x) => x.uid === uid));
  if (c) return { parMaxNm: c.parMaxNm, rpmCorte: c.rpmCorte, potenciaMaxW: c.potenciaKW * 1000 };
  const r = resultadoDeMotor(grafo, def, uid);
  return { parMaxNm: r?.parMaxNm ?? 0, rpmCorte: r?.rpmMax ?? 0, potenciaMaxW: (r?.potenciaKW ?? 0) * 1000 };
}

const entre01 = (x: number): number => Math.min(1, Math.max(0, x));

/** El motor de ese uid para `crearTransmision`. `energia` da de 0 a 1 cuánto recibe de lo que pide, de su tanque o de su batería: sin ella solo retiene. */
export function motorDeTransmision(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, energia: () => number = () => 1): MotorDeTransmision {
  const e = electrico(grafo, def, uid);
  if (e) {
    const { parMaxNm, rpmCorte, potenciaMaxW } = e;
    return {
      parNm: (rpm, gas) => {
        const da = potenciaMaxW > 0 ? Math.min(parMaxNm, potenciaMaxW / Math.max(1e-3, rpm * RAD_S)) : 0;
        return entre01(gas) * entre01(energia()) * da * entre01((rpmCorte - rpm) / (FRANJA_CORTE * rpmCorte)) - ROCE_ELECTRICO * parMaxNm * entre01(rpm / 50);
      },
      inerciaKgM2: 0.02 + 4e-4 * parMaxNm,
      rpmCorte,
      ralentiRpm: 0,
    };
  }
  const c = propio(grafo, uid);
  if (c) {
    return {
      parNm: (rpm, gas) => {
        const g = entre01(gas) * entre01(energia());
        return g * enCurva(c.curva, rpm, 'parNm') * entre01((c.rpmCorte - rpm) / (FRANJA_CORTE * c.rpmCorte)) - (1 - g) * enCurva(c.curva, rpm, 'frenoNm') * entre01(rpm / 50);
      },
      inerciaKgM2: c.inerciaKgM2,
      rpmCorte: c.rpmCorte,
      ralentiRpm: c.rpmRalenti,
      rpmAgarre: c.rpmAgarre,
    };
  }
  const r = resultadoDeMotor(grafo, def, uid);
  if (!r) return { parNm: () => 0, inerciaKgM2: 0.05, rpmCorte: 1, ralentiRpm: 0 };
  return {
    parNm: (rpm, gas) => {
      const g = entre01(gas) * entre01(energia());
      // La curva da 0 justo en el corte: se lee un poco antes y la baja la franja.
      const da = parACurvaNm(r, Math.min(rpm, r.rpmMax * 0.9999)) * entre01((r.rpmMax - rpm) / (FRANJA_CORTE * r.rpmMax));
      return g * da - (1 - g) * r.parMaxNm * (RETIENE + (RETIENE_AL_CORTE * rpm) / r.rpmMax) * entre01(rpm / 50);
    },
    inerciaKgM2: inerciaMotorKgM2(r),
    rpmCorte: r.rpmMax,
    ralentiRpm: Math.min(RPM_RALENTI, 0.4 * r.rpmMax),
  };
}
