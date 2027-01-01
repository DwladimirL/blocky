// Taller (editor-construccion): tipos, constantes y funciones puras que comparten los archivos de `src/editor/taller/`.
// `src/editor/taller.ts` reexporta lo público; lo demás es interno del taller.
import type { Uid } from '../../contratos/comunes';
import type { BotonEntrada } from '../../contratos/entrada';
import type { DiferenciaStats } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { EjeGiro } from '../giro';
import type { MedidasPieza } from '../../contratos/catalogo';
import { type PiezaCopiada } from '../copiar';
import type { IdVista } from '../../render/vistas-taller';
import type { HerramientaTaller, Seleccion, PestanaHerramienta } from '../../contratos/seleccion';
import { alCargarFisica, cargarFisica, fisicaSiEsta } from '../../fisica/cargar';

/** Boceto deja de ser herramienta (F9, `Herramientas.md`): es la primera pieza del catálogo. Elegir esta «pieza» abre su hoja como la herramienta de antes. */
export const ID_PIEZA_BOCETO = 'boceto';

/** La hoja de antes (sus paneles) que abre cada herramienta y pestaña del taller unificado. */
export function herramientaViejaDe(h: HerramientaTaller | null, pestana: PestanaHerramienta | null): 'forma' | 'esculpir' | 'unir' | 'soldar' | 'cable' | 'ajustar' | null {
  if (h === 'ajustar') return 'ajustar';
  if (h === 'modelar') return pestana === 'puntos' || pestana === 'huecos' ? 'esculpir' : 'forma';
  if (h === 'conectar') return pestana === 'soldar' ? 'soldar' : pestana === 'cable' ? 'cable' : 'unir';
  return null;
}
export const VIEJAS_DEL_TALLER_F9 = new Set(['forma', 'esculpir', 'unir', 'soldar', 'cable', 'ajustar']);

/**
 * La hoja de antes que está abierta (sus paneles y lo que hace el toque). Interna del taller desde el cierre de la tanda 3 de F9: fuera solo se ve
 * `HerramientaTaller` (selección, `src/contratos/seleccion.ts`) y la pieza en la mano (`PiezaEnMano`). Quitar y Mover dejaron de ser herramientas:
 * Quitar es una acción de la barra y Mover es el gizmo. `copia`: la pieza viene del portapapeles (BL-VR-4) con su forma, escultura, material y ajustes. `medidas`: las que se eligieron con la pieza en la mano (F17), sin las de fábrica.
 */
export type HojaDeAntes = { tipo: 'pieza'; id: string; copia?: PiezaCopiada; medidas?: MedidasPieza; /** F24: lo de `copia` no viene del portapapeles: es una pieza nueva que ya trae lo suyo (un motor de «Mis motores»). */ nueva?: true } | { tipo: 'cable' } | { tipo: 'forma' } | { tipo: 'soldar' } | { tipo: 'esculpir' } | { tipo: 'ajustar' } | { tipo: 'unir' } | { tipo: 'boceto' } | null;

/** Lo que trae la pieza de la mano además de su tipo: lo de la copia y, encima, las medidas que se le cambiaron en la mano (F17). Pura. */
export function extrasDeHoja(h: HojaDeAntes): PiezaCopiada['extras'] | undefined {
  if (h?.tipo !== 'pieza') return undefined;
  if (!h.medidas) return h.copia?.extras;
  const { medidas: _deLaCopia, ...resto } = h.copia?.extras ?? {};
  return Object.keys(h.medidas).length ? { ...resto, medidas: h.medidas } : resto;
}

/** Lo que la paleta tiene en la mano: una pieza del catálogo (Boceto es la pieza `boceto`), o nada. Lo marca la interfaz. */
export type PiezaEnMano = { tipo: 'pieza'; id: string } | null;

export interface VistaPrevia {
  titulo: string;
  diferencia: DiferenciaStats;
  valida: boolean;
  motivo?: string;
  /** En táctil la candidata espera a que se confirme con el botón «Colocar». */
  pideConfirmar: boolean;
  /** Texto del botón de confirmar, si no es el de siempre («Colocar», «Quitar», «Cablear»). */
  etiquetaConfirmar?: string;
  /** Línea de ayuda que reemplaza a «Clic para aplicar». */
  ayuda?: string;
  /** Una nota que no impide aplicar (valor recortado, piezas que se corrieron…). */
  nota?: string;
}

export interface OyentesTaller {
  alCambiarGrafo(g: GrafoVehiculo): void;
  alVistaPrevia(v: VistaPrevia | null): void;
  alAviso(texto: string): void;
  /** Lo que la paleta tiene en la mano cambió (una pieza para colocar, Boceto, o nada): la interfaz marca su botón. */
  alCambiarPiezaEnMano(p: PiezaEnMano): void;
  /** Un botón de la interfaz que pasa por las acciones abstractas (`entrada-controles`): el giro con toque. */
  alPulsarAccion?(accion: BotonEntrada): void;
}

export const ACCION_DE_EJE: Record<EjeGiro, BotonEntrada> = { x: 'rotarX', y: 'rotarY', z: 'rotarZ' };

/** El botón de cada vista exacta (BL-VR-4), en el orden de `BOTONES_VISTA`. */
export const VISTA_DE_BOTON: readonly IdVista[] = ['frente', 'atras', 'izquierda', 'derecha', 'arriba', 'abajo'];

export const MOVIMIENTO_TOQUE_PX = 8;
export const DURACION_TOQUE_MS = 350;

/**
 * BL-T11-DEUDA (`EncajeSuperficie.md` ES3): qué queda elegido después de colocar: la pieza que se puso (no su gemela del espejo), si está en el grafo (un
 * filtro como el del espejo pudo no dejarla). Elegir no es un paso de deshacer. Pura.
 */
export function eleccionTrasColocar(grafo: GrafoVehiculo, uid: Uid): Seleccion | null {
  return grafo.piezas.some((p) => p.uid === uid) ? { tipo: 'pieza', pieza: uid } : null;
}

/** El lugar de un punto de montaje por su normal en el marco del ensamble (X a la izquierda, Y arriba, Z adelante). */
export function lugarDeNormal(n: { x: number; y: number; z: number }): string {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) return n.y < 0 ? 'abajo' : 'arriba';
  if (az >= ax) return n.z > 0 ? 'adelante' : 'atrás';
  return n.x > 0 ? 'izquierda' : 'derecha';
}

/**
 * F11 (BL-T11-SUBSEL, pedido de BL-T11-MALLA): el grafo con los convexos de la malla de cada pieza de `piezas` que no los tiene (`mallaConConvexos`, VHACD con el
 * tope de `PA-21`; el casco convexo y «choque aproximado» si pasa el tope). Una pieza cuyo cálculo falla queda sin convexos (la física los pide al armar) y
 * se dice. No cambia el grafo de entrada. Requiere Rapier iniciado.
 * D-126 (BL-T14-CARGA): con la física aún sin cargar (`fisicaSiEsta()` null), no calcula nada (las piezas quedan sin convexos, sin aviso) y pide la carga.
 */
export function conConvexosDeMalla(grafo: GrafoVehiculo, piezas: readonly Uid[]): { grafo: GrafoVehiculo; avisos: string[] } {
  const fisica = fisicaSiEsta();
  if (!fisica) {
    void cargarFisica().catch(() => {});
    return { grafo, avisos: [] };
  }
  const { mallaConConvexos } = fisica;
  const quiero = new Set(piezas);
  const avisos: string[] = [];
  const nuevas = grafo.piezas.map((p) => {
    if (!quiero.has(p.uid) || !p.malla || (p.malla.convexos && p.malla.convexos.length > 0)) return p;
    try {
      return { ...p, malla: mallaConConvexos(p.malla) };
    } catch {
      avisos.push('No se pudo calcular el choque de la pieza moldeada: se calcula al probar.');
      return p;
    }
  });
  return { grafo: { ...grafo, piezas: nuevas }, avisos };
}

/**
 * Corre `f` fuera del cuadro de ahora: cuando el navegador queda libre (`requestIdleCallback`, a más tardar en 200 ms) o, sin él, tras el próximo dibujo
 * (`requestAnimationFrame` + `setTimeout`). En Node, con `setTimeout`. Devuelve cómo cancelarlo.
 */
export function programarFueraDelCuadro(f: () => void): () => void {
  const g = globalThis as unknown as {
    requestIdleCallback?: (cb: () => void, op?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
    requestAnimationFrame?: (cb: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  if (g.requestIdleCallback && g.cancelIdleCallback) {
    const id = g.requestIdleCallback(f, { timeout: 200 });
    return () => g.cancelIdleCallback!(id);
  }
  let t: ReturnType<typeof setTimeout> | null = null;
  let raf: number | null = null;
  const despues = () => (t = setTimeout(f, 0));
  if (g.requestAnimationFrame) raf = g.requestAnimationFrame(despues);
  else despues();
  return () => {
    if (raf !== null) g.cancelAnimationFrame?.(raf);
    if (t !== null) clearTimeout(t);
  };
}

/**
 * D-126 (BL-T14-CARGA): `programarFueraDelCuadro` con la física cargada. Si aún no cargó, la pide y espera a que cargue (`alCargarFisica`) antes de
 * programar `f` fuera del cuadro. Si antes llega otro gesto (cancelar), el paso queda sin convexos y la física los calcula al probar. Devuelve cómo cancelar.
 */
export function programarConFisica(f: () => void): () => void {
  if (fisicaSiEsta()) return programarFueraDelCuadro(f);
  let fuera: (() => void) | null = null;
  const dejar = alCargarFisica(() => {
    fuera = programarFueraDelCuadro(f);
  });
  void cargarFisica().catch(() => {});
  return () => {
    dejar();
    fuera?.();
  };
}
