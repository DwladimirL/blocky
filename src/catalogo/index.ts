// Punto de entrada del nodo `catalogo-piezas`.
import type { CatalogoPiezas, DefinicionPieza } from '../contratos/catalogo';
import { validarCatalogo } from '../contratos/catalogo';
import { CATALOGO_BASE } from './piezas-base';

export interface Catalogo {
  datos: CatalogoPiezas;
  porId: Map<string, DefinicionPieza>;
  obtener(id: string): DefinicionPieza | undefined;
}

/** Carga y valida. Si el catálogo es inválido, lanza con la lista de piezas rechazadas: no entra a medias. */
export function cargarCatalogo(datos: CatalogoPiezas = CATALOGO_BASE): Catalogo {
  const r = validarCatalogo(datos);
  if (!r.ok) {
    throw new Error('Catálogo rechazado: ' + r.errores.map((e) => `${e.piezaId}: ${e.motivo}`).join('; '));
  }
  const porId = r.porId;
  return { datos, porId, obtener: (id) => porId.get(id) };
}

export { CATALOGO_BASE };

// Materiales y capacidad (D-31) y motor de cilindros (D-32). `PIEZA_MOTOR_CILINDROS` se exporta pero no entra a `CATALOGO_BASE` hasta la tanda 2.
export * from './materiales';
export * from './motor';
