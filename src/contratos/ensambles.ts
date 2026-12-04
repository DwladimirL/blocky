// Contrato del nodo `ensambles` (MAPA.md, D-48, F6): un conjunto de piezas guardado aparte de los planos y montado como copia en otra creación.
// Solo tipos, constantes y validadores puros. Guardar y montar los implementa BL-T6-ENSAMBLES (`src/ensambles/`).
// Todo es general: un ensamble es cualquier grupo de piezas del jugador (un motor con su caja, un tren de engranajes, un ala…); ningún ejemplo es un caso aparte.
import type { DefinicionPieza } from './catalogo';
import type { Uid } from './comunes';
import type { GrafoSerializado, GrafoVehiculo } from './vehiculo';
import { FORMATO_GRAFO } from './vehiculo';
// La lectura del grafo es la de los planos (pura: solo depende de los contratos); así un ensamble lee sus piezas, uniones, cables y lógica igual que un plano.
import { leerGrafo } from '../vehiculo/serializacion';

/** Versión del formato de ensamble. Sube solo si cambia la forma de `EnsambleGuardado`; el `contenido` lleva además su propia `VERSION_GRAFO`. */
export const VERSION_ENSAMBLE = 1;
/** Marca del archivo `.json` de un ensamble (en el campo `formato`), para no confundirlo con un plano. */
export const FORMATO_ENSAMBLE = 'blocky.ensamble';

/**
 * Por dónde se une el ensamble a otra creación. `pieza`: uid de una pieza del `contenido`. `punto`: índice (desde 0) del punto de unión de esa pieza
 * en `DefinicionPieza.puntosUnion` de su tipo. `tipo`: qué pasa por ahí — `montaje` (solo sostiene), `eje-salida` (sale el giro: un eje, una caja),
 * `energia` (entra la corriente) o `combustible` (entra el combustible).
 */
export interface PuntoMontaje {
  pieza: string;
  punto: number;
  tipo: 'montaje' | 'eje-salida' | 'energia' | 'combustible';
}

export const TIPOS_PUNTO_MONTAJE: readonly PuntoMontaje['tipo'][] = ['montaje', 'eje-salida', 'energia', 'combustible'];

/**
 * Un ensamble guardado en la biblioteca (IndexedDB, aparte de los planos) o exportado a `.json`.
 * - `creado`, `actualizado`: ISO 8601. `miniatura`: data URL, o null si no se pudo dibujar.
 * - `masaKg`: masa de todas sus piezas al guardarlo, en kg.
 * - `cifras`: las principales al guardarlo (par máx., potencia, relación…), cada una con su unidad (RD-10); solo para la lista, no se recalculan al leer.
 * - `contenido`: un grafo serializado solo con las piezas, uniones, cables y lógica de adentro, con su origen en 0 (posiciones relativas al ensamble).
 *   La lógica solo nombra piezas del ensamble. Sin `anclaBanco`.
 * - `montaje`: al menos un punto por donde se une.
 * - `version`: `VERSION_ENSAMBLE` con la que se guardó.
 */
export interface EnsambleGuardado {
  id: string;
  nombre: string;
  creado: string;
  actualizado: string;
  miniatura: string | null;
  masaKg: number;
  cifras: { clave: string; valor: number; unidad: string }[];
  contenido: GrafoSerializado;
  montaje: PuntoMontaje[];
  version: number;
}

/** El `.json` de un ensamble: el ensamble con la marca `formato`. */
export type ArchivoEnsamble = EnsambleGuardado & { formato: typeof FORMATO_ENSAMBLE };

/** Lo que muestra la biblioteca de ensambles (sin el contenido entero), como `ResumenPlano`. */
export interface ResumenEnsamble {
  id: string;
  nombre: string;
  actualizado: string;
  miniatura: string | null;
  piezas: number;
  masaKg: number;
}

/** Busca la definición de un tipo de pieza (la misma forma que usa el resto del juego). */
export type BuscarDefinicion = (tipo: string) => DefinicionPieza | undefined;

/**
 * Firma (solo tipo): guarda como ensamble las piezas `uids` del `grafo`, con sus uniones de adentro, su soldadura, los cables entre ellas y la lógica que solo las nombra.
 * Lleva el contenido al origen, calcula masa y cifras y propone los puntos de montaje (los puntos libres de sus piezas). No cambia el grafo. La implementa BL-T6-ENSAMBLES.
 */
export type GuardarEnsamble = (
  grafo: GrafoVehiculo,
  def: BuscarDefinicion,
  uids: readonly Uid[],
  nombre: string,
) => { ok: true; ensamble: EnsambleGuardado } | { ok: false; motivo: string };

/**
 * Dónde se monta: la `pieza` (uid) del destino y su `punto` (índice en `puntosUnion` de su tipo, como en `PuntoMontaje`),
 * contra el punto `montaje` (índice en `EnsambleGuardado.montaje`) del ensamble.
 */
export interface DondeMontar {
  pieza: Uid;
  punto: number;
  montaje: number;
}

/**
 * Firma (solo tipo): monta una copia del ensamble en `destino`, con uids nuevos, unida por `donde`. Devuelve el grafo nuevo y los uids de las piezas insertadas.
 * Si no encaja (choca, el punto no admite la unión, faltan puntos), no aplica nada: `fantasma: true` dice que se muestra en rojo con `motivo`.
 * Lo montado es una copia: cambiar el ensamble guardado después no lo cambia. La implementa BL-T6-ENSAMBLES.
 */
export type MontarEnsamble = (
  destino: GrafoVehiculo,
  def: BuscarDefinicion,
  ensamble: EnsambleGuardado,
  donde: DondeMontar,
) => { ok: true; grafo: GrafoVehiculo; piezas: string[] } | { ok: false; motivo: string; fantasma: true };

const esTextoNoVacio = (t: unknown): t is string => typeof t === 'string' && t.trim().length > 0;
const esNumero = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** ¿Es un punto de montaje bien armado? Con `uids` (las piezas del contenido), comprueba además que su pieza esté ahí. */
export function puntoMontajeBienFormado(x: unknown, uids?: ReadonlySet<string>): x is PuntoMontaje {
  if (!x || typeof x !== 'object') return false;
  const p = x as Partial<PuntoMontaje>;
  if (!esTextoNoVacio(p.pieza) || !(Number.isInteger(p.punto) && (p.punto as number) >= 0)) return false;
  if (!(TIPOS_PUNTO_MONTAJE as readonly unknown[]).includes(p.tipo)) return false;
  return !uids || uids.has(p.pieza);
}

/** ¿Es una cifra de ensamble bien armada? Clave y unidad no vacías (RD-10) y valor finito. */
export function cifraEnsambleBienFormada(x: unknown): x is EnsambleGuardado['cifras'][number] {
  if (!x || typeof x !== 'object') return false;
  const c = x as { clave?: unknown; valor?: unknown; unidad?: unknown };
  return esTextoNoVacio(c.clave) && esNumero(c.valor) && esTextoNoVacio(c.unidad);
}

/**
 * ¿Es un ensamble bien armado, tal cual? Estricto: lo usa quien guarda. Textos no vacíos, masa finita no negativa, cifras con unidad, contenido con la marca
 * de un grafo y sus listas, al menos un punto de montaje y cada uno sobre una pieza del contenido, y `version` entera desde 1. Para abrir un archivo, `leerEnsamble`.
 */
export function ensambleBienFormado(e: unknown): e is EnsambleGuardado {
  if (!e || typeof e !== 'object') return false;
  const x = e as Partial<EnsambleGuardado>;
  if (!esTextoNoVacio(x.id) || !esTextoNoVacio(x.nombre) || !esTextoNoVacio(x.creado) || !esTextoNoVacio(x.actualizado)) return false;
  if (!(x.miniatura === null || typeof x.miniatura === 'string')) return false;
  if (!(esNumero(x.masaKg) && x.masaKg >= 0)) return false;
  if (!Array.isArray(x.cifras) || !x.cifras.every((c) => cifraEnsambleBienFormada(c))) return false;
  if (!(Number.isInteger(x.version) && (x.version as number) >= 1)) return false;
  const c = x.contenido;
  if (!c || typeof c !== 'object' || c.formato !== FORMATO_GRAFO || !c.grafo || typeof c.grafo !== 'object') return false;
  const g = c.grafo;
  if (!Array.isArray(g.piezas) || !Array.isArray(g.uniones) || !Array.isArray(g.cables) || !Array.isArray(g.controles)) return false;
  const uids = new Set(g.piezas.map((p) => p?.uid).filter(esTextoNoVacio));
  return Array.isArray(x.montaje) && x.montaje.length > 0 && x.montaje.every((m) => puntoMontajeBienFormado(m, uids));
}

/** Lo que devuelve `leerEnsamble`. */
export type ResultadoLecturaEnsamble =
  | {
      ok: true;
      ensamble: EnsambleGuardado;
      /**
       * Lo que venía mal armado y se descartó sin tumbar la lectura: uids de piezas con un campo descartado (como en `leerGrafo`), `#logica` si la lógica se descartó,
       * `#cifras` si se quitó alguna cifra, `#miniatura` si la miniatura no era texto, `#montaje` si se quitó algún punto de montaje, `#masa` si la masa no era un número (queda en 0).
       */
      camposDescartados: string[];
      /** Piezas del contenido cuyo tipo ya no está en el catálogo: se montan como «pieza faltante», visibles. */
      faltantes: Uid[];
    }
  | { ok: false; motivo: string };

export const CAMPO_CIFRAS_DESCARTADAS = '#cifras';
export const CAMPO_MINIATURA_DESCARTADA = '#miniatura';
export const CAMPO_MONTAJE_DESCARTADO = '#montaje';
export const CAMPO_MASA_DESCARTADA = '#masa';

/**
 * Lee un ensamble (objeto o texto JSON) de forma tolerante, en el mismo patrón que `leerGrafo` de los planos: una pieza de tipo desconocido queda como «pieza faltante»
 * y nunca tumba la lectura; un campo opcional mal armado se descarta y se dice en `camposDescartados`. Solo falla (`ok: false`, con motivo) si no es un ensamble,
 * le falta el id, el nombre o un contenido legible, es de una versión más nueva que la del juego o no le queda ningún punto de montaje.
 * `tipoExiste` dice si un tipo de pieza está en el catálogo. La marca `formato` es opcional al leer (un ensamble sacado de la biblioteca no la trae). Pura.
 */
export function leerEnsamble(json: unknown, tipoExiste: (tipo: string) => boolean): ResultadoLecturaEnsamble {
  let obj: unknown = json;
  if (typeof json === 'string') {
    try {
      obj = JSON.parse(json);
    } catch {
      return { ok: false, motivo: 'el archivo no es JSON válido' };
    }
  }
  if (!obj || typeof obj !== 'object') return { ok: false, motivo: 'no es un ensamble de Blocky' };
  const x = obj as Record<string, unknown>;
  if (x.formato !== undefined && x.formato !== FORMATO_ENSAMBLE) return { ok: false, motivo: 'no es un ensamble de Blocky' };
  if (!esTextoNoVacio(x.id) || !esTextoNoVacio(x.nombre)) return { ok: false, motivo: 'al ensamble le falta su id o su nombre' };
  const version = x.version === undefined ? VERSION_ENSAMBLE : Number(x.version);
  if (!Number.isInteger(version) || version < 1) return { ok: false, motivo: 'versión de ensamble desconocida' };
  if (version > VERSION_ENSAMBLE) return { ok: false, motivo: `el ensamble es de una versión más nueva (${version}) que la del juego (${VERSION_ENSAMBLE})` };

  const lectura = leerGrafo(x.contenido, tipoExiste);
  if (!lectura.ok) return { ok: false, motivo: `el contenido del ensamble no se puede leer: ${lectura.motivo}` };
  if (lectura.soloLectura) return { ok: false, motivo: `el contenido del ensamble no se puede abrir: ${lectura.motivo ?? 'versión desconocida'}` };
  const camposDescartados = [...(lectura.camposDescartados ?? []), ...(lectura.esculpidosDescartados ?? [])];
  const contenido = x.contenido as GrafoSerializado;

  const cifrasCrudas = Array.isArray(x.cifras) ? x.cifras : [];
  const cifras = cifrasCrudas.filter(cifraEnsambleBienFormada).map((c) => ({ clave: c.clave, valor: c.valor, unidad: c.unidad }));
  if (cifras.length !== cifrasCrudas.length || !Array.isArray(x.cifras)) camposDescartados.push(CAMPO_CIFRAS_DESCARTADAS);

  let miniatura: string | null = null;
  if (typeof x.miniatura === 'string') miniatura = x.miniatura;
  else if (x.miniatura !== null && x.miniatura !== undefined) camposDescartados.push(CAMPO_MINIATURA_DESCARTADA);

  const uids = new Set(lectura.grafo.piezas.map((p) => p.uid));
  const montajeCrudo = Array.isArray(x.montaje) ? x.montaje : [];
  const montaje = montajeCrudo.filter((m): m is PuntoMontaje => puntoMontajeBienFormado(m, uids)).map((m) => ({ pieza: m.pieza, punto: m.punto, tipo: m.tipo }));
  if (montaje.length !== montajeCrudo.length) camposDescartados.push(CAMPO_MONTAJE_DESCARTADO);
  if (montaje.length === 0) return { ok: false, motivo: 'al ensamble no le queda ningún punto de montaje' };

  const masaKg = esNumero(x.masaKg) && x.masaKg >= 0 ? x.masaKg : 0;
  if (masaKg !== x.masaKg) camposDescartados.push(CAMPO_MASA_DESCARTADA);
  const fecha = (t: unknown) => (esTextoNoVacio(t) ? t : '');
  const ensamble: EnsambleGuardado = {
    id: x.id,
    nombre: x.nombre,
    creado: fecha(x.creado) || fecha(x.actualizado),
    actualizado: fecha(x.actualizado) || fecha(x.creado),
    miniatura,
    masaKg,
    cifras,
    contenido: { formato: FORMATO_GRAFO, version: Number(contenido.version), grafo: lectura.grafo },
    montaje,
    version,
  };
  return { ok: true, ensamble, camposDescartados, faltantes: lectura.faltantes };
}

/** El resumen de un ensamble para la biblioteca. */
export function resumenEnsamble(e: EnsambleGuardado): ResumenEnsamble {
  return { id: e.id, nombre: e.nombre, actualizado: e.actualizado, miniatura: e.miniatura, piezas: e.contenido.grafo.piezas.length, masaKg: e.masaKg };
}
