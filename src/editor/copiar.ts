// Nodo `editor-construccion` (BL-VR-4): copiar, pegar y duplicar una pieza. Puro: se prueba en Node.
// Pegar no suelta la pieza en cualquier lado: la copia queda como candidata (el fantasma), con su forma, escultura, material y ajustes,
// y se engancha a un punto de unión como cualquier pieza nueva. Así nunca queda una copia suelta ni metida dentro de otra.
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import type { ExtrasPieza } from './candidata';

/** Lo que guarda el portapapeles del taller: el tipo, lo que la pieza lleva y su nombre en el catálogo para los avisos. */
export interface PiezaCopiada {
  tipo: string;
  extras: ExtrasPieza;
  /** «Bloque», «Rueda»… para «Bloque copiado». */
  nombre: string;
  /** El giro que tenía, en grados: la copia libre (fuera de la grilla) sale con este giro. */
  rotacion: [number, number, number];
}

const CAMPOS: readonly (keyof ExtrasPieza)[] = ['parametros', 'esculpido', 'material', 'motor', 'actuador', 'rueda'];

/** Lo que se lleva una copia de la pieza: solo los campos que tiene (sin uid, lugar, nombre ni soldadura). */
export function extrasDe(p: PiezaColocada): ExtrasPieza {
  const r: ExtrasPieza = {};
  for (const c of CAMPOS) {
    const v = p[c];
    if (v !== undefined) (r as Record<string, unknown>)[c] = structuredClone(v);
  }
  return r;
}

/** Copia la pieza `uid` del grafo, o da el motivo por el que no se puede. */
export function copiarPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: string | null | undefined): { ok: true; copia: PiezaCopiada } | { ok: false; motivo: string } {
  if (!uid) return { ok: false, motivo: 'elige una pieza o pon el cursor sobre ella' };
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
  const d = def(p.tipo);
  if (!d) return { ok: false, motivo: 'esa pieza no está en el catálogo' };
  return { ok: true, copia: { tipo: p.tipo, extras: extrasDe(p), nombre: d.nombre, rotacion: [...p.rotacion] } };
}

/** «Bloque copiado» o «Bloque copiado (escala 2 × 1 × 1, acero)»: qué se lleva la copia, para el aviso. */
export function textoCopia(c: PiezaCopiada): string {
  const partes: string[] = [];
  const e = c.extras.parametros?.escala;
  if (e && e.some((x) => x !== 1)) partes.push(`escala ${e.map((x) => String(Math.round(x * 100) / 100).replace('.', ',')).join(' × ')}`);
  if (c.extras.esculpido) partes.push('esculpida');
  if (c.extras.material) partes.push(c.extras.material);
  if (c.extras.motor) partes.push(`${c.extras.motor.cilindros.length} cilindro(s)`);
  if (c.extras.rueda) partes.push(`rueda de ${String(Math.round(c.extras.rueda.radioM * 200) / 2).replace('.', ',')} cm de radio`);
  return partes.length ? `${c.nombre} copiado (${partes.join(', ')})` : `${c.nombre} copiado`;
}
