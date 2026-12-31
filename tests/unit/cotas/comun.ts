// Lo que comparten las pruebas de BL-T23-COTAS-LOGICA: dibujos sobre una cara de 500 × 300 mm, y azar repetible.
import { expect } from 'vitest';
import { cotasDe, medidaDe, ponerCota, type CotaPuesta, type Dibujo, type DibujoConCotas, type FallaCota } from '../../../src/catalogo/malla/cotas';
import type { Cota, FormaRasgo, ParteDibujo, PlanoCara, PuntoCara, Rasgo } from '../../../src/contratos/rasgos';

export const PLANO: PlanoCara = { origenMm: [0, 250, 0], normal: [0, 1, 0], ejeU: [1, 0, 0] };
export const CARA = { plano: PLANO, contornoMm: [[[-250, -150], [250, -150], [250, 150], [-250, 150]] as PuntoCara[]] };

export const rasgo = (id: string, forma: FormaRasgo, centroMm: PuntoCara = [0, 0], giroGrados = 0): Rasgo => ({ id, plano: PLANO, centroMm, giroGrados, forma, hondoMm: 20 });
export const circulo = (id: string, radioMm: number, c?: PuntoCara) => rasgo(id, { tipo: 'circulo', radioMm }, c);
export const caja = (id: string, anchoMm: number, altoMm: number, c?: PuntoCara, giro?: number) => rasgo(id, { tipo: 'rectangulo', anchoMm, altoMm }, c, giro);

export const centro = (rasgo?: string): ParteDibujo => (rasgo ? { rasgo, parte: 'centro' } : { parte: 'centro' });
export const lado = (rasgo: string, indice: number): ParteDibujo => ({ rasgo, parte: 'lado', indice });
export const esquina = (rasgo: string, indice: number): ParteDibujo => ({ rasgo, parte: 'esquina', indice });
export const borde = (rasgo: string, indice = 0): ParteDibujo => ({ rasgo, parte: 'borde', indice });
/** El lado izquierdo, derecho, de arriba y de abajo de la cara. */
export const IZQ: ParteDibujo = { parte: 'lado', enMm: [-250, 0] };
export const DER: ParteDibujo = { parte: 'lado', enMm: [250, 0] };
export const ABAJO: ParteDibujo = { parte: 'lado', enMm: [0, -150] };

export const dibujo = (...rasgos: Rasgo[]): Dibujo<Rasgo> => ({ rasgos, cara: CARA });
let n = 0;
export const cota = (c: Omit<Cota, 'id'>, id = `c${++n}`): Cota => ({ ...c, id });

type Puesta = CotaPuesta<Rasgo>;
/** Pone unas cotas una tras otra; las que llevan número y no lo traen, con lo que ya miden. */
export function con(d: Dibujo<Rasgo>, ...cotas: Omit<Cota, 'id'>[]): Dibujo<Rasgo> {
  let rasgos = d.rasgos;
  for (const c of cotas) {
    const valor = c.valor ?? medidaDe({ ...d, rasgos }, c);
    const r = ponerCota({ ...d, rasgos }, cota({ ...c, ...(valor === null ? {} : { valor }) }));
    if (!r.ok) throw new Error(`${c.tipo}: ${r.motivo} (${r.con.join()})`);
    rasgos = r.rasgos;
  }
  return { ...d, rasgos };
}
export function bien(r: Puesta | FallaCota): Puesta {
  if (!r.ok) throw new Error(`${r.choca}: ${r.motivo}`);
  return r;
}
export const de = (rasgos: readonly Rasgo[], id: string) => rasgos.find((r) => r.id === id)!;
export const cerca = (a: PuntoCara, b: PuntoCara, mm = 0.01) => {
  expect(Math.abs(a[0] - b[0]), `u ${a} ≠ ${b}`).toBeLessThanOrEqual(mm);
  expect(Math.abs(a[1] - b[1]), `v ${a} ≠ ${b}`).toBeLessThanOrEqual(mm);
};
/** Todas las cotas con número miden lo que dicen. */
export function miden(d: Dibujo<Rasgo>, mm = 0.01) {
  for (const c of cotasDe(d.rasgos as readonly DibujoConCotas[])) if (c.valor !== undefined) expect(Math.abs(medidaDe(d, c)! - c.valor), `${c.tipo} ${c.id}`).toBeLessThanOrEqual(mm);
}

export function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
