// BL-T11-ARREGLOS (BL-F11-VIVO 4 y 5, `Malla.md` MC3–MC4): lo que los stats del vehículo dicen de las piezas con malla: si alguna está abierta (su masa no se
// puede calcular: «—», nunca un número inventado) y cómo chocan (exacto con sus convexos, aproximado con su envoltura, o sin dato hasta soltar).
import type { MallaPieza } from '../contratos/malla';
import { choqueDeMalla } from '../contratos/malla';
import type { GrafoVehiculo } from '../contratos/vehiculo';

/** El resumen de las mallas de un vehículo. */
export interface ResumenMallas {
  /** Piezas con malla. */
  conMalla: number;
  /** Piezas cuya malla está abierta (aristas sin pareja) o sin volumen: su masa no se calcula. */
  abiertas: number;
  exactas: number;
  aproximadas: number;
  sinDato: number;
  /** Convexos sumados de las piezas con choque exacto. */
  convexos: number;
}

/**
 * ¿Está cerrada la malla? Cada arista dirigida a→b tiene su pareja b→a una sola vez (barato: lineal en las caras, sin la validación entera de
 * `validarMalla`, que mira cruces y tarda más). Pura.
 */
export function mallaCerrada(m: MallaPieza): boolean {
  if (m.caras.length < 4) return false;
  const dirigidas = new Map<string, number>();
  for (const c of m.caras) {
    if (c.v.length < 3) return false;
    for (let i = 0; i < c.v.length; i++) {
      const k = `${c.v[i]}>${c.v[(i + 1) % c.v.length]}`;
      dirigidas.set(k, (dirigidas.get(k) ?? 0) + 1);
    }
  }
  for (const [k, n] of dirigidas) {
    if (n !== 1) return false;
    const [a, b] = k.split('>');
    if (dirigidas.get(`${b}>${a}`) !== 1) return false;
  }
  return true;
}

/** El motivo de la masa «—» con mallas abiertas. */
export function motivoMallaAbierta(n: number): string {
  return `${n === 1 ? '1 pieza tiene' : `${n} piezas tienen`} la malla abierta: ciérrala con «Dibujar cara» o Deshacer`;
}

/** Resume las mallas del vehículo. Pura. */
export function resumenMallas(grafo: GrafoVehiculo): ResumenMallas {
  const r: ResumenMallas = { conMalla: 0, abiertas: 0, exactas: 0, aproximadas: 0, sinDato: 0, convexos: 0 };
  for (const p of grafo.piezas) {
    if (!p.malla) continue;
    r.conMalla++;
    if (!mallaCerrada(p.malla)) {
      r.abiertas++;
      r.sinDato++;
      continue;
    }
    const c = choqueDeMalla(p.malla);
    if (c === 'exacto') (r.exactas++, (r.convexos += p.malla.convexos?.length ?? 0));
    else if (c === 'aproximado') r.aproximadas++;
    else r.sinDato++;
  }
  return r;
}

/** La línea «Choque» de los stats del vehículo (MC4): valor, detalle y el dato para `[data-choque]`. null sin piezas con malla. Pura. */
export function lineaChoque(r: ResumenMallas): { valor: string; detalle: string; dato: 'exacto' | 'aprox' | 'sin' } | null {
  if (r.conMalla === 0) return null;
  const sube = 'Sube con huecos y formas cóncavas; si pasa del tope de piezas de choque, algún hueco no cuenta o la pieza choca con su envoltura.';
  if (r.aproximadas > 0) {
    const n = r.aproximadas;
    return { valor: 'aproximado', detalle: `${n === 1 ? '1 pieza pasa' : `${n} piezas pasan`} el tope de piezas de choque: algún hueco no cuenta al chocar. ${sube}`, dato: 'aprox' };
  }
  if (r.sinDato > 0) {
    const detalle = r.abiertas > 0 ? `${motivoMallaAbierta(r.abiertas)}.` : `${r.sinDato === 1 ? '1 pieza' : `${r.sinDato} piezas`} sin calcular: se calcula al soltar.`;
    return { valor: '—', detalle: `${detalle} ${sube}`, dato: 'sin' };
  }
  return { valor: 'exacto', detalle: `${r.convexos} ${r.convexos === 1 ? 'pieza' : 'piezas'} de choque (convexos) en ${r.conMalla === 1 ? '1 pieza con malla' : `${r.conMalla} piezas con malla`}. ${sube}`, dato: 'exacto' };
}
