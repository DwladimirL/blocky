// Nodo `entrada-controles` (D-8): teclado, ratón y toque → acciones abstractas por cuadro.
// El núcleo es puro (se prueba en Node); `conectarTeclado` lo ata al navegador.
import type { AccionesEntrada, BotonEntrada, EjeEntrada, FuenteEntrada, PerfilEntrada } from '../contratos/entrada';
import { BOTONES, BOTONES_GRUPO, BOTONES_VISTA, botonesSueltos, ejesEnCero } from '../contratos/entrada';
import { TECLAS_VISTAS } from '../contratos/vistas';
import { TECLAS_VIA } from '../contratos/rieles';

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

/** Con Ctrl (o Cmd) en el taller: copiar, pegar y duplicar la pieza (BL-VR-4), además de deshacer y rehacer. */
const TALLER_CTRL: Record<string, BotonEntrada> = { KeyC: 'copiar', KeyV: 'pegar', KeyD: 'duplicar' };

export interface Modificadores {
  ctrl: boolean;
  shift: boolean;
}

export class EstadoEntrada {
  perfil: PerfilEntrada = { modo: 'taller', vehiculo: 'tierra' };
  /** F8: el modo «Vía» está abierto (sobre el perfil del taller): las teclas salen de su tabla. */
  private modoVia = false;
  private teclas = new Map<string, Mapeo>();
  private botonesTactiles = new Set<BotonEntrada>();
  /** Un botón táctil que bajó cuenta al menos un cuadro, aunque el dedo lo suelte antes de que se lea: un toque rápido no se pierde. */
  private retenidos = new Set<BotonEntrada>();
  private botonesUnaVez = new Set<BotonEntrada>();
  private ejeTactil: Partial<Record<EjeEntrada, number>> = {};
  private previos = botonesSueltos();
  private fuente: FuenteEntrada = 'ninguna';
  /** Quién se entera de un botón que bajó en este cuadro. Por defecto, solo «cámara siguiente» sale como evento del documento; las pruebas ponen el suyo. */
  alPulsarBoton: ((b: BotonEntrada, fuente: FuenteEntrada) => void) | null = (b, fuente) => {
    if (b === 'camaraSiguiente' && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_SIGUIENTE, { detail: { fuente } }));
  };

  /** Devuelve true si la tecla tiene uso en el perfil actual (para evitar el desplazamiento de la página). */
  procesarTecla(codigo: string, bajando: boolean, mod: Modificadores = { ctrl: false, shift: false }): boolean {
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
      const b = TALLER_CTRL[codigo];
      if (b) {
        this.botonesUnaVez.add(b);
        this.fuente = 'teclado';
        return true;
      }
    }
    const tabla = this.perfil.modo === 'manejo' ? MANEJO : this.modoVia ? VIA : TALLER;
    const m = tabla[codigo];
    if (!m) return false;
    // Con Ctrl, X, Y y Z son del navegador o de deshacer/rehacer, no giros; Ctrl+1…6 cambia de pestaña en el navegador, no de vista.
    // Ctrl + − y Ctrl + + son el zoom del navegador, y Ctrl+G/H/J sus atajos: no mueven el túnel ni las capas.
    if (mod.ctrl && 'boton' in m && (m.boton === 'vientoSubir' || m.boton === 'vientoBajar' || m.boton.startsWith('alternarCapa'))) return false;
    if (mod.ctrl && 'boton' in m && (m.boton === 'rotarX' || m.boton === 'rotarY' || m.boton === 'rotarZ' || m.boton.startsWith('vista') || m.boton === 'enfocar')) return false;
    if (bajando) {
      this.teclas.set(codigo, m);
      // Una tecla que baja y sube entre dos cuadros (un toque rápido con pocos FPS) cuenta igual un cuadro, como un botón táctil.
      if ('boton' in m) this.retenidos.add(m.boton);
    } else this.teclas.delete(codigo);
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

  get enModoVia(): boolean {
    return this.modoVia;
  }

  cambiarPerfil(perfil: PerfilEntrada): void {
    this.perfil = perfil;
    this.soltarTodo();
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
    return { cuadro, ejes, botones, pulsados, perfil: { ...this.perfil }, fuente: this.fuente };
  }
}

/** Ata el teclado y la pérdida de foco del navegador al estado. Devuelve la función para soltar. */
export function conectarTeclado(estado: EstadoEntrada, ventana: Window): () => void {
  const esCampo = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
  const abajo = (e: KeyboardEvent) => {
    if (esCampo(e.target)) return;
    if (e.repeat && !(e.ctrlKey || e.metaKey)) {
      if (estado.procesarTecla(e.code, true)) e.preventDefault();
      return;
    }
    if (estado.procesarTecla(e.code, true, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })) e.preventDefault();
  };
  const arriba = (e: KeyboardEvent) => {
    if (esCampo(e.target)) return;
    estado.procesarTecla(e.code, false);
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
