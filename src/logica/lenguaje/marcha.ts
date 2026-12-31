// Nodo `logica-programable` (F19, D-179): a qué caja va una orden `marcha` que no la nombra. Va a la primera del vehículo; sin ninguna, la regla se guarda y no hace nada. Puro.
import type { Uid } from '../../contratos/comunes';
import { validarLogica, type BloqueLogica, type BuscarDef, type LogicaVehiculo, type ProblemaLogica } from '../../contratos/logica';
import type { GrafoVehiculo } from '../../contratos/vehiculo';

export const SIN_CAJA = 'Este carro no tiene Caja de cambios. La regla queda guardada y no hace nada.';

type ParaLasCuentas = (grafo: GrafoVehiculo, def: BuscarDef) => { grafo: GrafoVehiculo; def: BuscarDef };
let conCajasArmadas: ParaLasCuentas = (grafo, def) => ({ grafo, def });
/** El lenguaje no depende de otros nodos: `src/transmision` le dice aquí, al cargar, cómo se ve un vehículo con sus cajas armadas en la mesa ya leídas como cajas. */
export function leerCajasArmadasCon(lectura: ParaLasCuentas): void {
  conCajasArmadas = lectura;
}

/** Las cajas de cambios del vehículo, con cuántas marchas hacia adelante tiene cada una. Una armada en la mesa que va en el carro cuenta por su brida de entrada (D-177). */
export function cajasDeCambios(entrada: GrafoVehiculo, catalogo: BuscarDef): { uid: Uid; marchas: number }[] {
  const { grafo, def } = conCajasArmadas(entrada, catalogo);
  return grafo.piezas.flatMap((p) => {
    const t = def(p.tipo)?.piezaTransmision;
    return t?.papel === 'caja' ? [{ uid: p.uid, marchas: (p.transmision?.marchas ?? t.fabrica.marchas).length }] : [];
  });
}

/** Una orden de marcha que no dice a qué caja va. */
const sinCaja = (b: BloqueLogica | undefined): boolean => b?.tipo === 'mandar-pieza' && b.parametros.orden === 'marcha' && b.parametros.pieza === undefined;

/** La misma lógica con cada orden de marcha sin caja puesta en la primera del vehículo. Sin nada que poner, devuelve la que recibe. */
export function conCajaPuesta(logica: LogicaVehiculo, grafo: GrafoVehiculo, def: BuscarDef): LogicaVehiculo {
  const caja = logica.bloques.some(sinCaja) ? cajasDeCambios(grafo, def)[0] : undefined;
  return caja ? { ...logica, bloques: logica.bloques.map((b) => (sinCaja(b) && b.tipo === 'mandar-pieza' ? { ...b, parametros: { ...b.parametros, pieza: caja.uid } } : b)) } : logica;
}

/** Los problemas de una lógica en este vehículo. `sinCaja` dice si el problema es solo que no hay caja: la regla vale, pero no hace nada. */
export function problemasDeLogica(logica: LogicaVehiculo, grafo: GrafoVehiculo, def: BuscarDef): (ProblemaLogica & { sinCaja?: true })[] {
  const puesta = conCajaPuesta(logica, grafo, def);
  // La brida de una caja armada acepta marchas: se valida con el vehículo de las cuentas, donde es una caja.
  const cuentas = conCajasArmadas(grafo, def);
  return validarLogica(puesta, cuentas.grafo, cuentas.def).map((p) => (p.campo === 'pieza' && sinCaja(puesta.bloques.find((b) => b.id === p.bloque)) ? { ...p, motivo: SIN_CAJA, sinCaja: true } : p));
}
