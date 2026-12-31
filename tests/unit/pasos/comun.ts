// Lo que comparten las pruebas de los pasos: un bloque, dibujos en su tapa y atajos para rehacer.
import { expect } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { referenciasAAristas, referenciasACaras, rehacerPasos, type OpcionesRehacer, type ResultadoLista, type ResultadoRehacer } from '../../../src/catalogo/malla/pasos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { IdArista, MallaPieza } from '../../../src/contratos/malla';
import { aristasDeMalla, normalDeCara, validarMalla } from '../../../src/contratos/malla';
import type { PasoPieza, PatronRepetir } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import { BLOQUE, caraHacia, rasgo } from '../rasgos-f16/comun';

export { BLOQUE, caraHacia, rasgo };
export const TAPA = caraHacia(BLOQUE, [0, 1, 0]);

export const agujero = (id: string, radioMm: number, centroMm: [number, number] = [0, 0], hondoMm = 40, extra: { atravesar?: true } = {}): PasoPieza => ({ id, tipo: 'dibujo', rasgo: rasgo(TAPA, id, { tipo: 'circulo', radioMm }, hondoMm, centroMm, extra) });
export const CINCO: PatronRepetir = { clase: 'circulo', centroMm: [0, 0, 0], eje: [0, 1, 0], cantidad: 5 };

export type Rehecha = Extract<ResultadoRehacer, { ok: true }>;
export function rehecha(lista: readonly PasoPieza[], o: OpcionesRehacer = {}, base: MallaPieza = BLOQUE): Rehecha {
  const r = rehacerPasos(base, lista, o);
  if (!r.ok) throw new Error(`${r.paso}: ${r.motivo}`);
  expect(validarMalla(r.malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA })).toMatchObject({ ok: true });
  return r;
}
export const huella = (lista: readonly PasoPieza[], o: OpcionesRehacer = {}, base: MallaPieza = BLOQUE): string => huellaDeMalla(rehecha(lista, o, base).malla);
export const estado = (r: Rehecha, id: string) => r.estados.find((e) => e.id === id);
export function listo(r: ResultadoLista): PasoPieza[] {
  if (!r.ok) throw new Error(r.motivo);
  return r.lista;
}

/** Las caras de la malla que miran hacia `n` con todos sus puntos a `mm` del centro. */
export function carasA(m: MallaPieza, n: Vec3, mm: number): number[] {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  const punto = (p: readonly number[]) => p[0]! * n[0] + p[1]! * n[1] + p[2]! * n[2];
  return m.caras.filter((c) => c.v.every((i) => Math.abs(punto(pos.get(i)!) - mm) < 0.6) && punto(normalDeCara(m, c.id)!) > 0.99).map((c) => c.id);
}
/** Las aristas con sus dos puntas donde dice `f`. */
export function aristasEn(m: MallaPieza, f: (p: readonly number[]) => boolean): IdArista[] {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  return aristasDeMalla(m).filter((a) => f(pos.get(a.a)!) && f(pos.get(a.b)!)).map((a) => a.id);
}
export const refCaras = (lista: readonly PasoPieza[], n: Vec3, mm: number, base: MallaPieza = BLOQUE) => {
  const r = referenciasACaras(base, lista, carasA(lista.length ? rehecha(lista, {}, base).malla : base, n, mm));
  if (!r?.length) throw new Error('no hay cara');
  return r;
};
export const refAristas = (lista: readonly PasoPieza[], f: (p: readonly number[]) => boolean) => {
  const r = referenciasAAristas(BLOQUE, lista, aristasEn(lista.length ? rehecha(lista).malla : BLOQUE, f));
  if (!r?.length) throw new Error('no hay borde');
  return r;
};
