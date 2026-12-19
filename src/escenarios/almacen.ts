// Nodo `escenario-armado` (F12, BL-T12-OBJETOS, D-105/D-110): «Mis escenarios», los escenarios armados guardados en IndexedDB, en su propia base
// (`BASE_ESCENARIOS`, aparte de planos, vías y ensambles, como `src/rieles/almacen.ts`). Varios escenarios con nombre por terreno (D-110, PA-22 c):
// se guardan por su `id` y se listan por `base`. Exportar es el mismo objeto en .json; importar lo lee con `leerEscenarioArmado` y descarta lo mal armado con motivo.
import {
  BASE_ESCENARIOS,
  escenariosDeTerreno,
  leerEscenarioArmado,
  motivoNombreEscenario,
  nombreEscenarioLibre,
  NOMBRE_ESCENARIO_MAX,
  type ElementoDescartado,
  type EscenarioArmadoGuardado,
} from '../contratos/escenario-armado';

const ALMACEN = 'escenarios';
/** Índice por terreno, para listar «Mis escenarios» de un terreno sin leer los demás. */
const INDICE_BASE = 'base';

/** Lo que devuelve guardar, importar o renombrar: el escenario como quedó guardado, o por qué no se pudo. */
export type ResultadoAlmacenEscenario =
  | { ok: true; escenario: EscenarioArmadoGuardado; descartados: ElementoDescartado[] }
  | { ok: false; motivo: string };

/** Uno guardado que ya no se puede leer: no tumba la lista, sale aparte con su motivo para el aviso. */
export interface EscenarioIlegible {
  id: string;
  motivo: string;
}

function abrir(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = fabrica.open(BASE_ESCENARIOS, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      const tienda = db.objectStoreNames.contains(ALMACEN) ? r.transaction!.objectStore(ALMACEN) : db.createObjectStore(ALMACEN, { keyPath: 'id' });
      if (!tienda.indexNames.contains(INDICE_BASE)) tienda.createIndex(INDICE_BASE, 'base', { unique: false });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('no se pudo abrir el almacén de escenarios'));
  });
}

function pedido<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('IndexedDB falló'));
  });
}

/** Un id nuevo: `crypto.randomUUID` donde lo hay (https, localhost); si no (la red de casa por http), uno aleatorio con la hora. */
export function idEscenarioNuevo(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') {
    try {
      return c.randomUUID();
    } catch {
      // contexto inseguro: sigue abajo
    }
  }
  return `esc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** El texto del .json de un escenario (exportar es el mismo objeto guardado, `JSON.stringify` con sangría). Pura. */
export function exportarEscenario(e: EscenarioArmadoGuardado): string {
  return JSON.stringify(e, null, 2);
}

/** Un nombre de archivo para el .json: el nombre del escenario sin signos raros, y `.blocky-escenario.json`. Pura. */
export function nombreArchivoEscenario(e: Pick<EscenarioArmadoGuardado, 'nombre'>): string {
  const base = e.nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${base || 'escenario'}.blocky-escenario.json`;
}

export interface OpcionesAlmacenEscenarios {
  /** Da la hora en ISO 8601 (para las pruebas). */
  ahora?: () => string;
  /** Da un id nuevo (para las pruebas). */
  nuevoId?: () => string;
}

/**
 * Dónde viven los datos crudos de los escenarios: IndexedDB (`TiendaIndexedDB`) o, sin almacenamiento (navegación privada, ES13), la memoria de la pestaña
 * (`TiendaMemoria`: dura hasta cerrarla). El almacén pone encima la lectura con `leerEscenarioArmado`, los nombres libres, exportar e importar.
 */
export interface TiendaEscenarios {
  obtener(id: string): Promise<unknown>;
  poner(e: EscenarioArmadoGuardado): Promise<void>;
  todos(): Promise<unknown[]>;
  deTerreno(base: string): Promise<unknown[]>;
  quitar(id: string): Promise<void>;
  /** true si guarda de verdad (sobrevive a cerrar la pestaña). */
  readonly persistente: boolean;
}

class TiendaIndexedDB implements TiendaEscenarios {
  readonly persistente = true;
  readonly db: Promise<IDBDatabase>;
  constructor(fabrica: IDBFactory) {
    this.db = abrir(fabrica);
    // Sin almacenamiento, el fallo se ve en `AlmacenEscenarios.listo()`; aquí no queda una promesa rechazada sin atender.
    this.db.catch(() => undefined);
  }
  async obtener(id: string): Promise<unknown> {
    const db = await this.db;
    return pedido<unknown>(db.transaction(ALMACEN).objectStore(ALMACEN).get(id));
  }
  async poner(e: EscenarioArmadoGuardado): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).put(e));
  }
  async todos(): Promise<unknown[]> {
    const db = await this.db;
    return pedido<unknown[]>(db.transaction(ALMACEN).objectStore(ALMACEN).getAll());
  }
  async deTerreno(base: string): Promise<unknown[]> {
    const db = await this.db;
    return pedido<unknown[]>(db.transaction(ALMACEN).objectStore(ALMACEN).index(INDICE_BASE).getAll(base));
  }
  async quitar(id: string): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).delete(id));
  }
}

/** BL-T12-MODO (ES13): sin IndexedDB, los escenarios viven en la memoria de la pestaña. Copias estructuradas, como IndexedDB. */
export class TiendaMemoria implements TiendaEscenarios {
  readonly persistente = false;
  private readonly datos = new Map<string, EscenarioArmadoGuardado>();
  async obtener(id: string): Promise<unknown> {
    const e = this.datos.get(id);
    return e === undefined ? undefined : structuredClone(e);
  }
  async poner(e: EscenarioArmadoGuardado): Promise<void> {
    this.datos.set(e.id, structuredClone(e));
  }
  async todos(): Promise<unknown[]> {
    return [...this.datos.values()].map((e) => structuredClone(e));
  }
  async deTerreno(base: string): Promise<unknown[]> {
    return [...this.datos.values()].filter((e) => e.base === base).map((e) => structuredClone(e));
  }
  async quitar(id: string): Promise<void> {
    this.datos.delete(id);
  }
}

export class AlmacenEscenarios {
  private readonly tienda: TiendaEscenarios;
  private readonly ahora: () => string;
  private readonly nuevoId: () => string;

  /** Con una `IDBFactory` (por defecto la del navegador) guarda en IndexedDB; con una `TiendaEscenarios`, en ella (p. ej. `TiendaMemoria`). */
  constructor(fabrica: IDBFactory | TiendaEscenarios = indexedDB, opciones: OpcionesAlmacenEscenarios = {}) {
    this.tienda = 'obtener' in fabrica ? fabrica : new TiendaIndexedDB(fabrica);
    this.ahora = opciones.ahora ?? (() => new Date().toISOString());
    this.nuevoId = opciones.nuevoId ?? idEscenarioNuevo;
  }

  /** true si guarda de verdad; false si es la memoria de la pestaña (chip «sin guardar», ES13). */
  get persistente(): boolean {
    return this.tienda.persistente;
  }

  /** Espera a que la base abra: true si se puede guardar, false si el navegador no deja (navegación privada sin almacenamiento). */
  async listo(): Promise<boolean> {
    if (!(this.tienda instanceof TiendaIndexedDB)) return true;
    try {
      await this.tienda.db;
      return true;
    } catch {
      return false;
    }
  }

  private crudo(id: string): Promise<unknown> {
    return this.tienda.obtener(id);
  }

  private poner(e: EscenarioArmadoGuardado): Promise<void> {
    return this.tienda.poner(e);
  }

  /**
   * Guarda (o reemplaza, con el mismo `id`) un escenario. Lo lee antes con `leerEscenarioArmado`: si no carga, no guarda y dice por qué; los elementos mal
   * armados no se guardan y salen en `descartados`. Conserva `creado` si ya existía y pone `actualizado` a ahora. El nombre no se toca (para uno libre: `renombrar`).
   */
  async guardar(e: EscenarioArmadoGuardado): Promise<ResultadoAlmacenEscenario> {
    const r = leerEscenarioArmado(e);
    if (!r.ok) return r;
    const previo = await this.leer(r.escenario.id);
    const ahora = this.ahora();
    const escenario: EscenarioArmadoGuardado = { ...r.escenario, creado: previo?.creado ?? r.escenario.creado ?? ahora, actualizado: ahora };
    await this.poner(escenario);
    return { ok: true, escenario, descartados: r.descartados };
  }

  /** El escenario con ese id, leído con `leerEscenarioArmado` (sin lo mal armado). undefined si no está o ya no se puede leer. */
  async leer(id: string): Promise<EscenarioArmadoGuardado | undefined> {
    const c = await this.crudo(id);
    if (c === undefined) return undefined;
    const r = leerEscenarioArmado(c);
    return r.ok ? r.escenario : undefined;
  }

  /** Todos los que se pueden leer (del más reciente al más viejo) y, aparte, los que no, con su motivo. */
  async listar(): Promise<{ escenarios: EscenarioArmadoGuardado[]; ilegibles: EscenarioIlegible[] }> {
    const todos = await this.tienda.todos();
    const escenarios: EscenarioArmadoGuardado[] = [];
    const ilegibles: EscenarioIlegible[] = [];
    for (const c of todos) {
      const r = leerEscenarioArmado(c);
      if (r.ok) escenarios.push(r.escenario);
      else ilegibles.push({ id: String((c as { id?: unknown } | null)?.id ?? '?'), motivo: r.motivo });
    }
    return { escenarios: escenariosOrdenados(escenarios), ilegibles };
  }

  /** «Mis escenarios» de un terreno, del más reciente al más viejo (`escenariosDeTerreno`). Lee solo los de ese terreno (índice por `base`). */
  async listarDeTerreno(base: string): Promise<EscenarioArmadoGuardado[]> {
    const crudos = await this.tienda.deTerreno(base);
    const ok = crudos.map((c) => leerEscenarioArmado(c, base)).flatMap((r) => (r.ok ? [r.escenario] : []));
    return escenariosDeTerreno(ok, base);
  }

  /**
   * Cambia el nombre. Un nombre vacío o de más de `NOMBRE_ESCENARIO_MAX` caracteres no sirve (motivo de `motivoNombreEscenario`); si otro escenario del mismo
   * terreno ya lo usa, queda libre con «(2)», «(3)»… (`nombreEscenarioLibre`). Su propio nombre no cuenta como usado.
   */
  async renombrar(id: string, nombre: string): Promise<ResultadoAlmacenEscenario> {
    const motivo = motivoNombreEscenario(nombre);
    if (motivo) return { ok: false, motivo };
    const e = await this.leer(id);
    if (!e) return { ok: false, motivo: 'el escenario no está guardado' };
    const otros = (await this.listarDeTerreno(e.base)).filter((x) => x.id !== id);
    const libre = nombreEscenarioLibre(otros, e.base, nombre);
    const escenario: EscenarioArmadoGuardado = { ...e, nombre: libre, actualizado: this.ahora() };
    await this.poner(escenario);
    return { ok: true, escenario, descartados: [] };
  }

  async borrar(id: string): Promise<void> {
    await this.tienda.quitar(id);
  }

  /** El texto .json del escenario con ese id (y un nombre de archivo), o undefined si no está. */
  async exportar(id: string): Promise<{ archivo: string; texto: string } | undefined> {
    const e = await this.leer(id);
    return e ? { archivo: nombreArchivoEscenario(e), texto: exportarEscenario(e) } : undefined;
  }

  /**
   * Importa un .json sobre el terreno abierto (`base`). Lo lee con `leerEscenarioArmado(texto, base)`: si no carga (no es JSON, otra versión, otro terreno…),
   * no guarda y dice por qué; lo mal armado se descarta con motivo y el resto entra. Siempre entra como uno nuevo: id nuevo (no pisa uno guardado, aunque venga
   * del mismo juego) y nombre libre en el terreno («(2)» si ya está). `creado` y `actualizado` pasan a ahora.
   */
  async importar(texto: string, base: string): Promise<ResultadoAlmacenEscenario> {
    const r = leerEscenarioArmado(texto, base);
    if (!r.ok) return r;
    const lista = await this.listarDeTerreno(base);
    const ahora = this.ahora();
    const escenario: EscenarioArmadoGuardado = {
      ...r.escenario,
      id: this.nuevoId(),
      nombre: nombreEscenarioLibre(lista, base, r.escenario.nombre.slice(0, NOMBRE_ESCENARIO_MAX)),
      creado: ahora,
      actualizado: ahora,
    };
    await this.poner(escenario);
    return { ok: true, escenario, descartados: r.descartados };
  }
}

/** Del más reciente al más viejo por `actualizado`, y por nombre si empatan (el mismo orden que `escenariosDeTerreno`). Pura. */
function escenariosOrdenados(l: EscenarioArmadoGuardado[]): EscenarioArmadoGuardado[] {
  return l.sort((a, b) => (a.actualizado === b.actualizado ? a.nombre.localeCompare(b.nombre) : a.actualizado < b.actualizado ? 1 : -1));
}

// — BL-T12-MODO: abrir con o sin almacenamiento, y el último escenario abierto por terreno —

/**
 * Abre «Mis escenarios»: en IndexedDB si el navegador deja; si no (no hay `indexedDB`, o abrirla falla, como en navegación privada), en la memoria de la
 * pestaña con `sinGuardar: true` (ES13: chip «sin guardar» y la línea «Este navegador no deja guardar…»).
 */
export async function abrirAlmacenEscenarios(
  fabrica: IDBFactory | null | undefined = (globalThis as { indexedDB?: IDBFactory }).indexedDB,
  opciones: OpcionesAlmacenEscenarios = {},
): Promise<{ almacen: AlmacenEscenarios; sinGuardar: boolean }> {
  if (fabrica) {
    try {
      const a = new AlmacenEscenarios(fabrica, opciones);
      if (await a.listo()) return { almacen: a, sinGuardar: false };
    } catch {
      // sigue abajo
    }
  }
  return { almacen: new AlmacenEscenarios(new TiendaMemoria(), opciones), sinGuardar: true };
}

/** Lo mínimo de `Storage` que usa el último abierto (así se prueba en Node con un objeto). */
export type AlmacenClaves = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** La clave de `localStorage` del último escenario abierto en un terreno. */
export const claveUltimoAbierto = (base: string) => `blocky-escenario-ultimo:${base}`;

function claves(s?: AlmacenClaves | null): AlmacenClaves | null {
  if (s !== undefined) return s;
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** El id del último escenario abierto en el terreno `base` (al volver a «Mundo · Objetos» se abre ese), o null. Sin almacenamiento, null. */
export function leerUltimoAbierto(base: string, s?: AlmacenClaves | null): string | null {
  try {
    return claves(s)?.getItem(claveUltimoAbierto(base)) ?? null;
  } catch {
    return null;
  }
}

/** Anota (o borra, con null) el último escenario abierto en el terreno `base`. Sin almacenamiento no hace nada. */
export function fijarUltimoAbierto(base: string, id: string | null, s?: AlmacenClaves | null): void {
  try {
    const c = claves(s);
    if (!c) return;
    if (id === null) c.removeItem(claveUltimoAbierto(base));
    else c.setItem(claveUltimoAbierto(base), id);
  } catch {
    // sin almacenamiento: dura lo que la pestaña
  }
}

/**
 * Cuál abrir al entrar en un terreno: el último abierto si sigue en la lista; si no, el más reciente (la lista viene del más reciente al más viejo);
 * null si el terreno no tiene escenarios. Pura.
 */
export function escenarioAAbrir(lista: readonly Pick<EscenarioArmadoGuardado, 'id'>[], ultimo: string | null): string | null {
  if (ultimo && lista.some((e) => e.id === ultimo)) return ultimo;
  return lista[0]?.id ?? null;
}
