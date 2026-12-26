// Nodo `separar-piezas` (F18, D-165): las piezas sueltas a la vista, juntas por grupo (lo que sigue unido entre sí se elige, se marca y se vuelve a unir junto), y lo que se dice de
// ellas. Puro.
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { piezasSueltasPorRotas } from '../diagnostico/rotas';
import type { BuscarDef } from '../vehiculo/geometria';
import { partesUnidas, piezasSinUnir } from '../vehiculo/unido';
import { masaKgDe, textoKg, textoPiezas } from './separar';

export interface GrupoSuelto {
  uids: Uid[];
  kg: number;
  /** Suelto por una unión que rompió un golpe: lleva la marca del daño y no el anillo (D-121). */
  porDano: boolean;
}

export interface Sueltas {
  /** En el orden del grafo. */
  uids: Uid[];
  kg: number;
  grupos: GrupoSuelto[];
}

const NINGUNA: Sueltas = { uids: [], kg: 0, grupos: [] };

/** Lo suelto del vehículo o, con la mesa abierta, de su conjunto (`grafo` es lo que se ve). */
export function sueltasDe(grafo: GrafoVehiculo, def: BuscarDef): Sueltas {
  const sin = piezasSinUnir(grafo, def);
  if (!sin.size) return NINGUNA;
  const partes = partesUnidas(grafo);
  const rotas = piezasSueltasPorRotas(grafo, def);
  const grupos = new Map<number, Uid[]>();
  const uids: Uid[] = [];
  for (const p of grafo.piezas) {
    // Una pieza que ya no está en el catálogo no se ve ni pesa: no hay qué elegir ni qué unir.
    if (!sin.has(p.uid) || !def(p.tipo)) continue;
    uids.push(p.uid);
    const parte = partes.get(p.uid)!;
    grupos.set(parte, [...(grupos.get(parte) ?? []), p.uid]);
  }
  if (!uids.length) return NINGUNA;
  return { uids, kg: masaKgDe(grafo, def, uids), grupos: [...grupos.values()].map((g) => ({ uids: g, kg: masaKgDe(grafo, def, g), porDano: g.some((u) => rotas.has(u)) })) };
}

const contar = (n: number) => `${n} ${n === 1 ? 'suelta' : 'sueltas'}`;

/** La línea del panel Vehículo: «2 sueltas · 70 kg no cuentan aquí ni al probar». */
export const textoLineaSueltas = (s: Sueltas): string => `${contar(s.uids.length)} · ${textoKg(s.kg)} no ${s.uids.length === 1 ? 'cuenta' : 'cuentan'} aquí ni al probar`;

/** La de la mesa: «1 suelta · 0,8 kg en la mesa. Vuelve al vehículo contigo, pero sin unir». */
export const textoSueltasEnMesa = (s: Sueltas): string => `${contar(s.uids.length)} · ${textoKg(s.kg)} en la mesa. ${s.uids.length === 1 ? 'Vuelve' : 'Vuelven'} al vehículo contigo, pero sin unir`;

/** El aviso antes de probar. */
export const textoAvisoSueltas = (s: Sueltas): string => {
  const una = s.uids.length === 1;
  return `${textoPiezas(s.uids.length)} ${una ? 'suelta' : 'sueltas'}: ${textoKg(s.kg)}. ${una ? 'Se queda' : 'Se quedan'} en el suelo al probar.`;
};
