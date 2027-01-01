// Nodo `transmision-armada` (F19, BL-T19-ARREGLOS, criterio 3): el carro que no anda porque nada lleva la fuerza de su motor a las ruedas. Un motor sin transmisión mueve «por cable» a las
// ruedas que tienen la orden de acelerar (así andan los carros de antes, D-175); si ninguna la tiene, no mueve nada: aquí se dice qué pieza falta. Puro.
import type { Uid } from '../contratos/comunes';
import type { PapelTransmision } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { esCategoriaRueda } from '../fisica/ruedas';
import { planTren } from '../fisica/tren-motriz';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { arbolesDeGiro, grafoSinBridas } from './arbol';

export interface MotorSinRuedas {
  motor: Uid;
  /** La pieza por donde empezar; `suelto`: el acople está, pero no va unido al motor. */
  falta: 'transmision' | 'acople' | 'suelto';
  /** Dicho en minúscula, para seguir una frase: «falta el acople: …». */
  motivo: string;
}

const MOTIVO: Record<MotorSinRuedas['falta'], string> = {
  transmision: 'falta la transmisión: un acople, una caja de cambios, un cardán y un diferencial llevan la fuerza del motor a las ruedas',
  acople: 'falta el acople: va pegado al motor, y sin él la fuerza no sale hacia las ruedas',
  suelto: 'el acople está suelto: va pegado al motor, y así la fuerza no sale hacia las ruedas',
};

/** ¿Hay una rueda que reciba la orden de acelerar, de un control o de una regla de lógica? */
function algunaAcelera(grafo: GrafoVehiculo, ruedas: ReadonlySet<Uid>): boolean {
  return (
    grafo.controles.some((c) => c.accion === 'acelerar' && ruedas.has(c.pieza)) ||
    (grafo.logica?.bloques.some((b) => b.tipo === 'mandar-pieza' && b.parametros.orden === 'acelerar' && b.parametros.pieza !== undefined && ruedas.has(b.parametros.pieza)) ?? false)
  );
}

const memo = new WeakMap<object, WeakMap<BuscarDef, MotorSinRuedas | null>>();

/**
 * El primer motor que no mueve ninguna rueda, o null si no hay ninguno así. Un vehículo sin ruedas, uno con hélice y uno con alguna rueda que acelera por cable siguen como siempre; un motor
 * con su árbol de giro (aunque le falte algo) o con un camino de uniones del tren de antes ya dice lo suyo. Una vez por grafo. Pura.
 */
export function motorSinRuedas(grafo: GrafoVehiculo, def: BuscarDef): MotorSinRuedas | null {
  let porDef = memo.get(grafo);
  if (!porDef) memo.set(grafo, (porDef = new WeakMap()));
  const antes = porDef.get(def);
  if (antes !== undefined) return antes;
  const r = mirar(grafo, def);
  porDef.set(def, r);
  return r;
}

function mirar(grafo: GrafoVehiculo, def: BuscarDef): MotorSinRuedas | null {
  const categoria = new Map(grafo.piezas.map((p) => [p.uid, def(p.tipo)?.categoria]));
  const ruedas = new Set(grafo.piezas.filter((p) => esCategoriaRueda(categoria.get(p.uid))).map((p) => p.uid));
  // F24 (D-205): un motor del taller de motores nunca mueve por cable. Si es el único que hay, no importa que las ruedas tengan la orden ni que haya hélice: sin transmisión no anda.
  const cable = ['motor', 'motor-cilindros', 'cilindro'];
  if (ruedas.size && ![...categoria.values()].some((c) => cable.includes(c ?? ''))) {
    const propio = propiosSinCamino(grafo, def)[0];
    if (propio) return propio;
  }
  if (!ruedas.size || [...categoria.values()].includes('helice') || algunaAcelera(grafo, ruedas)) return null;
  const conArbol = new Set(arbolesDeGiro(grafo, def).map((a) => a.motor));
  const porCable = [...grafo.piezas.filter((p) => categoria.get(p.uid) === 'motor').map((p) => p.uid), ...planTren(grafo, def).motores.filter((m) => m.modo === 'implicito').map((m) => m.uid)];
  const motor = porCable.find((m) => !conArbol.has(m));
  if (motor === undefined) return null;
  return conFalta(grafo, def, motor);
}

/** La primera pieza que le falta a un motor sin árbol de giro. */
function conFalta(grafo: GrafoVehiculo, def: BuscarDef, motor: Uid): MotorSinRuedas {
  const hay = new Set(grafo.piezas.flatMap((p): PapelTransmision[] => [def(p.tipo)?.piezaTransmision?.papel ?? []].flat()));
  const falta = hay.has('acople') ? 'suelto' : hay.size ? 'acople' : 'transmision';
  return { motor, falta, motivo: MOTIVO[falta] };
}

/** F24 (D-205): los motores del taller de motores que no dan a ninguna transmisión. Encienden y suenan, pero no mueven nada. Pura. */
export function propiosSinCamino(grafo: GrafoVehiculo, def: BuscarDef): MotorSinRuedas[] {
  const propios = grafo.piezas.filter((p) => p.motorPropio && def(p.tipo)?.categoria === 'motor-propio');
  if (!propios.length) return [];
  const conArbol = new Set(arbolesDeGiro(grafo, def).map((a) => a.motor));
  return propios.filter((p) => !conArbol.has(p.uid)).map((p) => conFalta(grafo, def, p.uid));
}

/** ¿Hay piezas de transmisión y ningún motor que las mueva? (BL-T19-ARREGLOS, criterio 3). Pura. */
export function faltaMotor(grafo: GrafoVehiculo, def: BuscarDef): boolean {
  const defs = grafo.piezas.map((p) => def(p.tipo));
  return defs.some((d) => d?.piezaTransmision) && !defs.some((d) => d?.categoria === 'motor' || d?.categoria === 'motor-cilindros' || d?.categoria === 'motor-propio') && !motoresArmados(grafoSinBridas(grafo), def).length;
}
