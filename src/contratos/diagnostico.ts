// Contrato del nodo `diagnostico-fallas` (MAPA.md, D-35, D-45): qué piezas se marcan en amarillo o rojo y quién es el causante principal.
// Fallar no rompe nada (D-17): se ve con colores y con el causante resaltado.

/** Desde esta fracción de uso una pieza se marca en amarillo (D-35). En 1 o más, rojo. */
export const UMBRAL_AMARILLO = 0.8;

export type NivelMarca = 'amarillo' | 'rojo';

/** Una pieza marcada. `uso` es la fracción de su capacidad que se usa (o de lo que necesita): 0,9 = 90 %, 1,5 = se le pide el 150 %. */
export interface PiezaMarcada {
  uid: string;
  nivel: NivelMarca;
  uso: number;
  /** Una línea para la pantalla, con cifra y unidad. */
  motivo: string;
}

/**
 * Un recurso que no alcanza (D-45): lo que se pide contra lo que hay, en la misma `unidad`.
 * Es la versión ancha del `DeficitRecurso` que exporta `src/diagnostico/falta-fuerza.ts` (D-36, solo `par` en N·m): aquella sigue siendo asignable a esta.
 */
export interface DeficitRecurso {
  recurso: 'par' | 'energia' | 'combustible' | 'fuerza-actuador';
  pedido: number;
  disponible: number;
  unidad: string;
}

/** El causante principal (D-45): la pieza más pasada de su capacidad (`uid`) o el mayor déficit (`deficit`), o los dos. */
export interface Causante {
  uid?: string;
  deficit?: DeficitRecurso;
  motivo: string;
}

/** El diagnóstico de un paso. `causantes` trae uno, o dos si empatan (D-45); vacío si nada falla. */
export interface Diagnostico {
  marcadas: PiezaMarcada[];
  causantes: Causante[];
}

/** El nivel de una pieza según su uso: null por debajo de `UMBRAL_AMARILLO`, amarillo hasta 1 y rojo desde 1. */
export function nivelDeUso(uso: number): NivelMarca | null {
  if (!Number.isFinite(uso) || uso < UMBRAL_AMARILLO) return null;
  return uso >= 1 ? 'rojo' : 'amarillo';
}

/**
 * Cuánto falta, como fracción de lo pedido (D-45: así se comparan déficits de distinta unidad). 0 si alcanza; 1 si no hay nada.
 */
export function fraccionDeficit(d: DeficitRecurso): number {
  if (!(d.pedido > 0)) return 0;
  return Math.min(1, Math.max(0, (d.pedido - d.disponible) / d.pedido));
}

const RECURSOS: readonly DeficitRecurso['recurso'][] = ['par', 'energia', 'combustible', 'fuerza-actuador'];
const esNumero = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const esTexto = (t: unknown): t is string => typeof t === 'string' && t.length > 0;

export function deficitBienFormado(x: unknown): x is DeficitRecurso {
  if (!x || typeof x !== 'object') return false;
  const d = x as Partial<DeficitRecurso>;
  return RECURSOS.includes(d.recurso as DeficitRecurso['recurso']) && esNumero(d.pedido) && d.pedido >= 0 && esNumero(d.disponible) && esTexto(d.unidad);
}

/** Errores de un diagnóstico (vacío si está bien armado). Puro: lo usan las pruebas y quien reciba un diagnóstico de otro nodo. */
export function erroresDiagnostico(x: Diagnostico): string[] {
  const errores: string[] = [];
  const uids = new Set<string>();
  for (const m of x.marcadas) {
    if (!esTexto(m.uid)) errores.push('una pieza marcada no tiene uid');
    else if (uids.has(m.uid)) errores.push(`la pieza «${m.uid}» está marcada dos veces`);
    uids.add(m.uid);
    if (!esNumero(m.uso) || m.uso < 0) errores.push(`el uso de «${m.uid}» no es un número positivo`);
    else if (nivelDeUso(m.uso) !== m.nivel) errores.push(`«${m.uid}» va en ${m.nivel} con un uso de ${Math.round(m.uso * 100)} %`);
    if (!esTexto(m.motivo)) errores.push(`«${m.uid}» no dice por qué está marcada`);
  }
  if (x.causantes.length > 2) errores.push(`hay ${x.causantes.length} causantes; como mucho dos, si empatan (D-45)`);
  for (const c of x.causantes) {
    if (c.uid === undefined && c.deficit === undefined) errores.push('un causante no tiene ni pieza ni déficit');
    if (c.uid !== undefined && !esTexto(c.uid)) errores.push('un causante tiene un uid vacío');
    if (c.deficit !== undefined && !deficitBienFormado(c.deficit)) errores.push('un causante tiene un déficit mal armado');
    if (!esTexto(c.motivo)) errores.push('un causante no dice por qué');
  }
  return errores;
}

export function diagnosticoBienFormado(x: Diagnostico): boolean {
  return erroresDiagnostico(x).length === 0;
}
