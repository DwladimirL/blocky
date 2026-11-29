// Nodo `guardado-planos` (D-4): planos en IndexedDB y en archivo .json.
import type { PlanoGuardado, ResumenPlano } from '../contratos/planos';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { serializarGrafo } from '../vehiculo/serializacion';

const BASE = 'blocky';
const ALMACEN = 'planos';

function abrir(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = fabrica.open(BASE, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(ALMACEN)) r.result.createObjectStore(ALMACEN, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('no se pudo abrir IndexedDB'));
  });
}

function pedido<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('IndexedDB falló'));
  });
}

export function nuevoId(): string {
  const c = globalThis.crypto;
  return c && 'randomUUID' in c ? c.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function crearPlano(grafo: GrafoVehiculo, nombre: string, miniatura: string | null, id = nuevoId(), creado?: string): PlanoGuardado {
  const ahora = new Date().toISOString();
  return { id, nombre, creado: creado ?? ahora, actualizado: ahora, miniatura, vehiculo: serializarGrafo({ ...grafo, nombre }) };
}

export class AlmacenPlanos {
  private db: Promise<IDBDatabase>;

  constructor(fabrica: IDBFactory = indexedDB) {
    this.db = abrir(fabrica);
  }

  async guardar(plano: PlanoGuardado): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).put(plano));
  }

  async cargar(id: string): Promise<PlanoGuardado | undefined> {
    const db = await this.db;
    return pedido<PlanoGuardado | undefined>(db.transaction(ALMACEN).objectStore(ALMACEN).get(id));
  }

  async borrar(id: string): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).delete(id));
  }

  /** La lista, del más reciente al más viejo. */
  async listar(): Promise<ResumenPlano[]> {
    const db = await this.db;
    const todos = await pedido<PlanoGuardado[]>(db.transaction(ALMACEN).objectStore(ALMACEN).getAll());
    return todos
      .map((p) => ({ id: p.id, nombre: p.nombre, actualizado: p.actualizado, miniatura: p.miniatura, piezas: p.vehiculo.grafo.piezas.length }))
      .sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }

  /** Busca por nombre para sobrescribir en vez de duplicar. */
  async porNombre(nombre: string): Promise<PlanoGuardado | undefined> {
    const db = await this.db;
    const todos = await pedido<PlanoGuardado[]>(db.transaction(ALMACEN).objectStore(ALMACEN).getAll());
    return todos.find((p) => p.nombre === nombre);
  }
}

/** Descarga el plano como archivo .json (la copia que no se pierde). */
export function exportarArchivo(plano: PlanoGuardado): void {
  const blob = new Blob([JSON.stringify(plano.vehiculo, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${plano.nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'vehiculo'}.blocky.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
