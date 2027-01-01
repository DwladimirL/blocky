// Nodo `entrada-controles` · «Manejar» (F21): el mando. Qué botón hace cada cosa, cómo se llama en el que está conectado, y lo que la palanca le pide al volante. Puro: recibe lo que da el navegador.
import type { ModoManejo } from './manejar';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** El número de cada botón en la disposición «standard» del navegador. */
export const BOTON = { nitro: 0, carroceria: 1, mano: 2, vista: 3, bajar: 4, subir: 5, freno: 6, gas: 7, volver: 8, ajustes: 9, ayuda: 12, manejo: 13 } as const;
export type BotonMando = keyof typeof BOTON;

/** Cómo vienen marcados los botones: con figuras (los dos modelos solo cambian en los del centro) o con letras. */
type Marcas = 'figuras-nuevo' | 'figuras' | 'letras';
const CRUCETA = { 12: 'Cruceta ↑', 13: 'Cruceta ↓' } as const;
const FIGURAS = { 0: '✕', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', ...CRUCETA } as const;
const NOMBRES: Record<Marcas, Readonly<Record<(typeof BOTON)[BotonMando], string>>> = {
  'figuras-nuevo': { ...FIGURAS, 8: 'Crear', 9: 'Opciones' },
  figuras: { ...FIGURAS, 8: 'SHARE', 9: 'OPTIONS' },
  letras: { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'Vista', 9: 'Menú', ...CRUCETA },
};
/** El navegador escribe el fabricante y el modelo del mando en su `id`, cada uno a su manera: «… Vendor: 054c Product: 0ce6», «054c-0ce6-…» o solo el nombre. */
export function marcasDe(id: string): Marcas {
  if (/dualsense|(?:054c\D+|product: )(?:0ce6|0df2)/i.test(id)) return 'figuras-nuevo';
  return /dualshock|054c/i.test(id) ? 'figuras' : 'letras';
}
/** Cómo se llama ese botón en el mando conectado. */
export const nombreBoton = (id: string, b: BotonMando): string => NOMBRES[marcasDe(id)][BOTON[b]];

/**
 * La palanca. `holgura`: quieta nunca marca 0 justo, y esto no cuenta; `tope`: gastada no llega a 1. `calmaS`: lo que tarda en llegar, que se come el pulso del pulgar.
 * `toma`: desde cuánto le quita el carro al teclado, para que una palanca floja no lo haga.
 * En «Directo» llega casi como viene (`curva`). En «Piloto», lo que se empuja es lo que jala la curva, a 60 y a 200 km/h: rápido, un pelo de volante ya dobla fuerte, así que cerca del centro gira
 * menos cuanto más corre el carro (a `mitadKmh`, la mitad), y lo que falta entra al final del recorrido (`final`).
 */
export const PALANCA = { holgura: 0.035, tope: 0.97, toma: 0.2, calmaS: 0.045, curva: 1.45, mitadKmh: 50, crece: 1.5, final: 4 };
/** Lo que corre el dedo → lo que gira el volante: de −1 (derecha) a 1 (izquierda). */
export function palanca(x: number, modo: ModoManejo, kmh: number): number {
  const P = PALANCA;
  const a = limita((Math.abs(x) - P.holgura) / (P.tope - P.holgura), 0, 1);
  if (!a) return 0;
  const centro = 1 / (1 + (Math.max(0, kmh) / P.mitadKmh) ** P.crece);
  return -Math.sign(x) * (modo === 'directo' ? a ** P.curva : centro * a + (1 - centro) * a ** P.final);
}
/** Un gatillo: el primer pelo no cuenta, y a fondo es a fondo aunque le falte un poco. */
export const gatillo = (v: number): number => limita((v - 0.03) / 0.94, 0, 1);

/** El primer mando que se entiende: conectado y con la disposición «standard». */
export const mandoDe = (l: readonly (Gamepad | null)[]): Gamepad | null => [...l].find((x) => x?.connected && x.mapping === 'standard' && x.buttons.length > 9) ?? null;
