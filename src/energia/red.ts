// Nodo `red-energia` (D-7): presupuesto por paso con reparto proporcional, sin voltios ni ohmios.
import type { Uid } from '../contratos/comunes';
import type { BalanceEnergia, RepartoEnergia } from '../contratos/energia';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';

/** Grupos de piezas unidas por cables (componentes conexas). */
export function gruposPorCable(grafo: GrafoVehiculo): Map<Uid, number> {
  const padre = new Map<Uid, Uid>();
  const raiz = (x: Uid): Uid => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    padre.set(x, r);
    return r;
  };
  for (const p of grafo.piezas) padre.set(p.uid, p.uid);
  for (const c of grafo.cables) {
    if (!padre.has(c.desde) || !padre.has(c.hasta)) continue;
    padre.set(raiz(c.desde), raiz(c.hasta));
  }
  const ids = new Map<Uid, number>();
  const grupo = new Map<Uid, number>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    if (!ids.has(r)) ids.set(r, ids.size);
    grupo.set(p.uid, ids.get(r)!);
  }
  return grupo;
}

export function esFuente(tipo: string, def: BuscarDef): boolean {
  return (def(tipo)?.energia.produccionW ?? 0) > 0;
}

export function esConsumidor(tipo: string, def: BuscarDef): boolean {
  return (def(tipo)?.energia.consumoW ?? 0) > 0;
}

export function cargasIniciales(grafo: GrafoVehiculo, def: BuscarDef): Record<Uid, number> {
  const c: Record<Uid, number> = {};
  for (const p of grafo.piezas) {
    const cap = def(p.tipo)?.energia.capacidadWh ?? 0;
    if (cap > 0) c[p.uid] = cap;
  }
  return c;
}

/** Consumidores con cable a alguna fuente que puede dar energía (con carga, si es batería). */
export function consumidoresConFuente(grafo: GrafoVehiculo, def: BuscarDef, cargaWh?: Record<Uid, number>): Set<Uid> {
  const grupo = gruposPorCable(grafo);
  const gruposConFuente = new Set<number>();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d || d.energia.produccionW <= 0) continue;
    const tieneCarga = d.energia.capacidadWh <= 0 || (cargaWh ? (cargaWh[p.uid] ?? 0) > 0 : true);
    if (tieneCarga) gruposConFuente.add(grupo.get(p.uid)!);
  }
  const r = new Set<Uid>();
  for (const p of grafo.piezas) if (esConsumidor(p.tipo, def) && gruposConFuente.has(grupo.get(p.uid)!)) r.add(p.uid);
  return r;
}

export interface ResultadoReparto {
  reparto: RepartoEnergia;
  balance: BalanceEnergia;
  /** Carga de cada batería después del paso, en Wh. */
  cargaWh: Record<Uid, number>;
}

/**
 * Reparte la energía de un paso. Por cada grupo de cables: si la demanda supera lo que dan las fuentes,
 * cada consumidor recibe la misma fracción (reparto proporcional). Un consumidor sin fuente recibe 0.
 */
export function repartirEnergia(
  grafo: GrafoVehiculo,
  def: BuscarDef,
  ordenes: OrdenesPiezas,
  cargaWh: Record<Uid, number>,
  dtS: number,
): ResultadoReparto {
  const grupo = gruposPorCable(grafo);
  const demanda = new Map<Uid, number>();
  for (const o of ordenes.ordenes) demanda.set(o.pieza, (demanda.get(o.pieza) ?? 0) + Math.max(0, o.demandaW));

  const disponible = new Map<number, number>();
  const fuentesDe = new Map<number, Uid[]>();
  const nueva: Record<Uid, number> = { ...cargaWh };
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d || d.energia.produccionW <= 0) continue;
    if (d.energia.capacidadWh > 0 && (nueva[p.uid] ?? 0) <= 0) continue;
    const g = grupo.get(p.uid)!;
    disponible.set(g, (disponible.get(g) ?? 0) + d.energia.produccionW);
    fuentesDe.set(g, [...(fuentesDe.get(g) ?? []), p.uid]);
  }

  const demandaGrupo = new Map<number, number>();
  const sinEnergia: Uid[] = [];
  for (const p of grafo.piezas) {
    if (!esConsumidor(p.tipo, def)) continue;
    const g = grupo.get(p.uid)!;
    if (!disponible.has(g)) sinEnergia.push(p.uid);
    demandaGrupo.set(g, (demandaGrupo.get(g) ?? 0) + (demanda.get(p.uid) ?? 0));
  }

  const fracciones: Record<Uid, number> = {};
  let produccionW = 0;
  let consumoW = 0;
  let faltanteW = 0;
  for (const p of grafo.piezas) {
    if (!esConsumidor(p.tipo, def)) continue;
    const g = grupo.get(p.uid)!;
    const disp = disponible.get(g) ?? 0;
    const dem = demandaGrupo.get(g) ?? 0;
    fracciones[p.uid] = disp <= 0 ? 0 : dem <= disp ? 1 : disp / dem;
  }
  for (const [g, disp] of disponible) {
    produccionW += disp;
    const dem = demandaGrupo.get(g) ?? 0;
    const usado = Math.min(dem, disp);
    consumoW += usado;
    faltanteW += Math.max(0, dem - disp);
    // Se descuenta de cada batería en proporción a lo que puede dar.
    for (const f of fuentesDe.get(g) ?? []) {
      const d = def(grafo.piezas.find((p) => p.uid === f)!.tipo)!;
      if (d.energia.capacidadWh <= 0) continue;
      const parte = usado * (d.energia.produccionW / disp);
      nueva[f] = Math.max(0, (nueva[f] ?? 0) - (parte * dtS) / 3600);
    }
  }
  for (const [g, dem] of demandaGrupo) if (!disponible.has(g)) faltanteW += dem;

  let cargaTotalWh = 0;
  let capacidadTotalWh = 0;
  for (const p of grafo.piezas) {
    const cap = def(p.tipo)?.energia.capacidadWh ?? 0;
    if (cap <= 0) continue;
    capacidadTotalWh += cap;
    cargaTotalWh += nueva[p.uid] ?? 0;
  }
  return {
    reparto: { paso: ordenes.paso, fracciones, sinEnergia },
    balance: { produccionW, consumoW, faltanteW, cargaWh: nueva, cargaTotalWh, capacidadTotalWh },
    cargaWh: nueva,
  };
}
