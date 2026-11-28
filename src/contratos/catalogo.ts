// Contrato del nodo `catalogo-piezas` (MAPA.md): la tabla versionada de definiciones de pieza.
import type { Vec3 } from './comunes';

export const VERSION_CATALOGO = 1;

export type CategoriaPieza =
  | 'estructura'
  | 'rueda'
  | 'motor'
  | 'ala'
  | 'propulsor'
  | 'bateria'
  | 'generador'
  | 'cable'
  | 'control'
  | 'rueda-tren';

/** La acción que acepta la pieza (lo que `manejo-vehiculo` le puede ordenar). */
export type AccionPieza = 'girar' | 'empujar' | 'frenar' | 'ninguna';

export type TipoUnion = 'fija' | 'bisagra';

/** Forma del collider en el marco local de la pieza, con escala 1. Los cilindros van a lo largo del eje dado. */
export type FormaCollider =
  | { tipo: 'caja'; medidas: Vec3 }
  | { tipo: 'cilindro'; radio: number; alto: number; eje: 'x' | 'y' | 'z' }
  | { tipo: 'esfera'; radio: number };

/** Punto donde otra pieza puede unirse. `normal` apunta hacia afuera de la pieza. */
export interface PuntoUnion {
  id: string;
  posicion: Vec3;
  normal: Vec3;
  /** Qué tipos de unión admite este punto. */
  tipos: TipoUnion[];
}

/** Un stat propio de la pieza. Toda cifra lleva unidad (RD-10). */
export interface StatPieza {
  clave: string;
  nombre: string;
  valor: number;
  unidad: string;
}

/**
 * Masa: fija en kg, o paramétrica (D-19): volumen del collider escalado × densidad.
 * Los rangos dicen hasta dónde se puede ajustar cada parámetro (`piezas-parametricas`).
 */
export type MasaPieza =
  | { modo: 'fija'; kg: number }
  | {
      modo: 'parametrica';
      densidadKgM3: number;
      rangos: { escala: [number, number]; densidadKgM3: [number, number]; ahusado: [number, number] };
    };

/** Energía en W (D-7). Una batería declara también su capacidad en Wh. */
export interface EnergiaPieza {
  produccionW: number;
  consumoW: number;
  /** Solo baterías: energía almacenada en Wh. 0 en el resto. */
  capacidadWh: number;
}

export interface DefinicionPieza {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: CategoriaPieza;
  masa: MasaPieza;
  collider: FormaCollider;
  puntosUnion: PuntoUnion[];
  /** Como mucho 3 (RD-10). */
  stats: StatPieza[];
  energia: EnergiaPieza;
  accion: AccionPieza;
}

export interface CatalogoPiezas {
  version: number;
  piezas: DefinicionPieza[];
}

export interface ErrorCatalogo {
  piezaId: string;
  motivo: string;
}

export type ResultadoCatalogo =
  | { ok: true; catalogo: CatalogoPiezas; porId: Map<string, DefinicionPieza> }
  | { ok: false; errores: ErrorCatalogo[] };

export const MAX_STATS_POR_PIEZA = 3;

/** Errores de una sola definición (vacío si es válida). */
export function erroresDePieza(p: DefinicionPieza): string[] {
  const errores: string[] = [];
  if (!p.id) errores.push('sin id');
  if (p.stats.length > MAX_STATS_POR_PIEZA) errores.push(`tiene ${p.stats.length} stats; el máximo es ${MAX_STATS_POR_PIEZA}`);
  if (p.puntosUnion.length === 0) errores.push('no tiene puntos de unión');
  for (const s of p.stats) {
    if (!s.unidad || !s.unidad.trim()) errores.push(`el stat «${s.clave}» no tiene unidad`);
  }
  if (p.masa.modo === 'fija' && !(p.masa.kg > 0)) errores.push('masa fija no positiva');
  if (p.masa.modo === 'parametrica' && !(p.masa.densidadKgM3 > 0)) errores.push('densidad no positiva');
  return errores;
}

/**
 * Valida el catálogo al cargarlo (Fallos de `catalogo-piezas`): una definición con más de 3 stats,
 * sin puntos de unión o con un stat sin unidad se rechaza con el id de la pieza.
 * Si hay un solo error, no entra ninguna pieza: el catálogo no entra a medias.
 */
export function validarCatalogo(catalogo: CatalogoPiezas): ResultadoCatalogo {
  const errores: ErrorCatalogo[] = [];
  const porId = new Map<string, DefinicionPieza>();
  for (const p of catalogo.piezas) {
    for (const motivo of erroresDePieza(p)) errores.push({ piezaId: p.id || '(sin id)', motivo });
    if (porId.has(p.id)) errores.push({ piezaId: p.id, motivo: 'id repetido' });
    porId.set(p.id, p);
  }
  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, catalogo, porId };
}
