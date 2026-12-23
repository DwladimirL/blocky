// Nodos `piezas-chicas` y `piezas-motor` (F17, D-149): lo que dice el paso de la medida y la hoja de medidas de una pieza. Puro.
import { medidaDe, medidasAjustablesDe, pasoDeMedida, type MedidaAjustable } from '../../contratos/catalogo';
import { papelDeTipo } from '../../contratos/motor-chico';
import { tieneAjuste } from '../../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { DatosMedida, FilaMedida } from '../../ui/medidas';
import { pesoConMedida, type BuscarDef } from '../../vehiculo/geometria';
import { textoComparte } from './medidas';

const topeDe = (m: MedidaAjustable, valor: number): DatosMedida['tope'] => (valor >= m.max ? 'max' : valor <= m.min ? 'min' : null);

/** «400 mm es lo máximo: une dos»: qué hacer cuando ya no sigue. */
function textoTope(m: MedidaAjustable, valor: number, tope: 'min' | 'max', tipo: string): string {
  const v = `${valor} ${m.unidad}`;
  if (tope === 'min') return `${v} es lo mínimo`;
  return `${v} es lo máximo${m.id === 'largo' && papelDeTipo(tipo) === null ? ': une dos' : ''}`;
}

const notaDe = (grafo: GrafoVehiculo, def: BuscarDef, p: Pick<PiezaColocada, 'tipo'> & { uid?: string }, m: MedidaAjustable, valor: number): string | null => {
  const tope = topeDe(m, valor);
  return tope ? textoTope(m, valor, tope, p.tipo) : p.uid === undefined ? null : textoComparte(grafo, def, p.uid, m.id);
};

/** El paso de `medida` en una pieza puesta (con `uid`) o en la mano (sin él). `dicho`: lo que hay que decir en lugar de la nota de siempre. Pura. */
export function datosDeMedida(grafo: GrafoVehiculo, def: BuscarDef, p: Pick<PiezaColocada, 'tipo' | 'medidas'> & { uid?: string }, medida: MedidaAjustable, dicho: string | null = null): DatosMedida {
  const valor = medidaDe(medida, p);
  const todas = medidasAjustablesDe(def(p.tipo));
  const d = def(p.tipo);
  return { id: medida.id, nombre: medida.nombre, valor, unidad: medida.unidad, tope: topeDe(medida, valor), nota: topeDe(medida, valor) ? notaDe(grafo, def, p, medida, valor) : (dicho ?? notaDe(grafo, def, p, medida, valor)), cuantas: todas.length, hoja: todas.length > 1 || !tieneAjuste(d) };
}

/** Las filas de la hoja de medidas de una pieza puesta. Pura. */
export function filasDeMedidas(grafo: GrafoVehiculo, def: BuscarDef, p: PiezaColocada): FilaMedida[] {
  const d = def(p.tipo);
  return medidasAjustablesDe(d).map((m) => {
    const valor = medidaDe(m, p);
    const sentido = valor >= m.max ? -1 : 1;
    const peso = pesoConMedida(d!, p, m.id, pasoDeMedida(m, p, sentido).valor)!;
    return { id: m.id, nombre: m.nombre, valor, unidad: m.unidad, tope: topeDe(m, valor), queCambia: m.queCambia, peso: { ahoraKg: peso.antesKg, conKg: peso.despuesKg, paso: `${m.paso} ${m.unidad} ${sentido > 0 ? 'más' : 'menos'}` }, nota: notaDe(grafo, def, p, m, valor) };
  });
}
