// Nodo `dibujo-caras` (D-143, D-144, F16 · BL-T16-DIBUJAR): los dibujos de una pieza dentro del grafo del vehículo. Cada cambio rehace la pieza desde su receta
// (`aplicarRasgos`) y devuelve un grafo nuevo para aplicarlo como UN paso de deshacer con nombre y medida; si no cabe, el motivo, y el grafo queda como estaba.
// También quita la receta de una pieza que se esculpió encima (sus dibujos ya son parte de la forma). Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import { MM_POR_M } from '../../contratos/malla';
import type { ContornoPendiente, FormaRasgo, Rasgo } from '../../contratos/rasgos';
import { nombreDeRasgo } from '../../contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { aplicarRasgos, rasgosVigentes, type FallaRasgos } from '../../catalogo/malla/rasgos';
import { conMedida } from '../../historial/nombres';
import type { BuscarDef } from '../../vehiculo/geometria';

/** Los dibujos que una pieza todavía deja cambiar (vacío si no tiene o si ya se fundieron con la forma). Pura. */
export function dibujosDe(p: Pick<PiezaColocada, 'malla' | 'rasgos'> | null | undefined): Rasgo[] {
  return (p && rasgosVigentes(p)?.lista) ?? [];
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
export function piezaConDibujos(p: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly Rasgo[]): PiezaDibujada | FallaRasgos {
  const r = aplicarRasgos(p, def, lista);
  if (!r.ok) return r;
  const { malla: _m, rasgos: _r, ...resto } = p;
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
 * Quita la receta de las piezas cuya malla cambió por otro camino (Malla, Pincel, Caja, un vértice movido): la forma se queda y los dibujos ya no se cambian uno
 * por uno (D-143). Se llama antes de aplicar, así va en el mismo paso y Deshacer los recupera. Sin nada que quitar, devuelve el mismo grafo. Pura.
 */
export function sinDibujosFundidos(g: GrafoVehiculo): GrafoVehiculo {
  if (!g.piezas.some((p) => p.rasgos && !rasgosVigentes(p))) return g;
  return {
    ...g,
    piezas: g.piezas.map((p) => {
      if (!p.rasgos || rasgosVigentes(p)) return p;
      const { rasgos: _fundidos, ...resto } = p;
      return resto;
    }),
  };
}

/** Cuántos dibujos se fundieron con la forma entre dos grafos (la pieza sigue, su malla cambió y su receta ya no está), y en qué piezas. Pura. */
export function dibujosFundidos(antes: GrafoVehiculo, despues: GrafoVehiculo): { cuantos: number; piezas: Uid[] } {
  const nuevas = new Map(despues.piezas.map((p) => [p.uid, p]));
  const r = { cuantos: 0, piezas: [] as Uid[] };
  for (const p of antes.piezas) {
    if (!p.rasgos) continue;
    const q = nuevas.get(p.uid);
    if (!q || q.malla === p.malla || !q.malla || dibujosDe(q).length) continue;
    const n = dibujosDe(p).length;
    if (n === 0) continue;
    r.cuantos += n;
    r.piezas.push(p.uid);
  }
  return r;
}

const num = (mm: number) => Math.round(mm);
/** «Hondo 50 mm», «Alto 60 mm» o «De lado a lado». Pura. */
export function textoHondo(r: Pick<Rasgo, 'hondoMm' | 'atravesar'>): string {
  return r.atravesar ? 'De lado a lado' : conMedida(r.hondoMm < 0 ? 'Alto' : 'Hondo', num(Math.abs(r.hondoMm)), 'mm');
}

/** La medida que nombra a una forma: «Ø 200 mm», «200 × 120 mm». Pura. */
export function textoMedida(f: FormaRasgo, m: { anchoMm: number; altoMm: number }): string {
  if (f.tipo === 'circulo' || (f.tipo === 'sello' && f.sello === 'tornillo')) return `Ø ${num(m.anchoMm)} mm`;
  if (f.tipo === 'sello' && f.sello === 'letra') return `Alto ${num(f.altoMm)} mm`;
  return `${num(m.anchoMm)} × ${num(m.altoMm)} mm`;
}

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
