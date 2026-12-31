// Nodo `materiales-estudio` (F20, D-191, `AspectoEstudio.md`): de qué color y con qué acabado se ve una pieza. Los colores viven en `src/estilo/tokens.css` (`--pieza-color-…`).
import { Color } from 'three';
import { acabadoBienFormado, colorBienFormado, type IdAcabadoPieza, type IdColorPieza } from '../../contratos/aspecto';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { papelDeTipo } from '../../contratos/motor-chico';

/** Los acabados que se dibujan: los que se eligen y el vidrio, que lo trae la pieza. */
export type AcabadoDibujado = IdAcabadoPieza | 'vidrio';

export interface MedidasDeAcabado {
  metalness: number;
  roughness: number;
  clearcoat?: number;
  opacidad?: number;
}

export const ACABADOS_ESTUDIO: Record<AcabadoDibujado, MedidasDeAcabado> = {
  metal: { metalness: 0.88, roughness: 0.36 },
  pintura: { metalness: 0.1, roughness: 0.34, clearcoat: 0.35 },
  plastico: { metalness: 0, roughness: 0.55 },
  goma: { metalness: 0, roughness: 0.93 },
  vidrio: { metalness: 0, roughness: 0.06, opacidad: 0.32 },
};

/** Sin hoja de estilos (Node): los mismos valores que `tokens.css`. */
const RESPALDO: Record<IdColorPieza, string> = {
  aluminio: '#c7ccd1',
  acero: '#7d868e',
  negro: '#23272b',
  rojo: '#c63f2e',
  naranja: '#e06f2a',
  amarillo: '#f2b705',
  verde: '#3f7d4e',
  turquesa: '#2a8a96',
  azul: '#3f5f86',
  morado: '#5b4fc4',
  arena: '#d8cfc0',
  blanco: '#f3f5f6',
};

export const tokenDeColor = (id: IdColorPieza): string => `--pieza-color-${id}`;

const leidos = new Map<IdColorPieza, Color>();

/** El color de la paleta. No se cambia: quien lo tiñe lo copia. */
export function colorDePaleta(id: IdColorPieza): Readonly<Color> {
  let c = leidos.get(id);
  if (!c) {
    const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(tokenDeColor(id)).trim();
    leidos.set(id, (c = new Color(v || RESPALDO[id])));
  }
  return c;
}

type SuAspecto = Pick<PiezaColocada, 'tipo' | 'material' | 'color' | 'acabado'>;

const DE_MATERIAL: Record<string, { color: IdColorPieza; acabado: IdAcabadoPieza }> = {
  aluminio: { color: 'aluminio', acabado: 'metal' },
  acero: { color: 'acero', acabado: 'metal' },
  madera: { color: 'arena', acabado: 'plastico' },
  fibra: { color: 'negro', acabado: 'pintura' },
};

/**
 * ¿El color de esta pieza dice qué papel hace? Las del motor chico y las de la transmisión: el de cada una enseña a armarlas, y una caja armada pinta encima lo fijo y lo suelto. Conservan el
 * suyo de fábrica; el acabado sí es el de su material.
 */
export const conColorDePapel = (def: DefinicionPieza): boolean => papelDeTipo(def.id) !== null || !!def.piezaTransmision;

/** El acabado con que sale de fábrica: el de su material. */
export function acabadoDeFabrica(def: DefinicionPieza | undefined, p?: Pick<PiezaColocada, 'material'>): IdAcabadoPieza {
  if (def?.categoria === 'rueda') return 'goma';
  return DE_MATERIAL[p?.material ?? def?.material ?? '']?.acabado ?? 'plastico';
}

/** El color de fábrica, si es uno de la paleta: el de su material. null: lleva el de su papel. */
export function colorDeFabrica(def: DefinicionPieza | undefined, p?: Pick<PiezaColocada, 'material'>): IdColorPieza | null {
  if (!def || conColorDePapel(def)) return null;
  if (def.categoria === 'rueda') return 'negro';
  return DE_MATERIAL[p?.material ?? def.material ?? '']?.color ?? 'arena';
}

/** El color elegido, o null si no se eligió ninguno o no es de la paleta. */
export const colorElegido = (p: Pick<PiezaColocada, 'color'>): IdColorPieza | null => (colorBienFormado(p.color) ? p.color : null);

export const acabadoDePieza = (def: DefinicionPieza | undefined, p: Pick<SuAspecto, 'material' | 'acabado'>): IdAcabadoPieza => (acabadoBienFormado(p.acabado) ? p.acabado : acabadoDeFabrica(def, p));

/** El color de la paleta con que se ve en el taller; null si es el de su papel. */
export const colorDePiezaEnEstudio = (def: DefinicionPieza | undefined, p: Pick<SuAspecto, 'material' | 'color'>): IdColorPieza | null => colorElegido(p) ?? colorDeFabrica(def, p);
