// Punto de entrada del nodo `catalogo-piezas`.
import type { CatalogoPiezas, DefinicionPieza, MedidaAjustable } from '../contratos/catalogo';
import { medidasAjustablesDe, validarCatalogo } from '../contratos/catalogo';
import { CATALOGO_BASE, PIEZAS_F4 } from './piezas-base';
import { PIEZAS_F12 } from './cinta';
import { PIEZA_MOTOR_PROPIO } from './motor-propio';

export interface Catalogo {
  datos: CatalogoPiezas;
  porId: Map<string, DefinicionPieza>;
  obtener(id: string): DefinicionPieza | undefined;
}

/** F24 (D-209): piezas que el juego conoce y la paleta todavía no ofrece. El motor propio sale de aquí y entra al catálogo cuando se pueda poner (BL-T24-PIEZA). */
export const PIEZAS_SIN_PALETA: readonly DefinicionPieza[] = [PIEZA_MOTOR_PROPIO];

/** Carga y valida. Si el catálogo es inválido, lanza con la lista de piezas rechazadas: no entra a medias. */
export function cargarCatalogo(datos: CatalogoPiezas = CATALOGO_BASE): Catalogo {
  const r = validarCatalogo(datos);
  if (!r.ok) {
    throw new Error('Catálogo rechazado: ' + r.errores.map((e) => `${e.piezaId}: ${e.motivo}`).join('; '));
  }
  // F24: las que no se ofrecen se encuentran igual, para abrir un vehículo que las traiga.
  const porId = new Map([...PIEZAS_SIN_PALETA.map((p) => [p.id, p] as const), ...r.porId]);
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

// F17 (D-149, D-151, D-157, BL-T17-CONTRATOS): las piezas chicas y las de motor. Cada frente llena su carpeta (`./chicas`, `./motor-chico`) con un `index.ts` que exporta
// `PIEZAS_F17: DefinicionPieza[]`, sin tocar este archivo; mientras la carpeta no existe, el catálogo es el de siempre.
const CARPETAS_F17 = import.meta.glob<{ PIEZAS_F17: DefinicionPieza[] }>(['./chicas/index.ts', './motor-chico/index.ts'], { eager: true });
/** Las piezas de F17, al final del catálogo: primero las chicas y luego las de motor. */
export const PIEZAS_F17: DefinicionPieza[] = Object.keys(CARPETAS_F17)
  .sort()
  .flatMap((carpeta) => CARPETAS_F17[carpeta]!.PIEZAS_F17);

// F19 (D-174): las cuatro piezas de la transmisión, antes de las de F17, y la brida de cada motor. No entran a `CATALOGO_BASE`, como las de F12 y F17.
import { PIEZAS_TRANSMISION_ARMADA } from './transmision-armada/piezas';
import { conBridaDeMotor } from './transmision-armada/motores';
export { PIEZAS_TRANSMISION_ARMADA };

export const CATALOGO_CON_CINTA: CatalogoPiezas = { ...CATALOGO_BASE, piezas: [...conCintaTrasBisagra(), ...PIEZAS_TRANSMISION_ARMADA, ...PIEZAS_F17].map(conBridaDeMotor) };

// F13 (BL-T13-CIERRE-A, D-122): la «Hélice» (`./helice`, BL-T13-HELICE) con su categoría nueva `helice`, tras la Cinta. Solo entra al catálogo con `?f13`
// (`CATALOGO_F13`, lo elige `contexto.ts`): sin la bandera el catálogo y la paleta son los de siempre.
export { PIEZAS_F13, PIEZA_HELICE, ID_PIEZA_HELICE, HELICE_POR_DEFECTO, RANGOS_HELICE, masaHeliceKg, inerciaHeliceKgM2 } from './helice';
import { PIEZAS_F13 } from './helice';

/** Las piezas de F13 con su categoría (`helice`). */
export const PIEZAS_F13_CATALOGO: DefinicionPieza[] = PIEZAS_F13.map((p) => (p.helice ? { ...p, categoria: 'helice' as const } : p));

function conHeliceTrasCinta(): CatalogoPiezas['piezas'] {
  const piezas = [...CATALOGO_CON_CINTA.piezas];
  const ultimaCinta = piezas.map((p) => !!p.cinta).lastIndexOf(true);
  piezas.splice(ultimaCinta >= 0 ? ultimaCinta + 1 : piezas.length, 0, ...PIEZAS_F13_CATALOGO);
  return piezas;
}
/** F13: el catálogo con la Cinta y la Hélice (tras la Cinta, `Helice.md`). */
export const CATALOGO_F13: CatalogoPiezas = { ...CATALOGO_CON_CINTA, piezas: conHeliceTrasCinta() };

let medidasPorTipo: Map<string, MedidaAjustable[]> | null = null;
/** F17 (D-156): las medidas ajustables de un tipo de pieza, para comprobar las de un plano; vacío si no se ajusta, `undefined` si el tipo no está en el catálogo. */
export function medidasDeTipo(tipo: string): readonly MedidaAjustable[] | undefined {
  medidasPorTipo ??= new Map([...CATALOGO_F13.piezas, ...PIEZAS_SIN_PALETA].map((d) => [d.id, medidasAjustablesDe(d)]));
  return medidasPorTipo.get(tipo);
}
