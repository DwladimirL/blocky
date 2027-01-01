// Nodo `ensambles` (D-48): la biblioteca de ensambles en IndexedDB, aparte de los planos (su propia base, `blocky-ensambles`), y su archivo `.json`.
// Leer es tolerante (`leerEnsamble`): una pieza que ya no existe queda como «pieza faltante» y nunca tumba la biblioteca.
import type { ArchivoEnsamble, EnsambleGuardado, MiPieza, ResumenEnsamble } from '../contratos/ensambles';
import { ensambleBienFormado, FORMATO_ENSAMBLE, leerEnsamble, misPiezas, resumenEnsamble } from '../contratos/ensambles';
import type { PiezaColocada } from '../contratos/vehiculo';
import { motoresQueValen, sinOrigenDeMotores } from '../motor-propio/limpiar';
import { nuevoIdEnsamble } from './guardar';

/** Base propia: así abrir la de planos (versión 1) no cambia, y borrar una no toca la otra (criterio 8 de F6). */
export const BASE_ENSAMBLES = 'blocky-ensambles';
const ALMACEN = 'ensambles';

/** Lo que muestra la biblioteca de cada ensamble: su resumen, sus cifras, cuántos puntos de montaje y qué piezas ya no existen. */
export interface FichaEnsamble extends ResumenEnsamble {
  cifras: EnsambleGuardado['cifras'];
  puntosMontaje: number;
  /** Tipos de pieza del ensamble que ya no están en el catálogo (sin repetir). */
  faltantes: string[];
}

function abrir(fabrica: IDBFactory): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = fabrica.open(BASE_ENSAMBLES, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(ALMACEN)) r.result.createObjectStore(ALMACEN, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('no se pudo abrir la biblioteca de ensambles'));
  });
}

function pedido<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, mal) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error ?? new Error('IndexedDB falló'));
  });
}

/** La ficha de un ensamble para la lista. `tipoExiste` dice qué piezas siguen en el catálogo. */
export function fichaDe(e: EnsambleGuardado, tipoExiste: (tipo: string) => boolean): FichaEnsamble {
  const faltantes = [...new Set(e.contenido.grafo.piezas.map((p) => p.tipo).filter((t) => !tipoExiste(t)))];
  return { ...resumenEnsamble(e), cifras: e.cifras.map((c) => ({ ...c })), puntosMontaje: e.montaje.length, faltantes };
}

export class AlmacenEnsambles {
  private db: Promise<IDBDatabase>;

  constructor(
    private readonly tipoExiste: (tipo: string) => boolean,
    fabrica: IDBFactory = indexedDB,
  ) {
    this.db = abrir(fabrica);
  }

  /** Guarda (o reemplaza, con el mismo id). Solo un ensamble bien armado. */
  async guardar(e: EnsambleGuardado): Promise<void> {
    if (!ensambleBienFormado(e)) throw new Error('el ensamble no está bien armado');
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).put(structuredClone(e)));
  }

  /** Lee un ensamble guardado, tolerante. undefined si no está o no se puede leer. */
  async cargar(id: string): Promise<{ ensamble: EnsambleGuardado; faltantes: string[]; camposDescartados: string[] } | undefined> {
    const db = await this.db;
    const crudo = await pedido<unknown>(db.transaction(ALMACEN).objectStore(ALMACEN).get(id));
    if (crudo === undefined) return undefined;
    const r = leerEnsamble(crudo, this.tipoExiste);
    return r.ok ? { ensamble: r.ensamble, faltantes: r.faltantes, camposDescartados: r.camposDescartados } : undefined;
  }

  async borrar(id: string): Promise<void> {
    const db = await this.db;
    await pedido(db.transaction(ALMACEN, 'readwrite').objectStore(ALMACEN).delete(id));
  }

  /** Todos los que se pueden leer, del más reciente al más viejo. */
  async todos(): Promise<EnsambleGuardado[]> {
    const db = await this.db;
    const crudos = await pedido<unknown[]>(db.transaction(ALMACEN).objectStore(ALMACEN).getAll());
    const r: EnsambleGuardado[] = [];
    for (const c of crudos) {
      const l = leerEnsamble(c, this.tipoExiste);
      if (l.ok) r.push(l.ensamble);
    }
    return r.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }

  /** Las fichas de la biblioteca, del más reciente al más viejo. */
  async listar(): Promise<FichaEnsamble[]> {
    return (await this.todos()).map((e) => fichaDe(e, this.tipoExiste));
  }

  /** F10 (D-94): la pestaña «Mis piezas» del catálogo: piezas mías y ensambles juntos, la más reciente primero (`misPiezas` del contrato). */
  async misPiezas(): Promise<MiPieza[]> {
    return misPiezas((await this.todos()).map(resumenEnsamble));
  }

  /** Los nombres de todo lo guardado (piezas mías y ensambles), para proponer uno que no se repita. */
  async nombres(): Promise<string[]> {
    return (await this.todos()).map((e) => e.nombre);
  }

  /** El que se llama así (sin distinguir mayúsculas ni espacios de los extremos), para avisar antes de pisarlo. */
  async porNombre(nombre: string): Promise<EnsambleGuardado | undefined> {
    const n = nombre.trim().toLocaleLowerCase('es');
    return (await this.todos()).find((e) => e.nombre.trim().toLocaleLowerCase('es') === n);
  }

  /** Renombra uno guardado. Falla si el nombre está vacío o ya lo usa otro. */
  async renombrar(id: string, nombre: string): Promise<{ ok: true } | { ok: false; motivo: string }> {
    const limpio = nombre.trim();
    if (!limpio) return { ok: false, motivo: 'el nombre no puede quedar vacío' };
    const otro = await this.porNombre(limpio);
    if (otro && otro.id !== id) return { ok: false, motivo: `ya hay un ensamble «${otro.nombre}»` };
    const c = await this.cargar(id);
    if (!c) return { ok: false, motivo: 'ese ensamble ya no está' };
    await this.guardar({ ...c.ensamble, nombre: limpio, contenido: { ...c.ensamble.contenido, grafo: { ...c.ensamble.contenido.grafo, nombre: limpio } }, actualizado: new Date().toISOString() });
    return { ok: true };
  }

  /** Duplica uno guardado con un id nuevo y «(copia)» en el nombre. */
  async duplicar(id: string): Promise<EnsambleGuardado | undefined> {
    const c = await this.cargar(id);
    if (!c) return undefined;
    const nombre = await this.nombreLibre(`${c.ensamble.nombre} (copia)`);
    const ahora = new Date().toISOString();
    const e = { ...structuredClone(c.ensamble), id: nuevoIdEnsamble(), nombre, creado: ahora, actualizado: ahora };
    await this.guardar(e);
    return e;
  }

  /** `base`, o `base (2)`, `base (3)`… el primero que nadie usa. */
  async nombreLibre(base: string): Promise<string> {
    const usados = new Set((await this.todos()).map((e) => e.nombre.trim().toLocaleLowerCase('es')));
    if (!usados.has(base.trim().toLocaleLowerCase('es'))) return base;
    for (let n = 2; ; n++) if (!usados.has(`${base} (${n})`.toLocaleLowerCase('es'))) return `${base} (${n})`;
  }

  /**
   * Importa un `.json`: lo lee tolerante y lo guarda como uno nuevo (id nuevo, nombre libre), así nunca pisa uno de la biblioteca.
   * Si no es un ensamble, no cambia nada y da el motivo de `leerEnsamble`.
   */
  async importar(texto: string): Promise<{ ok: true; ensamble: EnsambleGuardado; faltantes: string[] } | { ok: false; motivo: string }> {
    const r = leerEnsamble(texto, this.tipoExiste);
    if (!r.ok) return { ok: false, motivo: r.motivo };
    // F24 (D-203): un motor ajeno se limpia como el de un archivo, y su «guardado» no es el de este navegador.
    const { contenido } = r.ensamble;
    const e: EnsambleGuardado = { ...r.ensamble, contenido: { ...contenido, grafo: sinOrigenDeMotores({ ...contenido.grafo, piezas: motoresQueValen(contenido.grafo.piezas, () => undefined) as PiezaColocada[] }) }, id: nuevoIdEnsamble(), nombre: await this.nombreLibre(r.ensamble.nombre) };
    if (!e.creado) e.creado = new Date().toISOString();
    if (!e.actualizado) e.actualizado = e.creado;
    await this.guardar(e);
    return { ok: true, ensamble: e, faltantes: fichaDe(e, this.tipoExiste).faltantes };
  }
}

/** El texto del `.json` de un ensamble, con su marca `formato` (para no confundirlo con un plano). */
export function textoArchivoEnsamble(e: EnsambleGuardado): string {
  const archivo: ArchivoEnsamble = { formato: FORMATO_ENSAMBLE, ...structuredClone(e) };
  return JSON.stringify(archivo, null, 2);
}

/** El nombre del archivo: el del ensamble sin signos raros, con `.ensamble.json`. */
export function nombreArchivoEnsamble(e: Pick<EnsambleGuardado, 'nombre'>): string {
  return `${e.nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'ensamble'}.ensamble.json`;
}

/** Descarga el ensamble como archivo `.json` (la copia que no se pierde y que pasa entre Safari y la app de inicio). */
export function exportarArchivoEnsamble(e: EnsambleGuardado): void {
  const blob = new Blob([textoArchivoEnsamble(e)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombreArchivoEnsamble(e);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
