// Ayudas de BL-T19-ARREGLOS: el chasis de escalera con su transmisión puesta y la caja armada del contrato, y cómo se les quita una pieza en el taller.
import { chasisDeEscalera, type MotorEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import type { Uid } from '../../../src/contratos/comunes';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { ConfigTransmision } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { alDiaTransmision, cadenasDe } from '../../../src/editor/conectores/cadena';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { llevarCajaAlCarro } from '../../../src/editor/mesa/llevar-caja';
import { SesionPrueba } from '../../../src/manejo/prueba';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { arbolesDeGiro, faltaMotor, motorSinRuedas } from '../../../src/transmision';
import { AVISO_SIN_MOTOR, avisoDeTransmision, avisoSinTransmision, type AvisoTransmision } from '../../../src/ui/marchas';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { vehiculoUnido } from '../../../src/vehiculo/unido';
import { carroConCajaAlLado, def } from '../caja-armada/ayudas';
import { escenaMuda } from '../repeticion/ayudas';

export { chasisDeEscalera, def };
export const DT = 1 / 60;

/** El chasis de escalera con las cuatro piezas puestas; `ajustes`: lo que se cambia de alguna, por su tipo. */
export function carroCompleto(motor: MotorEscalera = 'motor-cilindros', ajustes: Record<string, ConfigTransmision> = {}): GrafoVehiculo {
  const g = chasisDeEscalera(motor);
  const { grafo } = ponerLoQueFalta(g, def, cadenasDe(g, def)[0]!.motor.pieza, true);
  return alDiaTransmision({ ...grafo, piezas: grafo.piezas.map((p) => (ajustes[p.tipo] ? { ...p, transmision: { ...p.transmision, ...ajustes[p.tipo] } } : p)) }, def);
}

/** El chasis con la caja hecha en la mesa, llevada al carro desde al lado, y lo que faltaba detrás. */
export function carroConCajaPropia(): GrafoVehiculo {
  const r = llevarCajaAlCarro(carroConCajaAlLado(), def, 'conjunto-7');
  if (!r.ok) throw new Error('la caja no se dejó llevar al carro');
  return alDiaTransmision(ponerLoQueFalta(r.grafo, def, cadenasDe(r.grafo, def)[0]!.motor.pieza, true).grafo, def);
}

export const uidDe = (g: GrafoVehiculo, tipo: string): Uid => g.piezas.find((p) => p.tipo === tipo)!.uid;

/** Lo que queda al quitar una pieza en el taller, con la transmisión puesta al día. */
export function sin(g: GrafoVehiculo, uid: Uid): GrafoVehiculo {
  const m = new ModeloVehiculo(structuredClone(g));
  m.quitar(uid);
  return alDiaTransmision(structuredClone(m.grafo), def);
}

/** El carro con una rueda sin la unión que la lleva: el semieje la sigue girando. */
export const conRuedaSuelta = (g: GrafoVehiculo, rueda: Uid): GrafoVehiculo => ({ ...g, uniones: g.uniones.filter((u) => u.b.pieza !== rueda && u.a.pieza !== rueda) });

/** Una recta plana de 12 km, para medir la velocidad máxima sin acabarse el suelo. */
export const RECTA: EscenarioMundo = { ...SUELO_CON_RAMPA, limites: { radioM: 6000, alturaMinM: -20 }, geometria: [{ ...SUELO_CON_RAMPA.geometria[0]!, medidas: [400, 1, 12000] }] };
/** La brida de una caja propia puesta en su eje sin fijarla: gira suelta sobre él. */
export const conBridaSuelta = (g: GrafoVehiculo, brida: Uid): GrafoVehiculo => ({ ...g, uniones: g.uniones.map((u) => ((u.a.pieza === brida || u.b.pieza === brida) && u.conector?.fijoAlEje ? { ...u, tipo: 'bisagra', conector: { a: u.conector.a, b: u.conector.b } } : u)) });

export const probar = (g: GrafoVehiculo, donde: EscenarioMundo = SUELO_CON_RAMPA) => new SesionPrueba(g, def, donde, escenaMuda, () => {}, { f12: true, f13: true });
export function correr(s: SesionPrueba, segundos: number, acelerar: number, cada?: (t: number) => void): void {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = acelerar;
  s.fijarAcciones(a);
  for (let i = 1; i <= Math.round(segundos / DT); i++) {
    s.avanzar(DT);
    cada?.(i * DT);
  }
}

/** Lo que dice el aviso de la transmisión al probar ese carro. */
export function avisoAlProbar(g: GrafoVehiculo): AvisoTransmision | null {
  const s = probar(g);
  correr(s, 0.1, 1);
  const deTransmision = avisoDeTransmision(s.telemetria.transmisiones ?? [], (uid) => def(g.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.piezaTransmision?.papel);
  return deTransmision ?? avisoSinTransmision(motorSinRuedas(s.unido, def)) ?? (faltaMotor(s.unido, def) ? AVISO_SIN_MOTOR : null);
}
export const faltaDe = (g: GrafoVehiculo) => arbolesDeGiro(vehiculoUnido(g, def), def)[0]?.falta ?? null;
