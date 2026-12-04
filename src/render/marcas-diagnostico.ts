// Nodo `render-escena` (D-35, D-45): qué piezas se pintan en amarillo o en rojo y cuáles llevan la insignia «!» del causante. Pura (sin WebGL) para probarla en Node.
// Las piezas se buscan por su `uid`, nunca suponiendo un solo cuerpo: la escena aplica la marca a la malla de cada uid, esté en el chasis o en un cuerpo móvil.
import type { Uid } from '../contratos/comunes';
import type { Diagnostico, NivelMarca } from '../contratos/diagnostico';

/** Cuánto se agranda el casco invertido del contorno de una pieza marcada (contra 1,06 de una normal): el contorno se ve más grueso sin depender del color. */
export const ESCALA_CONTORNO_MARCADO = 1.1;
export const ESCALA_CONTORNO_NORMAL = 1.06;

export interface MarcaPieza {
  uid: Uid;
  nivel: NivelMarca;
  /** Fracción de lo que aguanta (1,37 = 137 %); null si la pieza solo es causante por un déficit y no trae uso. */
  uso: number | null;
  /** true si es el causante principal (o uno de los dos si empatan): lleva la insignia «!». */
  causante: boolean;
}

/**
 * Las marcas de un diagnóstico por uid. Un causante que el cálculo no listó entre las marcadas se marca en rojo: lo que causa la falta ya falló.
 * `null` o un diagnóstico vacío no marca nada.
 */
export function marcasDeDiagnostico(d: Diagnostico | null | undefined): Map<Uid, MarcaPieza> {
  const marcas = new Map<Uid, MarcaPieza>();
  if (!d) return marcas;
  for (const m of d.marcadas) marcas.set(m.uid, { uid: m.uid, nivel: m.nivel, uso: m.uso, causante: false });
  for (const c of d.causantes) {
    if (c.uid === undefined) continue;
    const previa = marcas.get(c.uid);
    marcas.set(c.uid, previa ? { ...previa, causante: true } : { uid: c.uid, nivel: 'rojo', uso: null, causante: true });
  }
  return marcas;
}

/** ¿Cambió algo de lo que se ve entre dos mapas de marcas? (para no repintar cada cuadro). */
export function firmaDeMarcas(marcas: ReadonlyMap<Uid, MarcaPieza>): string {
  return [...marcas.values()]
    .map((m) => `${m.uid}:${m.nivel}:${m.causante ? '!' : ''}`)
    .sort()
    .join(',');
}
