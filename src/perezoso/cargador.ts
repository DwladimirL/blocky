// Carga al usarlo (F20, BL-T20-PESO): el cargador común de lo que no hace falta para mostrar el taller. Cada parte es un trozo con un solo `import()`: una
// promesa por trozo y, si falla, la siguiente llamada vuelve a pedirlo. `abrirTrozo` hace la acción enseguida si el trozo ya está; si no, la hace cuando llega,
// con la placa «Cargando…» si tarda (`placa.ts`) y «Reintentar» si la red falla: nunca un botón mudo. Con el taller a la vista, `precargarTrozos` los trae de
// a uno en los momentos libres, así que lo normal es que ya estén al tocarlos.
// La lógica (`src/ui/logica/cargar-logica.ts`) y la física (`src/fisica/cargar.ts`) tienen su propio cargador.
import type { PlacaCarga } from './placa';

/** Cuánto se espera antes de mostrar «Cargando…»: menos se nota como un parpadeo. */
export const ESPERA_PLACA_MS = 150;

export interface Trozo<M> {
  /** Cómo se llama en la placa: «Cargando las capas…», «No se pudo abrir las capas». */
  readonly nombre: string;
  /** Pesa poco y se abre con una tecla: se trae junto con la física, sin esperar turno. */
  readonly pronto: boolean;
  /** F24 (D-210): baja solo cuando algo lo pide, nunca por adelantado: el código del motor, si el vehículo lleva uno. */
  readonly aPedido: boolean;
  cargar(): Promise<M>;
  /** El módulo si ya cargó, sin pedirlo. */
  siEsta(): M | null;
}

const trozos: Trozo<unknown>[] = [];

/** ¿Ya bajó todo lo que baja por adelantado? Las e2e lo esperan para no medir la red en vez del juego. */
export const todoCargado = (): boolean => trozos.every((t) => t.aPedido || t.siEsta() !== null);

/** Un trozo que `precargarProntos` y `precargarTrozos` no traen. Lo demás, igual que uno cualquiera. */
export const crearTrozoAPedido = <M>(nombre: string, importar: () => Promise<M>): Trozo<M> => crearTrozo(nombre, importar, false, true);

export function crearTrozo<M>(nombre: string, importar: () => Promise<M>, pronto = false, aPedido = false): Trozo<M> {
  let promesa: Promise<M> | null = null;
  let modulo: M | null = null;
  const trozo: Trozo<M> = {
    nombre,
    pronto,
    aPedido,
    cargar() {
      promesa ??= importar().then(
        (m) => (modulo = m),
        (e: unknown) => {
          promesa = null;
          throw e;
        },
      );
      return promesa;
    },
    siEsta: () => modulo,
  };
  trozos.push(trozo);
  return trozo;
}

/** Lo que se tocó y todavía no llega. Uno a la vez: tocar otra cosa cambia de idea. */
interface Pendiente {
  trozo: Trozo<unknown>;
  hacer: () => void;
  alCancelar: (() => void) | undefined;
  fallos: number;
  reloj: ReturnType<typeof setTimeout> | null;
}
let pendiente: Pendiente | null = null;
let placa: PlacaCarga | null = null;

/** La placa se crea en el arranque (`main.ts`): sin ella (en las pruebas) se carga igual, sin decirlo. */
export function usarPlaca(p: PlacaCarga | null): void {
  placa = p;
}

function soltar(): void {
  if (pendiente?.reloj) clearTimeout(pendiente.reloj);
  pendiente = null;
  placa?.quitar();
}

export function cancelarPendiente(): void {
  const avisar = pendiente?.alCancelar;
  soltar();
  avisar?.();
}

function pedir(p: Pendiente): void {
  p.reloj = setTimeout(() => placa?.cargando(p.trozo.nombre, cancelarPendiente), ESPERA_PLACA_MS);
  p.trozo.cargar().then(
    () => {
      if (pendiente !== p) return;
      soltar();
      p.hacer();
    },
    () => {
      if (pendiente !== p) return;
      clearTimeout(p.reloj!);
      p.fallos++;
      placa?.fallo(p.trozo.nombre, p.fallos, () => pedir(p), cancelarPendiente);
    },
  );
}

/**
 * Hace `accion` con el trozo: ya, si está; si no, cuando llegue. Tocar otra vez lo mismo mientras carga no lo abre dos veces (queda la última acción), y
 * cerrar la placa (o tocar algo de otro trozo) deja la acción sin hacer y llama a `alCancelar`.
 */
export function abrirTrozo<M>(trozo: Trozo<M>, accion: (m: M) => void, alCancelar?: () => void): void {
  const ya = trozo.siEsta();
  if (ya) {
    if (pendiente) cancelarPendiente();
    return accion(ya);
  }
  const hacer = () => accion(trozo.siEsta()!);
  if (pendiente?.trozo === trozo) {
    pendiente.hacer = hacer;
    pendiente.alCancelar = alCancelar;
    // Con el fallo a la vista, tocar el botón de nuevo es reintentar.
    if (placa?.estado === 'fallo') pedir(pendiente);
    return;
  }
  cancelarPendiente();
  pendiente = { trozo, hacer, alCancelar, fallos: 0, reloj: null };
  pedir(pendiente);
}

/** ¿El navegador pide ahorrar datos? Entonces cada parte baja solo al tocarla. */
const ahorraDatos = (): boolean => !!(globalThis.navigator as (Navigator & { connection?: { saveData?: boolean } }) | undefined)?.connection?.saveData;

/** El próximo momento libre (Safari no trae `requestIdleCallback`: ahí, una pausa corta). */
const momentoLibre = (): Promise<void> => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 2000 }) : setTimeout(r, 200)));

/** Pide enseguida los que se abren con una tecla: pesan poco y no hacen esperar a la física, que baja a la vez. */
export function precargarProntos(): void {
  if (ahorraDatos()) return;
  for (const t of trozos) if (t.pronto) t.cargar().catch(() => undefined);
}

/** Trae los trozos de a uno, en el orden en que se crearon. Sin red no pasa nada: se piden al tocarlos. */
export async function precargarTrozos(): Promise<void> {
  if (ahorraDatos()) return;
  for (const t of trozos.filter((t) => !t.aPedido && !t.siEsta())) {
    await momentoLibre();
    try {
      await t.cargar();
    } catch {
      return;
    }
  }
}
