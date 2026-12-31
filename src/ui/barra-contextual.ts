// Nodo `interfaz-informacion`, nodo n2 `barra-contextual` (F9, BL-T9-INTERFAZ): lo que sirve para lo elegido, junto a lo elegido (`Seleccion.md` S2–S8).
// - La barra `.bl-ctx[data-tipo]` con las acciones de `accionesPara` (contrato `src/contratos/seleccion.ts`), su menú «Más» y la placa con el nombre (tocar el
//   nombre de una pieza abre un campo para renombrarla).
// - La cabecera común de las hojas de herramienta (✕, pestañas) y la revelación progresiva («Más (N) ▾», recordada por herramienta), que usan los paneles.
// Esta capa no cambia nada: emite el id de la acción, el nombre nuevo o «soltar» (eventos del documento y, si se dan, funciones); quien aplica es el editor,
// enganchado en `src/main.ts`. Todo con teclado y con toque: botones de `--touch-min` o más, Esc cierra el menú y el campo.
import { htmlInterruptorTecnico } from './modo-tecnico';
import type { Uid } from '../contratos/comunes';
import type { DisponibilidadRepeticion } from '../contratos/repeticion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import {
  FACTORES_ESCALA,
  PASOS_GIRO_GRUPO,
  PASOS_MOVER_GRUPO_M,
  PASO_MOVER_GRUPO_MAX_M,
  PASO_MOVER_GRUPO_MIN_M,
  PASO_MOVER_GRUPO_POR_DEFECTO_M,
  acotarPasoMoverM,
  accionesPara,
  piezasDe,
  nombreDeSeleccion,
  type AccionF20,
  type AccionSeleccion,
  type ContextoAcciones,
  type FuenteCatalogo,
  type HerramientaTaller,
  type IdAccionSeleccion,
  type PestanaHerramienta,
  type PestanaModelarF16,
  type IdAccionF11,
  type IdAccionF16,
  type IdAccionF17,
  type Seleccion,
  type TipoSeleccion,
} from '../contratos/seleccion';
import type { IdAccionF18, IdAccionF19, IdAccionF20 } from '../contratos/seleccion';
import type { EnSuEje } from '../editor/mesa/vista-caja';
import { htmlEnSuEje, oirEnSuEje } from './caja-armada';
import { SOLO_ESTA } from '../editor/separar';
import { escapar } from './cifras';
import { nuevoHueco } from './mesa';
import { pedirReparar } from './resumen-dano';
import type { ClaseTamano } from './clase-tamano';
import type { Caja, Reserva } from './zona-libre';
import './barra-contextual.css';

// ——— Eventos que emite (los oye `main.ts` en el cierre) ———

/** BL-T10-PASOS · «Más» · Mover de a: el jugador eligió el paso de mover lo unido o varias. `detail.m` ya va acotado (0,01–10 m, `acotarPasoMoverM`). */
export const EVENTO_PASO_MOVER = 'bl:paso-mover';
export interface DetallePasoMover {
  m: number;
}

/**
 * F10 (BL-T10-SELECCION ∥ BL-T10-MISPIEZAS, puente fijado por el central): «Guardar como pieza» avisa con los uids de lo elegido; «Mis piezas» lo oye,
 * pide el nombre y guarda. Ninguno de los dos importa código del otro.
 */
export const EVENTO_GUARDAR_COMO_PIEZA = 'bl:guardar-como-pieza';
export interface DetalleGuardarComoPieza {
  piezas: Uid[];
}

/** Tocar una acción de la barra o del menú «Más»: `detail.id` es el `IdAccionSeleccion` a aplicar. Una acción apagada no se emite. */
export const EVENTO_ACCION_SELECCION = 'bl:accion-seleccion';
export interface DetalleAccionSeleccion {
  id: IdAccionSeleccion;
}
/** Renombrar desde la placa: la pieza y su nombre nuevo, ya recortado (vacío = volver al nombre del catálogo). Lo lleva a `ModeloVehiculo` quien lo oye. */
export const EVENTO_RENOMBRAR_PIEZA = 'bl:renombrar-pieza';
export interface DetalleRenombrarPieza {
  pieza: Uid;
  nombre: string;
}
/** El ✕ de la placa: soltar la selección (lo mismo que Esc o tocar el suelo vacío). */
export const EVENTO_SOLTAR_SELECCION = 'bl:soltar-seleccion';
/** Una pestaña de una hoja de herramienta (Forma · Puntos · Huecos, Unir · Soldar · Cable). */
export const EVENTO_PESTANA_HOJA = 'bl:pestana-hoja';
export interface DetallePestanaHoja {
  herramienta: HerramientaTaller;
  /** También las pestañas de Modelar de F11 y F16 (`PESTANAS_MODELAR_F16`: Dibujar, Malla, Pincel, Caja). */
  pestana: PestanaHerramienta | PestanaModelarF16;
}
/** El ✕ de una hoja de herramienta: cerrarla y dejar la selección (`Herramientas.md` § Salir). */
export const EVENTO_CERRAR_HOJA = 'bl:cerrar-hoja';
export interface DetalleCerrarHoja {
  herramienta: HerramientaTaller | 'boceto';
}

/** El largo máximo de un nombre de pieza, en caracteres (como el de un plano). */
export const LARGO_NOMBRE_MAX = 40;

/** El nombre que se guarda al renombrar: sin espacios de más y cortado a `LARGO_NOMBRE_MAX`. Vacío quiere decir «el del catálogo». */
export function limpiarNombre(t: string): string {
  return t.replace(/\s+/g, ' ').trim().slice(0, LARGO_NOMBRE_MAX);
}

// ——— Lo que se dibuja ———

/** El ícono de cada acción (texto, sin emoji de color: `︎` donde el sistema podría pintarlo). */
export const ICONO_ACCION: Record<IdAccionSeleccion, string> = {
  ajustar: '⚒︎',
  modelar: '◈',
  conectar: '⚭',
  unir: '⚭',
  soldar: '⌁',
  guardar: '▤',
  duplicar: '⧉',
  quitar: '✕',
  elegirMas: '＋',
  quitarPunto: '−',
  sumarPunto: '＋',
  mas: '⋯',
  copiar: '⎘',
  pegar: '⎗',
  elegirLoUnido: '⛓︎',
  encuadrar: '⌖',
  anclarBanco: '⚓︎',
  tamano: '⤢',
  pasoGiro: '⟲',
  pasoMover: '↔',
  // F13 (`Dano.md` DA3/DA4).
  reparar: '✚︎',
  // F10 (BL-P8 `Simetria.md`, `ModoTecnico.md`, `Seleccion.md` v3).
  espejo: '⇋',
  duplicarVolteado: '⇆',
  modoTecnico: '⌗',
  elegirTodo: '▣',
  elegirCaja: '⬚',
  guardarComoPieza: '▤',
};

/**
 * F11 (BL-T11-HOJAS, BL-P9 `Seleccion.md` v4): el ícono de las acciones de moldear (`ACCIONES_F11`). La barra las dibuja cuando la selección de un vértice,
 * una arista, una cara o dos piezas las ofrece (`accionesMoldearPara`).
 */
export const ICONO_ACCION_F11: Record<IdAccionF11, string> = {
  combinar: '◐',
  dibujarCara: '△',
  fusionar: '⊙',
  extruir: '⇡',
  hueco: '◘',
  barrer: '↝',
  bisel: '◿',
  todaLaVuelta: '⟳',
  bucle: '◎',
  subdividir: '⊞',
  cuchilla: '✂︎',
  quitarSubelemento: '✕',
};

/** F16 (BL-T16-DIBUJAR, D-144): el ícono de «Dibujar» en la barra. */
export const ICONO_ACCION_F16: Record<IdAccionF16, string> = { dibujar: '✎' };

/** F17 (D-148): el ícono de «Abrir en la mesa». */
export const ICONO_ACCION_F17: Record<IdAccionF17, string> = { mesa: '⌕' };

/** F18 (D-164, D-165): los íconos de separar y de lo suelto, y el del interruptor «Solo esta» (encendido lleva ✓). */
export const ICONO_ACCION_F18: Record<IdAccionF18 | typeof SOLO_ESTA, string> = { separar: '⇱', unirSuelta: '⇲', otraSuelta: '→', convertirEnKit: '▦', soloEsta: '1' };

/** F19 (D-178): el ícono de «Rígida al manejar». Los de las otras acciones de F19 los suma el bloque que las llena. */
export const ICONO_ACCION_F19: Partial<Record<IdAccionF19, string>> = { rigidaAlManejar: '⊟' };

const trazo = (d: string): string => `<svg viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
/** F20 y F22 (D-192): el ojo de «Ver» y el eslabón de «Relacionar». */
export const ICONO_ACCION_F20: Record<IdAccionF20, string> = {
  ver: trazo('<path d="M1.5 10S5 4.5 10 4.5 18.5 10 18.5 10 15 15.5 10 15.5 1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.5"/>'),
  relacionar: trazo('<path d="M8 12 12 8M7 9l-2 2a2.8 2.8 0 0 0 4 4l2-2M13 11l2-2a2.8 2.8 0 0 0-4-4L9 7"/>'),
};
/** F23: «Repetir», en «Más»: la pieza y sus copias. */
export const ICONO_REPETIR = trazo('<path d="M1.5 7h5v6h-5z" fill="currentColor"/><path d="M8.5 7h4v6h-4zM15 7h3.5v6H15z"/>');

/**
 * BL-VR-19 (`Dano.md` DA3/DA4): «Reparar» va primero en la barra, antes que Espejo y lo que el editor ordena delante (`ordenarAccionesF10`). Sin «Reparar»,
 * las acciones quedan como llegan. Pura.
 */
export function repararPrimero(acciones: readonly AccionSeleccion[]): AccionSeleccion[] {
  const i = acciones.findIndex((a) => a.id === 'reparar');
  if (i <= 0) return [...acciones];
  return [acciones[i]!, ...acciones.slice(0, i), ...acciones.slice(i + 1)];
}

/** El ícono de cualquier acción de la barra. */
export function iconoAccion(id: string): string {
  return (ICONO_ACCION as Record<string, string>)[id] ?? (ICONO_ACCION_F11 as Record<string, string>)[id] ?? (ICONO_ACCION_F16 as Record<string, string>)[id] ?? (ICONO_ACCION_F17 as Record<string, string>)[id] ?? (ICONO_ACCION_F18 as Record<string, string>)[id] ?? (ICONO_ACCION_F19 as Record<string, string>)[id] ?? (ICONO_ACCION_F20 as Record<string, string>)[id] ?? (id === 'repetir' ? ICONO_REPETIR : '•');
}

/** Las acciones de F11 que pasan a «Más» en la barra corta (`Malla.md`, iPad vertical): Barrer, Subdividir, Cuchilla, Toda la vuelta, Fusionar y Bucle. */
export const F11_A_MAS_EN_BARRA_CORTA: readonly IdAccionF11[] = ['barrer', 'subdividir', 'cuchilla', 'todaLaVuelta', 'fusionar', 'bucle'];

/** El `data-accion` de una acción en la página: el id, salvo «Volteado», que BL-P8 nombra `volteado` (`Simetria.md`). */
export function datoAccion(id: IdAccionSeleccion): string {
  return id === 'duplicarVolteado' ? 'volteado' : id;
}

/** El id de una acción desde su `data-accion` (lo contrario de `datoAccion`). */
export function accionDeDato(dato: string): IdAccionSeleccion {
  return (dato === 'volteado' ? 'duplicarVolteado' : dato) as IdAccionSeleccion;
}

/** La tecla que hace lo mismo, para el `title` del botón (la pista). Solo las que ya existen en `src/entrada/`. */
const TECLA_DE_BOTON: Partial<Record<string, string>> = { quitar: 'Supr', duplicar: 'Ctrl+D', copiar: 'Ctrl+C', pegar: 'Ctrl+V', enfocar: 'F', espejo: 'M', dibujar: 'E', mesaAbrir: 'K', separar: 'Mayús+U', duplicarVolteado: 'Ctrl+Mayús+D', elegirTodo: 'Ctrl+A', elegirCaja: 'B o Mayús + arrastrar' };

/**
 * BL-T10-SELECCION (`Seleccion.md` v3, «Barra corta»): en el teléfono (CV) y en M con una hoja abierta, Copiar, Pegar, Volteado y Elegir más (salvo encendido)
 * pasan a «Más»; Espejo y lo demás quedan. Pura.
 */
export function barraCorta(acciones: readonly AccionSeleccion[], corta: boolean): AccionSeleccion[] {
  // F18 (`SepararPiezas.md`): con «Solo esta» a la vista, Dibujar le deja su lugar. F19: con «Rígida al manejar» además, también en la barra entera (en 1280 px pisaba el panel).
  const conSolo = acciones.some((a) => (a.id as string) === SOLO_ESTA);
  const conRigida = acciones.some((a) => (a.id as string) === 'rigidaAlManejar');
  if (!corta) return acciones.map((a) => (conSolo && conRigida && (a.id as string) === 'dibujar' ? { ...a, lugar: 'mas' as const } : a));
  const aMas = (a: AccionSeleccion) => a.lugar === 'barra' && ((conSolo && (a.id as string) === 'dibujar') || a.id === 'copiar' || a.id === 'pegar' || a.id === 'duplicarVolteado' || (a.id === 'elegirMas' && !a.activa) || (F11_A_MAS_EN_BARRA_CORTA as readonly string[]).includes(a.id));
  return acciones.map((a) => (aMas(a) ? { ...a, lugar: 'mas' as const } : a));
}

/**
 * Cierre de la tanda 6 de F10 (D-94, `Seleccion.md` v3 S19): con lo unido o varias, el botón «Guardar» de la barra pasa a ser «Guardar como pieza» (va a
 * «Mis piezas»); «Guardar como ensamble» (la hoja con puntos de montaje) queda en «Más» como opción avanzada (revelación progresiva, D-79). Con una pieza,
 * nada cambia: los dos ya están en «Más». Sin «Guardar como pieza» entre las acciones (sin el contexto de F10), la barra queda como estaba. Pura.
 */
export function guardarComoPiezaEnBarra(acciones: readonly AccionSeleccion[]): AccionSeleccion[] {
  const guardar = acciones.find((a) => a.id === 'guardar' && a.lugar === 'barra');
  const comoPieza = acciones.find((a) => a.id === 'guardarComoPieza');
  if (!guardar || !comoPieza) return [...acciones];
  const r = acciones.filter((a) => a !== comoPieza);
  const ensamble: AccionSeleccion = { ...guardar, etiqueta: 'Guardar como ensamble', lugar: 'mas' };
  r.splice(r.indexOf(guardar), 1, { ...comoPieza, lugar: 'barra' });
  r.push(ensamble);
  return r;
}

/** Las que van delante de «Ver» y «Relacionar»: reparar, abrir el conjunto y sacar o unir la pieza (`Seleccion.md` v7 y v8). */
const DELANTE_DE_VER: readonly string[] = ['reparar', 'mesa', SOLO_ESTA, 'separar', 'unirSuelta', 'otraSuelta'];

/** F20 y F22 (`Seleccion.md` v9 y v10): suma «Ver» y «Relacionar» tras Separar y antes de lo que cambia la pieza. Pura. */
export function conVerYRelacionar(acciones: readonly AccionSeleccion[], suyas: readonly AccionF20[]): AccionSeleccion[] {
  const i = acciones.reduce((n, a, j) => (DELANTE_DE_VER.includes(a.id) ? j + 1 : n), 0);
  return [...acciones.slice(0, i), ...(suyas as unknown as AccionSeleccion[]), ...acciones.slice(i)];
}

/**
 * Lo que baja a «Más» si la barra no cabe, en orden: lo de la barra corta (`Seleccion.md` v3 y v4) y después Espejo, Dibujar y lo que tiene otra entrada en el panel o en el teclado.
 * Lo que no está aquí (Reparar, Separar, Solo esta, Ver, Quitar, Más) no se esconde nunca.
 */
export const A_MAS_SI_NO_CABE: readonly string[] = ['copiar', 'pegar', 'duplicarVolteado', 'elegirMas', ...F11_A_MAS_EN_BARRA_CORTA, 'guardar', 'guardarComoPieza', 'duplicar', 'espejo', 'dibujar', 'combinar', 'rigidaAlManejar', 'relacionar', 'soldar', 'conectar', 'modelar', 'ajustar', 'unir'];

/** Separación entre botones de la barra, en px (la de `.bl-ctx`). */
export const HUECO_BOTON_PX = 2;

/** Las acciones con lo que no cabe en `disponiblePx` pasado a «Más». `anchos`: lo que mide cada botón, por id. Pura. */
export function loQueCabe(acciones: readonly AccionSeleccion[], anchos: ReadonlyMap<string, number>, disponiblePx: number): AccionSeleccion[] {
  const r = [...acciones];
  let falta = r.reduce((n, a) => n + (a.lugar === 'barra' ? (anchos.get(a.id) ?? 0) + HUECO_BOTON_PX : 0), 0) - disponiblePx;
  for (const id of A_MAS_SI_NO_CABE) {
    if (falta <= 0) break;
    const i = r.findIndex((a) => a.id === id && a.lugar === 'barra' && !(id === 'elegirMas' && a.activa));
    if (i < 0) continue;
    falta -= (anchos.get(id) ?? 0) + HUECO_BOTON_PX;
    r[i] = { ...r[i]!, lugar: 'mas' };
  }
  return r;
}

/** Lo que hace y su tecla, de las que no llevan `boton`. */
const PISTA_F20: Partial<Record<string, string>> = { ver: 'Ver: maciza, transparente, en líneas u oculta (7)', relacionar: 'Relacionar (Mayús+X)' };

function pista(a: AccionSeleccion): string {
  const tecla = a.boton ? TECLA_DE_BOTON[a.boton] : undefined;
  const base = PISTA_F20[a.id] ?? (tecla ? `${a.etiqueta} (${tecla})` : a.etiqueta);
  return a.disponible ? base : `${base}: ${a.motivo ?? 'no se puede ahora'}`;
}

/** El interruptor «Solo esta»: se elige antes de jalar y dice si lo que cuelga va también. */
function htmlSoloEsta(encendido: boolean, clase: string): string {
  const pista = encendido ? 'Sale solo esta; lo que cuelga de ella se queda suelto en su sitio' : 'Al separar, lo que cuelga va con ella; enciéndelo para sacar solo esta';
  return `<button type="button" role="switch" aria-checked="${encendido}" class="${clase} ${clase}--solo" data-accion="${SOLO_ESTA}" data-separar-solo data-prueba="ctx-${SOLO_ESTA}" title="${pista}"><span class="${clase}-icono" aria-hidden="true">${encendido ? '✓' : iconoAccion(SOLO_ESTA)}</span><span class="${clase}-nombre">Solo esta</span></button>`;
}

function htmlBoton(a: AccionSeleccion, clase: string): string {
  if ((a.id as string) === SOLO_ESTA) return htmlSoloEsta(a.activa === true, clase);
  const rigida = (a.id as string) === 'rigidaAlManejar' ? ` role="switch" aria-checked="${a.activa === true}" data-rigida="${a.activa === true}"` : '';
  const presionado = rigida ? '' : a.activa !== undefined || a.herramienta !== null ? ` aria-pressed="${a.activa === true}"` : '';
  const apagado = a.disponible ? '' : ` aria-disabled="true" data-motivo="${escapar(a.motivo ?? '')}"`;
  const menu = a.id === 'mas' ? ' aria-haspopup="menu" aria-expanded="false"' : (a.id as string) === 'ver' ? ' aria-expanded="false"' : '';
  return `<button type="button" class="${clase}" data-accion="${datoAccion(a.id)}" data-prueba="ctx-${a.id}"${rigida}${presionado}${apagado}${menu} title="${escapar(pista(a))}"><span class="${clase}-icono" aria-hidden="true">${iconoAccion(a.id)}</span><span class="${clase}-nombre">${escapar(a.etiqueta)}</span></button>`;
}

/** Los botones de la barra (las acciones con `lugar: 'barra'`, en el orden del contrato). Vacío con «nada». */
export function htmlBarraContextual(acciones: readonly AccionSeleccion[]): string {
  return acciones
    .filter((a) => a.lugar === 'barra')
    .map((a) => htmlBoton(a, 'bl-ctx__accion'))
    .join('');
}

/** Las acciones de «Más» que no son una fila de menú sino una fila de pasos con su valor (`htmlMenuGrupo`). */
export const ACCIONES_DE_PASO: readonly IdAccionSeleccion[] = ['tamano', 'pasoGiro', 'pasoMover'];

/** Las filas del menú «Más» (S8): las acciones con `lugar: 'mas'`, filas de 48 px (sin las filas de pasos, que dibuja `htmlMenuGrupo`). */
export function htmlMenuMas(acciones: readonly AccionSeleccion[]): string {
  return acciones
    .filter((a) => a.lugar === 'mas' && !ACCIONES_DE_PASO.includes(a.id))
    .map((a) =>
      // F10 (`ModoTecnico.md` T1): «Modo técnico» es un interruptor (`role="switch"`), no una fila que se toca y se va.
      a.id === 'modoTecnico' && a.disponible
        ? `<div class="bl-ctx-menu__interruptor" role="none">${htmlInterruptorTecnico(a.activa === true)}</div>`
        : htmlBoton(a, 'bl-ctx-menu__fila').replace('<button ', '<button role="menuitem" '),
    )
    .join('');
}

/** «Tamaño» del grupo y sus pasos de giro y de mover: las constantes del contrato (`src/contratos/seleccion.ts`, `Gizmo.md` G2, D-49, BL-T10-PASOS). */
export const TAMANOS_GRUPO = FACTORES_ESCALA;
export const PASOS_GIRO_MENU = PASOS_GIRO_GRUPO;
export const PASOS_MOVER_MENU = PASOS_MOVER_GRUPO_M;
const numero = (n: number): string => n.toLocaleString('es-ES');
const atributosApagado = (a: AccionSeleccion | undefined): string =>
  a && !a.disponible ? ` aria-disabled="true" data-motivo="${escapar(a.motivo ?? '')}" title="${escapar(a.motivo ?? '')}"` : '';

/**
 * Las filas de pasos del menú «Más» de lo unido y de varias que pide `Gizmo.md` G2 (sin cubos: estirar un grupo es «Tamaño ×½ … ×2»): Tamaño, el paso con
 * que lo giran los anillos y R (1–90°) y, desde BL-T10-PASOS, el paso con que lo mueven las flechas y el asa (botones y un campo libre de 0,01 a 10 m).
 * Botones de 44 px; el paso elegido con `aria-pressed`. Una acción apagada (`accionesPara`) deja su fila con `aria-disabled` y su motivo.
 */
export function htmlMenuGrupo(pasoGiro: number, pasoMoverM: number = PASO_MOVER_GRUPO_POR_DEFECTO_M, acciones: readonly AccionSeleccion[] = []): string {
  const de = (id: IdAccionSeleccion) => acciones.find((a) => a.id === id);
  const apTam = atributosApagado(de('tamano'));
  const tam = TAMANOS_GRUPO.map(
    (f) => `<button type="button" class="bl-boton bl-ctx-menu__chip" data-ctx="tamano" data-factor="${f}" data-prueba="ctx-tamano-${f}" aria-label="Tamaño por ${numero(f)}" data-ayuda="Tamaño por ${numero(f)}"${apTam}>×${f === 0.5 ? '½' : numero(f)}</button>`,
  ).join('');
  const giro = PASOS_GIRO_MENU.map(
    (g) => `<button type="button" class="bl-boton bl-ctx-menu__chip" data-ctx="paso-giro" data-grados="${g}" data-prueba="ctx-paso-giro-${g}" aria-pressed="${g === pasoGiro}" aria-label="Girar de a ${g}°" data-ayuda="Girar de a ${g}° (R, Mayús + R)">${g}°</button>`,
  ).join('');
  const enBoton = (PASOS_MOVER_MENU as readonly number[]).includes(pasoMoverM);
  const mover = PASOS_MOVER_MENU.map(
    (m) =>
      `<button type="button" class="bl-boton bl-ctx-menu__chip" data-ctx="paso-mover" data-m="${m}" data-prueba="ctx-paso-mover-${m}" aria-pressed="${m === pasoMoverM}" aria-label="Mover de a ${numero(m)} m" data-ayuda="Mover de a ${numero(m)} m (flechas)">${numero(m)} m</button>`,
  ).join('');
  const campo = `<label class="bl-ctx-menu__libre"><input type="text" inputmode="decimal" class="bl-ctx-menu__campo" data-ctx="paso-mover-libre" data-prueba="ctx-paso-mover-libre" value="${enBoton ? '' : numero(pasoMoverM)}" placeholder="otro" aria-label="Mover de a, en metros, de ${numero(PASO_MOVER_GRUPO_MIN_M)} a ${numero(PASO_MOVER_GRUPO_MAX_M)}" enterkeyhint="done" autocomplete="off" /><span class="bl-ctx-menu__unidad" aria-hidden="true">m</span></label>`;
  // F17 (D-148): un conjunto no se escala desde afuera; sus piezas cambian de medida en la mesa.
  const filaTamano = acciones.some((a) => (a.id as string) === 'mesa')
    ? ''
    : `<div class="bl-ctx-menu__grupo" role="group" aria-label="Tamaño" data-prueba="ctx-fila-tamano"><span class="bl-ctx-menu__rotulo">Tamaño</span><span class="bl-ctx-menu__chips">${tam}</span></div>`;
  return `${filaTamano}
    <div class="bl-ctx-menu__grupo" role="group" aria-label="Paso de giro"><span class="bl-ctx-menu__rotulo">Giro de a</span><span class="bl-ctx-menu__chips">${giro}</span></div>
    <div class="bl-ctx-menu__grupo" role="group" aria-label="Paso de mover" data-prueba="ctx-fila-paso-mover"><span class="bl-ctx-menu__rotulo">Mover de a</span><span class="bl-ctx-menu__chips">${mover}${campo}</span></div>`;
}

/**
 * La placa de lo elegido (`.bl-ctx-nom`): el nombre (un botón que abre el campo de renombrar, solo en una pieza), el detalle (masa, medidas del punto) y ✕.
 * `editando` cambia el nombre por un campo de texto con su valor actual.
 */
export function htmlPlaca(nombre: string, detalle: string, renombrable: boolean, editando = false): string {
  const n = escapar(nombre);
  const nombreHtml = editando
    ? `<input type="text" class="bl-ctx-nom__campo" data-prueba="ctx-nombre-campo" value="${n}" maxlength="${LARGO_NOMBRE_MAX}" aria-label="Nombre de la pieza" enterkeyhint="done" />`
    : renombrable
      ? `<button type="button" class="bl-ctx-nom__nombre bl-ctx-nom__nombre--editable" data-ctx="renombrar" data-prueba="ctx-nombre" title="Toca para cambiarle el nombre">${n} <span class="bl-ctx-nom__lapiz" aria-hidden="true">✎</span></button>`
      : `<span class="bl-ctx-nom__nombre" data-prueba="ctx-nombre">${n}</span>`;
  const det = detalle ? `<span class="bl-ctx-nom__detalle" data-prueba="ctx-detalle">${escapar(detalle)}</span>` : '';
  return `${nombreHtml}${det}<button type="button" class="bl-ctx-nom__soltar" data-ctx="soltar" data-prueba="ctx-soltar" aria-label="Soltar la selección" title="Soltar la selección (Esc)" data-ayuda="Soltar la selección (Esc)">✕</button>`;
}

/** Lo que la placa calla porque la cabecera del panel ya lo dice: nada, solo el ✕ (el panel no nombra un punto ni una cara), el nombre y el ✕, o todo. */
export type PlacaCalla = '' | 'soltar' | 'quien' | 'todo';

/** F20 (`Inspector.md`): con la cabecera del panel a la vista, el nombre y el ✕ salen una sola vez. La masa sola también está en el panel, si no está plegado; lo que pasa al jalar o en su eje, no. Pura. */
export function queCallaLaPlaca(panel: 'no-se-ve' | 'plegado' | 'abierto', d: Pick<DatosBarra, 'seleccion' | 'detalle' | 'parte'>): PlacaCalla {
  if (panel === 'no-se-ve') return '';
  if (d.parte || d.seleccion.tipo === 'punto') return 'soltar';
  return !d.detalle || (panel === 'abierto' && /^[\d.,\s]+ kg$/.test(d.detalle)) ? 'todo' : 'quien';
}

// ——— Dónde va (`Seleccion.md` § Dónde va la barra) ———

export interface EntradaLugarBarra {
  clase: ClaseTamano;
  /** El centro de lo elegido en pantalla y el radio del gizmo, en px CSS. null si no se sabe: la barra va al pie de la zona libre. */
  ancla: { x: number; y: number; radioPx: number } | null;
  /** El tamaño de la barra con su placa debajo (alto de la barra + 6 + alto de la placa), en px. */
  ancho: number;
  alto: number;
  /** La ventana y lo que tapan los paneles (`Reserva` de `zona-libre.ts`). */
  ventana: { ancho: number; alto: number };
  reserva: Reserva;
  /** F20: el panel derecho cuando va sobre la escena (M): no llega abajo, así que no es una columna que reservar, pero la barra tampoco lo tapa. */
  panel?: Caja | null;
}

export type LugarBarra =
  /** M y A: flota junto a lo elegido; `lado` dice si quedó debajo del gizmo, encima o al pie de la zona libre. `x`, `y`: esquina de arriba a la izquierda. */
  | { modo: 'flota'; lado: 'debajo' | 'encima' | 'pie'; x: number; y: number }
  /** CV: en el sitio de la tira de piezas, a lo ancho. CH: en el sitio del riel, en columna. El CSS la pone. */
  | { modo: 'acoplada' }
  | { modo: 'riel' };

/** Separación entre el gizmo y la barra, y entre la barra y el borde de la zona libre, en px (`Seleccion.md`: 8 px). */
export const SEPARACION_BARRA_PX = 8;

/**
 * Dónde poner la barra contextual. Pura. M y A: centrada en lo elegido, 8 px debajo de las asas del gizmo; si no cabe, encima; si tampoco, al pie de la zona
 * libre. Nunca dentro de la caja de las asas (`ancla` ± radio). En CV va acoplada abajo y en CH en el riel.
 */
export function lugarBarra(e: EntradaLugarBarra): LugarBarra {
  if (e.clase === 'CV') return { modo: 'acoplada' };
  if (e.clase === 'CH') return { modo: 'riel' };
  const s = SEPARACION_BARRA_PX;
  const izq = e.reserva.izquierda + s;
  const der = e.ventana.ancho - e.reserva.derecha - s;
  const arriba = e.reserva.arriba + s;
  const abajo = e.ventana.alto - e.reserva.abajo - s;
  const centroX = e.ancla ? e.ancla.x : (izq + der) / 2;
  const x = Math.round(Math.max(izq, Math.min(der - e.ancho, centroX - e.ancho / 2)));
  /** La `x` a esa altura sin pisar el panel: a su izquierda si cabe; null si no. */
  const sinPisar = (y: number): number | null => {
    const p = e.panel;
    if (!p || y >= p.abajo + s || y + e.alto <= p.arriba - s || x + e.ancho <= p.izquierda - s) return x;
    const alLado = Math.floor(p.izquierda - s - e.ancho);
    return alLado >= izq ? alLado : null;
  };
  const yPie = Math.round(Math.max(arriba, abajo - e.alto));
  const pie = { modo: 'flota' as const, lado: 'pie' as const, x: sinPisar(yPie) ?? x, y: yPie };
  if (!e.ancla) return pie;
  const cabe = (y: number) => y >= arriba && y + e.alto <= abajo;
  const debajo = Math.round(e.ancla.y + e.ancla.radioPx + s);
  // Si a su altura lo tapa el panel, baja hasta pasarlo.
  for (const y of [debajo, e.panel ? Math.max(debajo, Math.ceil(e.panel.abajo + s)) : debajo]) {
    const suX = sinPisar(y);
    if (cabe(y) && suX !== null) return { modo: 'flota', lado: 'debajo', x: suX, y };
  }
  const encima = Math.round(e.ancla.y - e.ancla.radioPx - s - e.alto);
  const suX = sinPisar(encima);
  if (cabe(encima) && suX !== null) return { modo: 'flota', lado: 'encima', x: suX, y: encima };
  return pie;
}

/**
 * BL-VR-14 (pedidos de BL-MJ-16): en el teléfono (CV), con la hoja de abajo abierta («Colocar pieza», Unir, Boceto, Esculpir), la barra no cabe y se esconde,
 * pero la placa con su ✕ queda a la vista justo encima de la hoja: así se suelta lo elegido con el dedo, no solo con Esc. Devuelve el `bottom` de la caja en
 * px (desde el borde de abajo de la ventana), o null si la placa va en su sitio de siempre. `hojaArribaPx`: el borde de arriba de la hoja de abajo. Pura.
 */
export function abajoPlacaSobreHoja(clase: ClaseTamano, conHojaAbajo: boolean, ventanaAltoPx: number, hojaArribaPx: number | null): number | null {
  if (clase !== 'CV' || !conHojaAbajo || hojaArribaPx === null || !Number.isFinite(hojaArribaPx)) return null;
  return Math.max(0, Math.round(ventanaAltoPx - hojaArribaPx + SEPARACION_BARRA_PX));
}

// ——— Los datos de la barra ———

/** Lo que la barra necesita para dibujarse: lo da `datosDeBarra` desde el contrato, o el cierre con lo que ya calculó. */
export interface DatosBarra {
  seleccion: Seleccion;
  acciones: AccionSeleccion[];
  /** La línea de la placa (`nombreDeSeleccion`). */
  nombre: string;
  /** El detalle de la placa: «20 kg», «0,25 · 0,50 · 0,50 m». Lo suma quien tiene los stats; vacío si no hay. */
  detalle: string;
  /** Centro de lo elegido en pantalla y radio del gizmo (px CSS), para flotar junto a lo elegido; null: al pie de la zona libre. */
  ancla: { x: number; y: number; radioPx: number } | null;
  /** Lo unido o varias: el paso de giro del grupo (1–90°, D-49) que marca el menú «Más». Sin él, 15°. */
  pasoGiroGrados?: number;
  /** Lo unido o varias: el paso de mover del grupo (0,01–10 m, BL-T10-PASOS) que marca el menú «Más». Sin él, 0,5 m. */
  pasoMoverM?: number;
  /** F10 (S13): está elegido todo el vehículo (`data-todo` en la barra). */
  todo?: boolean;
  /** F19 (`CajaArmada.md`): en la mesa, una pieza que va en un eje: fija a él o suelta; el collarín de una caja, sus marchas. Va lo primero en la barra. */
  enSuEje?: EnSuEje;
  /** F11: lo elegido es un vértice, una arista o una cara de la pieza, no la pieza. */
  parte?: boolean;
}

/** Suma las acciones de F11 que aún no están: Combinar justo después de Unir (o al final de lo de la barra). Pura. */
export function conAccionesF11(acciones: readonly AccionSeleccion[], extra: readonly AccionSeleccion[]): AccionSeleccion[] {
  const r = [...acciones];
  for (const a of extra) {
    if (r.some((b) => b.id === a.id)) continue;
    const tras = r.findIndex((b) => b.id === 'unir');
    const i = tras >= 0 ? tras + 1 : r.findIndex((b) => b.lugar !== 'barra' || b.id === 'quitar' || b.id === 'elegirMas' || b.id === 'mas');
    r.splice(i < 0 ? r.length : i, 0, a);
  }
  return r;
}

/** Los datos de la barra leídos del contrato (`accionesPara`, `nombreDeSeleccion`): la barra no pregunta nada al editor. */
export function datosDeBarra(
  seleccion: Seleccion,
  grafo: GrafoVehiculo,
  catalogo: FuenteCatalogo,
  contexto: ContextoAcciones = {},
  extra: { detalle?: string; ancla?: DatosBarra['ancla'] } = {},
): DatosBarra {
  return {
    seleccion,
    acciones: accionesPara(seleccion, grafo, catalogo, contexto),
    nombre: nombreDeSeleccion(seleccion, grafo, catalogo, contexto),
    detalle: extra.detalle ?? '',
    ancla: extra.ancla ?? null,
  };
}

/** Lo que la barra avisa, además de los eventos del documento. Todo opcional: sin funciones, solo eventos. */
export interface OyentesBarra {
  accion?(id: IdAccionSeleccion): void;
  /** Devuelve false si el nombre no se guardó (repetido, con su aviso): la placa sigue con el nombre de antes. */
  renombrar?(pieza: Uid, nombre: string): boolean | void;
  soltar?(): void;
  /** Lo unido o varias: «Tamaño ×f» del menú «Más». */
  tamano?(factor: number): void;
  /** Lo unido o varias: el paso de giro de los anillos y R (1–90°). */
  pasoGiro?(grados: number): void;
  /** Lo unido o varias: el paso de mover de las flechas y el asa, en m, ya acotado (también emite `EVENTO_PASO_MOVER`). */
  pasoMover?(m: number): void;
}

const enMasDe = (acciones: readonly AccionSeleccion[]): string => acciones.filter((a) => a.lugar === 'mas').map((a) => a.id).join();

/** El texto de la pista sin nada elegido (`.bl-pista`, S1). */
export const TEXTO_PISTA = 'Toca una pieza para moverla, modelarla o conectarla';

/**
 * La barra contextual, su menú «Más», la placa y la pista de S1, dentro de la raíz de la interfaz. Se dibuja con `mostrar(datos)` (null = nada elegido)
 * y se coloca con `colocar(clase, reserva)`. Lee la clase de tamaño de `<body data-clase>`.
 */
export class BarraContextual {
  readonly caja: HTMLElement;
  private readonly barra: HTMLElement;
  /** F20: los modos de «Ver», encima de la barra. */
  private readonly cajaVer: HTMLElement;
  private pintarVer: ((cuerpo: HTMLElement) => void) | null = null;
  /** Las acciones que no son del editor (Relacionar): quién las hace. */
  private readonly propias = new Map<string, () => void>();
  /** Las acciones de ahora antes de mirar si caben, lo que mide cada botón (null: sin medir) y lo que quedó dibujado. */
  private deBarra: AccionSeleccion[] = [];
  private anchos: { botones: Map<string, number>; fijoPx: number } | null = null;
  private enMas = '';
  private readonly menu: HTMLElement;
  /** BL-T10-CIERRE (BL-F10-VIVO 2, `Seleccion.md` v3 S8): «Más» es una hoja en el sitio de las hojas de herramienta, no un menú que flota junto a la barra. */
  private readonly hojaMas: HTMLElement;
  private readonly tituloMas: HTMLElement;
  /** ¿Había una hoja abierta la última vez que se dibujó la barra? (la barra corta de M depende de eso). */
  private hojaAbiertaAntes = false;
  private readonly placa: HTMLElement;
  /** F17: el sitio del paso de la medida (− +) en la barra. Es siempre el mismo elemento: la barra se redibuja alrededor. */
  private readonly huecoMedida = nuevoHueco('medida');
  private readonly pistaEl: HTMLElement;
  private datos: DatosBarra | null = null;
  private editando = false;
  private reserva: Reserva = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };
  private visible = true;
  /** El último lugar calculado (para las pruebas de punta a punta: `data-lado`). */
  lugar: LugarBarra | null = null;
  /** F11 (BL-T11-HOJAS): acciones de moldear que suma quien sabe del grafo (Combinar con dos piezas); las que ya vienen no se repiten. */
  private extraF11: ((d: DatosBarra) => AccionSeleccion[]) | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly oyentes: OyentesBarra = {},
  ) {
    this.caja = document.createElement('div');
    this.caja.className = 'bl-ctx-caja';
    this.caja.hidden = true;
    this.caja.innerHTML = `
      <div class="bl-ctx-ver" id="bl-ctx-ver" role="group" aria-label="Ver" data-prueba="ctx-ver-modos" hidden></div>
      <div class="bl-ctx" role="toolbar" aria-label="Acciones de lo elegido" data-prueba="barra-contextual"></div>
      <div class="bl-ctx-nom" data-prueba="ctx-placa"></div>`;
    this.barra = this.caja.querySelector<HTMLElement>('.bl-ctx')!;
    this.cajaVer = this.caja.querySelector<HTMLElement>('.bl-ctx-ver')!;
    this.placa = this.caja.querySelector<HTMLElement>('.bl-ctx-nom')!;
    this.hojaMas = document.createElement('aside');
    this.hojaMas.className = 'bl-forma bl-hoja--herr bl-mas';
    this.hojaMas.dataset.prueba = 'hoja-mas';
    this.hojaMas.setAttribute('aria-label', 'Más');
    this.hojaMas.hidden = true;
    this.hojaMas.innerHTML = HTML_HOJA_MAS;
    this.menu = this.hojaMas.querySelector<HTMLElement>('.bl-ctx-menu')!;
    this.tituloMas = this.hojaMas.querySelector<HTMLElement>('.bl-hoja__titulo')!;
    this.pistaEl = document.createElement('p');
    this.pistaEl.className = 'bl-pista';
    this.pistaEl.dataset.prueba = 'pista-taller';
    this.pistaEl.textContent = TEXTO_PISTA;
    raiz.append(this.caja, this.pistaEl);
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.hojaMas);
    for (const el of [this.caja, this.hojaMas]) {
      // BL-MJ-10: cada botón dice qué hace y su tecla al mantener el dedo o al llegar con Tab.
      engancharAyuda(el);
      el.addEventListener('click', (e) => this.alClic(e));
      el.addEventListener('keydown', (e) => this.alTecla(e));
      // «Mover de a» libre con toque: el «Listo» del teclado de pantalla (o salir del campo) lo aplica, si cambió.
      el.addEventListener('change', (e) => {
        const t = e.target as HTMLInputElement;
        if (t.dataset?.ctx !== 'paso-mover-libre') return;
        const m = acotarPasoMoverM(t.value);
        if (m !== null && m === this.datos?.pasoMoverM) return;
        this.elegirPasoMover(t.value, null);
      });
      // Tocar la barra o la hoja no gira la cámara ni elige la pieza de abajo.
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    oirEnSuEje(this.barra);
    // BL-T10-CIERRE (BL-F10-VIVO 3): la barra corta de M depende de si hay una hoja abierta (técnica o de herramienta), y esas hojas se abren y cierran
    // después de que se dibuja la barra (el modo técnico abre la suya al elegir). Cuando cambia, se vuelve a dibujar.
    if (typeof MutationObserver !== 'undefined')
      new MutationObserver((cambios) => {
        if (!this.datos) return;
        // H10: «Vistas» se abre donde están los modos de «Ver»: el último que se abre se queda.
        if (cambios.some((c) => (c.target as Element).matches('.bl-vistas:not([hidden])'))) this.abrirVer(false);
        if (this.hayHojaAbierta() !== this.hojaAbiertaAntes) this.mostrar(this.datos);
        else this.colocar();
      }).observe(raiz, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    // BL-VR-14: abrir o cerrar la hoja de abajo (la clase `bl-con-forma` de la raíz) cambia dónde va la placa en el teléfono.
    if (typeof MutationObserver !== 'undefined')
      new MutationObserver(() => {
        if (this.datos) this.colocar();
      }).observe(raiz, { attributes: true, attributeFilter: ['class'] });
    this.raiz.dataset.sel = 'nada';
  }

  /** F11: quien suma las acciones de moldear a la barra (Combinar va después de Unir, `Seleccion.md` v4). */
  fijarAccionesF11(fn: ((d: DatosBarra) => AccionSeleccion[]) | null): void {
    this.extraF11 = fn;
    if (this.datos) this.mostrar(this.datos);
  }

  /** Dibuja lo elegido; null (o «nada») la esconde y deja la pista. Repinta solo si algo cambió. */
  mostrar(d: DatosBarra | null): void {
    const datos = d && d.seleccion.tipo !== 'nada' && d.acciones.length > 0 ? { ...d, acciones: repararPrimero(conAccionesF11(d.acciones, d.acciones.some((a) => (a.id as string) === 'mesa') ? [] : (this.extraF11?.(d) ?? []))) } : null;
    const antes = this.datos;
    this.datos = datos;
    const tipo: TipoSeleccion = datos?.seleccion.tipo ?? 'nada';
    this.raiz.dataset.sel = tipo;
    this.raiz.classList.add('bl-taller');
    this.pistaEl.hidden = datos !== null || !this.visible;
    if (!datos) {
      this.caja.hidden = true;
      this.abrirMenu(false);
      this.abrirVer(false);
      this.editando = false;
      return;
    }
    // Otra pieza: se cierra el campo de renombrar y el menú.
    const misma = antes && JSON.stringify(antes.seleccion) === JSON.stringify(datos.seleccion);
    if (!misma) {
      this.editando = false;
      this.abrirMenu(false);
      this.abrirVer(false);
    }
    this.caja.hidden = !this.visible;
    this.barra.dataset.tipo = tipo;
    this.caja.dataset.tipo = tipo;
    // F10 (`Simetria.md`, `Seleccion.md` v3 «Barra corta»): en el teléfono (CV), y en M con una hoja abierta, Copiar, Pegar, Volteado y Elegir más pasan a «Más».
    const clase = document.body.dataset.clase;
    const hojaAbierta = this.hayHojaAbierta();
    this.hojaAbiertaAntes = hojaAbierta;
    this.deBarra = barraCorta(guardarComoPiezaEnBarra(datos.acciones), clase === 'CV' || (clase === 'M' && hojaAbierta));
    if (datos.todo) this.caja.dataset.todo = '';
    else delete this.caja.dataset.todo;
    this.anchos = null;
    this.dibujarAcciones(this.deBarra);
    if (!this.editando) this.placa.innerHTML = htmlPlaca(datos.nombre, datos.detalle, tipo === 'pieza');
    this.colocar();
  }

  private dibujarAcciones(acciones: readonly AccionSeleccion[]): void {
    const datos = this.datos!;
    const tipo = datos.seleccion.tipo;
    const menuAbierto = !this.menu.hidden;
    // Un interruptor pulsado con el teclado repinta la barra: el foco sigue en él.
    const conFoco = this.barra.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.accion : undefined;
    const enMando = this.barra.contains(document.activeElement) && document.activeElement!.closest('.bl-eje') !== null;
    this.barra.innerHTML = (datos.enSuEje ? htmlEnSuEje(datos.enSuEje) : '') + htmlBarraContextual(acciones);
    if (enMando) this.barra.querySelector<HTMLElement>('.bl-eje [aria-checked="true"]')?.focus({ preventScroll: true });
    if (conFoco) this.barra.querySelector<HTMLElement>(`:is([role="switch"], [aria-expanded])[data-accion="${conFoco}"]`)?.focus({ preventScroll: true });
    this.barra.prepend(this.huecoMedida);
    this.menu.innerHTML = htmlMenuMas(acciones) + (tipo === 'grupo' || tipo === 'varias' ? htmlMenuGrupo(datos.pasoGiroGrados ?? 15, datos.pasoMoverM ?? PASO_MOVER_GRUPO_POR_DEFECTO_M, datos.acciones) : '');
    this.tituloMas.textContent = `Más · ${datos.nombre}`;
    this.enMas = enMasDe(acciones);
    if (menuAbierto) this.abrirMenu(true);
    this.marcarVer();
  }

  /** F20: con lo que mide cada botón, deja en la barra lo que cabe en el hueco y pasa lo demás a «Más». Se dibuja de nuevo solo si cambia lo que cabe. */
  private ajustarAlHueco(clase: ClaseTamano, disponiblePx: number): void {
    if (!this.anchos) {
      const botones = new Map<string, number>();
      let fijoPx = this.barra.offsetWidth - this.barra.clientWidth + 2 * parseFloat(getComputedStyle(this.barra).paddingLeft);
      for (const h of this.barra.children) {
        const b = h as HTMLElement;
        // En el teléfono los botones se reparten el ancho: lo que cuenta es lo que ocupa su nombre.
        const px = clase === 'CV' && b.dataset.accion ? Math.max(44, (b.lastElementChild as HTMLElement).offsetWidth + 4) : b.getBoundingClientRect().width;
        if (b.dataset.accion) botones.set(accionDeDato(b.dataset.accion), px);
        else if (px) fijoPx += px + HUECO_BOTON_PX;
      }
      this.anchos = { botones, fijoPx };
    }
    const caben = loQueCabe(this.deBarra, this.anchos.botones, disponiblePx - this.anchos.fijoPx);
    if (enMasDe(caben) !== this.enMas) this.dibujarAcciones(caben);
  }

  /** F20: quién dibuja los modos de «Ver» de lo elegido. */
  fijarVer(pintar: ((cuerpo: HTMLElement) => void) | null): void {
    this.pintarVer = pintar;
  }
  /** Quién hace una acción de la barra que no es del editor. */
  fijarAccionPropia(id: string, hacer: () => void): void {
    this.propias.set(id, hacer);
  }

  get verAbierto(): boolean {
    return !this.cajaVer.hidden;
  }
  abrirVer(si: boolean): void {
    if (si === this.verAbierto || (si && !this.pintarVer)) return;
    if (si) this.abrirMenu(false);
    if (si) this.raiz.querySelector<HTMLElement>('[data-abrir="vistas"][aria-expanded="true"]')?.click();
    const teniaElFoco = this.cajaVer.contains(document.activeElement);
    this.cajaVer.hidden = !si;
    if (si) this.refrescarVer();
    else this.cajaVer.replaceChildren();
    this.marcarVer();
    this.colocar();
    if (teniaElFoco) this.barra.querySelector<HTMLElement>('[data-accion="ver"]')?.focus({ preventScroll: true });
  }
  /** Cambió cómo se ve algo (también con el ojo del árbol o con 7): los modos se ponen al día, sin perder el foco. */
  refrescarVer(): void {
    if (!this.verAbierto) return;
    const foco = this.cajaVer.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.prueba : undefined;
    this.pintarVer?.(this.cajaVer);
    if (foco) this.cajaVer.querySelector<HTMLElement>(`[data-prueba="${foco}"]`)?.focus({ preventScroll: true });
  }
  private marcarVer(): void {
    const b = this.barra.querySelector('[data-accion="ver"]');
    b?.setAttribute('aria-expanded', String(this.verAbierto));
    b?.setAttribute('aria-controls', 'bl-ctx-ver');
  }

  /** Solo en el taller: en la prueba, en Lógica y en Vía se esconde (sin perder lo elegido). */
  mostrarEnTaller(si: boolean): void {
    this.visible = si;
    this.caja.hidden = !si || this.datos === null;
    this.pistaEl.hidden = !si || this.datos !== null;
    if (si) return;
    this.abrirMenu(false);
    this.abrirVer(false);
  }

  /** Recoloca con lo que tapan los paneles (`EVENTO_ZONA_LIBRE`) o con un ancla nueva (al mover la cámara). */
  colocar(reserva?: Reserva, ancla?: DatosBarra['ancla']): void {
    if (reserva) this.reserva = reserva;
    if (ancla !== undefined && this.datos) this.datos = { ...this.datos, ancla };
    if (!this.datos || this.caja.hidden) return;
    const clase = (document.body.dataset.clase as ClaseTamano | undefined) ?? 'A';
    // BL-VR-14: en CV con la hoja de abajo abierta, solo la placa (con ✕), encima de la hoja.
    const conHoja = this.raiz.classList.contains('bl-con-forma');
    const abajo = abajoPlacaSobreHoja(clase, conHoja, window.innerHeight, conHoja ? this.arribaHojaAbajo() : null);
    this.caja.classList.toggle('bl-ctx-caja--sobre-hoja', abajo !== null);
    this.caja.style.bottom = abajo === null ? '' : `${abajo}px`;
    const seVe = (s: string) => this.raiz.querySelector<HTMLElement>(s)?.checkVisibility() === true;
    if (!this.editando) this.placa.dataset.calla = queCallaLaPlaca(!seVe('.bl-insp-soltar') ? 'no-se-ve' : seVe('.bl-insp-cosas') ? 'abierto' : 'plegado', this.datos);
    const libre = this.reservaConHojas();
    const flota = clase === 'M' || clase === 'A';
    const disponible = window.innerWidth - 2 * SEPARACION_BARRA_PX - (flota ? libre.izquierda + libre.derecha : 0);
    if (clase !== 'CH' && abajo === null) this.ajustarAlHueco(clase, disponible);
    this.caja.style.maxWidth = flota ? `${disponible}px` : '';
    if (this.verAbierto) {
      const boton = this.barra.querySelector<HTMLElement>('[data-accion="ver"]');
      this.cajaVer.style.marginLeft = `${Math.max(0, Math.min(boton?.offsetLeft ?? 0, this.barra.offsetWidth - this.cajaVer.offsetWidth))}px`;
    }
    const r = this.caja.getBoundingClientRect();
    const l = lugarBarra({ clase, ancla: this.datos.ancla, ancho: r.width, alto: r.height, ventana: { ancho: window.innerWidth, alto: window.innerHeight }, reserva: libre, panel: clase === 'M' ? this.cajaPanel() : null });
    // La hoja «Vistas» va encima de la escena: si cae sobre la barra, la barra espera a que se elija una vista, en vez de quedar tapada a medias.
    const vistas = this.raiz.querySelector<HTMLElement>('.bl-vistas:not([hidden])')?.getBoundingClientRect();
    const encima = !!vistas && l.modo === 'flota' && l.x < vistas.right && l.x + r.width > vistas.left && l.y < vistas.bottom && l.y + r.height > vistas.top;
    this.caja.style.visibility = encima ? 'hidden' : '';
    this.lugar = l;
    this.caja.dataset.lugar = l.modo;
    if (l.modo === 'flota') {
      this.caja.dataset.lado = l.lado;
      this.caja.style.left = `${l.x}px`;
      this.caja.style.top = `${l.y}px`;
    } else {
      delete this.caja.dataset.lado;
      this.caja.style.left = '';
      this.caja.style.top = '';
    }
  }

  /**
   * BL-T10-CIERRE (BL-F10-VIVO 3): la reserva de los paneles más lo que tapa a la derecha una hoja abierta (técnica, de herramienta o «Más»). La zona libre
   * no las cuenta (no mueven la cámara), pero la barra no debe quedar debajo: en 1024 × 1366 la hoja técnica tapaba Quitar, Elegir más y Más.
   */
  private reservaConHojas(): Reserva {
    let derecha = this.reserva.derecha;
    for (const h of this.raiz.querySelectorAll<HTMLElement>('.bl-hoja--herr:not([hidden]), .bl-tecnico:not([hidden])')) {
      const r = h.getBoundingClientRect();
      if (r.width === 0 || r.left < window.innerWidth / 2) continue;
      derecha = Math.max(derecha, window.innerWidth - r.left);
    }
    // F20: la barra del corte se queda abajo y la contextual, por encima. Se cuenta sin lo que ya subió por otras.
    let abajo = this.reserva.abajo;
    const corte = this.raiz.querySelector<HTMLElement>('.bl-corte:not([hidden])');
    if (corte?.checkVisibility()) abajo = Math.max(abajo, window.innerHeight - corte.getBoundingClientRect().top - parseFloat(corte.style.marginBottom || '0'));
    // H2: la placa de lo que falta por ver va arriba, al centro.
    const falta = this.raiz.querySelector<HTMLElement>('.bl-faltan:not([hidden])');
    const arriba = Math.max(this.reserva.arriba, falta?.checkVisibility() ? falta.getBoundingClientRect().bottom : 0);
    return { ...this.reserva, derecha, abajo, arriba };
  }

  private cajaPanel(): Caja | null {
    const p = this.raiz.querySelector<HTMLElement>('.bl-stats:not([hidden])');
    if (!p?.checkVisibility()) return null;
    const r = p.getBoundingClientRect();
    return { izquierda: r.left, arriba: r.top, derecha: r.right, abajo: r.bottom };
  }

  /** BL-VR-14: el borde de arriba de la hoja de abajo del teléfono (lo más alto de lo que se ve en `.bl-hojas`), o null si no hay nada a la vista. */
  private arribaHojaAbajo(): number | null {
    let arriba: number | null = null;
    for (const h of this.raiz.querySelectorAll<HTMLElement>('.bl-hojas > :not([hidden])')) {
      if (h === this.hojaMas) continue;
      const r = h.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || getComputedStyle(h).visibility === 'hidden') continue;
      arriba = arriba === null ? r.top : Math.min(arriba, r.top);
    }
    return arriba;
  }

  /** ¿Hay a la vista una hoja de herramienta o la técnica? («Más» no cuenta: abrirla no debe cambiar la barra que la abrió.) */
  private hayHojaAbierta(): boolean {
    return !!this.raiz.querySelector('.bl-hoja--herr:not(.bl-mas):not([hidden]), .bl-tecnico:not([hidden])');
  }

  /** ¿Está abierta la hoja «Más»? */
  get masAbierto(): boolean {
    return !this.hojaMas.hidden;
  }

  /**
   * BL-T10-CIERRE (BL-F10-VIVO 1 y 2): abre o cierra la hoja «Más». Va en el sitio de las hojas de herramienta (`Seleccion.md` v3 S8): a la derecha bajo la
   * barra de arriba en A, sobre la tira en M, en la hoja de abajo del teléfono. Se desplaza dentro si no cabe.
   */
  abrirMenu(si: boolean): void {
    if (si === !this.hojaMas.hidden && si === !this.menu.hidden) return;
    if (si) this.abrirVer(false);
    this.menu.hidden = !si;
    this.hojaMas.hidden = !si;
    this.barra.querySelector('[data-accion="mas"]')?.setAttribute('aria-expanded', String(si));
    this.caja.classList.toggle('bl-ctx-caja--menu', si);
  }

  private emitir<T>(nombre: string, detalle?: T): void {
    document.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));
  }

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || !this.datos) return;
    if (t.dataset.ctx === 'soltar') {
      this.oyentes.soltar?.();
      this.emitir(EVENTO_SOLTAR_SELECCION);
      return;
    }
    if (t.dataset.ctx === 'renombrar') return this.empezarRenombrar();
    if (t.dataset.ctx === 'tamano') {
      if (t.getAttribute('aria-disabled') === 'true') return this.decirMotivo(t, t.dataset.motivo ?? '');
      return void this.oyentes.tamano?.(Number(t.dataset.factor));
    }
    if (t.dataset.ctx === 'paso-mover') return this.elegirPasoMover(Number(t.dataset.m), t);
    if (t.dataset.ctx === 'cerrar-mas') {
      this.abrirMenu(false);
      this.barra.querySelector<HTMLElement>('[data-accion="mas"]')?.focus({ preventScroll: true });
      return;
    }
    if (t.dataset.prueba === 'modo-tecnico') {
      // El interruptor del modo técnico avisa como una acción. BL-T10-CIERRE (BL-F10-VIVO 1): al encenderlo, «Más» se cierra para que la hoja técnica
      // (que se abre en su sitio) no quede tapada y se vea la pieza; al apagarlo, «Más» queda abierta y se ve cómo cambia.
      if (t.getAttribute('aria-checked') === 'false') this.abrirMenu(false);
      this.oyentes.accion?.('modoTecnico');
      this.emitir<DetalleAccionSeleccion>(EVENTO_ACCION_SELECCION, { id: 'modoTecnico' });
      return;
    }
    if (t.dataset.ctx === 'paso-giro') {
      for (const b of this.menu.querySelectorAll('[data-ctx="paso-giro"]')) b.setAttribute('aria-pressed', String(b === t));
      return void this.oyentes.pasoGiro?.(Number(t.dataset.grados));
    }
    const id = t.dataset.accion ? accionDeDato(t.dataset.accion) : undefined;
    if (!id) return;
    if (id === 'mas') return this.abrirMenu(this.menu.hidden === true);
    if ((id as string) === 'ver') {
      this.abrirVer(!this.verAbierto);
      // Con el teclado, se sigue en los modos.
      if (this.verAbierto && (e as MouseEvent).detail === 0) this.cajaVer.querySelector<HTMLElement>('[aria-pressed="true"], button')?.focus({ preventScroll: true });
      return;
    }
    const accion = guardarComoPiezaEnBarra(this.datos.acciones).find((a) => a.id === id);
    if (!accion) return;
    if (!accion.disponible) {
      // Apagado: dice por qué, sin hacer nada (con toque no hay `title` a la vista).
      this.decirMotivo(t, accion.motivo ?? '');
      return;
    }
    if (this.menu.contains(t)) this.abrirMenu(false);
    const propia = this.propias.get(id);
    if (propia) return propia();
    // F13 (BL-VR-19, `Dano.md` DA3/DA4): «Reparar» hace lo mismo que «Reparar lo elegido» de la placa del daño: pide `bl:reparar` con lo elegido.
    if (id === 'reparar') pedirReparar(piezasDe(this.datos.seleccion));
    this.oyentes.accion?.(id);
    this.emitir<DetalleAccionSeleccion>(EVENTO_ACCION_SELECCION, { id });
  }

  /** «Mover de a»: un botón (`desde`) o el campo libre. Acota con el contrato, marca el elegido y avisa; un texto que no es número dice por qué. */
  private elegirPasoMover(pedido: number | string, desde: HTMLElement | null): void {
    const m = acotarPasoMoverM(pedido);
    const campo = this.menu.querySelector<HTMLInputElement>('[data-ctx="paso-mover-libre"]');
    if (m === null) {
      if (campo) this.decirMotivo(campo, 'Escribe los metros con número: de 0,01 a 10, por ejemplo 1,3.');
      return;
    }
    for (const b of this.menu.querySelectorAll('[data-ctx="paso-mover"]')) b.setAttribute('aria-pressed', String(Number((b as HTMLElement).dataset.m) === m));
    if (campo) campo.value = desde || (PASOS_MOVER_MENU as readonly number[]).includes(m) ? '' : numero(m);
    if (this.datos) this.datos = { ...this.datos, pasoMoverM: m };
    this.oyentes.pasoMover?.(m);
    this.emitir<DetallePasoMover>(EVENTO_PASO_MOVER, { m });
  }

  private decirMotivo(boton: HTMLElement, motivo: string): void {
    let linea = this.caja.querySelector<HTMLElement>('.bl-ctx__motivo');
    if (!linea) {
      linea = document.createElement('p');
      linea.className = 'bl-ctx__motivo';
      linea.dataset.prueba = 'ctx-motivo';
      linea.setAttribute('role', 'status');
      this.caja.appendChild(linea);
    }
    linea.textContent = motivo;
    linea.dataset.accion = boton.dataset.accion ?? '';
    window.setTimeout(() => linea?.remove(), 3500);
  }

  private empezarRenombrar(): void {
    if (!this.datos || this.datos.seleccion.tipo !== 'pieza') return;
    this.editando = true;
    this.placa.innerHTML = htmlPlaca(this.datos.nombre, this.datos.detalle, true, true);
    const campo = this.placa.querySelector<HTMLInputElement>('input')!;
    campo.focus();
    campo.select();
    campo.addEventListener('blur', () => this.terminarRenombrar(true), { once: true });
  }

  private terminarRenombrar(guardar: boolean): void {
    if (!this.editando || !this.datos) return;
    const campo = this.placa.querySelector<HTMLInputElement>('input');
    this.editando = false;
    const sel = this.datos.seleccion;
    const nuevo = campo ? limpiarNombre(campo.value) : '';
    if (guardar && sel.tipo === 'pieza' && nuevo !== this.datos.nombre) {
      const guardado = this.oyentes.renombrar?.(sel.pieza, nuevo) !== false;
      if (guardado) {
        this.emitir<DetalleRenombrarPieza>(EVENTO_RENOMBRAR_PIEZA, { pieza: sel.pieza, nombre: nuevo });
        if (nuevo) this.datos = { ...this.datos, nombre: nuevo };
      }
    }
    this.placa.innerHTML = htmlPlaca(this.datos.nombre, this.datos.detalle, sel.tipo === 'pieza');
  }

  private alTecla(e: KeyboardEvent): void {
    // F19: «Fijo al eje» y «1 | N | 2» usan las flechas; las demás (Q, «.», Deshacer, Esc) siguen siendo del taller.
    if ((e.target as Element).closest('.bl-eje')) return;
    // Las teclas dentro de la barra no llegan al taller (Supr en el campo de nombre no quita la pieza).
    e.stopPropagation();
    if (this.editando && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault();
      this.terminarRenombrar(e.key === 'Enter');
      return;
    }
    // «Mover de a» libre: Enter aplica el valor (el teclado del juego no lo ve: la barra corta la propagación arriba).
    const campo = e.target as HTMLElement;
    if (e.key === 'Enter' && campo.dataset?.ctx === 'paso-mover-libre') {
      e.preventDefault();
      this.elegirPasoMover((campo as HTMLInputElement).value, null);
      return;
    }
    if (e.key === 'Escape' && this.verAbierto) {
      e.preventDefault();
      this.abrirVer(false);
      this.barra.querySelector<HTMLElement>('[data-accion="ver"]')?.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape' && !this.hojaMas.hidden) {
      e.preventDefault();
      this.abrirMenu(false);
      this.barra.querySelector<HTMLElement>('[data-accion="mas"]')?.focus();
    }
  }
}

// ——— Hojas de herramienta: cabecera y revelación progresiva (`Herramientas.md`) ———

export type HerramientaHoja = HerramientaTaller | 'boceto';

const NOMBRE_HERRAMIENTA: Record<HerramientaHoja, string> = { modelar: 'Modelar', conectar: 'Conectar', ajustar: 'Ajustar', boceto: 'Boceto' };
const NOMBRE_PESTANA: Record<PestanaHerramienta | PestanaModelarF16, string> = { dibujar: 'Dibujar', forma: 'Forma', puntos: 'Puntos', huecos: 'Huecos', unir: 'Unir', soldar: 'Soldar', cable: 'Cable', malla: 'Malla', pincel: 'Pincel', caja: 'Caja' };

/** ¿Está desplegado «Más» en esta herramienta? Se recuerda por herramienta mientras dura la sesión (`TODO(spec)` del diseño: por sesión o guardado). */
const masDesplegado = new Map<HerramientaHoja, boolean>();
export function masAbierto(h: HerramientaHoja): boolean {
  return masDesplegado.get(h) ?? false;
}
export function fijarMasAbierto(h: HerramientaHoja, si: boolean): void {
  masDesplegado.set(h, si);
}

/** La hoja «Más» vacía: su cabeza con ✕ y el menú que se llena al elegir (BL-T10-CIERRE; BL-MJ-10 la deja en una constante para probar sus nombres). */
export const HTML_HOJA_MAS = `<div class="bl-hoja__cabeza"><h3 class="bl-forma__titulo bl-hoja__titulo" data-prueba="mas-titulo">Más</h3><button type="button" class="bl-boton bl-hoja__cerrar" data-ctx="cerrar-mas" data-prueba="mas-cerrar" aria-label="Cerrar «Más»" title="Cerrar (Esc)">✕</button></div>
      <div class="bl-ctx-menu" role="menu" aria-label="Más acciones" data-prueba="ctx-menu" hidden></div>`;

/**
 * La cabecera de una hoja de herramienta: título «Modelar · Bloque», ✕ (cierra la hoja y deja la selección) y, si hay más de una, las pestañas que aplican
 * (`pestanasModelar`, `pestanasConectar`), con la activa marcada.
 */
export function htmlCabezaHoja(o: { herramienta: HerramientaHoja; detalle?: string; pestanas?: readonly (PestanaHerramienta | PestanaModelarF16)[]; activa?: PestanaHerramienta | PestanaModelarF16 | null }): string {
  const titulo = `${NOMBRE_HERRAMIENTA[o.herramienta]}${o.detalle ? ` · ${escapar(o.detalle)}` : ''}`;
  const pestanas = o.pestanas ?? [];
  const tabs =
    pestanas.length > 1
      ? `<div class="bl-hoja__pestanas" role="tablist" aria-label="${NOMBRE_HERRAMIENTA[o.herramienta]}">${pestanas
          .map((p) => {
            const si = p === o.activa;
            return `<button type="button" role="tab" class="bl-boton bl-hoja__pestana${si ? ' bl-herramienta--activa' : ''}" aria-selected="${si}" data-hoja-pestana="${p}" data-prueba="hoja-pestana-${p}">${NOMBRE_PESTANA[p]}</button>`;
          })
          .join('')}</div>`
      : '';
  return `<header class="bl-hoja__cabeza"><h3 class="bl-forma__titulo bl-hoja__titulo" data-campo="titulo">${titulo}</h3><button type="button" class="bl-boton bl-hoja__cerrar" data-hoja="cerrar" data-prueba="hoja-cerrar" aria-label="Cerrar ${NOMBRE_HERRAMIENTA[o.herramienta]}" title="Cerrar (Esc): la selección queda">✕</button></header>${tabs}`;
}

/** El botón «Más (N) ▾» / «Menos ▴» con borde discontinuo; N = cuántos controles hay plegados. Sin nada plegado, no hay botón. */
export function htmlBotonMas(n: number, abierto: boolean): string {
  if (n <= 0) return '';
  return `<button type="button" class="bl-boton bl-hoja__mas" data-hoja="mas" data-prueba="hoja-mas" aria-expanded="${abierto}">${abierto ? 'Menos ▴' : `Más (${n}) ▾`}</button>`;
}

/** Un bloque plegado tras «Más»: el divisor y lo avanzado. Se ve solo con la hoja desplegada (`.bl-hoja--abierta`). */
export function htmlAvanzado(contenido: string): string {
  return contenido ? `<div class="bl-hoja__avanzado" data-avanzado>${contenido}</div>` : '';
}

const ETIQUETA = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const VACIAS = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr']);
const CONTROLES = new Set(['button', 'input', 'select', 'textarea']);

/**
 * Cuenta los controles de un trozo de HTML (botones, campos, listas, enlaces y lo que tenga `role=tab|button`), sin los que van dentro de algo `hidden`
 * y, si `sinAvanzado`, sin los que van dentro de `[data-avanzado]` (lo plegado). Puro: así se cuenta «a la vista» igual en la hoja y en las pruebas,
 * y la N de «Más (N)» sale del mismo HTML que se dibuja. Un `<option>` no cuenta (cuenta su `<select>`).
 */
export function contarControles(html: string, opciones: { sinAvanzado?: boolean } = {}): number {
  const pila: { tag: string; oculta: boolean }[] = [];
  let n = 0;
  for (const m of html.matchAll(ETIQUETA)) {
    const [todo, tagCrudo, attrs = '', auto] = m;
    const tag = tagCrudo!.toLowerCase();
    if (todo.startsWith('</')) {
      const i = pila.map((p) => p.tag).lastIndexOf(tag);
      if (i >= 0) pila.length = i;
      continue;
    }
    const oculta = /(?:^|\s)hidden(?:\s|=|$)/.test(attrs) || (opciones.sinAvanzado === true && /(?:^|\s)data-avanzado(?:\s|=|$)/.test(attrs));
    const dentroOculta = pila.some((p) => p.oculta);
    const control = CONTROLES.has(tag) || (tag === 'a' && /\shref=/.test(` ${attrs}`)) || /\srole="(?:tab|button|radio)"/.test(` ${attrs}`);
    if (control && !dentroOculta && !oculta && !(tag === 'input' && /type="hidden"/.test(attrs))) n++;
    if (!auto && !VACIAS.has(tag)) pila.push({ tag, oculta });
  }
  return n;
}

/**
 * Engancha la cabecera y «Más» de una hoja: ✕ emite `EVENTO_CERRAR_HOJA`, una pestaña `EVENTO_PESTANA_HOJA`, «Más» alterna `.bl-hoja--abierta`
 * (y lo recuerda para esa herramienta). `herramienta()` dice cuál es la hoja ahora (una misma caja puede ser Modelar o Conectar).
 */
export function instalarHoja(caja: HTMLElement, herramienta: () => HerramientaHoja | null, alCambiarMas?: () => void): void {
  caja.classList.add('bl-hoja--herr');
  caja.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-hoja], [data-hoja-pestana]');
    const h = herramienta();
    if (!t || !h) return;
    if (t.dataset.hoja === 'cerrar') {
      document.dispatchEvent(new CustomEvent<DetalleCerrarHoja>(EVENTO_CERRAR_HOJA, { detail: { herramienta: h } }));
      return;
    }
    if (t.dataset.hoja === 'mas') {
      fijarMasAbierto(h, !masAbierto(h));
      aplicarMas(caja, h);
      alCambiarMas?.();
      return;
    }
    if (t.dataset.hojaPestana && h !== 'boceto') {
      document.dispatchEvent(new CustomEvent<DetallePestanaHoja>(EVENTO_PESTANA_HOJA, { detail: { herramienta: h, pestana: t.dataset.hojaPestana as PestanaHerramienta | PestanaModelarF16 } }));
    }
  });
}

/** Pone en la caja si lo avanzado se ve (`.bl-hoja--abierta`), el `data-herr` y el texto del botón «Más». */
export function aplicarMas(caja: HTMLElement, h: HerramientaHoja | null): void {
  const abierto = h ? masAbierto(h) : false;
  if (h) caja.dataset.herr = h;
  else delete caja.dataset.herr;
  caja.classList.toggle('bl-hoja--abierta', abierto);
  const boton = caja.querySelector<HTMLElement>('[data-hoja="mas"]');
  if (!boton) return;
  boton.setAttribute('aria-expanded', String(abierto));
  const n = [...caja.querySelectorAll<HTMLElement>('[data-avanzado]')].reduce((s, a) => s + (a.closest('[hidden]') ? 0 : contarControles(a.innerHTML)), 0);
  boton.textContent = abierto ? 'Menos ▴' : `Más (${n}) ▾`;
}

// ——— BL-MJ-10 (hallazgo H7 de F9): ayuda al pasar en los botones de la barra, la cámara y las capas ———
// Cada botón dice qué hace y su tecla: con el ratón, el `title` de siempre; con el dedo, una ayuda que sale al mantenerlo 500 ms y se va al soltar (ese
// toque no dispara el botón: era para leer); con el teclado, la misma ayuda al llegar con Tab (`:focus-visible`). Esc la quita sin gastar el Esc.
// Un solo globo para toda la página, de una línea, pegado al botón: tapa menos escena que la barra.

/** Cuánto hay que mantener el dedo sobre un botón para que salga su ayuda (`Seleccion.md`, BL-MJ-10). */
export const ESPERA_AYUDA_TOQUE_MS = 500;
/** Cuánto puede moverse el dedo y seguir contando como «mantener» (más es arrastrar). */
const TOLERANCIA_AYUDA_PX = 10;

/** El texto de la ayuda: el nombre y, si hay, su tecla entre paréntesis. Pura. */
export function textoAyuda(nombre: string, tecla?: string | null): string {
  return tecla ? `${nombre} (${tecla})` : nombre;
}

export interface CajaPx {
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number;
}

/**
 * Dónde va el globo de ayuda, siempre dentro de la ventana (a `margen` px del borde). En una fila de botones, centrado encima del botón (debajo si arriba no
 * cabe); en una columna (`preferir: 'lado'`: la cámara, la barra del teléfono horizontal), al lado, para no tapar el botón vecino. Pura.
 */
export function lugarAyuda(
  boton: CajaPx,
  globo: { ancho: number; alto: number },
  ventana: { ancho: number; alto: number },
  margen = 4,
  preferir: 'arriba' | 'lado' = 'arriba',
): { izquierda: number; arriba: number; lado: 'arriba' | 'abajo' | 'derecha' | 'izquierda' } {
  const dentro = (v: number, min: number, max: number) => Math.round(Math.min(Math.max(min, v), Math.max(min, max)));
  if (preferir === 'lado') {
    const arriba = dentro(boton.arriba + boton.alto / 2 - globo.alto / 2, margen, ventana.alto - globo.alto - margen);
    const derecha = boton.izquierda + boton.ancho + margen;
    if (derecha + globo.ancho + margen <= ventana.ancho) return { izquierda: Math.round(derecha), arriba, lado: 'derecha' };
    const izquierda = boton.izquierda - margen - globo.ancho;
    if (izquierda >= margen) return { izquierda: Math.round(izquierda), arriba, lado: 'izquierda' };
  }
  const arribaSi = boton.arriba - globo.alto - margen;
  const lado = arribaSi >= margen || boton.arriba + boton.alto + globo.alto + margen > ventana.alto ? 'arriba' : 'abajo';
  const arriba = lado === 'arriba' ? Math.max(margen, arribaSi) : boton.arriba + boton.alto + margen;
  return { izquierda: dentro(boton.izquierda + boton.ancho / 2 - globo.ancho / 2, margen, ventana.ancho - globo.ancho - margen), arriba: Math.round(arriba), lado };
}

/** El texto de ayuda de un botón: `data-ayuda`, si no su `title`, si no su `aria-label`, si no lo que dice. */
export function textoAyudaDe(b: Element): string {
  return (b.getAttribute('data-ayuda') || b.getAttribute('title') || b.getAttribute('aria-label') || b.textContent || '').trim();
}

let globoAyuda: HTMLElement | null = null;
let duenoAyuda: HTMLElement | null = null;
let vigiaAyuda = 0;

function elGloboAyuda(): HTMLElement {
  if (globoAyuda && globoAyuda.isConnected) return globoAyuda;
  globoAyuda = document.createElement('div');
  globoAyuda.className = 'bl-globo-ayuda';
  globoAyuda.id = 'bl-ayuda-icono';
  globoAyuda.setAttribute('role', 'tooltip');
  globoAyuda.dataset.prueba = 'ayuda-icono';
  globoAyuda.hidden = true;
  document.body.appendChild(globoAyuda);
  // Esc la quita (en captura, sin `preventDefault`: el mismo Esc sigue cerrando el menú o soltando lo elegido).
  document.addEventListener('keydown', (e) => e.key === 'Escape' && esconderAyuda(), true);
  window.addEventListener('blur', () => esconderAyuda());
  window.addEventListener('resize', () => esconderAyuda());
  return globoAyuda;
}

/** Muestra la ayuda de un botón junto a él. Si el botón se va de la página o se esconde, la ayuda se va con él. */
export function mostrarAyuda(b: HTMLElement): void {
  const texto = textoAyudaDe(b);
  if (!texto || typeof document === 'undefined') return;
  const g = elGloboAyuda();
  g.textContent = texto;
  g.hidden = false;
  duenoAyuda = b;
  const r = b.getBoundingClientRect();
  const s = g.getBoundingClientRect();
  // Un botón en una columna (la cámara, la barra del teléfono horizontal) lleva la ayuda al lado; en una fila, encima.
  const padre = b.parentElement;
  const enColumna = !!padre && getComputedStyle(padre).flexDirection.startsWith('column');
  const l = lugarAyuda({ izquierda: r.left, arriba: r.top, ancho: r.width, alto: r.height }, { ancho: s.width, alto: s.height }, { ancho: window.innerWidth, alto: window.innerHeight }, 4, enColumna ? 'lado' : 'arriba');
  g.style.left = `${l.izquierda}px`;
  g.style.top = `${l.arriba}px`;
  g.dataset.lado = l.lado;
  cancelAnimationFrame(vigiaAyuda);
  const vigilar = (): void => {
    if (!duenoAyuda) return;
    if (!duenoAyuda.isConnected || duenoAyuda.closest('[hidden]')) return esconderAyuda();
    vigiaAyuda = requestAnimationFrame(vigilar);
  };
  vigiaAyuda = requestAnimationFrame(vigilar);
}

/** Quita la ayuda (si la hay). */
export function esconderAyuda(): void {
  duenoAyuda = null;
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(vigiaAyuda);
  if (globoAyuda) globoAyuda.hidden = true;
}

/** ¿La ayuda de ahora es la de este botón? (para las pruebas de punta a punta). */
export function ayudaDe(): HTMLElement | null {
  return duenoAyuda;
}

const focoVisible = (b: Element): boolean => {
  try {
    return b.matches(':focus-visible');
  } catch {
    return false;
  }
};

/**
 * Engancha la ayuda a todos los botones dentro de `raiz` (también los que se dibujan después: escucha en `raiz`). Dedo: mantener 500 ms la muestra y
 * soltar la quita, sin pulsar el botón. Teclado: llegar con Tab la muestra y salir la quita. El ratón usa el `title`.
 */
export function engancharAyuda(raiz: HTMLElement): void {
  // Una marca propia (no `data-ayuda`: la raíz puede ser el botón mismo, como «Capas»).
  if (raiz.dataset.ayudaEnganchada !== undefined) return;
  raiz.dataset.ayudaEnganchada = '';
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let bajada: { x: number; y: number } | null = null;
  let leyendo = false;
  const botonDe = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>('button') : null);
  const cancelar = (): void => {
    clearTimeout(reloj);
    reloj = undefined;
    bajada = null;
  };
  raiz.addEventListener('pointerdown', (e) => {
    cancelar();
    leyendo = false;
    if (e.pointerType === 'mouse') return;
    const b = botonDe(e.target);
    if (!b || !raiz.contains(b)) return;
    bajada = { x: e.clientX, y: e.clientY };
    reloj = setTimeout(() => {
      reloj = undefined;
      leyendo = true;
      mostrarAyuda(b);
    }, ESPERA_AYUDA_TOQUE_MS);
  });
  raiz.addEventListener('pointermove', (e) => {
    if (bajada && Math.hypot(e.clientX - bajada.x, e.clientY - bajada.y) > TOLERANCIA_AYUDA_PX) cancelar();
  });
  const soltar = (): void => {
    cancelar();
    if (leyendo) esconderAyuda();
  };
  raiz.addEventListener('pointerup', soltar);
  raiz.addEventListener('pointercancel', soltar);
  // El toque que se mantuvo para leer no pulsa el botón ni abre el menú del sistema.
  raiz.addEventListener(
    'click',
    (e) => {
      if (!leyendo) return;
      leyendo = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  raiz.addEventListener('contextmenu', (e) => {
    if (leyendo || reloj !== undefined) e.preventDefault();
  });
  raiz.addEventListener('focusin', (e) => {
    const b = botonDe(e.target);
    if (b && focoVisible(b)) mostrarAyuda(b);
  });
  raiz.addEventListener('focusout', (e) => {
    if (duenoAyuda && duenoAyuda === botonDe(e.target)) esconderAyuda();
  });
}

// — BL-VR-11: el primer nivel del taller vuelve a 12 (meta de F9). «Vía» (o «Mundo» con `?f12`), «Atajos (?)», «Vista (Aa)» y el sonido pasan al menú «Más» de la barra
// de arriba (el de BL-MJ-4). Se mueven los mismos botones (conservan su nombre accesible, su `title`, su tecla y lo que hacen al tocarlos) —

/** Los botones de la barra de arriba que viven en «Más», en el orden en que salen en el menú, con el texto que llevan ahí. */
export const ENTRADAS_MAS_ARRIBA = [
  { selector: '[data-prueba="boton-via"]', texto: null },
  { selector: '[data-prueba="ayuda"]', texto: 'Atajos (?)' },
  // BL-MJ-11: «Aa», la hoja «Vista» (tema, contraste, texto, movimiento y calidad).
  { selector: '[data-prueba="vista"]', texto: 'Vista (Aa)' },
] as const;

/** La entrada «Sonido y volumen» de «Más»: en el taller el control del sonido se ve solo después de pedirlo (en la prueba sigue a la vista). */
export const HTML_ENTRADA_SONIDO_MAS = `<button type="button" role="menuitem" class="bl-pp-mas__item" data-prueba="mas-sonido" aria-pressed="false" title="Sonido y volumen: muestra u oculta el botón de sonido y el volumen (Mayús + M silencia)">Sonido y volumen</button>`;

/** La clase del `body` que muestra el control del sonido en el taller. */
export const CLASE_SONIDO_A_LA_VISTA = 'bl-sonido-a-la-vista';

/** Cierra el menú «Más» de arriba como lo hace él mismo (`MenuMas.cerrar`): oculto y `aria-expanded` en falso. */
function cerrarMenuMas(menu: HTMLElement): void {
  menu.hidden = true;
  menu.parentElement?.querySelector('[data-prueba="primeros-mas"]')?.setAttribute('aria-expanded', 'false');
}

/** Pasa al menú los botones que ya existen y faltan en él. Devuelve si ya están todos (Vía, Atajos, Vista y la entrada del sonido). */
export function ponerEntradasEnMas(doc: ParentNode): boolean {
  const menu = doc.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  if (!menu) return false;
  let todos = true;
  for (const e of ENTRADAS_MAS_ARRIBA) {
    const b = doc.querySelector<HTMLElement>(e.selector);
    if (!b) {
      todos = false;
      continue;
    }
    if (menu.contains(b)) continue;
    b.setAttribute('role', 'menuitem');
    b.classList.add('bl-pp-mas__item', 'bl-mas-arriba__item');
    if (e.texto) b.textContent = e.texto;
    b.addEventListener('click', () => cerrarMenuMas(menu));
    menu.append(b);
  }
  if (!menu.querySelector('[data-prueba="mas-sonido"]')) {
    if (doc.querySelector('.bl-sonido')) {
      menu.insertAdjacentHTML('beforeend', HTML_ENTRADA_SONIDO_MAS);
      const s = menu.querySelector<HTMLElement>('[data-prueba="mas-sonido"]')!;
      s.addEventListener('click', () => {
        const ver = document.body.classList.toggle(CLASE_SONIDO_A_LA_VISTA);
        s.setAttribute('aria-pressed', String(ver));
        cerrarMenuMas(menu);
      });
    } else todos = false;
  }
  return todos;
}

// — F15 (BL-T15-REPETICION, `Repeticion.md` R4–R6): «Repetición», la primera fila de «Más» en el taller. No suma entradas de primer nivel —

/** Lo que dice la fila «Repetición» debajo de su nombre: cuánto hay de la última prueba, o por qué no se puede. Pura. */
export function detalleRepeticionMas(d: DisponibilidadRepeticion, duracionS: number): string {
  return d.ok ? `Última prueba · ${duracionS.toFixed(1).replace('.', ',').replace(/,0$/, '')} s` : d.texto;
}

/**
 * Pone la fila «Repetición» en «Más» y devuelve la función que la pone al día. Apagada conserva el foco y lleva el motivo escrito: tocarla no hace nada. Sin menú
 * «Más» (una página sin primeros pasos) no pone nada.
 */
export function ponerRepeticionEnMas(doc: ParentNode, alPulsar: () => void): (d: DisponibilidadRepeticion, duracionS: number) => void {
  const menu = doc.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  if (!menu) return () => {};
  menu.insertAdjacentHTML(
    'afterbegin',
    `<button type="button" role="menuitem" class="bl-pp-mas__item bl-mas-repeticion" data-accion="repeticion" data-prueba="mas-repeticion"><span><b>Repetición</b><small></small></span><kbd>Mayús P</kbd></button>`,
  );
  const fila = menu.firstElementChild as HTMLElement;
  fila.addEventListener('click', () => {
    if (fila.getAttribute('aria-disabled') === 'true') return;
    cerrarMenuMas(menu);
    alPulsar();
  });
  return (d, duracionS) => {
    fila.setAttribute('aria-disabled', String(!d.ok));
    fila.querySelector('small')!.textContent = detalleRepeticionMas(d, duracionS);
  };
}

/**
 * F19 (D-178, `MecanismosVivos.md` B6): «Soltar los mecanismos», la primera fila de «Más» mientras quede alguno por soltar. Devuelve quien la muestra o la esconde. Con las flechas se
 * recorren las filas del menú.
 */
export function ponerSoltarEnMas(doc: ParentNode, alPulsar: () => void): (si: boolean) => void {
  const menu = doc.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  if (!menu) return () => {};
  const fila = document.createElement('button');
  fila.type = 'button';
  fila.className = 'bl-pp-mas__item bl-mas-soltar';
  fila.setAttribute('role', 'menuitem');
  fila.dataset.accion = 'soltar';
  fila.textContent = 'Soltar los mecanismos';
  fila.hidden = true;
  fila.addEventListener('click', () => {
    cerrarMenuMas(menu);
    alPulsar();
  });
  // Tras las que se montan después (Repetición): va primera.
  queueMicrotask(() => menu.prepend(fila));
  menu.addEventListener('keydown', (e) => {
    const sentido = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!sentido) return;
    const filas = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((f) => f.checkVisibility());
    e.preventDefault();
    e.stopPropagation();
    filas[(filas.indexOf(document.activeElement as HTMLElement) + sentido + filas.length) % filas.length]?.focus();
  });
  return (si) => (fila.hidden = !si);
}

/**
 * Ordena el menú «Más» de arriba ahora y cada vez que aparece uno de sus botones (la barra, el menú, la Vía, «?» y el sonido se montan en módulos distintos
 * y en cualquier orden). Deja de mirar cuando están todos. Sin menú «Más» (una página sin primeros pasos), los botones quedan donde estaban.
 */
export function ordenarMenuMasArriba(doc: Document = document): void {
  if (ponerEntradasEnMas(doc) || typeof MutationObserver === 'undefined') return;
  const obs = new MutationObserver(() => {
    if (ponerEntradasEnMas(doc)) obs.disconnect();
  });
  obs.observe(doc.body, { childList: true, subtree: true });
}
