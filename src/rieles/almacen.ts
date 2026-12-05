// Nodo `rieles` (F8, BL-T8-EDITOR-VIA): las vías guardadas en IndexedDB, en su propia base (`blocky-vias`), aparte de los planos y de los ensambles
// (como `src/ensambles/almacen.ts`, D-48): abrir o borrar una no toca las otras, y un plano de antes carga igual.
// Se guarda la forma del contrato (`serializarVia`) y se lee con `leerVia`: una vía que no se puede leer no tumba la lista.
import { leerVia, serializarVia, type Via, type ViaGuardada } from '../contratos/rieles';

export const BASE_VIAS = 'blocky-vias';
const ALMACEN = 'vias';

/** El id con que el modo «Vía» guarda la vía de un escenario (la vía queda guardada con el escenario: `ModoVia.md`, criterio 12). */
export function idViaDeEscenario(escenario: string): string {
  return `escenario:${escenario}`;
}

function abrir(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = fabrica.open(BASE_VIAS, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(ALMACEN)) r.result.createObjectStore(ALMACEN, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('no se pudo abrir el almacén de vías'));
  });
}

function pedido<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('IndexedDB falló'));
  });
}

/** Una `ViaGuardada` con la vía serializada y las fechas en ISO 8601 (conserva `creado` si ya existía). */
export function crearViaGuardada(id: string, via: Via, creado?: string, ahora = new Date().toISOString()): ViaGuardada {
  return { id, nombre: via.nombre, creado: creado ?? ahora, actualizado: ahora, via: serializarVia(via) };
}

export class AlmacenVias {
  private db: Promise<IDBDatabase>;

  constructor(fabrica: IDBFactory = indexedDB) {
    this.db = abrir(fabrica);
  }

  /** Guarda (o reemplaza, con el mismo id) la vía con ese id. */
  async guardar(id: string, via: Via): Promise<ViaGuardada> {
    const db = await this.db;
    const previa = await pedido<ViaGuardada | undefined>(db.transaction(ALMACEN).objectStore(ALMACEN).get(id));
    const g = crearViaGuardada(id, via, previa?.creado);
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).put(g));
    return g;
  }

  /** La vía guardada con ese id, leída con `leerVia`. undefined si no está o no se puede leer. */
  async cargar(id: string): Promise<Via | undefined> {
    const db = await this.db;
    const crudo = await pedido<ViaGuardada | undefined>(db.transaction(ALMACEN).objectStore(ALMACEN).get(id));
    if (!crudo) return undefined;
    const r = leerVia(crudo.via);
    return r.ok ? r.via : undefined;
  }

  async borrar(id: string): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).delete(id));
  }

  /** Las que se pueden leer, de la más reciente a la más vieja. */
  async listar(): Promise<ViaGuardada[]> {
    const db = await this.db;
    const todas = await pedido<ViaGuardada[]>(db.transaction(ALMACEN).objectStore(ALMACEN).getAll());
    return todas.filter((g) => leerVia(g.via).ok).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }
}
