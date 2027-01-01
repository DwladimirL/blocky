// Nodo `entrada-controles` (D-8): teclado, ratón y toque → acciones abstractas por cuadro.
// El núcleo es puro (se prueba en Node); `conectarTeclado` lo ata al navegador.
import type { AccionesEntrada, BotonEntrada, EjeEntrada, FuenteEntrada, PerfilEntrada } from '../contratos/entrada';
import { BOTONES, BOTONES_GRUPO, BOTONES_VISTA, botonesSueltos, ejesEnCero, EVENTO_ABRIR_CLIMA, TECLAS_ATAJOS, TECLAS_F16, TECLAS_F17, TECLAS_F18, FRENTE_DE_BOTON_F18, FRENTES_F18, TECLAS_F19, FRENTE_DE_BOTON_F19, FRENTES_F19, TECLAS_F20, FRENTE_DE_BOTON_F20, FRENTES_F20, TECLAS_F24, TECLAS_REPETICION, type BotonF18, type BotonF19, type BotonF20, type EstadoTeclaMesa, type FrenteF18, type FrenteF19, type FrenteF20, type ModoAyuda } from '../contratos/entrada';
import type { GuiaEncaje } from '../contratos/conectores';
import { TECLAS_VISTAS } from '../contratos/vistas';
import { TECLAS_VIA } from '../contratos/rieles';
import { BOTONES_TALLER_F9, TECLAS_F10, TECLAS_F11, TECLAS_PINCEL_TECLADO, TECLAS_TALLER_F9, TOQUE_CORTO_MS, TOQUE_CORTO_PX, type BotonTallerF9, type IdAsa } from '../contratos/seleccion';

type Mapeo = { eje: EjeEntrada; valor: number } | { boton: BotonEntrada };

const MANEJO: Record<string, Mapeo> = {
  KeyW: { eje: 'acelerar', valor: 1 },
  ArrowUp: { eje: 'acelerar', valor: 1 },
  KeyS: { eje: 'acelerar', valor: -1 },
  ArrowDown: { eje: 'acelerar', valor: -1 },
  KeyA: { eje: 'girar', valor: -1 },
  ArrowLeft: { eje: 'girar', valor: -1 },
  KeyD: { eje: 'girar', valor: 1 },
  ArrowRight: { eje: 'girar', valor: 1 },
  Space: { boton: 'frenar' },
  KeyR: { boton: 'reiniciar' },
  // Vuelo (D-27): teclas propias de cabeceo (I: la nariz hacia adelante, K: hacia atrás) y de guiñada (E: a la derecha, Q: a la izquierda).
  // El respaldo de siempre (A/D, S y Espacio) sigue sumando: no choca con estas y un cohete se maneja con cualquiera de los dos.
  KeyI: { eje: 'cabeceo', valor: 1 },
  KeyK: { eje: 'cabeceo', valor: -1 },
  KeyE: { eje: 'guinada', valor: 1 },
  KeyQ: { eje: 'guinada', valor: -1 },
};

// F24 (D-211): el óxido nitroso de tu motor, mientras se mantiene. En el taller, F sigue siendo enfocar.
for (const t of TECLAS_F24.nitroso) MANEJO[t] = { boton: 'nitroso' };

// F4 (D-39, D-42): las teclas 1 a 9 (fila de arriba y teclado numérico) son los grupos de acción; C pasa a la cámara siguiente.
for (let n = 1; n <= 9; n++) {
  MANEJO[`Digit${n}`] = { boton: BOTONES_GRUPO[n - 1]! };
  MANEJO[`Numpad${n}`] = { boton: BOTONES_GRUPO[n - 1]! };
}
MANEJO.KeyC = { boton: 'camaraSiguiente' };
// F5 (D-38): M pasa al modo siguiente de la lógica del vehículo (sin modos no hace nada).
MANEJO.KeyM = { boton: 'modoSiguiente' };
// F6 (BL-T6-BANCO): P pausa el motor por dentro del banco; [ y ] lo mueven 15° en pausa (sin motor en el banco no hacen nada).
MANEJO.KeyP = { boton: 'bancoPausa' };
MANEJO.BracketLeft = { boton: 'bancoAtras15' };
MANEJO.BracketRight = { boton: 'bancoAdelante15' };
// F13 (BL-T13-CIERRE-B, BL-P11): N abre o cierra la hoja «Clima y terreno» de la prueba (la hoja oye `EVENTO_ABRIR_CLIMA`; sin `?f13` no está y no pasa nada).
MANEJO.KeyN = { boton: 'abrirClima' };
// F17 (BL-T17-VISTA): X abre en corte los motores armados con piezas chicas, o los cierra (sin ninguno no hace nada). En el taller, X sigue girando la pieza.
MANEJO.KeyX = { boton: 'verPorDentro' };

/** Evento del documento con que la entrada avisa que se pulsó «cámara siguiente» (el dibujo lo oye sin depender del nodo de entrada). `detail.fuente` es 'teclado' o 'toque'. */
export const EVENTO_CAMARA_SIGUIENTE = 'bl:camara-siguiente';

const TALLER: Record<string, Mapeo> = {
  Enter: { boton: 'colocar' },
  NumpadEnter: { boton: 'colocar' },
  Delete: { boton: 'quitar' },
  Backspace: { boton: 'quitar' },
  KeyR: { boton: 'rotar' },
  KeyX: { boton: 'rotarX' },
  KeyY: { boton: 'rotarY' },
  KeyZ: { boton: 'rotarZ' },
  BracketRight: { boton: 'siguientePunto' },
  BracketLeft: { boton: 'anteriorPunto' },
  KeyA: { eje: 'camaraX', valor: -1 },
  ArrowLeft: { eje: 'camaraX', valor: -1 },
  KeyD: { eje: 'camaraX', valor: 1 },
  ArrowRight: { eje: 'camaraX', valor: 1 },
  KeyW: { eje: 'camaraY', valor: 1 },
  ArrowUp: { eje: 'camaraY', valor: 1 },
  KeyS: { eje: 'camaraY', valor: -1 },
  ArrowDown: { eje: 'camaraY', valor: -1 },
  // BL-VR-4: F enfoca la pieza elegida (o la que está bajo el cursor); Inicio encuadra todo el vehículo.
  KeyF: { boton: 'enfocar' },
  Home: { boton: 'verTodo' },
  // 0 (o 5 del teclado numérico) vuelve a la vista libre en perspectiva.
  Digit0: { boton: 'vistaLibre' },
  Numpad0: { boton: 'vistaLibre' },
  Numpad5: { boton: 'vistaLibre' },
};

// BL-VR-4: las teclas 1 a 6 (fila de arriba y teclado numérico) son las vistas exactas: Frente, Atrás, Izquierda, Derecha, Arriba, Abajo.
for (let n = 1; n <= 6; n++) {
  TALLER[`Digit${n}`] = { boton: BOTONES_VISTA[n - 1]! };
  if (n !== 5) TALLER[`Numpad${n}`] = { boton: BOTONES_VISTA[n - 1]! };
}

// F7 (BL-T7-CAPAS, `TECLAS_VISTAS` de `src/contratos/vistas.ts`): G, H y J alternan las capas de esfuerzo, aire y flujo en el taller y en la prueba;
// − y + (fila de arriba y teclado numérico) mueven el túnel de viento, solo en el taller (en la prueba no hay túnel: el aire sale de la velocidad real).
for (const [boton, teclas] of Object.entries(TECLAS_VISTAS) as [BotonEntrada, readonly string[]][]) {
  for (const t of teclas) {
    TALLER[t] = { boton };
    if (boton !== 'vientoSubir' && boton !== 'vientoBajar') MANEJO[t] = { boton };
  }
}

/**
 * F8 (BL-T8-EDITOR-VIA, `TECLAS_VIA` de `src/contratos/rieles.ts`): el modo «Vía» es una herramienta del mundo sobre el perfil del taller (`ModoJuego` no tiene `via`),
 * con su propia tabla: Intro coloca el tramo, R lo gira 15°, Supr o Retroceso quita, F cambia la forma, [ y ] pasan al extremo libre anterior o siguiente,
 * W A S D y las flechas mueven la cámara, Inicio encuadra la vía y V sale. Ctrl+Z y Ctrl+Y deshacen y rehacen como en el taller.
 */
const VIA: Record<string, Mapeo> = {
  BracketRight: { boton: 'siguientePunto' },
  BracketLeft: { boton: 'anteriorPunto' },
  KeyA: { eje: 'camaraX', valor: -1 },
  ArrowLeft: { eje: 'camaraX', valor: -1 },
  KeyD: { eje: 'camaraX', valor: 1 },
  ArrowRight: { eje: 'camaraX', valor: 1 },
  KeyW: { eje: 'camaraY', valor: 1 },
  ArrowUp: { eje: 'camaraY', valor: 1 },
  KeyS: { eje: 'camaraY', valor: -1 },
  ArrowDown: { eje: 'camaraY', valor: -1 },
  Home: { boton: 'verTodo' },
};
for (const [boton, teclas] of Object.entries(TECLAS_VIA) as [BotonEntrada, readonly string[]][]) for (const t of teclas) VIA[t] = { boton };
// V entra o sale del modo «Vía» desde el taller y desde la prueba (BL-P6); en el taller solo Ctrl+V es pegar, y en la prueba la V estaba libre.
for (const t of TECLAS_VIA.modoVia) {
  TALLER[t] = { boton: 'modoVia' };
  MANEJO[t] = { boton: 'modoVia' };
}

// F10 (BL-T10-TECNICO, `TECLAS_F10`): M es el espejo en vivo en el taller (en la prueba sigue siendo «modo siguiente» de la lógica).
TALLER.KeyM = { boton: 'espejo' };
// F10 (BL-T10-SELECCION, `TECLAS_F10`): B arma «Por caja» (el próximo arrastre dibuja la caja); la tecla Menú abre el menú del vacío (también Mayús + F10).
for (const t of TECLAS_F10.elegirCaja) TALLER[t] = { boton: 'elegirCaja' };
TALLER.ContextMenu = { boton: 'menuVacio' };
// F10 (cierre de la tanda 5, `TECLAS_F10.sinGrilla`): Alt mantenido al colocar vuelve a la grilla mientras se mantiene (BL-P8). El nombre `sinGrilla`
// del contrato dice lo contrario: se conserva, pero significa «grilla mientras se mantiene» (anotado para el mapa).
for (const t of TECLAS_F10.sinGrilla) TALLER[t] = { boton: 'sinGrilla' };

/**
 * Con Ctrl (o Cmd) en el taller: copiar, pegar y duplicar la pieza (BL-VR-4), además de deshacer y rehacer. F10 (BL-T10-TECNICO, `TECLAS_F10`): Ctrl + A elige todo
 * el vehículo (y ya no selecciona el texto de la página).
 */
const TALLER_CTRL: Record<string, BotonEntrada> = { KeyC: 'copiar', KeyV: 'pegar', KeyD: 'duplicar', KeyA: 'elegirTodo' };

/**
 * BL-MJ-5 (`TECLAS_ATAJOS`): P prueba, L abre Lógica, O / U / T abren Modelar, Conectar y Ajustar sobre lo elegido (teclas sin uso en el taller) y Ctrl + O abre Planos.
 * Solo en el taller, fuera del modo «Vía». La hoja «?» vale en todos los modos (Mayús + / o el carácter «?» en cualquier distribución).
 */
for (const [boton, teclas] of Object.entries(TECLAS_ATAJOS) as [BotonEntrada, readonly string[]][]) {
  for (const t of teclas) if (!t.includes('+')) TALLER[t] = { boton };
}
const TALLER_CTRL_ATAJOS: Record<string, BotonEntrada> = {};
for (const [boton, teclas] of Object.entries(TECLAS_ATAJOS) as [BotonEntrada, readonly string[]][]) {
  for (const t of teclas) if (t.startsWith('Ctrl+')) TALLER_CTRL_ATAJOS[t.slice(5)] = boton;
}
/** Las teclas de BL-MJ-5 que valen en todos los modos (la hoja «?» y el silencio), con Mayús: ganan a la tecla sola de cada tabla. */
const TECLAS_GLOBALES = new Map<string, BotonEntrada>();
for (const b of ['ayudaTeclas', 'silencio'] as const) for (const t of TECLAS_ATAJOS[b]) TECLAS_GLOBALES.set(t, b);

/**
 * BL-MJ-5 (pedido de BL-MJ-3): evento del documento con que el atajo de silencio pide alternar el sonido (el audio lo oye sin depender de la entrada).
 * Es cancelable: quien lo atiende llama a `preventDefault()`, y así se sabe que alguien lo hizo.
 */
export const EVENTO_ALTERNAR_SILENCIO = 'bl:alternar-silencio';

/**
 * F15 (BL-T15-REPETICION, `TECLAS_REPETICION`): la tabla de la repetición abierta. Es la única que vale entonces: ni el vehículo ni el taller se enteran de una tecla.
 * W A S D giran la cámara (la primera pasa a Libre), C pasa a la siguiente y Esc sale.
 */
const REPETICION: Record<string, Mapeo> = {
  KeyA: { eje: 'camaraX', valor: -1 },
  KeyD: { eje: 'camaraX', valor: 1 },
  KeyW: { eje: 'camaraY', valor: 1 },
  KeyS: { eje: 'camaraY', valor: -1 },
  KeyC: { boton: 'camaraSiguiente' },
};
for (const [boton, teclas] of Object.entries(TECLAS_REPETICION) as [BotonEntrada, readonly string[]][]) {
  if (boton !== 'repeticion' && boton !== 'seguirPrueba') for (const t of teclas) REPETICION[t] = { boton };
}
/** Las que se mantienen (la cámara se acerca mientras se aprietan) y las que se repiten con la repetición del teclado (el tiempo). */
const MANTIENEN_REPETICION = new Set<BotonEntrada>(['repeticionAcercar', 'repeticionAlejar']);
const REPITEN_REPETICION = new Set<BotonEntrada>(['repeticionAtras', 'repeticionAdelante', 'repeticionCuadroAtras', 'repeticionCuadroAdelante']);

/**
 * BL-MJ-5: las tablas de teclas de siempre, de solo lectura, para armar la hoja «?» (`src/entrada/atajos.ts`) desde lo que de verdad hace cada tecla.
 * `taller`, `manejo` y `via`: código → acción; `tallerCtrl`: código con Ctrl → botón (copiar, pegar, duplicar, elegir todo y Planos).
 */
export function tablasDeTeclas(): {
  taller: Readonly<Record<string, Mapeo>>;
  manejo: Readonly<Record<string, Mapeo>>;
  via: Readonly<Record<string, Mapeo>>;
  repeticion: Readonly<Record<string, Mapeo>>;
  tallerCtrl: Readonly<Record<string, BotonEntrada>>;
} {
  return { taller: TALLER, manejo: MANEJO, via: VIA, repeticion: REPETICION, tallerCtrl: { ...TALLER_CTRL, ...TALLER_CTRL_ATAJOS } };
}
export type { Mapeo };

export interface Modificadores {
  ctrl: boolean;
  shift: boolean;
  /** F9 (BL-T9-GIZMO): Alt (Opción en Mac), para estirar con Alt + flechas. Opcional: quien no lo pasa, lo tiene suelto. */
  alt?: boolean;
}

/**
 * F9 (`TECLAS_TALLER_F9` de `src/contratos/seleccion.ts`): de «Alt+Shift+ArrowUp» al botón. La clave se arma siempre en el orden Alt, Shift y el `code`.
 * Las flechas y Tab son del gizmo solo con algo elegido; sin nada elegido, las flechas siguen siendo la cámara y Tab es del navegador.
 */
const TALLER_F9 = new Map<string, BotonTallerF9>();
for (const [boton, teclas] of Object.entries(TECLAS_TALLER_F9) as [BotonTallerF9, readonly string[]][]) for (const t of teclas) TALLER_F9.set(t, boton);
/** Los botones del gizmo que repiten con la repetición del teclado (mantener → → mueve un paso por repetición). */
const REPITEN_F9 = new Set<BotonEntrada>(BOTONES_TALLER_F9.filter((b) => b.startsWith('gizmo')));
const SOLO_CON_SELECCION = (b: BotonTallerF9) => b !== 'subirNivel' && b !== 'rotarInverso';
/**
 * F12 (BL-T12-CIERRE, pedido de BL-T12-MODO): en «Mundo · Objetos» (sobre la tabla de la vía) también valen Tab / Mayús + Tab (pasan de objeto, aun sin nada
 * elegido), Mayús + R (gira −15°) y, con un objeto elegido, las flechas (lo mueven 0,5 m), como en el taller F9.
 */
const OBJETOS_MUNDO_F9 = new Set<BotonTallerF9>(['asaSiguiente', 'asaAnterior', 'rotarInverso', 'gizmoDerecha', 'gizmoIzquierda', 'gizmoArriba', 'gizmoAbajo']);

/**
 * F11 (BL-T11-SUBSEL, `TECLAS_F11`): con Modelar abierta sobre una pieza con malla, V, A y C eligen la clase de subelemento (vértice, arista, cara) en vez de
 * su uso de siempre (V modo «Vía», A cámara, C sin uso en el taller). Fuera de ese contexto siguen igual; con Ctrl son copiar/pegar/elegir todo.
 */
const SUBELEMENTO_F11 = new Map<string, BotonEntrada>();
for (const b of ['subelementoVertice', 'subelementoArista', 'subelementoCara'] as const) for (const t of TECLAS_F11[b]) SUBELEMENTO_F11.set(t, b);

/**
 * BL-T11-ASAS (`TECLAS_PINCEL_TECLADO`): con la pestaña Pincel abierta, Espacio da un toque, [ ] cambian el radio y Mayús + [ ] la fuerza (cada pulsación y
 * cada repetición del teclado cuentan una vez). Las flechas no van aquí: siguen siendo `gizmoDerecha`… y el Pincel las usa para llevar su cursor.
 */
const PINCEL_TECLADO = new Map<string, BotonEntrada>();
for (const [b, teclas] of Object.entries(TECLAS_PINCEL_TECLADO) as [BotonEntrada, readonly string[]][]) {
  if (b.startsWith('pincel')) for (const t of teclas) PINCEL_TECLADO.set(t, b);
}

/** F16 (`TECLAS_F16`): las teclas que cambian de uso con una pieza en la mano y la de «Dibujar», que solo vale con una pieza en cuyas caras se puede dibujar. */
const MANO_F16 = new Map<string, BotonEntrada>();
/** Las que valen con «Dibujar» abierto. */
const DIBUJO_F16 = new Map<string, BotonEntrada>();
for (const [b, teclas] of Object.entries(TECLAS_F16) as [BotonEntrada, readonly string[]][]) {
  const tabla = b.startsWith('encaje') ? MANO_F16 : b === 'dibujar' ? null : DIBUJO_F16;
  if (tabla) for (const t of teclas) tabla.set(t, b);
}
const DIBUJAR_F16 = new Set<string>(TECLAS_F16.dibujar);
/** Mantener [ o ] sigue cambiando el hondo; las demás de F16 cuentan una vez. */
const REPITEN_F16 = new Set<BotonEntrada>(['dibujarHondoMas', 'dibujarHondoMenos']);
/** Giran 90° solo sobre un conector o la cuadrícula: en superficie suelta, R sigue girando 15°. */
const GIRAN_90_F16 = new Set<BotonEntrada>(['encajeGirar', 'encajeGirarInverso']);
/** F17 (`TECLAS_F17`): las teclas de las medidas y de la guía. K, que abre y cierra la mesa, va aparte. */
const MEDIDAS_F17 = new Map<string, BotonEntrada>();
const GUIA_F17 = new Map<string, BotonEntrada>();
for (const [b, teclas] of Object.entries(TECLAS_F17) as [BotonEntrada, readonly string[]][]) {
  const tabla = b.startsWith('medida') ? MEDIDAS_F17 : b.startsWith('guia') ? GUIA_F17 : null;
  if (tabla) for (const t of teclas) tabla.set(t, b);
}
const MESA_F17 = new Set<string>(TECLAS_F17.mesaAbrir);
/** Mantener − o + sigue cambiando la medida; las demás de F17 cuentan una vez. */
const REPITEN_F17 = new Set<BotonEntrada>(['medidaMas', 'medidaMenos']);

/** F18 (`TECLAS_F18`): las teclas de cada frente. Dos frentes pueden compartir una: gana el primero de `FRENTES_F18` que diga que sí. */
const F18: Record<FrenteF18, Map<string, BotonF18>> = { kit: new Map(), separar: new Map(), paleta: new Map(), instrucciones: new Map() };
for (const [b, teclas] of Object.entries(TECLAS_F18) as [BotonF18, readonly string[]][]) for (const t of teclas) F18[FRENTE_DE_BOTON_F18[b]].set(t, b);

/** F19 (`TECLAS_F19`): las teclas de cada frente. */
const F19: Record<FrenteF19, Map<string, BotonF19>> = { marchas: new Map(), caja: new Map(), camino: new Map() };
for (const [b, teclas] of Object.entries(TECLAS_F19) as [BotonF19, readonly string[]][]) for (const t of teclas) F19[FRENTE_DE_BOTON_F19[b]].set(t, b);

/** F20 y F22 (`TECLAS_F20`): las teclas de cada frente. */
const F20: Record<FrenteF20, Map<string, BotonF20>> = { arbol: new Map(), ver: new Map(), relacionar: new Map(), mover: new Map(), explotar: new Map(), medir: new Map() };
for (const [b, teclas] of Object.entries(TECLAS_F20) as [BotonF20, readonly string[]][]) for (const t of teclas) F20[FRENTE_DE_BOTON_F20[b]].set(t, b);
/** Mantener la flecha sigue moviendo el mecanismo; las demás de F20 cuentan una vez. */
const REPITEN_F20 = new Set<BotonF20>(['mecanismoMas', 'mecanismoMenos']);

/** La clave de `TECLAS_TALLER_F9` para un `code` con sus modificadores: «ArrowUp», «Shift+ArrowUp», «Alt+Shift+ArrowUp». */
export function claveDeTecla(codigo: string, mod: Modificadores): string {
  return `${mod.alt ? 'Alt+' : ''}${mod.shift ? 'Shift+' : ''}${codigo}`;
}

export class EstadoEntrada {
  perfil: PerfilEntrada = { modo: 'taller', vehiculo: 'tierra' };
  /** F8: el modo «Vía» está abierto (sobre el perfil del taller): las teclas salen de su tabla. */
  private modoVia = false;
  /** F12: dentro del modo «Vía», la pestaña Objetos de «Mundo» está abierta (Tab y flechas del taller F9 para los objetos). */
  private objetosMundo = false;
  private teclas = new Map<string, Mapeo>();
  private botonesTactiles = new Set<BotonEntrada>();
  /** Un botón táctil que bajó cuenta al menos un cuadro, aunque el dedo lo suelte antes de que se lea: un toque rápido no se pierde. */
  private retenidos = new Set<BotonEntrada>();
  private botonesUnaVez = new Set<BotonEntrada>();
  private ejeTactil: Partial<Record<EjeEntrada, number>> = {};
  private previos = botonesSueltos();
  private fuente: FuenteEntrada = 'ninguna';
  /** F9: hay algo elegido en el taller (lo avisa quien tiene la selección): las flechas y Tab pasan al gizmo. */
  private seleccion = false;
  /** F11: Modelar está abierta sobre una pieza con malla (lo avisa quien tiene la selección): V/A/C eligen la clase de subelemento. */
  private modelarMalla = false;
  /** BL-T11-ASAS: ¿está abierta la pestaña Pincel? Se pregunta en cada tecla (lo engancha `src/arranque/gizmo.ts`); sin consulta, nunca. */
  private consultaPincel: (() => boolean) | null = null;
  /** F16: qué guía a la pieza en la mano, o null sin una. Se pregunta en cada tecla; sin consulta, nunca hay. */
  private consultaMano: (() => GuiaEncaje | null) | null = null;
  /** F16: ¿se puede dibujar en lo elegido? Se pregunta en cada tecla; sin consulta, nunca. */
  private consultaDibujar: (() => boolean) | null = null;
  /** F16: ¿está abierto «Dibujar»? Se pregunta en cada tecla; sin consulta, nunca. */
  private consultaDibujoAbierto: (() => boolean) | null = null;
  /** F17: qué hace K (abrir la mesa, salir de ella o nada). Se pregunta en cada tecla; sin consulta, nada. */
  private consultaMesa: (() => EstadoTeclaMesa | null) | null = null;
  /** F17: ¿tiene medidas que ajustar la pieza elegida? Se pregunta en cada tecla; sin consulta, nunca. */
  private consultaMedidas: (() => boolean) | null = null;
  /** F17: ¿está a la vista la guía del motor con algo que hacer? Se pregunta en cada tecla; sin consulta, nunca. */
  private consultaGuia: (() => boolean) | null = null;
  /** F18: ¿vale ahora la tecla de ese botón? Se pregunta a su frente en cada tecla; sin consulta, nunca. */
  private consultasF18: Partial<Record<FrenteF18, (boton: BotonF18) => boolean>> = {};
  /** F19: ¿vale ahora la tecla de ese botón? Se pregunta a su frente en cada tecla; sin consulta, nunca. */
  private consultasF19: Partial<Record<FrenteF19, (boton: BotonF19) => boolean>> = {};
  /** F20 y F22: ¿vale ahora la tecla de ese botón? Se pregunta a su frente en cada tecla; sin consulta, nunca. */
  private consultasF20: Partial<Record<FrenteF20, (boton: BotonF20) => boolean>> = {};
  /** F15: la repetición está abierta (su tabla de teclas es la única que vale) y la prueba quedó en pausa al volver de ella (Espacio la sigue). */
  private repeticion = false;
  private pausa = false;
  /** BL-MJ-5: quienes oyen un botón (Probar, Lógica, Planos, herramientas, la hoja «?»). Se avisan después del cuadro, fuera de `leer()`. */
  private oyentes = new Map<BotonEntrada, Set<(fuente: FuenteEntrada) => void>>();
  /** F24: qué hace Mayús + T; false si no había un motor tuyo elegido. Su botón no está en el contrato todavía (pedido en la entrega). */
  private editarMotor: (() => boolean) | null = null;
  oirEditarMotor(f: () => boolean): void {
    this.editarMotor = f;
  }
  /** Quién se entera de un botón que bajó en este cuadro. Por defecto, solo «cámara siguiente» sale como evento del documento; las pruebas ponen el suyo. */
  alPulsarBoton: ((b: BotonEntrada, fuente: FuenteEntrada) => void) | null = (b, fuente) => {
    if (b === 'camaraSiguiente' && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_SIGUIENTE, { detail: { fuente } }));
    if (b === 'abrirClima' && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(EVENTO_ABRIR_CLIMA, { detail: { fuente } }));
  };

  /**
   * F9: con algo elegido, las flechas mueven lo elegido (y Tab recorre las asas); sin nada, las flechas mueven la cámara (`Gizmo.md` § Teclado).
   * Al cambiar, se sueltan las flechas que estaban apretadas: una flecha no queda moviendo la cámara después de elegir.
   */
  fijarHaySeleccion(si: boolean): void {
    if (si === this.seleccion) return;
    this.seleccion = si;
    for (const c of [...this.teclas.keys()]) if (c.startsWith('Arrow') || c === 'Tab') this.teclas.delete(c);
  }

  /** F11 (BL-T11-SUBSEL): Modelar abierta sobre una pieza con malla; V/A/C pasan a elegir vértice, arista o cara (`TECLAS_F11`). */
  fijarModelarMalla(si: boolean): void {
    if (si === this.modelarMalla) return;
    this.modelarMalla = si;
    for (const c of SUBELEMENTO_F11.keys()) this.teclas.delete(c);
  }

  /** BL-T11-ASAS (`TECLAS_PINCEL_TECLADO`): quién dice si la pestaña Pincel está abierta (sus teclas valen solo entonces). null la quita. */
  fijarConsultaPincel(f: (() => boolean) | null): void {
    this.consultaPincel = f;
  }

  /** ¿Valen ahora las teclas del Pincel? (taller, fuera del modo «Vía», con la pestaña Pincel abierta). */
  get pincelAbierto(): boolean {
    return this.perfil.modo === 'taller' && !this.modoVia && !!this.consultaPincel?.();
  }

  /**
   * F16 (D-140, `TECLAS_F16`): quién dice qué guía a la pieza en la mano (`null` sin pieza en la mano; lejos de todo, `superficie`). Con una, [ ] pasan de conector, Alt mantenido es «Suelto» y,
   * con guía de conector o cuadrícula, R y Mayús + R giran 90°. Sin consulta, esas teclas hacen lo de siempre.
   */
  fijarConsultaMano(f: (() => GuiaEncaje | null) | null): void {
    this.consultaMano = f;
  }

  /** F16 (D-144, `TECLAS_F16.dibujar`): quién dice si E abre «Dibujar» sobre lo elegido. Sin consulta, E no hace nada en el taller. */
  fijarConsultaDibujar(f: (() => boolean) | null): void {
    this.consultaDibujar = f;
  }

  /** F16 (D-144): quién dice si «Dibujar» está abierto: C, [ ] e I son suyas. Sin consulta, hacen lo de siempre. */
  fijarConsultaDibujoAbierto(f: (() => boolean) | null): void {
    this.consultaDibujoAbierto = f;
  }

  /** F16: el botón de una tecla en el taller (fuera del modo «Vía»), o null si la tecla sigue su uso de siempre. */
  private botonF16(codigo: string, mod: Modificadores): BotonEntrada | null {
    if (mod.ctrl || this.perfil.modo !== 'taller' || this.modoVia) return null;
    // La propia tecla Alt llega con `alt` puesto: se busca sola. Con Alt mantenido, las demás siguen su uso de siempre.
    const b = codigo.startsWith('Alt') ? MANO_F16.get(codigo) : MANO_F16.get(claveDeTecla(codigo, mod));
    const guia = b ? (this.consultaMano?.() ?? null) : null;
    if (b && guia !== null) return guia === 'superficie' && GIRAN_90_F16.has(b) ? null : b;
    const d = DIBUJO_F16.get(claveDeTecla(codigo, mod));
    if (d && this.consultaDibujoAbierto?.()) return d;
    return DIBUJAR_F16.has(claveDeTecla(codigo, mod)) && this.consultaDibujar?.() ? 'dibujar' : null;
  }

  /** F17 (D-148, `TECLAS_F17`): quién dice si K abre en la mesa lo elegido, sale de ella o no hace nada (null). Sin consulta, K no hace nada en el taller. */
  fijarConsultaMesa(f: (() => EstadoTeclaMesa | null) | null): void {
    this.consultaMesa = f;
  }

  /** F17 (D-149): quién dice si la pieza elegida tiene medidas que ajustar: − y + las cambian y N pasa a otra. Sin consulta, − y + siguen siendo del túnel. */
  fijarConsultaMedidas(f: (() => boolean) | null): void {
    this.consultaMedidas = f;
  }

  /** F17 (D-152): quién dice si la guía del motor está a la vista con algo que hacer (Q y Mayús + Q). Sin consulta, Q no hace nada en el taller. */
  fijarConsultaGuia(f: (() => boolean) | null): void {
    this.consultaGuia = f;
  }

  /** F17: el botón de una tecla en el taller (fuera del modo «Vía»), o null si la tecla sigue su uso de siempre. */
  private botonF17(codigo: string, mod: Modificadores): BotonEntrada | null {
    if (mod.ctrl || this.perfil.modo !== 'taller' || this.modoVia) return null;
    const clave = claveDeTecla(codigo, mod);
    const estado = MESA_F17.has(clave) ? this.consultaMesa?.() : null;
    if (estado) return estado === 'abrir' ? 'mesaAbrir' : 'mesaSalir';
    const medida = MEDIDAS_F17.get(clave);
    if (medida && this.consultaMedidas?.()) return medida;
    const guia = GUIA_F17.get(clave);
    return guia && this.consultaGuia?.() ? guia : null;
  }

  /**
   * F18 (`TECLAS_F18`): quién dice si la tecla de cada botón de ese frente vale ahora: `kitAbrir`, casi siempre; los demás del kit, solo con uno abierto. Sin consulta, cada tecla
   * hace lo de siempre. null la quita.
   */
  fijarConsultaF18(frente: FrenteF18, f: ((boton: BotonF18) => boolean) | null): void {
    if (f) this.consultasF18[frente] = f;
    else delete this.consultasF18[frente];
  }

  /** F18: el botón de una tecla en el taller (fuera del modo «Vía»), o null si la tecla sigue su uso de siempre. */
  private botonF18(codigo: string, mod: Modificadores): BotonF18 | null {
    if (this.perfil.modo !== 'taller' || this.modoVia) return null;
    const clave = `${mod.ctrl ? 'Ctrl+' : ''}${claveDeTecla(codigo, mod)}`;
    for (const frente of FRENTES_F18) {
      const b = F18[frente].get(clave);
      if (b && this.consultasF18[frente]?.(b)) return b;
    }
    return null;
  }

  /** F19 (`TECLAS_F19`): quién dice si la tecla de cada botón de ese frente vale ahora. Sin consulta, cada tecla hace lo de siempre. null la quita. */
  fijarConsultaF19(frente: FrenteF19, f: ((boton: BotonF19) => boolean) | null): void {
    if (f) this.consultasF19[frente] = f;
    else delete this.consultasF19[frente];
  }

  /** F19: el botón de una tecla, o null: las marchas en la prueba; el camino y la caja, en el taller fuera del modo «Vía». */
  private botonF19(codigo: string, mod: Modificadores): BotonF19 | null {
    if (mod.ctrl || (this.modoVia && this.perfil.modo === 'taller')) return null;
    const clave = claveDeTecla(codigo, mod);
    for (const frente of FRENTES_F19) {
      if (this.perfil.modo !== (frente === 'marchas' ? 'manejo' : 'taller')) continue;
      const b = F19[frente].get(clave);
      if (b && this.consultasF19[frente]?.(b)) return b;
    }
    return null;
  }

  /** F20 y F22 (`TECLAS_F20`): quién dice si la tecla de cada botón de ese frente vale ahora. Sin consulta, cada tecla hace lo de siempre. null la quita. */
  fijarConsultaF20(frente: FrenteF20, f: ((boton: BotonF20) => boolean) | null): void {
    if (f) this.consultasF20[frente] = f;
    else delete this.consultasF20[frente];
  }

  /** F20 y F22: el botón de una tecla en el taller (fuera del modo «Vía»), o null si la tecla sigue su uso de siempre. */
  private botonF20(codigo: string, mod: Modificadores): BotonF20 | null {
    if (mod.ctrl || this.perfil.modo !== 'taller' || this.modoVia) return null;
    const clave = claveDeTecla(codigo, mod);
    for (const frente of FRENTES_F20) {
      const b = F20[frente].get(clave);
      if (b && this.consultasF20[frente]?.(b)) return b;
    }
    return null;
  }

  get modelandoMalla(): boolean {
    return this.modelarMalla;
  }

  get haySeleccion(): boolean {
    return this.seleccion;
  }

  /** F9: el botón del taller unificado de una tecla con sus modificadores en el perfil de ahora, o null si la tecla sigue su tabla de siempre. */
  botonTallerF9(codigo: string, mod: Modificadores): BotonTallerF9 | null {
    if (mod.ctrl) return null;
    const b = TALLER_F9.get(claveDeTecla(codigo, mod));
    if (!b) return null;
    // Esc suelta un nivel en todos lados: el taller, el modo «Vía» y la prueba (vuelve al taller).
    if (b === 'subirNivel') return b;
    if (this.perfil.modo === 'taller' && this.modoVia && this.objetosMundo && OBJETOS_MUNDO_F9.has(b)) {
      return b.startsWith('gizmo') && !this.seleccion ? null : b;
    }
    if (this.perfil.modo !== 'taller' || this.modoVia) return null;
    if (SOLO_CON_SELECCION(b) && !this.seleccion) return null;
    // BL-T11-ASAS: con el Pincel no hay gizmo; Tab y Mayús + Tab son del navegador (llevan el foco de la hoja a la escena y de vuelta).
    if ((b === 'asaSiguiente' || b === 'asaAnterior') && this.pincelAbierto) return null;
    return b;
  }

  /**
   * Devuelve true si la tecla tiene uso en el perfil actual (para evitar el desplazamiento de la página). `repetida`: la repetición del teclado de una tecla
   * mantenida; los botones del gizmo cuentan una pulsación por repetición, los demás siguen mantenidos.
   */
  procesarTecla(codigo: string, bajando: boolean, mod: Modificadores = { ctrl: false, shift: false }, repetida = false): boolean {
    if (this.repeticion) return this.teclaDeRepeticion(codigo, bajando, mod, repetida);
    if (!bajando && this.teclas.has(codigo) && !(this.perfil.modo === 'manejo' ? MANEJO : this.modoVia ? VIA : TALLER)[codigo]) {
      // Una tecla del gizmo (Tab, Esc) que no está en la tabla de siempre: se suelta aquí.
      this.teclas.delete(codigo);
      return true;
    }
    // BL-MJ-5: Mayús + / (el «?» de la distribución de EE. UU.) abre la hoja de atajos y Mayús + M silencia, en todos los modos.
    const global = mod.ctrl || mod.alt ? undefined : TECLAS_GLOBALES.get(claveDeTecla(codigo, { ctrl: false, shift: mod.shift }));
    if (global) {
      if (bajando && !repetida) this.pulsarUnaVez(global, 'teclado');
      return true;
    }
    // F15 (`TECLAS_REPETICION`): Mayús + P abre la repetición en la prueba y en el taller (la P sola sigue igual); Espacio sigue la prueba en pausa.
    if (bajando && !mod.ctrl && !mod.alt && !this.modoVia) {
      const abre = mod.shift && codigo === 'KeyP';
      if (abre || (this.pausa && codigo === 'Space')) {
        if (!repetida) this.pulsarUnaVez(abre ? 'repeticion' : 'seguirPrueba', 'teclado');
        return true;
      }
    }
    // BL-T11-ASAS: con el Pincel abierto, Espacio, [ ], Mayús + [ ] son del pincel (ganan a «punto siguiente/anterior»).
    if (!mod.ctrl && !mod.alt && this.pincelAbierto) {
      const b = PINCEL_TECLADO.get(claveDeTecla(codigo, { ctrl: false, shift: mod.shift }));
      if (b) {
        if (bajando) this.botonesUnaVez.add(b);
        this.fuente = 'teclado';
        return true;
      }
    }
    // F16: con una pieza en la mano, [ ], R y Alt son del encaje; E abre «Dibujar» si se puede dibujar en lo elegido.
    const f16 = bajando ? this.botonF16(codigo, mod) : null;
    if (f16) {
      if (f16 === 'encajeSuelto') {
        this.teclas.set(codigo, { boton: f16 });
        this.retenidos.add(f16);
      } else if (!repetida || REPITEN_F16.has(f16)) this.botonesUnaVez.add(f16);
      this.fuente = 'teclado';
      return true;
    }
    // F24 (`MotorPropio.md`): Mayús + T lleva tu motor elegido al taller de motores; sin uno elegido, la tecla es de quien la tenía.
    if (bajando && !repetida && codigo === 'KeyT' && mod.shift && !mod.ctrl && !mod.alt && this.perfil.modo === 'taller' && !this.modoVia && this.editarMotor?.()) return true;
    // F18: el kit, separar, el buscador y las etapas, cada uno solo si su frente lo dice. Antes que F17: con un kit abierto, Q es suya y no de la guía del motor.
    const f18 = bajando ? this.botonF18(codigo, mod) : null;
    if (f18) {
      if (!repetida) this.botonesUnaVez.add(f18);
      this.fuente = 'teclado';
      return true;
    }
    // F17: K es de la mesa, − + y N de las medidas de la pieza elegida, y Q de la guía del motor, cada una solo si su frente lo dice.
    const f17 = bajando ? this.botonF17(codigo, mod) : null;
    if (f17) {
      if (!repetida || REPITEN_F17.has(f17)) this.botonesUnaVez.add(f17);
      this.fuente = 'teclado';
      return true;
    }
    // F19: las marchas, el camino y la caja. Una vez por pulsación: mantener la tecla no sigue subiendo.
    const f19 = bajando ? this.botonF19(codigo, mod) : null;
    if (f19) {
      if (!repetida) this.botonesUnaVez.add(f19);
      this.fuente = 'teclado';
      return true;
    }
    // F20 y F22: el árbol, ver por dentro, relacionar, mover el mecanismo, explotar y medir.
    const f20 = bajando ? this.botonF20(codigo, mod) : null;
    if (f20) {
      if (!repetida || REPITEN_F20.has(f20)) this.botonesUnaVez.add(f20);
      this.fuente = 'teclado';
      return true;
    }
    if (bajando) {
      const f9 = this.botonTallerF9(codigo, mod);
      if (f9) {
        this.fuente = 'teclado';
        if (repetida) {
          if (REPITEN_F9.has(f9)) this.botonesUnaVez.add(f9);
          return true;
        }
        this.teclas.set(codigo, { boton: f9 });
        this.retenidos.add(f9);
        return true;
      }
    }
    if (bajando && mod.ctrl && this.perfil.modo === 'taller') {
      if (codigo === 'KeyZ') {
        this.botonesUnaVez.add(mod.shift ? 'rehacer' : 'deshacer');
        this.fuente = 'teclado';
        return true;
      }
      if (codigo === 'KeyY') {
        this.botonesUnaVez.add('rehacer');
        this.fuente = 'teclado';
        return true;
      }
      // BL-MJ-5 (`TECLAS_ATAJOS.abrirPlanos`): Ctrl + O abre Planos (en el taller, no en la Vía) en vez del «Abrir archivo» del navegador.
      if (!mod.shift && !this.modoVia && TALLER_CTRL_ATAJOS[codigo]) {
        this.botonesUnaVez.add(TALLER_CTRL_ATAJOS[codigo]!);
        this.fuente = 'teclado';
        return true;
      }
      // F10 (`TECLAS_F10.duplicarVolteado`): Ctrl + Mayús + D duplica volteado; Ctrl + D sigue siendo duplicar.
      const b = mod.shift && codigo === 'KeyD' ? 'duplicarVolteado' : TALLER_CTRL[codigo];
      if (b) {
        this.botonesUnaVez.add(b);
        this.fuente = 'teclado';
        return true;
      }
    }
    // F11 (`TECLAS_F11`): V/A/C eligen la clase de subelemento con Modelar abierta sobre una malla (cuentan una vez; la tecla que sube no hace nada).
    if (!mod.ctrl && !mod.alt && this.modelarMalla && this.perfil.modo === 'taller' && !this.modoVia && SUBELEMENTO_F11.has(codigo)) {
      if (bajando && !repetida) this.botonesUnaVez.add(SUBELEMENTO_F11.get(codigo)!);
      this.fuente = 'teclado';
      return true;
    }
    // F10 (`TECLAS_F10.menuVacio`): Mayús + F10 abre el menú del vacío, como la tecla Menú.
    if (bajando && mod.shift && !mod.ctrl && codigo === 'F10' && this.perfil.modo === 'taller' && !this.modoVia) {
      this.botonesUnaVez.add('menuVacio');
      this.fuente = 'teclado';
      return true;
    }
    const tabla = this.perfil.modo === 'manejo' ? MANEJO : this.modoVia ? VIA : TALLER;
    const m = tabla[codigo];
    if (!m) return false;
    // Con Ctrl, X, Y y Z son del navegador o de deshacer/rehacer, no giros; Ctrl+1…6 cambia de pestaña en el navegador, no de vista.
    // Ctrl + − y Ctrl + + son el zoom del navegador, y Ctrl+G/H/J sus atajos: no mueven el túnel ni las capas.
    if (mod.ctrl && 'boton' in m && (m.boton === 'vientoSubir' || m.boton === 'vientoBajar' || m.boton.startsWith('alternarCapa'))) return false;
    if (mod.ctrl && 'boton' in m && (m.boton === 'rotarX' || m.boton === 'rotarY' || m.boton === 'rotarZ' || m.boton.startsWith('vista') || m.boton === 'enfocar' || m.boton === 'verPorDentro')) return false;
    if (bajando) {
      this.teclas.set(codigo, m);
      // Una tecla que baja y sube entre dos cuadros (un toque rápido con pocos FPS) cuenta igual un cuadro, como un botón táctil.
      if ('boton' in m) this.retenidos.add(m.boton);
    } else this.teclas.delete(codigo);
    this.fuente = 'teclado';
    return true;
  }

  /** F15: una tecla con la repetición abierta. Con Ctrl o Alt es del navegador; «?» y el silencio valen como en los demás modos. */
  private teclaDeRepeticion(codigo: string, bajando: boolean, mod: Modificadores, repetida: boolean): boolean {
    if (!bajando) return this.teclas.delete(codigo) || codigo in REPETICION;
    if (mod.ctrl || mod.alt) return false;
    const clave = claveDeTecla(codigo, { ctrl: false, shift: mod.shift });
    const m: Mapeo | undefined = codigo === 'Escape' ? { boton: 'subirNivel' } : (REPETICION[clave] ?? REPETICION[codigo]);
    const global = TECLAS_GLOBALES.get(clave);
    if (global || !m) {
      if (global && !repetida) this.pulsarUnaVez(global, 'teclado');
      return !!global;
    }
    if ('eje' in m || MANTIENEN_REPETICION.has(m.boton)) {
      this.teclas.set(codigo, m);
      if ('boton' in m) this.retenidos.add(m.boton);
    } else if (!repetida || REPITEN_REPETICION.has(m.boton)) this.botonesUnaVez.add(m.boton);
    this.fuente = 'teclado';
    return true;
  }

  /** El joystick virtual o el arrastre táctil fijan un eje. */
  fijarEje(eje: EjeEntrada, valor: number, fuente: FuenteEntrada = 'toque'): void {
    this.ejeTactil[eje] = Math.max(-1, Math.min(1, valor));
    this.fuente = fuente;
  }

  /** Un botón en pantalla que se mantiene (frenar). */
  botonTactil(b: BotonEntrada, abajo: boolean): void {
    if (abajo) {
      this.botonesTactiles.add(b);
      this.retenidos.add(b);
    } else this.botonesTactiles.delete(b);
    this.fuente = 'toque';
  }

  /** Un toque o clic en un botón de la interfaz que cuenta una sola vez (colocar, deshacer…). */
  pulsarUnaVez(b: BotonEntrada, fuente: FuenteEntrada = 'toque'): void {
    this.botonesUnaVez.add(b);
    this.fuente = fuente;
  }

  /** Un dedo que sale, la pestaña que pierde el foco o un cambio de modo: todo vuelve a 0. */
  soltarTodo(): void {
    this.teclas.clear();
    this.botonesTactiles.clear();
    this.retenidos.clear();
    this.ejeTactil = {};
  }

  /** F8: abre o cierra el modo «Vía» (sus teclas). Como todo cambio de modo, suelta lo que estaba apretado. */
  fijarModoVia(si: boolean): void {
    this.modoVia = si;
    this.soltarTodo();
  }

  /** F12: abre o cierra la pestaña Objetos de «Mundo» (dentro del modo «Vía»). Suelta lo que estaba apretado. */
  fijarObjetosMundo(si: boolean): void {
    if (si === this.objetosMundo) return;
    this.objetosMundo = si;
    this.soltarTodo();
  }

  /** F15: abre o cierra la repetición (sus teclas son las únicas que valen). Suelta lo que estaba apretado: al volver, los ejes están en 0. */
  fijarRepeticion(si: boolean): void {
    this.repeticion = si;
    this.soltarTodo();
  }

  /** F15: la prueba quedó en pausa al volver de la repetición: Espacio la sigue en vez de frenar. */
  fijarPausa(si: boolean): void {
    this.pausa = si;
  }

  get enModoVia(): boolean {
    return this.modoVia;
  }

  /** BL-MJ-5: el modo que muestra la hoja «?»: la repetición, la prueba, «Mundo · Objetos» (dentro de la Vía), el modo «Vía» o el taller. */
  get modoAyuda(): ModoAyuda {
    if (this.repeticion) return 'repeticion';
    if (this.perfil.modo === 'manejo') return 'prueba';
    if (this.modoVia) return this.objetosMundo ? 'mundo' : 'via';
    return 'taller';
  }

  /**
   * BL-MJ-5: oye un botón abstracto. Quien oye se entera cuando el botón bajó en el cuadro que se leyó (teclado, toque o `pulsarUnaVez`), después de `leer()`
   * (en una microtarea), así un cambio de modo no pasa a medio cuadro. Devuelve la función que deja de oír.
   */
  oirBoton(b: BotonEntrada, oyente: (fuente: FuenteEntrada) => void): () => void {
    let set = this.oyentes.get(b);
    if (!set) this.oyentes.set(b, (set = new Set()));
    set.add(oyente);
    return () => void set.delete(oyente);
  }

  /** BL-MJ-5: el carácter «?» (en cualquier distribución de teclado) abre o cierra la hoja de atajos. */
  pulsarAyuda(): void {
    this.pulsarUnaVez('ayudaTeclas', 'teclado');
  }

  cambiarPerfil(perfil: PerfilEntrada): void {
    this.perfil = perfil;
    this.soltarTodo();
  }

  private avisarOyentes(pulsados: Record<BotonEntrada, boolean>): void {
    if (this.oyentes.size === 0) return;
    const fuente = this.fuente;
    for (const [b, set] of this.oyentes) {
      if (!pulsados[b] || set.size === 0) continue;
      const lista = [...set];
      queueMicrotask(() => {
        for (const o of lista) o(fuente);
      });
    }
  }

  leer(cuadro: number): AccionesEntrada {
    const ejes = ejesEnCero();
    for (const m of this.teclas.values()) if ('eje' in m) ejes[m.eje] += m.valor;
    for (const [e, v] of Object.entries(this.ejeTactil) as [EjeEntrada, number][]) ejes[e] += v;
    for (const e of Object.keys(ejes) as EjeEntrada[]) ejes[e] = Math.max(-1, Math.min(1, ejes[e]));

    const botones = botonesSueltos();
    for (const m of this.teclas.values()) if ('boton' in m) botones[m.boton] = true;
    for (const b of this.botonesTactiles) botones[b] = true;
    for (const b of this.retenidos) botones[b] = true;
    this.retenidos.clear();
    const pulsados = botonesSueltos();
    for (const b of BOTONES) pulsados[b] = botones[b] && !this.previos[b];
    for (const b of this.botonesUnaVez) pulsados[b] = true;
    this.botonesUnaVez.clear();
    this.previos = { ...botones };
    if (this.alPulsarBoton && pulsados.camaraSiguiente) this.alPulsarBoton('camaraSiguiente', this.fuente);
    if (this.alPulsarBoton && pulsados.abrirClima) this.alPulsarBoton('abrirClima', this.fuente);
    this.avisarOyentes(pulsados);
    return { cuadro, ejes, botones, pulsados, perfil: { ...this.perfil }, fuente: this.fuente };
  }
}

/** Lo que hace falta mirar del destino de una tecla para saber si es un control de la interfaz (un `HTMLElement` lo cumple; las pruebas pasan uno de mentira). */
export interface DestinoTecla {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

/** Teclas que un botón o un campo atiende por sí mismo: Intro (también la del teclado numérico) y Espacio. */
const TECLAS_DEL_CONTROL = new Set(['Enter', 'NumpadEnter', 'Space']);
/** Controles de la interfaz que atienden Intro y Espacio: botones, enlaces, listas, campos y lo que se escribe. */
const SELECTOR_CONTROL = 'button, [role="button"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="switch"], a[href], select, summary, input, textarea, [contenteditable="true"]';

/**
 * BL-VR-11: con el foco en un botón o un campo de la interfaz, Intro y Espacio son de ese control y no del teclado del juego (Intro = «colocar» cancelaba el
 * clic de «Probar ▶» y de cualquier botón). Vale para todos los controles a la vez, no uno por uno. Con el foco en el lienzo o en la página, son del juego. Pura.
 */
export function teclaEsDelControl(codigo: string, destino: DestinoTecla | EventTarget | null): boolean {
  if (!TECLAS_DEL_CONTROL.has(codigo) || !destino) return false;
  const d = destino as DestinoTecla;
  if (typeof d.tagName !== 'string') return false;
  if (d.isContentEditable) return true;
  return typeof d.closest === 'function' && d.closest(SELECTOR_CONTROL) != null;
}

/**
 * BL-VR-24: con la repetición abierta, + y − valen por el carácter, en cualquier distribución (en la española, + es `BracketRight` y − es `Slash`), como «?».
 * Las demás teclas, y las del teclado numérico, siguen por su código. Pura.
 */
export function codigoEnRepeticion(codigo: string, caracter: string): string {
  if (codigo.startsWith('Numpad')) return codigo;
  return caracter === '+' ? 'Equal' : caracter === '-' ? 'Minus' : codigo;
}

/** Ata el teclado y la pérdida de foco del navegador al estado. Devuelve la función para soltar. */
export function conectarTeclado(estado: EstadoEntrada, ventana: Window): () => void {
  const esCampo = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
  // F9: Tab es del gizmo solo si el foco no está en un control de la interfaz (en un botón, Tab sigue recorriendo la página).
  const focoLibre = (t: EventTarget | null) => !(t instanceof HTMLElement) || t === document.body || t === document.documentElement || t.tagName === 'CANVAS';
  // BL-VR-24: con qué código entró cada tecla, para soltar la misma aunque al soltarla el carácter sea otro (Mayús se soltó antes).
  const comoEntro = new Map<string, string>();
  const abajo = (e: KeyboardEvent) => {
    if (esCampo(e.target)) return;
    // BL-MJ-5: «?» abre la hoja de atajos por el carácter, en cualquier distribución (en la española es Mayús + ', no Mayús + /).
    if (e.key === '?' && !(e.ctrlKey || e.metaKey || e.altKey)) {
      e.preventDefault();
      if (!e.repeat) estado.pulsarAyuda();
      return;
    }
    if (e.code === 'Tab' && !focoLibre(e.target)) return;
    // BL-VR-11: Intro y Espacio sobre un botón o un campo los atiende el control (el clic del navegador), no el juego.
    if (teclaEsDelControl(e.code, e.target)) return;
    // Esc que ya usó un diálogo (lo cerró con preventDefault) no sube otro nivel.
    if (e.code === 'Escape' && e.defaultPrevented) return;
    const mod: Modificadores = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey };
    const codigo = estado.modoAyuda === 'repeticion' ? codigoEnRepeticion(e.code, e.key) : e.code;
    if (codigo !== e.code) comoEntro.set(e.code, codigo);
    if (e.repeat && !(e.ctrlKey || e.metaKey)) {
      if (estado.procesarTecla(codigo, true, mod, true)) e.preventDefault();
      return;
    }
    if (estado.procesarTecla(codigo, true, mod)) e.preventDefault();
  };
  const arriba = (e: KeyboardEvent) => {
    if (esCampo(e.target)) return;
    estado.procesarTecla(comoEntro.get(e.code) ?? e.code, false);
    comoEntro.delete(e.code);
  };
  const soltar = () => estado.soltarTodo();
  const visibilidad = () => {
    if (document.visibilityState !== 'visible') estado.soltarTodo();
  };
  ventana.addEventListener('keydown', abajo);
  ventana.addEventListener('keyup', arriba);
  ventana.addEventListener('blur', soltar);
  document.addEventListener('visibilitychange', visibilidad);
  return () => {
    ventana.removeEventListener('keydown', abajo);
    ventana.removeEventListener('keyup', arriba);
    ventana.removeEventListener('blur', soltar);
    document.removeEventListener('visibilitychange', visibilidad);
  };
}

// — F9 (BL-T9-GIZMO, `Gizmo.md` § Dedo y cámara): el arrastre de las asas del gizmo, sin pelearse con la cámara —

/** Por qué se cortó un arrastre del gizmo: el dedo salió del marco, la pestaña perdió el foco, el navegador canceló el puntero o se pidió soltar (Esc). */
export type MotivoCancelarGizmo = 'fuera' | 'foco' | 'puntero' | 'subirNivel';

/** Lo que el gesto avisa a quien transforma (el editor). Las coordenadas son las del cliente (`clientX`), y `dx`/`dy` el recorrido desde que bajó, en px. */
export type EventoGestoGizmo =
  | { tipo: 'empezar'; asa: IdAsa; x: number; y: number; fuente: FuenteEntrada }
  | { tipo: 'mover'; asa: IdAsa; x: number; y: number; dx: number; dy: number }
  | { tipo: 'soltar'; asa: IdAsa; x: number; y: number; dx: number; dy: number }
  | { tipo: 'toque'; asa: IdAsa; x: number; y: number }
  | { tipo: 'cancelar'; asa: IdAsa; motivo: MotivoCancelarGizmo };

/** Un toque corto: menos de `TOQUE_CORTO_PX` de recorrido y menos de `TOQUE_CORTO_MS` (`Gizmo.md`; sin medir en el iPad). */
export function esToqueCorto(recorridoPx: number, duracionMs: number): boolean {
  return recorridoPx < TOQUE_CORTO_PX && duracionMs < TOQUE_CORTO_MS;
}

/**
 * El gesto sobre las asas, puro (se prueba en Node). Un puntero que baja sobre un asa (`asaEn`, de la escena) es del gizmo: gana a la cámara hasta soltar.
 * Uno que baja fuera de las asas no es del gizmo (devuelve false) y sigue a la órbita y a elegir, como hoy. Mientras dura un arrastre, los demás punteros
 * se tragan (no orbitan a medias). El arrastre empieza al pasar `TOQUE_CORTO_PX`; si se suelta antes y en menos de `TOQUE_CORTO_MS`, es un toque.
 */
export class GestoGizmo {
  private actual: { id: number; asa: IdAsa; x0: number; y0: number; t0: number; arrastrando: boolean } | null = null;

  constructor(
    private readonly asaEn: (x: number, y: number) => IdAsa | null,
    private readonly avisar: (e: EventoGestoGizmo) => void,
    private readonly ahora: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  ) {}

  /** El asa que se agarra ahora, o null. */
  get asaActiva(): IdAsa | null {
    return this.actual?.asa ?? null;
  }

  get arrastrando(): boolean {
    return this.actual?.arrastrando ?? false;
  }

  /** Un puntero que baja. true: lo toma el gizmo (no debe llegar a la cámara ni al taller). Solo el botón principal (izquierdo o el dedo). */
  bajar(id: number, x: number, y: number, boton = 0, fuente: FuenteEntrada = 'raton'): boolean {
    if (this.actual) return true;
    if (boton !== 0) return false;
    const asa = this.asaEn(x, y);
    if (!asa) return false;
    this.actual = { id, asa, x0: x, y0: y, t0: this.ahora(), arrastrando: false };
    this.avisar({ tipo: 'empezar', asa, x, y, fuente });
    return true;
  }

  /** Un puntero que se mueve. `dentro`: si sigue dentro del marco del lienzo; si sale, el arrastre se cancela. true si era del gizmo. */
  mover(id: number, x: number, y: number, dentro = true): boolean {
    const a = this.actual;
    if (!a) return false;
    if (id !== a.id) return true;
    if (!dentro) {
      this.cancelar('fuera');
      return true;
    }
    const dx = x - a.x0;
    const dy = y - a.y0;
    if (!a.arrastrando && Math.hypot(dx, dy) >= TOQUE_CORTO_PX) a.arrastrando = true;
    if (a.arrastrando) this.avisar({ tipo: 'mover', asa: a.asa, x, y, dx, dy });
    return true;
  }

  /** Un puntero que sube: suelta el arrastre (se aplica) o, si fue corto, avisa un toque. true si era del gizmo. */
  subir(id: number, x: number, y: number): boolean {
    const a = this.actual;
    if (!a) return false;
    if (id !== a.id) return true;
    this.actual = null;
    const dx = x - a.x0;
    const dy = y - a.y0;
    if (!a.arrastrando && esToqueCorto(Math.hypot(dx, dy), this.ahora() - a.t0)) this.avisar({ tipo: 'toque', asa: a.asa, x, y });
    else this.avisar({ tipo: 'soltar', asa: a.asa, x, y, dx, dy });
    return true;
  }

  /** Corta el arrastre: lo elegido vuelve a donde estaba (lo hace el editor al oír `cancelar`). Sin arrastre no hace nada. */
  cancelar(motivo: MotivoCancelarGizmo): void {
    const a = this.actual;
    if (!a) return;
    this.actual = null;
    this.avisar({ tipo: 'cancelar', asa: a.asa, motivo });
  }
}

/**
 * Ata el gesto del gizmo al navegador. Escucha en la fase de captura de la ventana, antes que la órbita (`OrbitControls`) y que el taller: un puntero
 * que baja sobre un asa se para ahí (`stopPropagation`), así la cámara no gira mientras se arrastra. Si el dedo sale del lienzo, el puntero se cancela
 * o la pestaña pierde el foco (o se oculta), el arrastre se cancela. Devuelve la función que suelta.
 */
export function conectarGestoGizmo(gesto: GestoGizmo, lienzo: HTMLElement, ventana: Window): () => void {
  const fuenteDe = (e: PointerEvent): FuenteEntrada => (e.pointerType === 'mouse' ? 'raton' : 'toque');
  const dentro = (e: PointerEvent) => {
    const r = lienzo.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  const parar = (e: Event) => {
    e.stopPropagation();
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  const abajo = (e: PointerEvent) => {
    if (e.target !== lienzo && !gesto.asaActiva) return;
    if (gesto.bajar(e.pointerId, e.clientX, e.clientY, e.button, fuenteDe(e))) {
      parar(e);
      if (gesto.asaActiva !== null && e.target === lienzo) {
        try {
          lienzo.setPointerCapture(e.pointerId);
        } catch {
          /* sin captura: el arrastre sigue por la ventana */
        }
      }
    }
  };
  const mueve = (e: PointerEvent) => {
    if (gesto.mover(e.pointerId, e.clientX, e.clientY, dentro(e))) parar(e);
  };
  const arriba = (e: PointerEvent) => {
    if (gesto.subir(e.pointerId, e.clientX, e.clientY)) parar(e);
  };
  const cancela = (e: PointerEvent) => {
    if (gesto.asaActiva !== null) {
      gesto.cancelar('puntero');
      parar(e);
    }
  };
  const foco = () => gesto.cancelar('foco');
  const visibilidad = () => {
    if (document.visibilityState !== 'visible') gesto.cancelar('foco');
  };
  const op = { capture: true } as const;
  ventana.addEventListener('pointerdown', abajo, op);
  ventana.addEventListener('pointermove', mueve, op);
  ventana.addEventListener('pointerup', arriba, op);
  ventana.addEventListener('pointercancel', cancela, op);
  ventana.addEventListener('blur', foco);
  document.addEventListener('visibilitychange', visibilidad);
  return () => {
    gesto.cancelar('foco');
    ventana.removeEventListener('pointerdown', abajo, op);
    ventana.removeEventListener('pointermove', mueve, op);
    ventana.removeEventListener('pointerup', arriba, op);
    ventana.removeEventListener('pointercancel', cancela, op);
    ventana.removeEventListener('blur', foco);
    document.removeEventListener('visibilitychange', visibilidad);
  };
}

// — F10 (BL-T10-TECNICO, D-91, `ModoTecnico.md`): las teclas de la hoja técnica —

/** Los botones del modo técnico, más Esc (`subirNivel`: deja el valor que estaba). */
export type BotonTecnico = 'tecnicoCampoSiguiente' | 'tecnicoCampoAnterior' | 'tecnicoAplicar' | 'tecnicoSubir' | 'tecnicoBajar' | 'tecnicoSubir10' | 'tecnicoBajar10' | 'subirNivel';
const TECNICO = new Map<string, BotonTecnico>([['Escape', 'subirNivel']]);
for (const b of ['tecnicoCampoSiguiente', 'tecnicoCampoAnterior', 'tecnicoAplicar', 'tecnicoSubir', 'tecnicoBajar', 'tecnicoSubir10', 'tecnicoBajar10'] as const) {
  for (const t of TECLAS_F10[b]) TECNICO.set(t, b);
}

/**
 * El botón del modo técnico de una tecla con un campo de la hoja en foco (`TECLAS_F10`): Tab y Mayús + Tab pasan de campo, Intro aplica, ↑ ↓ suman ±1 mm o
 * ±0,1° y con Mayús ±10, Esc deja el valor que estaba. null si la tecla es del campo (dígitos, coma, ⌫, ← →) o lleva Ctrl o Alt (son del navegador). Pura.
 */
export function botonTecnicoDeTecla(codigo: string, mod: Modificadores): BotonTecnico | null {
  if (mod.ctrl || mod.alt) return null;
  return TECNICO.get(claveDeTecla(codigo, mod)) ?? null;
}

/**
 * Ata el teclado a la hoja técnica: con un campo de la hoja en foco, sus teclas salen como botones abstractos (`alPulsar`) y no llegan ni al navegador ni al
 * teclado del juego (Tab no recorre las asas, ↑ ↓ no mueven la pieza, Intro no coloca). Con el foco en un botón de la hoja (el teclado numérico, ✕), Intro y
 * Espacio son del botón: se cortan antes de llegar al juego (la trampa de F8: Intro = «colocar» cancelaba el clic). Devuelve la función que suelta.
 */
export function conectarTeclasTecnico(raiz: HTMLElement, alPulsar: (b: BotonTecnico, campo: HTMLElement) => void): () => void {
  const abajo = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (!t || !raiz.contains(t)) return;
    if (t.tagName === 'INPUT') {
      const b = botonTecnicoDeTecla(e.code, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey });
      e.stopPropagation();
      if (!b) return;
      e.preventDefault();
      alPulsar(b, t);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && t.closest('button')) e.stopPropagation();
  };
  raiz.addEventListener('keydown', abajo);
  return () => raiz.removeEventListener('keydown', abajo);
}
