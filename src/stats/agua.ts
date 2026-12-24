// Nodo `calculo-stats` (F13, BL-T13-CIERRE-A): «En el agua ≈» del taller (`Agua.md` W8–W12) y «Empuje en el agua» de la hélice (`Helice.md`, pedidos de BL-T13-AGUA
// y BL-T13-HELICE). Puro: sale del grafo, sin física.
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { masaKg } from '../vehiculo/geometria';
import { vehiculoUnido } from '../vehiculo/unido';
import { estimarFlotacion } from './flotacion';
import { cifraEmpujeEnAgua } from '../fisica/helice';

export interface EnElAgua {
  /** true flota, false se hunde, null sin dato (con `motivo`). */
  flota: boolean | null;
  cifras: Cifra[];
  motivo?: string;
}

/** El giro con que un motor eléctrico unido a la hélice la mueve (su `rpmMax`), o null si ningún motor la mueve. BL-T13-ARREGLOS: exportada para A12. */
export function rpmQueLaMueve(grafo: GrafoVehiculo, def: BuscarDef, uid: string): number | null {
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
export function cifrasEnElAgua(completo: GrafoVehiculo, def: BuscarDef): EnElAgua | null {
  // F18 (D-165): lo suelto flota o se hunde por su cuenta.
  const grafo = vehiculoUnido(completo, def);
  if (grafo.piezas.length === 0) return null;
  const v = estimarFlotacion(grafo, def).vehiculo;
  const cifras: Cifra[] = [cifraMargenAFlote(v.masaAFlote, masaVehiculoKg(grafo, def)), v.calado];
  for (const p of grafo.piezas) {
    const h = p.helice ?? def(p.tipo)?.helice;
    if (!h) continue;
    cifras.push(cifraEmpujeEnAgua(h, rpmQueLaMueve(grafo, def, p.uid)));
  }
  return { flota: v.flota, cifras, ...(v.motivo ? { motivo: v.motivo } : {}) };
}

/** La masa del vehículo entero, en kg: la suma de sus piezas (las que el catálogo conoce). Pura. */
export function masaVehiculoKg(grafo: GrafoVehiculo, def: BuscarDef): number {
  let m = 0;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const x = masaKg(d, p);
    if (Number.isFinite(x) && x > 0) m += x;
  }
  return m;
}

/** Lo que dice la cifra con margen negativo (`Agua.md`, «Masa a flote»: «Le faltan 140 kg de empuje…»). */
export const QUE_MUEVE_MARGEN_FALTA = (faltanKg: number): string =>
  `Le faltan ${Math.round(faltanKg).toLocaleString('es').replace(/\./g, ' ')} kg de empuje: quita ${Math.round(faltanKg).toLocaleString('es').replace(/\./g, ' ')} kg o suma volumen (un casco más grande o de Madera).`;

/** Lo que la sube y la baja con margen positivo (`Agua.md`). */
export const QUE_MUEVE_MARGEN = 'Lo que aún puede llevar sin hundirse. Sube con más volumen o Madera; baja con más masa o Acero.';

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 5, decisión a del central): «Masa a flote» como sale en la pantalla = margen: lo más que sostiene el agua con todo sumergido
 * (`EstimacionFlotacion.masaAFlote`, ρ·V, sin cambiar su significado en el contrato) menos la masa del vehículo. Negativa si se hunde, con «Le faltan N kg…»
 * (igual que el aviso A8). «—» con el mismo motivo si la del contrato no tiene cifra. Pura.
 */
export function cifraMargenAFlote(masaAFlote: Cifra, masaVehiculo: number): Cifra {
  if (masaAFlote.valor === null) return { ...masaAFlote };
  const margen = masaAFlote.valor - masaVehiculo;
  const redondo = Math.round(margen);
  return { ...masaAFlote, valor: redondo === 0 ? 0 : margen, queLaMueve: redondo < 0 ? QUE_MUEVE_MARGEN_FALTA(-margen) : QUE_MUEVE_MARGEN };
}
