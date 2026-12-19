// Nodo común del deshacer (BL-MJ-22): una línea de tiempo de estados con nombre. Lo usan las tres pilas de antes (el vehículo en `ModeloVehiculo`,
// la vía en `EditorVia` y el escenario en `EditorEscenario`), cada una guardando lo mismo que guardaba. Puro: no sabe de la pantalla ni del DOM.
//
// Forma: `estados[0]` es como estaba el documento al abrirse (o al cargarse); cada paso suma un estado con su nombre. `indice` dice cuál es el de ahora.
// Deshacer baja el índice, rehacer lo sube, `irA(i)` salta a cualquiera; un paso nuevo tira los que estaban por delante (como siempre).

/** A qué documento pertenece un historial: el vehículo del taller, la vía o el escenario del mundo. */
export type DocumentoHistorial = 'vehiculo' | 'via' | 'escenario';

/** El nombre del primer estado de la lista (como estaba al abrir o cargar). */
export const NOMBRE_INICIO = 'Inicio';

/** Un paso de la lista: su nombre y si es el estado de ahora. Lo que se muestra en el historial visible. */
export interface PasoHistorial {
  indice: number;
  nombre: string;
  actual: boolean;
}

export interface OpcionesHistorial<T> {
  documento: DocumentoHistorial;
  /** Cuántos pasos se guardan como mucho (sin contar el inicio). Los más viejos salen primero. */
  topePasos?: number;
  /** Cuánta memoria pueden ocupar los estados guardados, en bytes (aproximado con `medir`). Nunca se tira el estado de ahora. */
  topeBytes?: number;
  /** El tamaño aproximado de un estado en bytes. Por defecto, `tamanoAproxBytes`. */
  medir?: (e: T) => number;
  /** Reloj en ms para agrupar pasos seguidos. Por defecto, `performance.now()` (o `Date.now()` en Node sin él). */
  reloj?: () => number;
}

/** Al sumar un paso: con `grupo`, un paso seguido con el mismo grupo antes de `ventanaMs` se funde con el anterior (un arrastre = un paso). */
export interface OpcionesPaso {
  grupo?: string;
  /** Cuánto puede pasar entre dos pasos de un mismo grupo para fundirse, en ms. Por defecto `VENTANA_GRUPO_MS`. */
  ventanaMs?: number;
}

export const TOPE_PASOS_DEFECTO = 200;
/** 64 MB: el vehículo con varias mallas de 3 072 triángulos pesa cientos de KB por estado; 200 pasos de eso caben. */
export const TOPE_BYTES_DEFECTO = 64 * 1024 * 1024;
export const VENTANA_GRUPO_MS = 600;

const relojDefecto = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Tamaño aproximado de un valor en bytes: 8 por número, 2 por carácter, el largo de los arreglos tipados y un poco por objeto. Recorre todo el valor;
 * lo compartido entre estados se cuenta en cada uno (por eso es una cota alta, no una medida exacta).
 */
export function tamanoAproxBytes(v: unknown): number {
  const pila: unknown[] = [v];
  let total = 0;
  while (pila.length) {
    const x = pila.pop();
    if (x === null || x === undefined) total += 4;
    else if (typeof x === 'number' || typeof x === 'boolean') total += 8;
    else if (typeof x === 'string') total += 2 * x.length + 8;
    else if (ArrayBuffer.isView(x)) total += x.byteLength;
    else if (Array.isArray(x)) {
      total += 16;
      for (const y of x) pila.push(y);
    } else if (typeof x === 'object') {
      total += 32;
      for (const [k, y] of Object.entries(x as Record<string, unknown>)) {
        total += 2 * k.length;
        pila.push(y);
      }
    }
  }
  return total;
}

interface Entrada<T> {
  estado: T;
  nombre: string;
  bytes: number;
  grupo?: string;
  ms: number;
}

/** Oyente de cambios de la lista (para el historial visible): se llama tras cada paso, deshacer, rehacer, salto o vaciado. */
export type OyenteHistorial = () => void;

export class Historial<T> {
  readonly documento: DocumentoHistorial;
  private entradas: Entrada<T>[];
  private i = 0;
  private bytes = 0;
  private readonly topePasos: number;
  private readonly topeBytes: number;
  private readonly medir: (e: T) => number;
  private readonly reloj: () => number;
  private oyentes: OyenteHistorial[] = [];
  /** Un grupo cerrado no se funde aunque llegue otro paso con el mismo nombre de grupo (soltar el dedo cierra el arrastre). */
  private grupoCerrado = true;

  constructor(inicial: T, op: OpcionesHistorial<T>) {
    this.documento = op.documento;
    this.topePasos = Math.max(1, op.topePasos ?? TOPE_PASOS_DEFECTO);
    this.topeBytes = Math.max(0, op.topeBytes ?? TOPE_BYTES_DEFECTO);
    this.medir = op.medir ?? tamanoAproxBytes;
    this.reloj = op.reloj ?? relojDefecto;
    this.entradas = [this.entrada(inicial, NOMBRE_INICIO)];
    this.bytes = this.entradas[0]!.bytes;
  }

  private entrada(estado: T, nombre: string, grupo?: string): Entrada<T> {
    return { estado, nombre: nombreValido(nombre), bytes: this.medir(estado), grupo, ms: this.reloj() };
  }

  /** El estado de ahora. */
  get actual(): T {
    return this.entradas[this.i]!.estado;
  }

  /** El índice del estado de ahora (0 = inicio). */
  get indice(): number {
    return this.i;
  }

  /** Cuántos estados hay en la lista, con el inicio. */
  get largo(): number {
    return this.entradas.length;
  }

  /** Cuántos bytes ocupan los estados guardados (aproximado). */
  get bytesUsados(): number {
    return this.bytes;
  }

  get puedeDeshacer(): boolean {
    return this.i > 0;
  }

  get puedeRehacer(): boolean {
    return this.i < this.entradas.length - 1;
  }

  /** El nombre del paso que deshacer quitaría (el de ahora), o null. */
  get siguienteDeshacer(): string | null {
    return this.i > 0 ? this.entradas[this.i]!.nombre : null;
  }

  /** El nombre del paso que rehacer volvería a poner, o null. */
  get siguienteRehacer(): string | null {
    return this.entradas[this.i + 1]?.nombre ?? null;
  }

  /** La lista para mostrar, del inicio al último. */
  pasos(): PasoHistorial[] {
    return this.entradas.map((e, k) => ({ indice: k, nombre: e.nombre, actual: k === this.i }));
  }

  alCambiar(f: OyenteHistorial): () => void {
    this.oyentes.push(f);
    return () => (this.oyentes = this.oyentes.filter((o) => o !== f));
  }

  private avisar(): void {
    for (const o of this.oyentes) o();
  }

  /**
   * Suma un paso: `estado` pasa a ser el de ahora, con su nombre. Tira lo que estaba por delante (lo rehacible). Con `grupo`, si el paso de ahora es el
   * último, del mismo grupo, sin cerrar y de hace menos de `ventanaMs`, se funde con él: queda un solo paso con el estado nuevo.
   */
  registrar(estado: T, nombre: string, op: OpcionesPaso = {}): void {
    const ahora = this.reloj();
    const ultimo = this.entradas[this.i]!;
    const alFinal = this.i === this.entradas.length - 1;
    if (op.grupo && !this.grupoCerrado && alFinal && this.i > 0 && ultimo.grupo === op.grupo && ahora - ultimo.ms <= (op.ventanaMs ?? VENTANA_GRUPO_MS)) {
      const b = this.medir(estado);
      this.bytes += b - ultimo.bytes;
      this.entradas[this.i] = { estado, nombre: nombreValido(nombre), bytes: b, grupo: op.grupo, ms: ahora };
      this.recortar();
      this.avisar();
      return;
    }
    for (const e of this.entradas.splice(this.i + 1)) this.bytes -= e.bytes;
    const n = this.entrada(estado, nombre, op.grupo);
    this.entradas.push(n);
    this.bytes += n.bytes;
    this.i = this.entradas.length - 1;
    this.grupoCerrado = !op.grupo;
    this.recortar();
    this.avisar();
  }

  /** Termina el grupo en curso: el próximo paso del mismo grupo es otro paso (soltar el dedo, cambiar de herramienta). */
  cerrarGrupo(): void {
    this.grupoCerrado = true;
  }

  /** Saca los pasos más viejos mientras pase el tope de pasos o de memoria. El de ahora nunca sale. */
  private recortar(): void {
    while (this.entradas.length - 1 > this.topePasos || (this.bytes > this.topeBytes && this.i > 0)) {
      if (this.i === 0) break;
      const e = this.entradas.shift()!;
      this.bytes -= e.bytes;
      this.i--;
    }
    // El primero que queda pasa a ser el punto de partida: se llama como el inicio.
    if (this.entradas[0]!.nombre !== NOMBRE_INICIO) this.entradas[0] = { ...this.entradas[0]!, nombre: NOMBRE_INICIO, grupo: undefined };
  }

  /** Vuelve un paso atrás y devuelve el estado de entonces, o null si ya estaba en el inicio. */
  deshacer(): T | null {
    if (this.i === 0) return null;
    this.i--;
    this.grupoCerrado = true;
    this.avisar();
    return this.actual;
  }

  /** Vuelve a poner el paso deshecho y devuelve su estado, o null si no había. */
  rehacer(): T | null {
    if (this.i >= this.entradas.length - 1) return null;
    this.i++;
    this.grupoCerrado = true;
    this.avisar();
    return this.actual;
  }

  /** Salta al estado `k` de la lista (deshace o rehace de una vez los pasos del medio). Devuelve su estado, o null si `k` no está o ya es el de ahora. */
  irA(k: number): T | null {
    if (!Number.isInteger(k) || k < 0 || k >= this.entradas.length || k === this.i) return null;
    this.i = k;
    this.grupoCerrado = true;
    this.avisar();
    return this.actual;
  }

  /** Empieza de nuevo con `estado` como inicio (al abrir otro documento): sin pasos para deshacer ni rehacer. */
  vaciar(estado: T): void {
    this.entradas = [this.entrada(estado, NOMBRE_INICIO)];
    this.bytes = this.entradas[0]!.bytes;
    this.i = 0;
    this.grupoCerrado = true;
    this.avisar();
  }

  /** Cambia el estado de ahora sin sumar un paso (un dato que no se deshace, como el nombre del escenario). */
  corregirActual(estado: T): void {
    const e = this.entradas[this.i]!;
    const b = this.medir(estado);
    this.bytes += b - e.bytes;
    this.entradas[this.i] = { ...e, estado, bytes: b };
  }
}

/** Un nombre de paso nunca vacío: recortado, de una línea, hasta 48 caracteres. */
export function nombreValido(nombre: string): string {
  const t = nombre.replace(/\s+/g, ' ').trim();
  if (!t) return 'Cambio';
  return t.length > 48 ? `${t.slice(0, 47)}…` : t;
}
