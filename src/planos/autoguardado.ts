// Nodo `guardado-planos` (BL-MJ-2): el guardado automático del taller. Una sola ranura («autoguardado») en su propia base IndexedDB
// (`blocky-autoguardado`, aparte de los planos del jugador: guardar aquí nunca toca un plano), escrita 2 s después del último cambio del grafo.
// Sin IndexedDB cae a la memoria de la pestaña (`tienda.ts`). Al abrir, `hayQueOfrecer` dice si lo guardado es distinto del vehículo de inicio.
import { FORMATO_GRAFO, type GrafoVehiculo } from '../contratos/vehiculo';
import { serializarGrafo } from '../vehiculo/serializacion';
import { fabricaDelNavegador, TiendaSegura, type TiendaObjetos } from './tienda';

export const BASE_AUTOGUARDADO = 'blocky-autoguardado';
const ALMACEN = 'ranuras';
/** El id de la única ranura. */
export const RANURA_AUTOGUARDADO = 'autoguardado';
/** Antirrebote: se escribe 2 s después del último cambio (varios cambios seguidos, una escritura). */
export const ESPERA_AUTOGUARDADO_MS = 2000;

/** Lo que queda en la ranura: el grafo serializado (la misma forma que un plano, `serializarGrafo`) y cuándo. */
export interface Autoguardado {
  id: typeof RANURA_AUTOGUARDADO;
  /** ISO 8601. */
  guardado: string;
  vehiculo: ReturnType<typeof serializarGrafo>;
  /** F18 (D-160): la referencia del kit que se estaba armando, como en un plano (`PlanoGuardado.armando`). */
  armando?: ReturnType<typeof serializarGrafo>;
  /** Piezas del vehículo guardado (para la hoja «Seguir con lo de la última vez»). */
  piezas: number;
}

/** El texto canónico de un grafo para comparar (mismo vehículo = mismo texto). Pura. */
export function huellaGrafo(grafo: GrafoVehiculo): string {
  return JSON.stringify(serializarGrafo(grafo));
}

/** Lo mismo con el kit que se arma sobre él: abrir o cerrar un kit también es un cambio que guardar, aunque el vehículo sea igual. */
const huellaDe = (grafo: GrafoVehiculo, armando: GrafoVehiculo | null): string => (armando ? `${huellaGrafo(grafo)}\n${huellaGrafo(armando)}` : huellaGrafo(grafo));

/** true si lo guardado merece la hoja: existe, trae un kit a medio armar (aunque aún sin piezas) o trae piezas y no es el vehículo con que arrancó la app. Pura. */
export function hayQueOfrecer(guardado: Autoguardado | undefined, inicio: GrafoVehiculo): guardado is Autoguardado {
  if (guardado?.armando) return true;
  if (!guardado || guardado.piezas === 0) return false;
  return JSON.stringify(guardado.vehiculo) !== huellaGrafo(inicio);
}

/** La ranura del autoguardado. */
export class AlmacenAutoguardado {
  private readonly tienda: TiendaObjetos<Autoguardado>;
  private readonly ahora: () => string;

  constructor(fabrica: IDBFactory | TiendaObjetos<Autoguardado> | null = fabricaDelNavegador(), ahora: () => string = () => new Date().toISOString()) {
    this.tienda = fabrica && 'obtener' in fabrica ? fabrica : new TiendaSegura<Autoguardado>(fabrica, BASE_AUTOGUARDADO, ALMACEN);
    this.ahora = ahora;
  }

  get persistente(): boolean {
    return this.tienda.persistente;
  }

  /** true IndexedDB, false memoria de la pestaña. Nunca falla. */
  listo(): Promise<boolean> {
    return this.tienda.listo();
  }

  async guardar(grafo: GrafoVehiculo, armando: GrafoVehiculo | null = null): Promise<Autoguardado> {
    const a: Autoguardado = { id: RANURA_AUTOGUARDADO, guardado: this.ahora(), vehiculo: serializarGrafo(grafo), piezas: grafo.piezas.length, ...(armando ? { armando: serializarGrafo(armando) } : {}) };
    await this.tienda.poner(a);
    return a;
  }

  async leer(): Promise<Autoguardado | undefined> {
    const a = await this.tienda.obtener(RANURA_AUTOGUARDADO);
    return a && typeof a === 'object' && 'vehiculo' in a ? a : undefined;
  }

  async descartar(): Promise<void> {
    await this.tienda.quitar(RANURA_AUTOGUARDADO);
  }
}

/** Temporizador inyectable (las pruebas usan los de Vitest). */
export interface Reloj {
  poner(f: () => void, ms: number): unknown;
  quitar(t: unknown): void;
}
const relojNavegador: Reloj = { poner: (f, ms) => setTimeout(f, ms), quitar: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) };

/**
 * Escribe el grafo 2 s después del último cambio. `pausar()` retiene las escrituras (mientras la hoja de recuperar espera respuesta: así no se pisa
 * lo de la última vez); `reanudar()` escribe lo pendiente. `ya()` escribe en el acto (al ocultar la pestaña). Un fallo al escribir llega a `alFallar`.
 */
export class Autoguardador {
  private temporizador: unknown = null;
  private pendiente = false;
  private pausado = false;
  private ultimaHuella: string | null = null;

  constructor(
    private readonly almacen: AlmacenAutoguardado,
    private readonly grafo: () => GrafoVehiculo,
    private readonly opciones: { esperaMs?: number; reloj?: Reloj; alFallar?: (e: unknown) => void; armando?: () => GrafoVehiculo | null } = {},
  ) {}

  /** Hubo un cambio: escribe en `esperaMs` si no llega otro antes. */
  cambio(): void {
    this.pendiente = true;
    if (this.pausado) return;
    const reloj = this.opciones.reloj ?? relojNavegador;
    if (this.temporizador !== null) reloj.quitar(this.temporizador);
    this.temporizador = reloj.poner(() => {
      this.temporizador = null;
      void this.ya();
    }, this.opciones.esperaMs ?? ESPERA_AUTOGUARDADO_MS);
  }

  /** Escribe ahora lo pendiente (si hay y no está en pausa). Un grafo igual al último escrito no se vuelve a escribir. */
  async ya(): Promise<void> {
    if (!this.pendiente || this.pausado) return;
    if (this.temporizador !== null) {
      (this.opciones.reloj ?? relojNavegador).quitar(this.temporizador);
      this.temporizador = null;
    }
    this.pendiente = false;
    const g = this.grafo();
    const armando = this.opciones.armando?.() ?? null;
    const huella = huellaDe(g, armando);
    if (huella === this.ultimaHuella) return;
    try {
      await this.almacen.guardar(g, armando);
      this.ultimaHuella = huella;
    } catch (e) {
      this.opciones.alFallar?.(e);
    }
  }

  pausar(): void {
    this.pausado = true;
    if (this.temporizador !== null) {
      (this.opciones.reloj ?? relojNavegador).quitar(this.temporizador);
      this.temporizador = null;
    }
  }

  /** Vuelve a escribir; si hubo cambios en la pausa, los escribe tras la espera. */
  reanudar(): void {
    this.pausado = false;
    if (this.pendiente) this.cambio();
  }

  get enPausa(): boolean {
    return this.pausado;
  }

  /** Hay un cambio sin escribir. */
  get sinEscribir(): boolean {
    return this.pendiente;
  }
}

// — BL-VR-10 (pedido de BL-MJ-7): la copia de rescate que deja la placa «Algo falló» —
// Al fallar, `src/arranque/depuracion.ts` escribe el vehículo en `localStorage[CLAVE_RESCATE]` (síncrono: aguanta aunque la página muera) con la hora.
// Al abrir, si esa copia es más nueva que lo autoguardado y trae otro vehículo, la hoja de recuperar ofrece «Recuperar el vehículo de antes del fallo».
// Usada o descartada, la copia se borra.

/** Clave de `localStorage` donde queda el vehículo al fallar. */
export const CLAVE_RESCATE = 'blocky:rescate';

/** La copia de rescate leída: el grafo serializado (como un plano), cuándo se escribió y cuántas piezas trae. */
export interface Rescate {
  /** ISO 8601. */
  guardado: string;
  vehiculo: ReturnType<typeof serializarGrafo>;
  piezas: number;
  /** F18 (D-160): la referencia del kit que se estaba armando. */
  armando?: ReturnType<typeof serializarGrafo>;
}

/** El texto que se escribe en `localStorage`: el grafo serializado (lo lee `leerGrafo` tal cual) más `guardado`. Pura. */
export function textoRescate(grafo: GrafoVehiculo, guardado: string, armando: GrafoVehiculo | null = null): string {
  return JSON.stringify({ ...serializarGrafo(grafo), guardado, ...(armando ? { armando: serializarGrafo(armando) } : {}) });
}

/**
 * Lee la copia de rescate: `null` si no hay; `'rota'` si hay algo que no se puede usar (no es JSON, no es un vehículo de Blocky o no trae una hora válida,
 * como las copias de antes de BL-VR-10, que no la guardaban). Pura.
 */
export function leerRescate(texto: string | null | undefined): Rescate | null | 'rota' {
  if (texto == null || texto === '') return null;
  let obj: unknown;
  try {
    obj = JSON.parse(texto);
  } catch {
    return 'rota';
  }
  if (!obj || typeof obj !== 'object') return 'rota';
  const { guardado, armando, ...vehiculo } = obj as { guardado?: unknown; armando?: Rescate['armando']; formato?: unknown; grafo?: { piezas?: unknown } };
  if (typeof guardado !== 'string' || !Number.isFinite(Date.parse(guardado))) return 'rota';
  const piezas = vehiculo.grafo?.piezas;
  if (vehiculo.formato !== FORMATO_GRAFO || !Array.isArray(piezas)) return 'rota';
  return { guardado, vehiculo: vehiculo as ReturnType<typeof serializarGrafo>, piezas: piezas.length, ...(armando ? { armando } : {}) };
}

/**
 * true si la copia de rescate merece el botón: trae piezas, es más nueva que lo autoguardado (o no hay autoguardado), y su vehículo no es ni
 * el de lo autoguardado ni el de inicio (entonces «Seguir» o nada dan lo mismo). Pura.
 */
export function hayQueOfrecerRescate(rescate: Rescate | null | 'rota', guardado: Autoguardado | undefined, inicio: GrafoVehiculo): rescate is Rescate {
  if (!rescate || rescate === 'rota' || rescate.piezas === 0) return false;
  const texto = JSON.stringify(rescate.vehiculo);
  if (texto === huellaGrafo(inicio)) return false;
  if (!guardado) return true;
  if (Date.parse(rescate.guardado) <= Date.parse(guardado.guardado)) return false;
  return texto !== JSON.stringify(guardado.vehiculo);
}
