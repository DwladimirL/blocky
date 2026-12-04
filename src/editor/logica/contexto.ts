// Nodo `editor-construccion` (F5): lo que el editor de reglas pregunta al vehículo y al catálogo (nombres, unidades, qué pieza acepta qué). Puro: se prueba en Node.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { UnidadLogica } from '../../contratos/logica';
import { ordenesQueAcepta, unidadLogicaDeActuador } from '../../contratos/logica';
import { nombresDePiezas } from '../../contratos/nombres';
import type { TipoOrden } from '../../contratos/ordenes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { configuracionDeActuador } from '../../stats/mecanismo';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { OpcionesConstruir } from './regla';

/** Una pieza que la lógica puede citar: su nombre y para qué sirve. */
export interface PiezaCitable {
  uid: Uid;
  nombre: string;
  /** Una frase corta: «bisagra con motor», «pistón», «motor»… */
  tipo: string;
  actuador: boolean;
  /** Las órdenes que acepta (sin `actuador`, que va por «Mover pieza»). */
  ordenes: TipoOrden[];
  /** La tecla (grupo 1 a 9) con que el jugador la mueve hoy, si es un actuador y la tiene. */
  grupo: number | null;
}

const TIPO_ORDEN_PIEZA = (d: DefinicionPieza): TipoOrden[] => ordenesQueAcepta(d).filter((o) => o !== 'actuador');

/** Las piezas del vehículo que reciben algo de la lógica (actuadores y piezas con órdenes), por su nombre, en el orden del vehículo. */
export function piezasCitables(grafo: GrafoVehiculo, def: BuscarDef): PiezaCitable[] {
  const nombres = nombresDePiezas(grafo, def);
  const lista: PiezaCitable[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const ordenes = TIPO_ORDEN_PIEZA(d);
    if (!d.actuador && ordenes.length === 0) continue;
    lista.push({
      uid: p.uid,
      nombre: nombres.get(p.uid) ?? p.uid,
      tipo: d.nombre.toLowerCase(),
      actuador: !!d.actuador,
      ordenes,
      grupo: d.actuador ? configuracionDeActuador(p, d.actuador).grupo : null,
    });
  }
  return lista;
}

/** Lo que `reemplazarRegla` necesita del vehículo: la unidad de cada actuador y a dónde vuelve (su reposo). */
export function opcionesDeConstruir(grafo: GrafoVehiculo, def: BuscarDef): OpcionesConstruir {
  const pieza = (uid: Uid) => grafo.piezas.find((p) => p.uid === uid);
  return {
    unidadDe: (uid): UnidadLogica => {
      const a = def(pieza(uid)?.tipo ?? '')?.actuador;
      return a ? unidadLogicaDeActuador(a.tipo) : '';
    },
    reposoDe: (uid) => {
      const p = pieza(uid);
      const a = p && def(p.tipo)?.actuador;
      return p && a ? configuracionDeActuador(p, a).reposo : 0;
    },
  };
}
