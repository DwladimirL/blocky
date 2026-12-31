// Lo que comparten las pruebas de girar, repetir y vaciar: el plano de frente, perfiles y piezas de prueba.
import { expect } from 'vitest';
import { girarPerfil, type PedidoGirarPerfil } from '../../../src/catalogo/malla/operaciones/girar';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import type { MallaPieza, ResultadoOperacion } from '../../../src/contratos/malla';
import { validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PuntoCara } from '../../../src/contratos/rasgos';

export const FRENTE: PedidoGirarPerfil['plano'] = { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] };
export const EJE_Y: PedidoGirarPerfil['eje'] = { puntoMm: [0, 0], direccion: [0, 1] };
export const giro = (perfilMm: PuntoCara[], extra: Partial<PedidoGirarPerfil> = {}): PedidoGirarPerfil => ({ plano: FRENTE, eje: EJE_Y, perfilMm, ...extra });

export const CILINDRO: PuntoCara[] = [[0, 0], [100, 0], [100, 150], [0, 150]];
export const ANILLO: PuntoCara[] = [[120, 0], [200, 0], [200, 100], [120, 100]];
export const RIN: PuntoCara[] = [[40, -60], [60, -60], [60, -20], [180, -10], [180, -80], [200, -80], [200, 80], [180, 80], [180, 10], [60, 20], [60, 60], [40, 60]];

/** La malla de un resultado que tiene que salir: válida, dentro del tope y sin convexos viejos. */
export function sale(r: ResultadoOperacion): MallaPieza {
  if (!r.ok) throw new Error(r.motivo);
  expect(validarMalla(r.malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA })).toMatchObject({ ok: true });
  expect(r.malla.convexos).toBeUndefined();
  return r.malla;
}
export const girado = (perfilMm: PuntoCara[], extra: Partial<PedidoGirarPerfil> = {}): MallaPieza => sale(girarPerfil(giro(perfilMm, extra)));

/** El volumen a menos de `pct` % del exacto. */
export function volumenCerca(m: MallaPieza, exacto: number, pct: number): void {
  expect(Math.abs(volumenMallaMm3(m) / exacto - 1) * 100).toBeLessThan(pct);
}
/** Las caras con todos sus vértices en un plano perpendicular a un eje. */
export function carasEn(m: MallaPieza, eje: 0 | 1 | 2, mm: number): number[] {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  return m.caras.filter((c) => c.v.every((i) => pos.get(i)![eje] === mm)).map((c) => c.id);
}
