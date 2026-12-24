// Contrato del nodo `kit-etapas` (F18, D-159 a D-162): un kit es un vehículo normal con una lista de etapas que apunta a sus piezas (`GrafoVehiculo.kit`). Aquí viven las
// etapas y cómo se ajustan al vehículo, el resultado de comparar lo puesto con la referencia y el sitio de una pieza. Todo puro. Comparar, dibujar y poner son de `src/kits/`.
import type { UnidadMedida } from './catalogo';
import type { Uid } from './comunes';
import { idConectorBienFormado } from './conectores';
import { textoAjenoBienFormado } from './vehiculo';
import type { AsignacionControl, Cable, GrafoVehiculo, PiezaColocada, ResultadoLectura, Union } from './vehiculo';

// — Las etapas (D-159) —

export interface EtapaKit {
  /** Único en el kit; mismas reglas que el id de un conector (`idConectorBienFormado`). */
  id: string;
  /** Lo escribe quien hizo el kit, que puede ser otra persona: se muestra siempre como texto (`textContent` o escapado), nunca como HTML. */
  nombre: string;
  /** Las piezas de la etapa, por uid. El orden es el de la lista en pantalla. */
  piezas: Uid[];
}

/** `GrafoVehiculo.kit`: las etapas en su orden. No se lee directo: `etapasDe` la ajusta al vehículo. */
export interface KitVehiculo {
  etapas: EtapaKit[];
}

export const LARGO_MAX_NOMBRE_ETAPA = 40;
/** Más de las que daría el vehículo más grande que abre un enlace (1 500 piezas), de a seis por etapa. */
export const MAX_ETAPAS_KIT = 300;
/** D-163: las que propone el orden automático. */
export const PIEZAS_POR_ETAPA = 6;

export function nombreEtapaBienFormado(x: unknown): x is string {
  return textoAjenoBienFormado(x, LARGO_MAX_NOMBRE_ETAPA);
}

/** El nombre de una etapa sin uno que valga; `indice`, desde 0. */
export const nombreEtapaPorDefecto = (indice: number): string => `Etapa ${indice + 1}`;

/** El grupo que no se mezcla en una etapa: el conjunto de la pieza, o null si es de afuera. */
type Grupo = string | null;

/**
 * Las etapas del kit ajustadas al vehículo de ahora: es la única manera de leerlas. Un uid que ya no existe o que se repite se ignora, una etapa vacía desaparece y una pieza
 * que nadie nombra va a la última etapa (la última de su conjunto, si es de uno). Un conjunto nunca comparte etapa con piezas de afuera ni de otro conjunto: una etapa mezclada
 * se parte, y las de un mismo conjunto quedan seguidas, donde sale la primera. Cambiar una medida no mueve nada, porque el uid es el mismo. Sin kit, []. Pura.
 */
export function etapasDe(grafo: Pick<GrafoVehiculo, 'piezas' | 'conjuntos' | 'kit'>): EtapaKit[] {
  if (!grafo.kit) return [];
  const grupoDe = new Map<Uid, Grupo>(grafo.piezas.map((p) => [p.uid, p.conjunto ?? null]));
  const usadas = new Set<Uid>();
  const etapas = grafo.kit.etapas.map((e) => ({ ...e, piezas: e.piezas.filter((u) => grupoDe.has(u) && !usadas.has(u) && !!usadas.add(u)) }));
  for (const [uid, grupo] of grupoDe) {
    if (usadas.has(uid)) continue;
    if (!etapas.length) etapas.push({ id: 'etapa-1', nombre: nombreEtapaPorDefecto(0), piezas: [] });
    const suya = grupo === null ? undefined : etapas.filter((e) => e.piezas.some((u) => grupoDe.get(u) === grupo)).at(-1);
    (suya ?? etapas.at(-1)!).piezas.push(uid);
  }

  const ids = new Set(etapas.map((e) => e.id));
  const partes: { grupo: Grupo; etapa: EtapaKit }[] = [];
  for (const e of etapas) {
    const porGrupo = new Map<Grupo, Uid[]>();
    for (const u of e.piezas) {
      const g = grupoDe.get(u)!;
      porGrupo.set(g, [...(porGrupo.get(g) ?? []), u]);
    }
    let n = 1;
    for (const [grupo, piezas] of porGrupo) {
      // La primera parte conserva el id y el nombre.
      let { id, nombre } = e;
      if (n > 1) {
        id = idLibre(e.id, n, ids);
        nombre = grafo.conjuntos?.find((c) => c.id === grupo)?.nombre ?? e.nombre;
      }
      n++;
      partes.push({ grupo, etapa: { id, nombre, piezas } });
    }
  }
  const vistos = new Set<Grupo>();
  return partes.flatMap(({ grupo, etapa }) => {
    if (grupo === null) return [etapa];
    if (vistos.has(grupo)) return [];
    vistos.add(grupo);
    return partes.filter((x) => x.grupo === grupo).map((x) => x.etapa);
  });
}

/** Un id de etapa que nadie usa, y lo apunta en `ids`. */
function idLibre(base: string, desde: number, ids: Set<string>): string {
  let n = desde;
  let id = '';
  // Recortado: un id largo con su número sigue dentro del tope.
  do id = `${base.slice(0, 40)}-${n++}`;
  while (ids.has(id));
  ids.add(id);
  return id;
}

/** El conjunto que se arma en esa etapa (ya ajustada por `etapasDe`), o null si es de piezas de afuera. Con uno, la etapa se arma en la mesa. Pura. */
export function conjuntoDeEtapa(grafo: Pick<GrafoVehiculo, 'piezas'>, etapa: Pick<EtapaKit, 'piezas'>): string | null {
  return grafo.piezas.find((p) => p.uid === etapa.piezas[0])?.conjunto ?? null;
}

// — Leer un kit que viene de un archivo o de un enlace —

/** Algo del kit que se quitó al leer un plano, y por qué. */
export interface DescarteF18 {
  que: 'kit' | 'nombre';
  motivo: string;
}

const esLista = (x: unknown): x is unknown[] => Array.isArray(x);

function problemaDeEtapa(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'una etapa no se puede leer';
  const e = x as Partial<EtapaKit>;
  if (!idConectorBienFormado(e.id)) return 'una etapa no tiene un id que valga';
  if (!esLista(e.piezas) || !e.piezas.every((u) => typeof u === 'string')) return 'una etapa no tiene su lista de piezas';
  return null;
}

/** Por qué un kit no vale, o null. No mira los nombres, que se cambian solos por el de por defecto. Pura. */
export function problemaDeKit(x: unknown): string | null {
  const etapas = x && typeof x === 'object' ? (x as Partial<KitVehiculo>).etapas : undefined;
  if (!esLista(etapas)) return 'no trae sus etapas';
  if (!etapas.length) return 'no tiene ninguna etapa';
  if (etapas.length > MAX_ETAPAS_KIT) return `tiene más de ${MAX_ETAPAS_KIT} etapas`;
  const ids = new Set<string>();
  for (const e of etapas) {
    const problema = problemaDeEtapa(e);
    if (problema) return problema;
    const { id } = e as EtapaKit;
    if (ids.has(id)) return 'dos etapas tienen el mismo id';
    ids.add(id);
  }
  return null;
}

/**
 * Comprueba el kit de un vehículo ya leído. Uno roto se quita entero, con su motivo en `descartesF18`, y el vehículo abre como uno normal. De uno bueno quedan solo los campos
 * de este contrato y los uids que existen, sin repetir; un nombre que no vale pasa a «Etapa n». Sin kit, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarF18MalArmado(r: ResultadoLectura): ResultadoLectura {
  if (!r.ok || r.grafo.kit === undefined) return r;
  const { kit, ...grafo } = r.grafo;
  const sinKit = (motivo: string): ResultadoLectura => ({ ...r, grafo, descartesF18: [{ que: 'kit', motivo }] });
  const problema = problemaDeKit(kit);
  if (problema) return sinKit(problema);
  const quedan = new Set(r.grafo.piezas.map((p) => p.uid));
  const descartesF18: DescarteF18[] = [];
  const etapas = kit.etapas.map((e, i): EtapaKit => {
    const conNombre = nombreEtapaBienFormado(e.nombre);
    if (!conNombre) descartesF18.push({ que: 'nombre', motivo: 'el nombre de una etapa no se puede usar' });
    return { id: e.id, nombre: conNombre ? e.nombre : nombreEtapaPorDefecto(i), piezas: e.piezas.filter((u) => quedan.delete(u)) };
  });
  if (etapas.every((e) => !e.piezas.length)) return sinKit('no nombra ninguna pieza del vehículo');
  return { ...r, grafo: { ...r.grafo, kit: { etapas } }, ...(descartesF18.length ? { descartesF18 } : {}) };
}

/** El aviso al abrir un plano que perdió el kit o algún nombre: «» si no perdió nada. No repite nada de lo que traía el archivo. Pura. */
export function motivoDescartesF18(r: ResultadoLectura): string {
  if (!r.ok || !r.descartesF18?.length) return '';
  const kit = r.descartesF18.find((d) => d.que === 'kit');
  if (kit) return `Las instrucciones por etapas no se pudieron leer (${kit.motivo}): el vehículo abre sin ellas.`;
  const n = r.descartesF18.length;
  return n === 1 ? 'El nombre de una etapa no se podía usar: ahora lleva su número.' : `Los nombres de ${n} etapas no se podían usar: ahora llevan su número.`;
}

// — Comparar lo puesto con la referencia (D-160, D-161) —

/** `falta`: no hay nada en su sitio; `hecha`: es ella, en su lugar y con sus uniones. Las otras tres están puestas y no cuentan. */
export const ESTADOS_PIEZA_KIT = ['falta', 'hecha', 'sin-unir', 'otra-medida', 'fuera-de-lugar'] as const;
export type EstadoPiezaKit = (typeof ESTADOS_PIEZA_KIT)[number];
export const ETIQUETA_ESTADO_KIT: Record<EstadoPiezaKit, string> = { falta: 'Falta', hecha: 'Hecha', 'sin-unir': 'Sin unir', 'otra-medida': 'Otra medida', 'fuera-de-lugar': 'Fuera de lugar' };

/** D-161: hasta dónde una pieza está «en su lugar»: `posicionM` o esa fracción de su lado más corto, lo que sea menos, y `giroGrados`. */
export const TOLERANCIA_KIT = { posicionM: 0.01, fraccionLadoCorto: 0.25, giroGrados: 3 } as const;

/** Los datos con que la pantalla arma su mensaje, cuando los hay. Uno por clase de problema. */
export type DetallePiezaKit =
  /** Con `otra-medida`, si lo que cambia es una medida ajustable: cuál (`MedidaAjustable.id` y su nombre), cuánto pide el kit y cuánto tiene la puesta, en su unidad. */
  | { tipo: 'medida'; medida: string; nombre: string; unidad: UnidadMedida; pide: number; tiene: number }
  /** Con `fuera-de-lugar`: a cuánto está de su sitio y cuánto le sobra de giro. */
  | { tipo: 'lugar'; distanciaMm: number; giroGrados: number }
  /** Con `falta`: una pieza de más ocupa su sitio, y se puede cambiar por ella. */
  | { tipo: 'ocupado'; pieza: Uid };
const ESTADO_DE_DETALLE: Record<DetallePiezaKit['tipo'], EstadoPiezaKit> = { medida: 'otra-medida', lugar: 'fuera-de-lugar', ocupado: 'falta' };

/** Una pieza de la referencia y qué hay de ella en lo armado. */
export interface PiezaKit {
  /** Su uid en la referencia. */
  pieza: Uid;
  estado: EstadoPiezaKit;
  /** La pieza armada que se toma por ella; null solo si falta. */
  puesta: Uid | null;
  /** Por qué no cuenta, en palabras del jugador; null solo si está hecha. */
  motivo: string | null;
  /** Ausente si no hay más que decir que el motivo (otra forma esculpida, sin unir…). */
  detalle?: DetallePiezaKit;
  /** La misma en todas las piezas intercambiables de la referencia (su firma, D-161): con ella la lista las junta (`juntarIguales`). Es una clave, no se muestra. */
  firma: string;
}

export interface EtapaComparada extends Omit<EtapaKit, 'piezas'> {
  piezas: PiezaKit[];
}

/** Cómo va un kit a medio armar. Se recalcula con cada cambio y no se guarda. */
export interface ComparacionKit {
  /** Las de `etapasDe(referencia)`, en su orden. */
  etapas: EtapaComparada[];
  /** Índice de la primera etapa con algo sin hacer; null con el kit terminado. Vuelve atrás si se deshace algo de una etapa anterior. */
  actual: number | null;
  /** Piezas de la referencia cuyo tipo ya no está en el catálogo: no se piden ni salen en `etapas`; se dicen como hueco. */
  huecos: Uid[];
  /** Piezas armadas que no son de la referencia. Se permiten y no cuentan. */
  deMas: Uid[];
}

/** Cuántas piezas de la etapa están hechas. Pura. */
export const hechasDe = (e: EtapaComparada): number => e.piezas.filter((p) => p.estado === 'hecha').length;

/** Las piezas de la etapa, juntas las que son iguales, en el orden en que sale la primera: «Rueda × 4, faltan 3». `sinHacer` cuenta las que no están hechas. Pura. */
export function juntarIguales(e: EtapaComparada): { firma: string; piezas: PiezaKit[]; sinHacer: number }[] {
  const grupos = new Map<string, PiezaKit[]>();
  for (const p of e.piezas) grupos.set(p.firma, [...(grupos.get(p.firma) ?? []), p]);
  return [...grupos].map(([firma, piezas]) => ({ firma, piezas, sinHacer: piezas.filter((p) => p.estado !== 'hecha').length }));
}

/** El índice de la primera etapa con algo sin hacer, o null. Pura. */
export function etapaActual(etapas: readonly EtapaComparada[]): number | null {
  const i = etapas.findIndex((e) => hechasDe(e) < e.piezas.length);
  return i < 0 ? null : i;
}

/** Lo que no cuadra de una comparación con su referencia y con lo armado (vacío si vale). Para las pruebas de quien compara. Pura. */
export function erroresDeComparacion(c: ComparacionKit, referencia: GrafoVehiculo, armado: Pick<GrafoVehiculo, 'piezas'>): string[] {
  const errores: string[] = [];
  const huecos = new Set(c.huecos);
  const esperadas = etapasDe(referencia)
    .map((e) => ({ id: e.id, piezas: e.piezas.filter((u) => !huecos.has(u)) }))
    .filter((e) => e.piezas.length);
  if (JSON.stringify(c.etapas.map((e) => ({ id: e.id, piezas: e.piezas.map((p) => p.pieza) }))) !== JSON.stringify(esperadas)) errores.push('no trae las etapas y las piezas de la referencia, en su orden');
  if (c.actual !== etapaActual(c.etapas)) errores.push('la etapa actual no es la primera con algo sin hacer');
  const armadas = new Set(armado.piezas.map((p) => p.uid));
  const tomadas = new Set<Uid>();
  const tipoDe = new Map(referencia.piezas.map((p) => [p.uid, p.tipo]));
  const tipoDeFirma = new Map<string, string | undefined>();
  for (const p of c.etapas.flatMap((e) => e.piezas)) {
    if ((p.estado === 'falta') !== (p.puesta === null)) errores.push(`${p.pieza}: ${p.estado === 'falta' ? 'falta y dice cuál es' : 'está puesta y no dice cuál es'}`);
    if ((p.estado === 'hecha') !== (p.motivo === null)) errores.push(`${p.pieza}: ${p.estado === 'hecha' ? 'está hecha y trae un motivo' : 'no cuenta y no dice por qué'}`);
    if (p.detalle && ESTADO_DE_DETALLE[p.detalle.tipo] !== p.estado) errores.push(`${p.pieza}: su detalle no es de su estado`);
    if (p.detalle?.tipo === 'ocupado' && !c.deMas.includes(p.detalle.pieza)) errores.push(`${p.pieza}: la que ocupa su sitio no es de las de más`);
    if (tipoDeFirma.has(p.firma) && tipoDeFirma.get(p.firma) !== tipoDe.get(p.pieza)) errores.push(`${p.pieza}: tiene la firma de una pieza de otro tipo`);
    tipoDeFirma.set(p.firma, tipoDe.get(p.pieza));
    if (p.puesta === null) continue;
    if (!armadas.has(p.puesta)) errores.push(`${p.pieza}: nombra una pieza que no está armada`);
    if (tomadas.has(p.puesta)) errores.push(`${p.pieza}: la pieza ${p.puesta} ya cuenta por otra`);
    tomadas.add(p.puesta);
  }
  if (JSON.stringify([...c.deMas].sort()) !== JSON.stringify([...armadas].filter((u) => !tomadas.has(u)).sort())) errores.push('las piezas de más no son las que sobran');
  return errores;
}

// — El sitio de una pieza (D-162) —

/** Todo lo que entra al vehículo al poner una pieza del kit, ya con los uids de lo armado y en su marco. */
export interface SitioKit {
  /** Con la pose de la referencia, y su uid si está libre. */
  pieza: PiezaColocada;
  /** Sus uniones con lo que ya está puesto. */
  uniones: Union[];
  controles: AsignacionControl[];
  /** Los cables que con ella ya tienen sus dos extremos. */
  cables: Cable[];
  /** Piezas ya puestas con las que se cruza en la referencia (el pistón va dentro del bloque): no cuentan como choque. */
  ignorar: Uid[];
}

/** Por qué ese sitio no se puede aplicar entero al vehículo, o null. No mira si choca. Pura. */
export function problemaDeSitio(s: SitioKit, armado: GrafoVehiculo): string | null {
  const { uid } = s.pieza;
  const puestas = new Set(armado.piezas.map((p) => p.uid));
  if (puestas.has(uid)) return 'su uid ya lo usa otra pieza';
  const une = (a: Uid, b: Uid) => (a === uid && puestas.has(b)) || (b === uid && puestas.has(a));
  if (!s.uniones.every((u) => une(u.a.pieza, u.b.pieza))) return 'una unión no va de ella a una pieza puesta';
  if (!s.cables.every((c) => une(c.desde, c.hasta))) return 'un cable no va de ella a una pieza puesta';
  if (!s.controles.every((c) => c.pieza === uid)) return 'un control es de otra pieza';
  const repetidos = (nuevos: { uid: Uid }[], viejos: { uid: Uid }[]) => new Set([...nuevos, ...viejos].map((x) => x.uid)).size < nuevos.length + viejos.length;
  if (repetidos(s.uniones, armado.uniones) || repetidos(s.cables, armado.cables)) return 'el uid de una unión o de un cable ya está usado';
  return null;
}

// — La silueta (D-167) —

/** Lo más que la silueta de un kit suma al cuadro. */
export const TOPE_SILUETA = { llamadas: 6, triangulos: 12_000 } as const;
