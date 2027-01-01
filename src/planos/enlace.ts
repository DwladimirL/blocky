// Nodo `guardado-planos` (D-13, BL-T15-ENLACE): compartir un plano por enlace. El vehículo va comprimido dentro de la dirección, en su fragmento
// (`…/#plano=1.<datos>`): el navegador no manda el fragmento a ningún servidor. Lleva solo el grafo (piezas, uniones, cables, controles, lógica y nombres):
// ni la foto, ni las fechas, ni el id del plano.
//
// Un enlace lo escribe otra persona: es un dato sin confianza. `leerEnlace` lo limita antes de abrirlo (largo del texto, bytes al descomprimir, número de
// piezas), comprueba la forma de cada campo y rechaza ids con caracteres que no son de un id. Nunca lanza: devuelve el motivo.
import { leerVehiculoDePlano } from '../contratos/planos';
import type { AccionControl, DescarteF20, GrafoVehiculo, ResultadoLectura } from '../contratos/vehiculo';
import type { TipoUnion } from '../contratos/catalogo';
import { VERSION_GRAFO } from '../contratos/vehiculo';
import { MAX_RASGOS_POR_PIEZA } from '../contratos/rasgos';
import { MAX_RELACIONES } from '../contratos/relaciones';
import { MAX_GIROS, type DescarteF19 } from '../contratos/transmision';
import type { DescarteF24 } from '../contratos/motor-propio';
import { motoresQueValen, sinOrigenDeMotores } from '../motor-propio/limpiar';
import { aTexto } from '../vehiculo/serializacion';

/** La clave del fragmento: `#plano=…`. */
export const CLAVE_ENLACE = 'plano';
/** Versión del formato del enlace (cómo va comprimido y escrito), aparte de `VERSION_GRAFO`. */
export const VERSION_ENLACE = 1;
/** Lo más largo que puede ser un enlace, en caracteres: por debajo de los 65 536 que cortan varias apps de mensajes. Los ejemplos del juego usan de 500 a 1 300. */
export const TOPE_ENLACE_CARACTERES = 32_000;
/** Lo más que se acepta al descomprimir, en bytes: un enlace corto puede traer dentro algo enorme (bomba de descompresión). */
export const TOPE_DESCOMPRIMIDO_BYTES = 4_000_000;
/** Lo más que abre un enlace, en piezas: muchas piezas iguales comprimen muy bien y congelarían el taller. */
export const TOPE_PIEZAS_ENLACE = 1500;
const TOPE_UNIONES_ENLACE = TOPE_PIEZAS_ENLACE * 4;

const LARGO_MAX_ID = 64;
const LARGO_MAX_TEXTO = 200;
const MAX_NUMERO = 1e9;
const MAX_POSICION_M = 1000;
const MAX_ESCALA = 1000;
const MAX_PROFUNDIDAD = 12;

export type EnlaceCreado = { ok: true; enlace: string; caracteres: number } | { ok: false; motivo: string; caracteres?: number };
export type EnlaceLeido = { ok: true; lectura: Extract<ResultadoLectura, { ok: true }> } | { ok: false; motivo: string };

// — Texto de la dirección —

function aBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(texto)) return null;
  try {
    return Uint8Array.from(atob(texto.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Lo que trae el fragmento de una dirección tras `#plano=`, o null si no trae un plano. Pura. */
export function planoDelFragmento(fragmento: string): string | null {
  const prefijo = `#${CLAVE_ENLACE}=`;
  return fragmento.startsWith(prefijo) ? fragmento.slice(prefijo.length) : null;
}

/**
 * La dirección del juego sin el plano, para dejarla en la barra tras abrirlo: así recargar no lo vuelve a abrir encima de lo que se armó después.
 * También quita el `guia=0` que puso el enlace. Pura.
 */
export function direccionSinPlano(ruta: string, busqueda: string): string {
  const p = new URLSearchParams(busqueda);
  if (p.get('guia') === '0') p.delete('guia');
  const q = p.toString();
  return ruta + (q ? `?${q}` : '');
}

// — Comprimir —

/** Pasa los bytes por un flujo y los junta; null si salen más de `tope`: se corta en cuanto se pasa, sin terminar de descomprimir. */
async function pasar(bytes: Uint8Array<ArrayBuffer>, flujo: CompressionStream | DecompressionStream, tope = Infinity): Promise<Uint8Array | null> {
  const lector = new Blob([bytes]).stream().pipeThrough(flujo).getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > tope) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
  const junto = new Uint8Array(total);
  let i = 0;
  for (const t of trozos) (junto.set(t, i), (i += t.length));
  return junto;
}

const hayCompresion = (): boolean => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
const SIN_COMPRESION = 'este navegador no sabe comprimir planos (hace falta Safari 16.4, Chrome 103, Firefox 113 o más nuevo)';

/**
 * El enlace de un vehículo sobre la dirección del juego (`base`, sin `?` ni `#`). Si pasa de `TOPE_ENLACE_CARACTERES`, no hay enlace y dice cuánto mide.
 * `guia=0`: quien lo abre por primera vez ve el vehículo, no la guía encima. Antes de darlo, lo lee como lo leerá quien lo abra.
 */
export async function crearEnlace(grafo: GrafoVehiculo, base: string, tipoExiste: (tipo: string) => boolean): Promise<EnlaceCreado> {
  if (!hayCompresion()) return { ok: false, motivo: SIN_COMPRESION };
  const bytes = await pasar(new TextEncoder().encode(aTexto(sinOrigenDeMotores(grafo))), new CompressionStream('deflate-raw'));
  const datos = `${VERSION_ENLACE}.${aBase64Url(bytes!)}`;
  const enlace = `${base}?guia=0#${CLAVE_ENLACE}=${datos}`;
  const caracteres = enlace.length;
  if (caracteres > TOPE_ENLACE_CARACTERES) return { ok: false, motivo: 'el vehículo es demasiado grande para un enlace', caracteres };
  const vuelta = await leerEnlace(datos, tipoExiste);
  return vuelta.ok ? { ok: true, enlace, caracteres } : { ok: false, motivo: vuelta.motivo };
}

/** Lee lo que da `planoDelFragmento`. Nunca lanza: un enlace roto, cortado, enorme o malicioso devuelve el motivo. */
export async function leerEnlace(datos: string, tipoExiste: (tipo: string) => boolean): Promise<EnlaceLeido> {
  const no = (motivo: string): EnlaceLeido => ({ ok: false, motivo });
  const ROTO = 'el enlace está cortado o dañado: pide que lo copien otra vez';
  if (datos.length > TOPE_ENLACE_CARACTERES) return no('el enlace es más largo de lo que acepta el juego');
  const punto = datos.indexOf('.');
  const version = punto > 0 && /^\d{1,4}$/.test(datos.slice(0, punto)) ? Number(datos.slice(0, punto)) : NaN;
  if (!Number.isInteger(version) || version < 1) return no(ROTO);
  if (version > VERSION_ENLACE) return no('el enlace es de una versión más nueva del juego: recarga la página');
  if (!hayCompresion()) return no(SIN_COMPRESION);
  const bytes = deBase64Url(datos.slice(punto + 1));
  if (!bytes) return no(ROTO);
  try {
    const plano = await pasar(bytes, new DecompressionStream('deflate-raw'), TOPE_DESCOMPRIMIDO_BYTES);
    if (!plano) return no('el enlace trae dentro más datos de los que acepta el juego');
    const obj: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plano));
    if (esObjeto(obj) && typeof obj.version === 'number' && obj.version > VERSION_GRAFO) return no('el vehículo es de una versión más nueva del juego: recarga la página');
    const { vehiculo: sinKit, motivoKit } = sinKitSucio(obj);
    const { vehiculo: sinF19, descartes } = sinTransmisionSucia(sinKit);
    const { vehiculo: sinF20, descartes: deF20 } = sinTallerTecnicoSucio(sinF19);
    const { vehiculo, descartes: deF24 } = sinMotorSucio(sinF20);
    const problema = problemaDeVehiculo(vehiculo);
    if (problema) return no(problema);
    const r = leerVehiculoDePlano({ vehiculo: vehiculo as never }, tipoExiste);
    if (!r.ok) return no(r.motivo);
    return {
      ok: true,
      lectura: {
        ...r,
        grafo: sinOrigenDeMotores(r.grafo),
        ...(motivoKit ? { descartesF18: [{ que: 'kit', motivo: motivoKit }] } : {}),
        ...(descartes.length ? { descartesF19: [...descartes, ...(r.descartesF19 ?? [])] } : {}),
        ...(deF20.length ? { descartesF20: [...deF20, ...(r.descartesF20 ?? [])] } : {}),
        ...(deF24.length ? { descartesF24: [...deF24, ...(r.descartesF24 ?? [])] } : {}),
      },
    };
  } catch {
    return no(ROTO);
  }
}

// — Comprobar la forma de un vehículo sin confianza —

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Un id: letras, números y los signos que usa el juego (`y+`, `v0`, `bloque-largo`). Sin `<`, `"`, `&`…: un id se escribe en atributos HTML. */
const ID = new RegExp(`^[\\p{L}\\p{N} _.:#+-]{0,${LARGO_MAX_ID}}$`, 'u');
const esId = (x: unknown): x is string => typeof x === 'string' && x !== '' && ID.test(x);
/** Los campos de texto libre del jugador y la causa de un motor roto (la interfaz los escapa) y los signos de la lógica (`<`, `≥`, `%`), que `logicaBienFormada` compara con su lista. */
const TEXTO_LIBRE = new Set(['nombre', 'nota', 'modo', 'modos', 'a', 'operador', 'unidad', 'causa']);
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const CLAVES_PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
const TIPOS_UNION: readonly TipoUnion[] = ['fija', 'bisagra', 'corredera', 'rotula', 'engranaje', 'correa', 'leva'];
const ACCIONES: readonly AccionControl[] = ['acelerar', 'girar', 'frenar', 'empujar', 'cabeceo', 'alabeo', 'guinada'];

/** ¿Todo valor, a cualquier profundidad, es un número acotado, un texto corto y limpio, un sí/no, una lista o un objeto? */
function valoresLimpios(x: unknown, clave: string, profundidad: number): boolean {
  if (profundidad > MAX_PROFUNDIDAD) return false;
  if (typeof x === 'number') return Number.isFinite(x) && Math.abs(x) <= MAX_NUMERO;
  if (typeof x === 'string') return TEXTO_LIBRE.has(clave) ? x.length <= LARGO_MAX_TEXTO && !CONTROL.test(x) : ID.test(x);
  if (typeof x === 'boolean') return true;
  if (Array.isArray(x)) return x.every((v) => valoresLimpios(v, clave, profundidad + 1));
  if (!esObjeto(x)) return false;
  return Object.keys(x).every((k) => !CLAVES_PROHIBIDAS.has(k) && ID.test(k) && valoresLimpios(x[k], k, profundidad + 1));
}

/**
 * F18 (D-159): el vehículo sin su kit si este trae algo que no pasa `valoresLimpios`, con el motivo. Un kit solo dice en qué orden se arma: si está sucio, se quita entero antes de
 * mirar lo demás y el vehículo abre igual. Uno limpio se deja y lo comprueba `leerVehiculoDePlano`. No cambia la entrada. Pura.
 */
export function sinKitSucio(obj: unknown): { vehiculo: unknown; motivoKit: string | null } {
  const g = esObjeto(obj) ? obj.grafo : undefined;
  // La misma profundidad que tiene dentro del vehículo.
  if (!esObjeto(obj) || !esObjeto(g) || g.kit === undefined || valoresLimpios(g.kit, 'kit', 2)) return { vehiculo: obj, motivoKit: null };
  const { kit: _sucio, ...grafo } = g;
  return { vehiculo: { ...obj, grafo }, motivoKit: 'traen texto o datos que no valen' };
}

/**
 * F19 (D-173, D-174): el vehículo sin los giros ni los ajustes de transmisión que traen algo que no pasa `valoresLimpios`, cada uno con su motivo. Quitarlos no quita ninguna pieza ni
 * unión: el vehículo abre, y los demás giros y ajustes los comprueba `leerVehiculoDePlano`. No cambia la entrada. Pura.
 */
export function sinTransmisionSucia(obj: unknown): { vehiculo: unknown; descartes: DescarteF19[] } {
  const g = esObjeto(obj) ? obj.grafo : undefined;
  const descartes: DescarteF19[] = [];
  if (!esObjeto(obj) || !esObjeto(g)) return { vehiculo: obj, descartes };
  const grafo = { ...g };
  // Las profundidades son las que tiene cada cosa dentro del vehículo.
  if (Array.isArray(g.giros)) {
    const limpios = g.giros.filter((x) => valoresLimpios(x, 'giros', 3));
    const sucios = g.giros.length - limpios.length;
    for (let i = 0; i < Math.min(sucios, MAX_GIROS); i++) descartes.push({ que: 'giro', motivo: 'trae texto o datos que no valen' });
    if (limpios.length) grafo.giros = limpios;
    else if (sucios) delete grafo.giros;
  } else if (g.giros !== undefined && !valoresLimpios(g.giros, 'giros', 2)) {
    delete grafo.giros;
    descartes.push({ que: 'giro', motivo: 'trae texto o datos que no valen' });
  }
  if (Array.isArray(g.piezas)) {
    grafo.piezas = g.piezas.map((p: unknown) => {
      if (!esObjeto(p) || p.transmision === undefined || valoresLimpios(p.transmision, 'transmision', 4)) return p;
      const { transmision: _sucia, ...pieza } = p;
      descartes.push({ que: 'transmision', ...(esId(p.uid) ? { uid: p.uid } : {}), motivo: 'trae texto o datos que no valen' });
      return pieza;
    });
  }
  return descartes.length ? { vehiculo: { ...obj, grafo }, descartes } : { vehiculo: obj, descartes };
}

/**
 * F20, F22 y F23 (D-189, D-193, D-199, D-200): el vehículo sin las relaciones, los colores, los acabados, los pasos y las cotas que traen algo que no pasa `valoresLimpios`, cada uno con su
 * motivo. Nada de eso quita una pieza ni una unión, y el resto lo comprueba `leerVehiculoDePlano`. No cambia la entrada. Pura.
 */
export function sinTallerTecnicoSucio(obj: unknown): { vehiculo: unknown; descartes: DescarteF20[] } {
  const g = esObjeto(obj) ? obj.grafo : undefined;
  const descartes: DescarteF20[] = [];
  if (!esObjeto(obj) || !esObjeto(g)) return { vehiculo: obj, descartes };
  const motivo = 'trae texto o datos que no valen';
  const grafo = { ...g };
  // Las profundidades son las que tiene cada cosa dentro del vehículo.
  if (Array.isArray(g.relaciones)) {
    const limpias = g.relaciones.filter((x) => valoresLimpios(x, 'relaciones', 3));
    const sucias = g.relaciones.length - limpias.length;
    for (let i = 0; i < Math.min(sucias, MAX_RELACIONES); i++) descartes.push({ que: 'relacion', motivo });
    if (limpias.length) grafo.relaciones = limpias;
    else if (sucias) delete grafo.relaciones;
  } else if (g.relaciones !== undefined && !valoresLimpios(g.relaciones, 'relaciones', 2)) {
    delete grafo.relaciones;
    descartes.push({ que: 'relacion', motivo });
  }
  if (Array.isArray(g.piezas)) {
    grafo.piezas = g.piezas.map((p: unknown) => {
      if (!esObjeto(p)) return p;
      const de = esId(p.uid) ? { pieza: p.uid } : {};
      const q = { ...p };
      for (const que of ['color', 'acabado', 'pasos'] as const) {
        if (p[que] === undefined || valoresLimpios(p[que], que, 4)) continue;
        delete q[que];
        descartes.push({ que, ...de, motivo });
      }
      const rasgos = p.rasgos;
      if (esObjeto(rasgos) && Array.isArray(rasgos.lista) && rasgos.lista.length <= MAX_RASGOS_POR_PIEZA) {
        const lista = rasgos.lista.map((r: unknown) => {
          if (!esObjeto(r) || r.cotas === undefined || valoresLimpios(r.cotas, 'cotas', 7)) return r;
          const { cotas, ...resto } = r;
          const limpias = Array.isArray(cotas) ? cotas.filter((c) => valoresLimpios(c, 'cotas', 8)) : [];
          descartes.push({ que: 'cota', ...de, motivo });
          return limpias.length ? { ...resto, cotas: limpias } : resto;
        });
        q.rasgos = { ...rasgos, lista };
      }
      return q;
    });
  }
  return descartes.length ? { vehiculo: { ...obj, grafo }, descartes } : { vehiculo: obj, descartes };
}

/**
 * F24 (D-202): el vehículo con sus motores propios ya limpios (`motoresQueValen`, la misma limpieza que un archivo o uno pegado); el que no vale se quita con su motivo y su pieza queda. Va
 * antes de mirar lo demás: un motor sucio no impide abrir el vehículo. Con más piezas de las que abre un enlace no se mira nada: se rechaza después. No cambia la entrada. Pura.
 */
export function sinMotorSucio(obj: unknown): { vehiculo: unknown; descartes: DescarteF24[] } {
  const g = esObjeto(obj) ? obj.grafo : undefined;
  const descartes: DescarteF24[] = [];
  if (!esObjeto(obj) || !esObjeto(g) || !Array.isArray(g.piezas) || g.piezas.length > TOPE_PIEZAS_ENLACE) return { vehiculo: obj, descartes };
  const piezas = motoresQueValen(g.piezas, (d) => descartes.push(d.pieza === undefined || esId(d.pieza) ? d : { que: d.que, motivo: d.motivo }));
  return { vehiculo: piezas.every((p, i) => p === (g.piezas as unknown[])[i]) ? obj : { ...obj, grafo: { ...g, piezas } }, descartes };
}

const esVec3Hasta = (x: unknown, tope: number): boolean => Array.isArray(x) && x.length === 3 && x.every((n) => typeof n === 'number' && Math.abs(n) <= tope);
const esPositivo = (x: unknown): boolean => typeof x === 'number' && x > 0;

function piezaBien(p: unknown): boolean {
  if (!esObjeto(p) || !esId(p.uid) || !esId(p.tipo) || typeof p.enGrilla !== 'boolean') return false;
  if (!esVec3Hasta(p.posicion, MAX_POSICION_M) || !esVec3Hasta(p.rotacion, MAX_NUMERO)) return false;
  if (p.parametros !== undefined) {
    const f = p.parametros;
    if (!esObjeto(f) || !esVec3Hasta(f.escala, MAX_ESCALA) || !(f.escala as number[]).every(esPositivo)) return false;
    if (typeof f.ahusado !== 'number' || f.ahusado < 0 || f.ahusado > 1 || !esPositivo(f.densidadKgM3)) return false;
  }
  if (p.helice !== undefined && !(esObjeto(p.helice) && esPositivo(p.helice.diametroM) && esPositivo(p.helice.pasoM))) return false;
  return true;
}

/**
 * Por qué un vehículo leído de un enlace no se abre, o null si su forma está bien: es más estricto que `leerGrafo`, que confía en que las piezas, uniones,
 * cables y controles son objetos bien armados. Lo opcional de cada pieza (esculpido, malla, motor…) lo comprueba después `leerVehiculoDePlano`. Pura.
 */
export function problemaDeVehiculo(obj: unknown): string | null {
  const MAL = 'el vehículo del enlace está mal armado';
  const g = esObjeto(obj) ? obj.grafo : undefined;
  if (!esObjeto(g) || typeof g.nombre !== 'string') return MAL;
  const { piezas, uniones, cables, controles } = g;
  if (!Array.isArray(piezas) || !Array.isArray(uniones) || !Array.isArray(cables) || !Array.isArray(controles)) return MAL;
  if (piezas.length > TOPE_PIEZAS_ENLACE) return `el vehículo tiene ${piezas.length} piezas y un enlace abre hasta ${TOPE_PIEZAS_ENLACE}`;
  if ([uniones, cables, controles].some((l) => l.length > TOPE_UNIONES_ENLACE)) return `el vehículo tiene más de ${TOPE_UNIONES_ENLACE} uniones, cables o controles`;
  if (!valoresLimpios(obj, '', 0) || !piezas.every(piezaBien)) return MAL;
  const uids = new Set<unknown>(piezas.map((p) => p.uid));
  if (uids.size !== piezas.length) return MAL;
  const extremo = (e: unknown): boolean => esObjeto(e) && uids.has(e.pieza) && esId(e.punto);
  if (!uniones.every((u) => esObjeto(u) && esId(u.uid) && (TIPOS_UNION as readonly unknown[]).includes(u.tipo) && extremo(u.a) && extremo(u.b))) return MAL;
  if (!cables.every((c) => esObjeto(c) && esId(c.uid) && uids.has(c.desde) && uids.has(c.hasta))) return MAL;
  if (!controles.every((c) => esObjeto(c) && uids.has(c.pieza) && (ACCIONES as readonly unknown[]).includes(c.accion) && typeof c.invertir === 'boolean')) return MAL;
  return null;
}
