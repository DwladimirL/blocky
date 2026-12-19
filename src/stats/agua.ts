// Nodo `calculo-stats` (F13, BL-T13-CIERRE-A): «En el agua ≈» del taller (`Agua.md` W8–W12) y «Empuje en el agua» de la hélice (`Helice.md`, pedidos de BL-T13-AGUA
// y BL-T13-HELICE). Puro: sale del grafo, sin física.
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { estimarFlotacion } from './flotacion';
import { cifraEmpujeEnAgua } from '../fisica/helice';

export interface EnElAgua {
  /** true flota, false se hunde, null sin dato (con `motivo`). */
  flota: boolean | null;
  cifras: Cifra[];
  motivo?: string;
}

/** El giro con que un motor eléctrico unido a la hélice la mueve (su `rpmMax`), o null si ningún motor la mueve. */
function rpmQueLaMueve(grafo: GrafoVehiculo, def: BuscarDef, uid: string): number | null {
  for (const u of grafo.uniones) {
    const otro = u.a.pieza === uid ? u.b.pieza : u.b.pieza === uid ? u.a.pieza : null;
    const p = otro !== null ? grafo.piezas.find((x) => x.uid === otro) : undefined;
    const d = p && def(p.tipo);
    if (!d || (d.categoria !== 'motor' && d.categoria !== 'motor-cilindros')) continue;
    const rpm = d.stats.find((s) => s.clave === 'rpmMax')?.valor ?? null;
    if (rpm) return rpm;
  }
  return null;
}

/**
 * «En el agua ≈» (D-114): flota o se hunde, masa a flote y calado en agua dulce y calma; con hélices, el empuje de cada una a punto fijo. null sin piezas (W12:
 * no se muestra). Toda cifra con unidad y qué la mueve; «—» con motivo.
 */
export function cifrasEnElAgua(grafo: GrafoVehiculo, def: BuscarDef): EnElAgua | null {
  if (grafo.piezas.length === 0) return null;
  const v = estimarFlotacion(grafo, def).vehiculo;
  const cifras: Cifra[] = [v.masaAFlote, v.calado];
  for (const p of grafo.piezas) {
    const h = p.helice ?? def(p.tipo)?.helice;
    if (!h) continue;
    cifras.push(cifraEmpujeEnAgua(h, rpmQueLaMueve(grafo, def, p.uid)));
  }
  return { flota: v.flota, cifras, ...(v.motivo ? { motivo: v.motivo } : {}) };
}
