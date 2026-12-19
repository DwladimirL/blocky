// Nodo `rieles` (F8, BL-T8-EDITOR-VIA): las vías guardadas en IndexedDB, en su propia base (`blocky-vias`), aparte de los planos y de los ensambles
// (como `src/ensambles/almacen.ts`, D-48): abrir o borrar una no toca las otras, y un plano de antes carga igual.
// Sin IndexedDB (navegación privada, BL-MJ-2) cae a la memoria de la pestaña con `persistente` false, en vez de fallar.
// Se guarda la forma del contrato (`serializarVia`) y se lee con `leerVia`: una vía que no se puede leer no tumba la lista.
import { leerVia, serializarVia, type Via, type ViaGuardada } from '../contratos/rieles';
import { fabricaDelNavegador, TiendaSegura, type TiendaObjetos } from '../planos/tienda';

export const BASE_VIAS = 'blocky-vias';
const ALMACEN = 'vias';

/** El id con que el modo «Vía» guarda la vía de un escenario (la vía queda guardada con el escenario: `ModoVia.md`, criterio 12). */
export function idViaDeEscenario(escenario: string): string {
  return `escenario:${escenario}`;
}

/** Una `ViaGuardada` con la vía serializada y las fechas en ISO 8601 (conserva `creado` si ya existía). */
export function crearViaGuardada(id: string, via: Via, creado?: string, ahora = new Date().toISOString()): ViaGuardada {
  return { id, nombre: via.nombre, creado: creado ?? ahora, actualizado: ahora, via: serializarVia(via) };
}

export class AlmacenVias {
  private readonly tienda: TiendaObjetos<ViaGuardada>;

  /** `fabrica`: la `IDBFactory` (por defecto la del navegador; null = no hay) o una `TiendaObjetos` ya hecha. Sin IndexedDB (BL-MJ-2, ES13), la memoria de la pestaña. */
  constructor(fabrica: IDBFactory | TiendaObjetos<ViaGuardada> | null = fabricaDelNavegador()) {
    this.tienda = fabrica && 'obtener' in fabrica ? fabrica : new TiendaSegura<ViaGuardada>(fabrica, BASE_VIAS, ALMACEN);
  }

  /** true si guarda de verdad; false si es la memoria de la pestaña («no se guarda al cerrar»). Se sabe tras `listo()`. */
  get persistente(): boolean {
    return this.tienda.persistente;
  }

  /** Espera a saber dónde se guarda: true IndexedDB, false memoria. Nunca falla. */
  listo(): Promise<boolean> {
    return this.tienda.listo();
  }

  /** Guarda (o reemplaza, con el mismo id) la vía con ese id. */
  async guardar(id: string, via: Via): Promise<ViaGuardada> {
    const previa = await this.tienda.obtener(id);
    const g = crearViaGuardada(id, via, previa?.creado);
    await this.tienda.poner(g);
    return g;
  }

  /** La vía guardada con ese id, leída con `leerVia`. undefined si no está o no se puede leer. */
  async cargar(id: string): Promise<Via | undefined> {
    const crudo = await this.tienda.obtener(id);
    if (!crudo) return undefined;
    const r = leerVia(crudo.via);
    return r.ok ? r.via : undefined;
  }

  async borrar(id: string): Promise<void> {
    await this.tienda.quitar(id);
  }

  /** Las que se pueden leer, de la más reciente a la más vieja. */
  async listar(): Promise<ViaGuardada[]> {
    const todas = await this.tienda.todos();
    return todas.filter((g) => leerVia(g.via).ok).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
  }
}
