// Punto de entrada del nodo `catalogo-piezas`.
import type { CatalogoPiezas, DefinicionPieza } from '../contratos/catalogo';
import { validarCatalogo } from '../contratos/catalogo';
import { CATALOGO_BASE, PIEZAS_F4 } from './piezas-base';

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

export { CATALOGO_BASE, PIEZAS_F4 };

// Materiales y capacidad (D-31), motor de cilindros (D-32) y piezas de transmisión (D-30). Las piezas del motor y de la transmisión entran a `CATALOGO_BASE`.
export * from './materiales';
export * from './motor';
export * from './transmision';
