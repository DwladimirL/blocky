// Contrato del nodo `guardado-planos` (MAPA.md, D-4): un plano guardado en IndexedDB o exportado a .json.
import type { GrafoSerializado, ResultadoLectura } from './vehiculo';
// La lectura del grafo es pura (solo depende de los contratos), como en `ensambles.ts`.
import { leerGrafo } from '../vehiculo/serializacion';

export interface PlanoGuardado {
  id: string;
  nombre: string;
  /** ISO 8601. */
  creado: string;
  actualizado: string;
  /** Imagen pequeña como data URL, o null si no se pudo dibujar. */
  miniatura: string | null;
  vehiculo: GrafoSerializado;
}

/** Lo que muestra la lista de planos (sin el vehículo entero). */
export interface ResumenPlano {
  id: string;
  nombre: string;
  actualizado: string;
  miniatura: string | null;
  piezas: number;
}

/**
 * Lee el vehículo de un plano guardado con `leerGrafo`, que acepta y valida los campos de F10 (D-90, D-92) sin subir `VERSION_GRAFO`: todos son opcionales,
 * así que un plano de F9 o de antes se abre igual.
 * - `PiezaColocada.espejada` (solo `true`) y `gemela` (recíproca, a otra pieza): mal armados, se quitan y la pieza va a `camposDescartados`.
 * - `Union` con un extremo `PUNTO_LIBRE`: con `ancla` y sin ser un acople; si no, la unión se quita y va a `unionesDescartadas`. Una `normal` mal armada se quita sola.
 * Pura.
 */
export function leerVehiculoDePlano(plano: Pick<PlanoGuardado, 'vehiculo'>, tipoExiste: (tipo: string) => boolean): ResultadoLectura {
  return leerGrafo(plano.vehiculo, tipoExiste);
}
