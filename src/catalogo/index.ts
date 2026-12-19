// Punto de entrada del nodo `catalogo-piezas`.
import type { CatalogoPiezas, DefinicionPieza } from '../contratos/catalogo';
import { validarCatalogo } from '../contratos/catalogo';
import { CATALOGO_BASE, PIEZAS_F4 } from './piezas-base';
import { PIEZAS_F12 } from './cinta';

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

// F12 (BL-T12-CINTA, D-106): la pieza «Cinta». No entra a `CATALOGO_BASE` todavía: el cierre de F12 elige `CATALOGO_CON_CINTA` (o la suma a la base y la esconde
// de la paleta sin `?f12`, D-108). Los planos comprueban su `cinta` con `cintaDeTipo` aunque el catálogo en uso no la traiga.
export * from './cinta';

/** El catálogo base con las piezas de F12 al final. */
// BL-T12-ARREGLOS (BL-F12-VIVO 12, `Cinta.md` C1): en la paleta va tras la Bisagra (con motor), no al final.
function conCintaTrasBisagra(): CatalogoPiezas['piezas'] {
  const piezas = [...CATALOGO_BASE.piezas];
  const i = piezas.findIndex((p) => p.id === 'bisagra-motor');
  piezas.splice(i >= 0 ? i + 1 : piezas.length, 0, ...PIEZAS_F12);
  return piezas;
}
export const CATALOGO_CON_CINTA: CatalogoPiezas = { ...CATALOGO_BASE, piezas: conCintaTrasBisagra() };
