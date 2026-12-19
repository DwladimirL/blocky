// Contrato del nodo `guardado-planos` (MAPA.md, D-4): un plano guardado en IndexedDB o exportado a .json.
import type { CintaPieza } from './catalogo';
import type { GrafoSerializado, ResultadoLectura } from './vehiculo';
// La lectura del grafo es pura (solo depende de los contratos), como en `ensambles.ts`.
import { leerGrafo } from '../vehiculo/serializacion';
import { mallaBienFormada } from './malla';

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
 * - F11 (D-95): `PiezaColocada.malla` se guarda tal cual (el plano es el grafo serializado: guardar no hace nada aparte) y al leer se comprueba su forma con
 *   `mallaBienFormada` (barato: no recorre cruces). Mal armada, se quita y la pieza va a `mallasDescartadas`: se abre con su forma de catálogo o esculpida.
 *   Un plano de F10 no trae mallas y se abre igual. `VERSION_GRAFO` no sube.
 * - F12 (D-106): `PiezaColocada.cinta` se comprueba con `descartarCintasMalArmadas` (lo hace `leerGrafo`) contra la definición de cinta de su tipo, `cintaDe`
 *   (por defecto la del catálogo): mal armada, se quita y la pieza va a `cintasDescartadas`. El motivo para el aviso: `motivoCintasDescartadas`.
 * Pura.
 */
export function leerVehiculoDePlano(plano: Pick<PlanoGuardado, 'vehiculo'>, tipoExiste: (tipo: string) => boolean, cintaDe?: (tipo: string) => CintaPieza | undefined): ResultadoLectura {
  const r = leerGrafo(plano.vehiculo, tipoExiste, cintaDe);
  if (!r.ok) return r;
  const mallasDescartadas: string[] = [];
  for (const p of r.grafo.piezas) {
    if (p.malla !== undefined && !mallaBienFormada(p.malla)) {
      delete p.malla;
      mallasDescartadas.push(p.uid);
    }
  }
  return mallasDescartadas.length ? { ...r, mallasDescartadas } : r;
}

/** Los uids de las piezas del plano que traen malla (F11), en el orden del grafo. Para el resumen y la medida de `PA-21`. Pura. */
export function piezasConMalla(plano: Pick<PlanoGuardado, 'vehiculo'>): string[] {
  return plano.vehiculo.grafo.piezas.filter((p) => p.malla !== undefined).map((p) => p.uid);
}
