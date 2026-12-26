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

/** `armando`: la referencia del kit que se está armando (F18, D-160), para seguirlo al abrir el plano. */
export function crearPlano(grafo: GrafoVehiculo, nombre: string, miniatura: string | null, id = nuevoId(), creado?: string, armando: GrafoVehiculo | null = null): PlanoGuardado {
  const ahora = new Date().toISOString();
  return { id, nombre, creado: creado ?? ahora, actualizado: ahora, miniatura, vehiculo: serializarGrafo({ ...grafo, nombre }), ...(armando ? { armando: serializarGrafo(armando) } : {}) };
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

  /** F18: los planos que traen un kit, entero o a medio armar, para marcarlos en la lista. */
  async conKit(): Promise<PlanoGuardado[]> {
    return (await this.tienda.todos()).filter((p) => p.armando !== undefined || p.vehiculo.grafo.kit !== undefined);
  }

  /**
   * BL-MJ-13: pone la foto de un plano sin tocar nada más (ni `actualizado`: la lista no cambia de orden por ganar la foto).
   * true si la guardó; false si el plano ya no está.
   */
  async ponerMiniatura(id: string, miniatura: string): Promise<boolean> {
    const p = await this.tienda.obtener(id);
    if (!p) return false;
    await this.tienda.poner({ ...p, miniatura });
    return true;
  }

  /** Busca por nombre para sobrescribir en vez de duplicar. */
  async porNombre(nombre: string): Promise<PlanoGuardado | undefined> {
    const todos = await this.tienda.todos();
    return todos.find((p) => p.nombre === nombre);
  }
}

/**
 * BL-MJ-13: un plano abierto que no tiene foto (viejo, de rescate o guardado sin dibujo) la gana: `dibujar` la saca del vehículo ya abierto y se guarda.
 * Si ya tenía, o no se pudo dibujar, no hace nada. Devuelve la foto guardada o null. No falla (lo que falle queda en null).
 */
export async function completarMiniatura(almacen: Pick<AlmacenPlanos, 'cargar' | 'ponerMiniatura'>, id: string, dibujar: () => string | null): Promise<string | null> {
  try {
    const p = await almacen.cargar(id);
    if (!p || p.miniatura) return null;
    const foto = dibujar();
    if (!foto) return null;
    return (await almacen.ponerMiniatura(id, foto)) ? foto : null;
  } catch {
    return null;
  }
}

/** El texto del archivo de un plano: el vehículo y, si es un kit a medio armar, la referencia del kit (`armando`), para seguirlo donde se abra. Pura. */
export const textoArchivo = (plano: Pick<PlanoGuardado, 'vehiculo' | 'armando'>): string => JSON.stringify({ ...plano.vehiculo, ...(plano.armando ? { armando: plano.armando } : {}) }, null, 2);

/** Descarga el plano como archivo .json (la copia que no se pierde). */
export function exportarArchivo(plano: PlanoGuardado): void {
  const blob = new Blob([textoArchivo(plano)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${plano.nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'vehiculo'}.blocky.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
