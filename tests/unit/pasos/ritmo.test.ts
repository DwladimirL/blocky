// Ritmo (F23): rehacer de cero, en Node y sin convexos, una pieza pegada al tope de triángulos tarda 100 ms o menos (p90). Con cortes y extrusiones entre los dibujos cada tanda se valida aparte y de
// cero pasa de ahí; lo que se nota al editar es cambiar un paso con lo de antes en la caché, y eso sí cabe. En el iPad está sin medir.
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { CachePasos, rehacerPasos } from '../../../src/catalogo/malla/pasos';
import type { PasoPieza } from '../../../src/contratos/pasos';
import { agujero, BLOQUE, refCaras, rehecha } from './comun';

const TOPE_MS = 100;
const VECES = 30;
const dibujos = (n: number, desde = 0): PasoPieza[] => Array.from({ length: n }, (_, k) => k + desde).map((i) => agujero(`r${i + 1}`, 14, [-180 + (i % 6) * 72, -180 + Math.floor(i / 6) * 72], 30));
const corte = (id: string, x: number): PasoPieza => ({ id, tipo: 'corte', puntoMm: [x, 0, 0], normal: [1, 0, 0] });
const extruir: PasoPieza = { id: 'e1', tipo: 'extruir', caras: refCaras([], [-1, 0, 0], 250), distanciaMm: 40 };

/** El p90 de rehacer, después de unas vueltas para calentar. */
function p90(rehacer: (vuelta: number) => void): number {
  const ms: number[] = [];
  for (let i = 0; i < VECES + 5; i++) {
    const t = performance.now();
    rehacer(i);
    if (i >= 5) ms.push(performance.now() - t);
  }
  return ms.sort((a, b) => a - b)[Math.ceil(VECES * 0.9) - 1]!;
}

describe('ritmo en el tope de triángulos', () => {
  it('de cero, con 23 agujeros', () => {
    const lista = dibujos(23);
    expect(rehecha(lista).triangulos).toBeGreaterThan(TOPE_TRIANGULOS_MALLA * 0.95);
    expect(p90(() => void rehacerPasos(BLOQUE, lista))).toBeLessThanOrEqual(TOPE_MS);
  });
  it('cambiar el último paso de una lista mezclada, con caché', () => {
    const antes = [...dibujos(8), corte('c1', 245), ...dibujos(8, 8), extruir, ...dibujos(5, 16)];
    const cache = new CachePasos();
    expect(rehecha(antes, { cache }).triangulos).toBeGreaterThan(TOPE_TRIANGULOS_MALLA * 0.85);
    expect(rehecha([...antes, corte('c2', 205)]).estados.every((e) => e.estado === 'bien')).toBe(true);
    expect(p90((i) => void rehacerPasos(BLOQUE, [...antes, corte('c2', 240 - i)], { cache }))).toBeLessThanOrEqual(TOPE_MS);
  });
});
