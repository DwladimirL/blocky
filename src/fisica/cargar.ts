// La única puerta a la física (D-124, BL-T14-CARGA): Rapier y lo que lo usa se cargan a pedido con `import()` de `modulo-fisica.ts`, no al arrancar.
// La piden la prueba («Probar ▶», con la placa «Cargando la física…»), Modelar y los convexos de malla (D-126) y la precarga que el arranque hace en el
// primer momento libre tras mostrar el taller (`src/arranque/contexto.ts`). La promesa se guarda: se importa una sola vez; si falla, la siguiente llamada
// reintenta. `fisicaSiEsta()` la da síncrona cuando ya cargó.
// Regla: este archivo no importa nada de la física de forma estática, solo tipos (`import type`).
import type * as Fisica from './modulo-fisica';

/** Lo que trae el trozo de la física: `SesionPrueba`, `SimulacionVehiculo`, `mallaConConvexos` e `iniciarRapier`. */
export type ModuloFisica = typeof Fisica;

/** En qué va la carga: sin pedir, bajando, lista o con un fallo (la próxima llamada reintenta). */
export type EstadoCargaFisica = 'sin-pedir' | 'cargando' | 'lista' | 'fallo';

export interface CargadorFisica {
  /** Importa el trozo y espera a Rapier. Una sola vez: mientras carga o ya cargado, devuelve lo mismo; si falló, vuelve a intentarlo. */
  cargar(): Promise<ModuloFisica>;
  /** El módulo si ya cargó; null si no (quien llama sigue sin la física o pide `cargar()`). */
  siEsta(): ModuloFisica | null;
  estado(): EstadoCargaFisica;
  /** Llama a `fn` cuando la física queda lista (enseguida si ya lo está). Devuelve cómo dejar de oír. */
  alCargar(fn: (m: ModuloFisica) => void): () => void;
  /** Resuelve cuando la primera carga termina, bien o mal (nunca rechaza). El registro del service worker la espera (D-124). */
  terminada(): Promise<void>;
  /** Solo para las pruebas en Node: da el módulo por presente sin esperar a Rapier (quien lo use sin Rapier iniciado ve el error de siempre). */
  adelantar(m: ModuloFisica): void;
}

/** Un cargador con su propia forma de importar (las pruebas pasan una falsa). `importar` debe dejar Rapier listo antes de resolver. */
export function crearCargadorFisica(importar: () => Promise<ModuloFisica>): CargadorFisica {
  let modulo: ModuloFisica | null = null;
  let promesa: Promise<ModuloFisica> | null = null;
  let estado: EstadoCargaFisica = 'sin-pedir';
  const oyentes = new Set<(m: ModuloFisica) => void>();
  let terminar: () => void = () => {};
  const terminada = new Promise<void>((r) => (terminar = r));
  return {
    cargar() {
      if (estado === 'lista' && modulo) return Promise.resolve(modulo);
      if (!promesa) {
        estado = 'cargando';
        promesa = importar().then(
          (m) => {
            modulo = m;
            estado = 'lista';
            for (const fn of [...oyentes]) fn(m);
            oyentes.clear();
            terminar();
            return m;
          },
          (e: unknown) => {
            promesa = null;
            estado = 'fallo';
            terminar();
            throw e;
          },
        );
      }
      return promesa;
    },
    siEsta: () => modulo,
    estado: () => estado,
    alCargar(fn) {
      if (estado === 'lista' && modulo) {
        fn(modulo);
        return () => {};
      }
      oyentes.add(fn);
      return () => void oyentes.delete(fn);
    },
    terminada: () => terminada,
    adelantar(m) {
      modulo = m;
    },
  };
}

const cargador = crearCargadorFisica(async () => {
  const m = await import('./modulo-fisica');
  await m.iniciarRapier();
  return m;
});

/** Carga la física (una sola vez) y la devuelve con Rapier listo. */
export const cargarFisica = (): Promise<ModuloFisica> => cargador.cargar();
/** La física si ya cargó, o null. */
export const fisicaSiEsta = (): ModuloFisica | null => cargador.siEsta();
/** En qué va la carga de la física. */
export const estadoFisica = (): EstadoCargaFisica => cargador.estado();
/** Resuelve cuando la primera carga de la física termina, bien o mal. */
export const primeraCargaFisicaTerminada = (): Promise<void> => cargador.terminada();
/** Avisa cuando la física queda lista (enseguida si ya lo está). */
export const alCargarFisica = (fn: (m: ModuloFisica) => void): (() => void) => cargador.alCargar(fn);

// Vitest (modo `test`, en Node): la física se importa al cargar este módulo, como antes de F14. Las pruebas que inician Rapier por su cuenta
// (`RAPIER.init()`) siguen viendo `mallaConConvexos` en el taller sin pasar por `cargarFisica()`. En `vite build` (modo `production`) esta rama no existe.
if (import.meta.env.MODE === 'test') cargador.adelantar(await import('./modulo-fisica'));
