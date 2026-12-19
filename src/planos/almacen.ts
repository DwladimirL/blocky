// Nodo `guardado-planos` (D-4): planos en IndexedDB y en archivo .json. Sin IndexedDB, en la memoria de la pestaña (BL-MJ-2, `tienda.ts`).
import type { PlanoGuardado, ResumenPlano } from '../contratos/planos';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { serializarGrafo } from '../vehiculo/serializacion';
import { fabricaDelNavegador, TiendaSegura, type TiendaObjetos } from './tienda';

const BASE = 'blocky';
const ALMACEN = 'planos';

export function nuevoId(): string {
  const c = globalThis.crypto;
  return c && 'randomUUID' in c ? c.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function crearPlano(grafo: GrafoVehiculo, nombre: string, miniatura: string | null, id = nuevoId(), creado?: string): PlanoGuardado {
  const ahora = new Date().toISOString();
  return { id, nombre, creado: creado ?? ahora, actualizado: ahora, miniatura, vehiculo: serializarGrafo({ ...grafo, nombre }) };
}

/**
 * Los planos del jugador. En IndexedDB (base `blocky`); sin IndexedDB (navegación privada, BL-F12-VIVO ES13) caen a la memoria de la pestaña
 * (`persistente` false, `listo()` da false) en vez de fallar: guardar y abrir funcionan hasta cerrar la pestaña, y el arranque lo avisa.
 */
export class AlmacenPlanos {
  private readonly tienda: TiendaObjetos<PlanoGuardado>;

  /** `fabrica`: la `IDBFactory` (por defecto la del navegador; null = no hay) o una `TiendaObjetos` ya hecha (p. ej. `TiendaMemoriaObjetos`). */
  constructor(fabrica: IDBFactory | TiendaObjetos<PlanoGuardado> | null = fabricaDelNavegador()) {
    this.tienda = fabrica && 'obtener' in fabrica ? fabrica : new TiendaSegura<PlanoGuardado>(fabrica, BASE, ALMACEN);
  }

  /** true si guarda de verdad; false si es la memoria de la pestaña. Se sabe tras `listo()`. */
  get persistente(): boolean {
    return this.tienda.persistente;
  }

  /** Espera a saber dónde se guarda: true IndexedDB, false memoria. Nunca falla. */
  listo(): Promise<boolean> {
    return this.tienda.listo();
  }

  async guardar(plano: PlanoGuardado): Promise<void> {
    await this.tienda.poner(plano);
  }

  async cargar(id: string): Promise<PlanoGuardado | undefined> {
    return this.tienda.obtener(id);
  }

  async borrar(id: string): Promise<void> {
    await this.tienda.quitar(id);
  }

  /** La lista, del más reciente al más viejo. */
  async listar(): Promise<ResumenPlano[]> {
    const todos = await this.tienda.todos();
    return todos
      .map((p) => ({ id: p.id, nombre: p.nombre, actualizado: p.actualizado, miniatura: p.miniatura, piezas: p.vehiculo.grafo.piezas.length }))
      .sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }

  /** Busca por nombre para sobrescribir en vez de duplicar. */
  async porNombre(nombre: string): Promise<PlanoGuardado | undefined> {
    const todos = await this.tienda.todos();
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
