// Nodo `entrada-controles` · «Manejar» (F21): lo que hacen los gatillos con resistencia: el del freno se pone duro al pisarlo y pulsa con el antibloqueo; el del gas tiembla si las ruedas patinan.
// Los números de los efectos son los de la tabla de Nielk1 (MIT); aquí están escritos desde cero. Quien se los manda al mando es `manejar-hid.ts`. Puro.

// — Los efectos: once números por gatillo. El recorrido va en diez tramos, de suelto a fondo, y cada uno lleva una fuerza de 0 a 8 —
export type Efecto = readonly number[];
export const SUELTO: Efecto = [0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function porTramos(tipo: number, fuerzas: readonly number[], hz = 0): Efecto {
  let [tramos, bits] = [0, 0];
  fuerzas.forEach((f, i) => {
    const q = Math.min(8, Math.max(0, Math.round(f)));
    if (!q) return;
    tramos |= 1 << i;
    bits += (q - 1) * 8 ** i;
  });
  if (!tramos) return SUELTO;
  return [tipo, tramos & 255, tramos >> 8, bits % 256, Math.floor(bits / 256) % 256, Math.floor(bits / 65536) % 256, Math.floor(bits / 16777216) % 256, 0, 0, hz, 0];
}
/** Empuja contra el dedo. */
export const duro = (fuerzas: readonly number[]): Efecto => porTramos(0x21, fuerzas);
/** Tiembla desde ese tramo hasta el fondo, tantas veces por segundo. */
export const tiembla = (desde: number, fuerza: number, hz: number): Efecto => (hz > 0 ? porTramos(0x26, Array.from({ length: 10 }, (_, i) => (i < desde ? 0 : fuerza)), Math.round(hz)) : SUELTO);

/** Qué tan duro está cada tramo. Supuesto: sin probar en la mano. */
const FRENO = [0, 0, 1, 1, 2, 3, 4, 5, 6, 7];
const GAS = [0, 0, 0, 1, 1, 1, 1, 2, 2, 2];
const ABS_HZ = 11;
const PATINA_HZ = 38;

export interface LoQueSienten {
  abs: boolean;
  /** Lo rápido que patinan las ruedas que empujan, en m/s, y si van pisadas. */
  patinaMs: number;
  gas: number;
}
/** Qué hace cada gatillo ahora. */
export function efectos(e: LoQueSienten): { freno: Efecto; gas: Efecto } {
  const patina = e.gas > 0.15 && e.patinaMs > 1 ? Math.min(6, 2 + Math.floor(e.patinaMs / 2)) : 0;
  return { freno: e.abs ? tiembla(3, 6, ABS_HZ) : duro(FRENO), gas: patina ? tiembla(2, patina, PATINA_HZ) : duro(GAS) };
}

/** Lo que aguanta un aviso ya ido, en segundos: así no salta de uno a otro en cada cuadro. */
const AGUANTA_S = 0.15;
/** Recuerda el último aviso un momento. */
export class Gatillos {
  private abs = 0;
  private patina = 0;
  private patinaMs = 0;
  avanzar(dt: number, e: LoQueSienten): { freno: Efecto; gas: Efecto } {
    this.abs = e.abs ? AGUANTA_S : this.abs - dt;
    this.patina = e.patinaMs > 1 ? AGUANTA_S : this.patina - dt;
    if (e.patinaMs > 1 || this.patina <= 0) this.patinaMs = e.patinaMs;
    return efectos({ abs: this.abs > 0, patinaMs: this.patinaMs, gas: e.gas });
  }
}
