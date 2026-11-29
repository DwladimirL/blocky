// Contrato del nodo `guardado-planos` (MAPA.md, D-4): un plano guardado en IndexedDB o exportado a .json.
import type { GrafoSerializado } from './vehiculo';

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
