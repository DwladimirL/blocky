// Dónde encuentra el historial visible la lista de cada documento (BL-MJ-22). Cada dueño (el modelo del vehículo, el editor de la vía, el del escenario)
// registra el suyo al nacer; el último de cada documento es el que vale (la app tiene uno de cada uno). Puro: no sabe del DOM.
import type { DocumentoHistorial, Historial, PasoHistorial } from './historial';

/** Lo que el historial visible necesita de un documento: la lista y cómo volver a un paso. `irA` lo hace el dueño, para que su estado y su dibujo sigan. */
export interface FuenteHistorial {
  documento: DocumentoHistorial;
  pasos(): PasoHistorial[];
  irA(indice: number): boolean;
  alCambiar(f: () => void): () => void;
}

const fuentes = new Map<DocumentoHistorial, FuenteHistorial>();

/**
 * Registra el historial de un documento. `irA` es el del dueño (que además pone su estado y avisa a quien dibuja); sin él, solo se mueve la lista.
 * Devuelve cómo quitarlo (solo si sigue siendo el registrado).
 */
export function registrarHistorial<T>(h: Historial<T>, irA?: (k: number) => boolean): () => void {
  const f: FuenteHistorial = {
    documento: h.documento,
    pasos: () => h.pasos(),
    irA: irA ?? ((k) => h.irA(k) !== null),
    alCambiar: (o) => h.alCambiar(o),
  };
  fuentes.set(h.documento, f);
  return () => {
    if (fuentes.get(h.documento) === f) fuentes.delete(h.documento);
  };
}

/** El historial registrado de un documento, o null. */
export function historialDe(d: DocumentoHistorial): FuenteHistorial | null {
  return fuentes.get(d) ?? null;
}
