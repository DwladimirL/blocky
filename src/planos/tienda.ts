// Nodo `guardado-planos` (BL-MJ-2): dónde viven los datos crudos de un almacén. IndexedDB si el navegador lo deja; si no (navegación privada sin
// almacenamiento, `indexedDB` ausente o que no abre: hallazgo ES13 de BL-F12-VIVO), la memoria de la pestaña, que dura hasta cerrarla.
// La misma idea que `TiendaMemoria` de `src/escenarios/almacen.ts`, para planos, vías y el autoguardado. Nunca deja una promesa rechazada sin atender.

/** Una tienda de objetos con `id`, del lado de IndexedDB o de la memoria. Devuelve copias (como IndexedDB), así nadie cambia lo guardado en sitio. */
export interface TiendaObjetos<T extends { id: string }> {
  obtener(id: string): Promise<T | undefined>;
  poner(v: T): Promise<void>;
  todos(): Promise<T[]>;
  quitar(id: string): Promise<void>;
  /** true si guarda de verdad (sobrevive a cerrar la pestaña); false si es la memoria de la pestaña. Se sabe cuando `listo()` termina. */
  readonly persistente: boolean;
  /** Espera a saber dónde se guarda. true: IndexedDB; false: memoria (el navegador no deja guardar). Nunca falla. */
  listo(): Promise<boolean>;
}

/** La `IDBFactory` del navegador, o null si no hay (sin acceso a `indexedDB`, o acceso que tira error). */
export function fabricaDelNavegador(): IDBFactory | null {
  try {
    const f = (globalThis as { indexedDB?: IDBFactory | null }).indexedDB;
    return f && typeof f.open === 'function' ? f : null;
  } catch {
    return null;
  }
}

function abrirBase(fabrica: IDBFactory, base: string, almacen: string): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    // `open` puede tirar en el acto (SecurityError, contexto sin almacenamiento): el `Promise` lo vuelve rechazo.
    const r = fabrica.open(base, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(almacen)) r.result.createObjectStore(almacen, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error(`no se pudo abrir ${base}`));
    r.onblocked = () => mal(new Error(`${base} está bloqueada por otra pestaña`));
  });
}

function pedido<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('IndexedDB falló'));
  });
}

/** En la memoria de la pestaña: copias estructuradas, como IndexedDB. */
export class TiendaMemoriaObjetos<T extends { id: string }> implements TiendaObjetos<T> {
  readonly persistente = false;
  private readonly datos = new Map<string, T>();
  async obtener(id: string): Promise<T | undefined> {
    const v = this.datos.get(id);
    return v === undefined ? undefined : structuredClone(v);
  }
  async poner(v: T): Promise<void> {
    this.datos.set(v.id, structuredClone(v));
  }
  async todos(): Promise<T[]> {
    return [...this.datos.values()].map((v) => structuredClone(v));
  }
  async quitar(id: string): Promise<void> {
    this.datos.delete(id);
  }
  async listo(): Promise<boolean> {
    return false;
  }
}

/**
 * IndexedDB si abre; si no, memoria. Cada operación espera a saber cuál; la primera vez que la base no abre, todo pasa a la memoria (lo que se haya
 * pedido antes también: no se pierde nada de la pestaña). `fabrica` null o ausente = no hay IndexedDB.
 */
export class TiendaSegura<T extends { id: string }> implements TiendaObjetos<T> {
  private persiste = false;
  private readonly destino: Promise<{ db: IDBDatabase } | { memoria: TiendaMemoriaObjetos<T> }>;

  constructor(
    fabrica: IDBFactory | null | undefined,
    base: string,
    private readonly almacen: string,
  ) {
    const memoria = () => ({ memoria: new TiendaMemoriaObjetos<T>() });
    this.destino = fabrica
      ? abrirBase(fabrica, base, almacen).then(
          (db) => {
            this.persiste = true;
            return { db };
          },
          () => memoria(),
        )
      : Promise.resolve(memoria());
  }

  get persistente(): boolean {
    return this.persiste;
  }

  async listo(): Promise<boolean> {
    await this.destino;
    return this.persiste;
  }

  async obtener(id: string): Promise<T | undefined> {
    const d = await this.destino;
    if ('memoria' in d) return d.memoria.obtener(id);
    return pedido<T | undefined>(d.db.transaction(this.almacen).objectStore(this.almacen).get(id));
  }

  async poner(v: T): Promise<void> {
    const d = await this.destino;
    if ('memoria' in d) return d.memoria.poner(v);
    await pedido(d.db.transaction(this.almacen, 'readwrite').objectStore(this.almacen).put(v));
  }

  async todos(): Promise<T[]> {
    const d = await this.destino;
    if ('memoria' in d) return d.memoria.todos();
    return pedido<T[]>(d.db.transaction(this.almacen).objectStore(this.almacen).getAll());
  }

  async quitar(id: string): Promise<void> {
    const d = await this.destino;
    if ('memoria' in d) return d.memoria.quitar(id);
    await pedido(d.db.transaction(this.almacen, 'readwrite').objectStore(this.almacen).delete(id));
  }
}

/** El texto que acompaña todo lo que se guarda solo en la pestaña (BL-MJ-2, como el chip «sin guardar» de los escenarios). */
export const AVISO_SIN_GUARDAR = 'Este navegador no deja guardar (navegación privada): lo que armes queda en esta pestaña y no se guarda al cerrar. Exportar deja una copia en archivo.';
