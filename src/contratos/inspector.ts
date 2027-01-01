// Contrato del nodo `inspector-contexto` (F20, D-192, BL-T20-CONTRATOS): cómo un nodo da de alta una sección del panel derecho o un botón de la hoja «Vistas» sin tocar quien los dibuja. Se
// da de alta desde su `registrar…` en `ctx.secciones` o `ctx.entradasVista`, antes o después de que exista el marco. El marco es de `src/ui/inspector/`; la hoja, de `src/ui/vista.ts`.
import type { Uid } from './comunes';
import type { GrafoVehiculo } from './vehiculo';

/** Las secciones, en el orden en que salen. `motor`: el motor propio elegido (F24). `resumen`: las cifras del vehículo, sin nada elegido. */
export const SECCIONES_INSPECTOR = ['motor', 'resumen', 'pieza', 'ver', 'aspecto', 'cifras', 'relaciones', 'medidas', 'pasos'] as const;
export type IdSeccionInspector = (typeof SECCIONES_INSPECTOR)[number];

/** Lo que el panel tiene delante. */
export interface QueSeMira {
  /** No modificar. */
  grafo: Readonly<GrafoVehiculo>;
  /** Lo elegido, ya con lo que viaja con ello. Vacío: sin nada elegido. */
  elegidas: readonly Uid[];
}

/** `no-va`: la sección no sale para lo que se mira. `vacia`: sale plegada y dice por qué, nunca «0» ni una lista de «—». */
export type EstadoSeccion = { tipo: 'no-va' } | { tipo: 'vacia'; motivo: string } | { tipo: 'lista'; resumen: string };

export interface SeccionInspector {
  id: IdSeccionInspector;
  titulo: string;
  /** Si empieza abierta. Lo que el jugador abre o pliega se recuerda en la sesión. */
  abierta: boolean;
  /** Se pregunta en cada cambio del vehículo o de lo elegido: barata. `resumen` es lo que se lee sin abrir («Aluminio», «3 cifras»). */
  estado(q: QueSeMira): EstadoSeccion;
  /** Escribe el cuerpo, solo abierta y `lista`. Texto de otra persona, con `textContent`. Devuelve cómo soltar lo que haya enganchado, si algo. */
  pintar(cuerpo: HTMLElement, q: QueSeMira): (() => void) | void;
}

/** Los grupos de la hoja «Vistas», en su orden. */
export const GRUPOS_VISTA = ['mirar-desde', 'como-se-ve', 'mirar-por-dentro'] as const;
export type GrupoVista = (typeof GRUPOS_VISTA)[number];
export const TITULO_GRUPO_VISTA: Record<GrupoVista, string> = { 'mirar-desde': 'Mirar desde', 'como-se-ve': 'Cómo se ve todo', 'mirar-por-dentro': 'Mirar por dentro' };

/** Un botón de la hoja «Vistas»: Cortar, Explotar, Medir, Choques. */
export interface EntradaVista {
  id: string;
  grupo: GrupoVista;
  /** Lugar dentro de su grupo, de menor a mayor; en empate, el que se dio de alta antes. */
  orden: number;
  titulo: string;
  icono: string;
  /** Está puesta ahora. */
  encendida(): boolean;
  /** null si se puede tocar; si no, por qué, a la vista. */
  impedida(): string | null;
  /** La hoja se cierra después. */
  tocar(): void;
}

/**
 * Lo que tiene su propia barra abajo y se cierra con Listo o Esc: relacionar, mover el mecanismo, explotar, medir. Abrir uno cierra el que estaba; de eso se encarga quien lo abre, que ve a
 * los demás en el contexto.
 */
export interface ModoTaller {
  readonly abierto: boolean;
  abrir(): void;
  cerrar(): void;
}

/** Una lista en la que cada nodo da de alta lo suyo y que avisa a quien la dibuja. */
export interface Registro<T extends { id: string }> {
  readonly lista: readonly T[];
  /** Con un id que ya está, lo reemplaza. Devuelve cómo quitarlo. */
  registrar(x: T): () => void;
  /** «Vuelve a preguntarme»: cambió algo que no es del vehículo ni de lo elegido. */
  avisar(): void;
  /** Avisa de cada alta, baja o `avisar`; devuelve cómo dejar de oírlo. */
  alCambiar(f: () => void): () => void;
}

/** Un registro vacío, ordenado con `orden` (sin él, en el orden de alta). Pura: no toca la pantalla. */
export function crearRegistro<T extends { id: string }>(orden: (a: T, b: T) => number = () => 0): Registro<T> {
  let lista: T[] = [];
  const oyentes = new Set<() => void>();
  const avisar = (): void => [...oyentes].forEach((f) => f());
  return {
    get lista() {
      return lista;
    },
    registrar(x) {
      lista = [...lista.filter((y) => y.id !== x.id), x].sort(orden);
      avisar();
      return () => {
        if (!lista.includes(x)) return;
        lista = lista.filter((y) => y !== x);
        avisar();
      };
    },
    avisar,
    alCambiar(f) {
      oyentes.add(f);
      return () => void oyentes.delete(f);
    },
  };
}

export const ordenDeSecciones = (a: SeccionInspector, b: SeccionInspector): number => SECCIONES_INSPECTOR.indexOf(a.id) - SECCIONES_INSPECTOR.indexOf(b.id);
export const ordenDeEntradas = (a: EntradaVista, b: EntradaVista): number => GRUPOS_VISTA.indexOf(a.grupo) - GRUPOS_VISTA.indexOf(b.grupo) || a.orden - b.orden;
