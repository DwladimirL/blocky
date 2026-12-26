// Nodo `piezas-transmision` (F19, D-174): la transmisión de un motor con todas sus medidas. Lo que el jugador cambió a mano manda; lo demás queda a la medida del motor con las fórmulas de
// F21, y lo que nadie eligió es de fábrica. El grafo guarda solo lo cambiado a mano (`PiezaColocada.transmision`): así una pieza sigue al motor sola cuando el motor cambia. Puro.
import type { Uid } from '../../contratos/comunes';
import { CAMPOS_A_LA_MEDIDA, PAPELES_TRANSMISION, type ConfigTransmision, type PapelTransmision } from '../../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { aLaMedida } from '../../taller-motores/transmision';
import { escalaDe, configuracionDeMotorPieza, type BuscarDef } from '../../vehiculo/geometria';
import { motoresArmados } from '../../vehiculo/reconocer-mecanismos';
import { calcularMotorCilindros } from '../motor/calculo';
import { TRANSMISION_DE_FABRICA, type ConfigConLargo } from './piezas';

/** Lo que la transmisión necesita saber del motor para quedar a su medida. */
export interface DatosDeMotor {
  parMaxNm: number;
  rpmCorte: number;
}

const conPar = (parMaxNm: number, rpmCorte: number): DatosDeMotor | null => (parMaxNm > 0 && rpmCorte > 0 && Number.isFinite(parMaxNm + rpmCorte) ? { parMaxNm, rpmCorte } : null);

/** El par y las vueltas de un motor: de cilindros, eléctrico o armado a mano (por su primer cilindro o por la pieza que lleva la brida). null si no da par. Pura. */
export function datosDeMotor(grafo: GrafoVehiculo, def: BuscarDef, motor: Uid): DatosDeMotor | null {
  const p = grafo.piezas.find((x) => x.uid === motor);
  const d = p && def(p.tipo);
  if (!p || !d) return null;
  if (d.categoria === 'motor') {
    const stat = (clave: string) => d.stats.find((s) => s.clave === clave)?.valor ?? 0;
    return conPar(stat('par'), stat('rpmMax'));
  }
  const config = d.categoria === 'motor-cilindros' ? configuracionDeMotorPieza(d, p) : configDeArmado(grafo, def, motor);
  if (!config) return null;
  const r = calcularMotorCilindros(config);
  return conPar(r.parMaxNm, r.rpmMax);
}

function configDeArmado(grafo: GrafoVehiculo, def: BuscarDef, pieza: Uid) {
  // Las uniones de bridas no son del motor: con ellas el cigüeñal parecería fijo al chasis.
  const suyo = { ...grafo, uniones: grafo.uniones.filter((u) => u.conector?.a.clase !== 'brida') };
  return motoresArmados(suyo, def).find((m) => m.ciguenal.includes(pieza) || m.cilindros.some((c) => c.cilindro === pieza))?.configuracion ?? null;
}

/** Lo que mide un cardán puesto, de brida a brida, en m. Pura. */
export function largoDeCardanM(def: BuscarDef, p: PiezaColocada): number {
  const c = def(p.tipo)?.collider;
  return (c?.tipo === 'caja' ? c.medidas[2] : 1) * escalaDe(p)[2];
}

/** La transmisión entera de un motor, con las piezas que ya tiene puestas; las que faltan, como quedarían al ponerlas. Sirve tal cual para las fórmulas de F21 (`camino`, `peorCaso`). Pura. */
export function configDeCadena(grafo: GrafoVehiculo, def: BuscarDef, motor: Uid | null, puestas: Partial<Record<PapelTransmision, Uid>>): ConfigConLargo {
  const piezas = PAPELES_TRANSMISION.flatMap((papel) => grafo.piezas.find((p) => p.uid === puestas[papel]) ?? []);
  const cardan = piezas.find((p) => p.uid === puestas.cardan);
  const aMano = Object.assign({}, ...piezas.map((p) => p.transmision ?? {})) as ConfigTransmision;
  const elegida: ConfigConLargo = { ...TRANSMISION_DE_FABRICA, ...aMano, ...(cardan ? { cardanLargoM: largoDeCardanM(def, cardan) } : {}) };
  const datos = motor && datosDeMotor(grafo, def, motor);
  if (!datos) return elegida;
  // La reversa carga la caja como una marcha más: cuenta al buscar las medidas.
  const { marchas: _conReversa, ...medida } = aLaMedida({ ...elegida, marchas: [...elegida.marchas, elegida.reversa] }, datos.parMaxNm, datos.rpmCorte);
  const deMano = Object.fromEntries(CAMPOS_A_LA_MEDIDA.filter((c) => aMano[c] !== undefined).map((c) => [c, aMano[c]]));
  return { ...medida, marchas: elegida.marchas, ...deMano };
}
