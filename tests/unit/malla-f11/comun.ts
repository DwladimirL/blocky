// Ayudas de las pruebas de BL-T11-MALLA: el catálogo real y piezas esculpidas de prueba (con puntos, huecos y corte).
import { cargarCatalogo } from '../../../src/catalogo';
import { conPuntoEnCara, conPuntoSumado, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { Esculpido, Hueco, PiezaColocada } from '../../../src/contratos/vehiculo';

export const CATALOGO = cargarCatalogo();
export const def = (id: string): DefinicionPieza => CATALOGO.obtener(id)!;
export const BLOQUE = def('bloque');

export const pieza = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

const base = (): Esculpido => esculpidoInicial(BLOQUE);
const conHueco = (h: Hueco): Esculpido => ({ ...base(), huecos: [h] });

/** Un Bloque esculpido con 6 puntos movidos o sumados: v7 y v1 movidos, dos sumados en aristas y dos libres en caras. */
export function esculpidoSeisPuntos(): Esculpido {
  let e = base();
  e = { ...e, puntos: e.puntos.map((q) => (q.id === 'v7' ? { ...q, posicion: [0.35, 0.3, 0.3] } : q.id === 'v1' ? { ...q, posicion: [-0.25, -0.25, 0.3] } : q)) };
  e = conPuntoSumado(e, ['v4', 'v5'])!.esculpido;
  e = conPuntoSumado(e, ['v0', 'v2'])!.esculpido;
  e = conPuntoEnCara(e, 'y-', [0.05, -0.25, 0.05])!.esculpido;
  e = conPuntoEnCara(e, 'x-', [-0.25, 0.05, -0.05])!.esculpido;
  return e;
}

/** Piezas esculpidas o cortadas de prueba. */
export const ESCULPIDOS: Record<string, () => Esculpido> = {
  seisPuntos: esculpidoSeisPuntos,
  huecoPasante: () => conHueco({ id: 'h1', tipo: 'caja', posicion: [0, 0, 0], medidas: [0.2, 0.2, 0.54] }),
  huecoCilindro: () => conHueco({ id: 'h1', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.08, largo: 0.54, eje: 'z' }),
  huecoCiego: () => conHueco({ id: 'h1', tipo: 'caja', posicion: [0, 0.2, 0], medidas: [0.2, 0.2, 0.2] }),
  enL: () => conHueco({ id: 'h1', tipo: 'caja', posicion: [0.15, 0.15, 0], medidas: [0.3, 0.3, 0.6] }),
  cortada: () => conHueco({ id: 'c1', tipo: 'corte', posicion: [0, 0.125, 0], normal: [0, 1, 0] }),
  cortadaInclinada: () => conHueco({ id: 'c1', tipo: 'corte', posicion: [0, 0.1, 0], normal: [0.6, 0.8, 0] }),
};
