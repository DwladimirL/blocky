// Nodo `dibujo-caras` (D-143, D-144, F16 · BL-T16-DIBUJAR): los dibujos de una pieza dentro del grafo del vehículo. Cada cambio rehace la pieza desde su receta
// (`aplicarRasgos`) y devuelve un grafo nuevo para aplicarlo como UN paso de deshacer con nombre y medida; si no cabe, el motivo, y el grafo queda como estaba.
// También quita la receta de una pieza que se esculpió encima (sus dibujos ya son parte de la forma). Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import { MM_POR_M } from '../../contratos/malla';
import { pasosDePieza, type PasoPieza } from '../../contratos/pasos';
import type { ContornoPendiente, FormaRasgo, Rasgo } from '../../contratos/rasgos';
import { nombreDeRasgo } from '../../contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { insertarPaso, ponerDibujos, quitarPaso } from '../../catalogo/malla/pasos';
import { aplicarRasgos, rasgosVigentes, type FallaRasgos } from '../../catalogo/malla/rasgos';
import { conMedida } from '../../historial/nombres';
import type { BuscarDef } from '../../vehiculo/geometria';
import { nombreDePaso, piezaConLista } from '../pasos';
import { textoHondo, textoMedida } from './medida';

/** Lo que hace falta de una pieza para leer sus dibujos. */
export type ConDibujos = Pick<PiezaColocada, 'malla' | 'rasgos' | 'pasos'>;

/** Los dibujos que una pieza todavía deja cambiar (vacío si no tiene o si ya se fundieron con la forma). De una con pasos (F23), los de sus pasos encendidos. Pura. */
export function dibujosDe(p: ConDibujos | null | undefined): Rasgo[] {
  if (p?.pasos) return pasosDePieza(p)?.lista.flatMap((x) => (x.tipo === 'dibujo' && !x.apagado ? [x.rasgo] : [])) ?? [];
  return (p && rasgosVigentes(p)?.lista) ?? [];
}

const vistos = new WeakMap<object, { malla: unknown; rasgos: unknown; pasos: unknown; lista: Rasgo[] }>();
/** Como `dibujosDe`, para una pieza del vehículo, que nunca se cambia por dentro: se pregunta en cada cuadro y comprobar la huella de su malla cuesta. */
export function dibujosALaVista(p: ConDibujos | null | undefined): Rasgo[] {
  if (!p) return [];
  const v = vistos.get(p);
  if (v && v.malla === p.malla && v.rasgos === p.rasgos && v.pasos === p.pasos) return v.lista;
  const lista = dibujosDe(p);
  vistos.set(p, { malla: p.malla, rasgos: p.rasgos, pasos: p.pasos, lista });
  return lista;
}

/** Los pasos con esa lista de dibujos: los que cambiaron, los que ya no están y los nuevos, al final. Los apagados siguen ahí. Pura. */
export function pasosConDibujos(lista: readonly PasoPieza[], dibujos: readonly Rasgo[]): { ok: true; lista: PasoPieza[] } | FallaRasgos {
  const quedan = new Set(dibujos.map((r) => r.id));
  const estan = new Set(lista.map((p) => p.id));
  const no = (motivo: string, otro?: string): FallaRasgos => ({ ok: false, motivo: otro === undefined ? motivo : `${motivo}: ${nombreDePaso(lista, otro)}. Quita o apaga primero ese paso` });
  let nueva: PasoPieza[] = [...lista];
  for (const p of lista) {
    if (p.tipo !== 'dibujo' || p.apagado || quedan.has(p.id)) continue;
    const r = quitarPaso(nueva, p.id);
    if (!r.ok) return no(r.motivo, r.otro);
    nueva = r.lista;
  }
  const r = ponerDibujos(nueva, dibujos);
  if (!r.ok) return no(r.motivo);
  nueva = r.lista;
  for (const rasgo of dibujos) {
    if (estan.has(rasgo.id)) continue;
    const x = insertarPaso(nueva, { id: rasgo.id, tipo: 'dibujo', rasgo }, nueva.at(-1)?.id ?? null);
    if (!x.ok) return no(x.motivo);
    nueva = x.lista;
  }
  return { ok: true, lista: nueva };
}

export interface PiezaDibujada {
  ok: true;
  pieza: PiezaColocada;
  /** El primer dibujo de una pieza que no tenía malla. */
  pasoAMalla: boolean;
  /** El choque se calcula después, fuera del cuadro. */
  faltaChoque: boolean;
  /** Los que se salen de su cara. */
  seSalen: string[];
  volumenMm3: number;
  triangulos: number;
}

/** La pieza con esa lista de dibujos, o por qué no. No cambia la pieza de entrada. Pura. */
export function piezaConDibujos(p: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly Rasgo[], o: { probar?: boolean } = {}): PiezaDibujada | FallaRasgos {
  const suyos = p.pasos && pasosDePieza(p);
  if (suyos) {
    const l = pasosConDibujos(suyos.lista, lista);
    if (!l.ok) return l;
    const q = piezaConLista(p, def, l.lista, { conChoque: !o.probar, sinCulpable: o.probar === true });
    if (!q.ok) return { ok: false, motivo: q.motivo, ...(q.paso !== undefined ? { rasgo: q.paso } : {}), ...(q.rechazo ? { rechazo: q.rechazo } : {}) };
    return { ok: true, pieza: q.pieza, pasoAMalla: false, faltaChoque: q.faltaChoque, seSalen: [], volumenMm3: q.volumenMm3, triangulos: q.triangulos };
  }
  const r = aplicarRasgos(p, def, lista, { sinCulpable: o.probar === true });
  if (!r.ok) return r;
  const { malla: _m, rasgos: _r, pasos: _p, ...resto } = p;
  const pieza: PiezaColocada = { ...structuredClone(resto), ...(r.malla ? { malla: r.malla } : {}), ...(r.rasgos ? { rasgos: r.rasgos } : {}) };
  return { ok: true, pieza, pasoAMalla: r.pasoAMalla === true, faltaChoque: r.faltaChoque, seSalen: r.porCsg, volumenMm3: r.volumenMm3, triangulos: r.triangulos };
}

/** El grafo con esa lista de dibujos en la pieza `uid`. Pura. */
export function grafoConDibujos(g: GrafoVehiculo, def: BuscarDef, uid: Uid, lista: readonly Rasgo[]): (PiezaDibujada & { grafo: GrafoVehiculo }) | FallaRasgos {
  const p = g.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
  const r = piezaConDibujos(p, def(p.tipo), lista);
  if (!r.ok) return r;
  return { ...r, grafo: { ...g, piezas: g.piezas.map((x) => (x.uid === uid ? r.pieza : x)) } };
}

/** El dibujo con su primer hondo: deja de ser un borrador. Pura. */
export function conHondo(c: ContornoPendiente, hondoMm: number, atravesar = false): Rasgo {
  return { ...structuredClone(c), hondoMm, ...(atravesar && hondoMm > 0 ? { atravesar: true as const } : {}) };
}

/**
 * Quita la receta (los dibujos, o los pasos de F23) de las piezas cuya malla cambió por otro camino (Malla, Pincel, Caja, un vértice movido): la forma se queda y los dibujos ya no se cambian uno
 * por uno (D-143). Se llama antes de aplicar, así va en el mismo paso y Deshacer los recupera. Sin nada que quitar, devuelve el mismo grafo. Pura.
 */
export function sinDibujosFundidos(g: GrafoVehiculo): GrafoVehiculo {
  const sobra = (p: PiezaColocada) => (p.rasgos !== undefined || p.pasos !== undefined) && !pasosDePieza(p);
  if (!g.piezas.some(sobra)) return g;
  return {
    ...g,
    piezas: g.piezas.map((p) => {
      if (!sobra(p)) return p;
      const { rasgos: _fundidos, pasos: _juntos, ...resto } = p;
      return resto;
    }),
  };
}

/** Cuántos dibujos, o pasos, se juntaron con la forma entre dos grafos (la pieza sigue, su malla cambió y su receta ya no está), y en qué piezas. Pura. */
export function dibujosFundidos(antes: GrafoVehiculo, despues: GrafoVehiculo): { cuantos: number; piezas: Uid[] } {
  const nuevas = new Map(despues.piezas.map((p) => [p.uid, p]));
  const r = { cuantos: 0, piezas: [] as Uid[] };
  for (const p of antes.piezas) {
    if (!p.rasgos && !p.pasos) continue;
    const q = nuevas.get(p.uid);
    if (!q || q.malla === p.malla || !q.malla || q.rasgos || q.pasos) continue;
    const n = pasosDePieza(p)?.lista.length ?? 0;
    if (n === 0) continue;
    r.cuantos += n;
    r.piezas.push(p.uid);
  }
  return r;
}

const num = (mm: number) => Math.round(mm);
export { textoHondo, textoMedida };

export type ClaseCambio = 'hondo' | 'mover' | 'tamano' | 'giro' | 'forma' | 'borrar' | 'atravesar';

/** El nombre del paso en el historial, con su medida: «Hundir Círculo 1 50 mm», «Mover Círculo 1 125 mm», «Girar Letra 1 15°». Pura. */
export function nombrePasoDibujo(clase: ClaseCambio, lista: readonly Rasgo[], antes: Rasgo | null, despues: Rasgo | null, medida: (f: FormaRasgo) => { anchoMm: number; altoMm: number }): string {
  const r = despues ?? antes;
  if (!r) return 'Dibujo';
  const n = nombreDeRasgo(lista, r.id);
  switch (clase) {
    case 'borrar':
      return `Borrar ${n}`;
    case 'atravesar':
    case 'hondo':
      if (r.atravesar) return `${n} de lado a lado`;
      return conMedida(`${r.hondoMm < 0 ? 'Levantar' : 'Hundir'} ${n}`, num(Math.abs(r.hondoMm)), 'mm');
    case 'mover':
      return conMedida(`Mover ${n}`, antes ? num(Math.hypot(r.centroMm[0] - antes.centroMm[0], r.centroMm[1] - antes.centroMm[1])) : 0, 'mm');
    case 'giro':
      return `Girar ${n} ${String(num(r.giroGrados - (antes?.giroGrados ?? 0))).replace('-', '−')}°`;
    case 'tamano':
      return `Tamaño de ${n} ${textoMedida(r.forma, medida(r.forma))}`;
    case 'forma':
      return `Cambiar ${n}`;
  }
}

/** m³ de unos mm³. Pura. */
export const m3DeMm3 = (mm3: number) => mm3 / MM_POR_M ** 3;
