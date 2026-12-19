// Nodo `editor-construccion` (F12, BL-T12-MODO): el modo «Escenario» — la pestaña «Objetos» del taller del mundo con `?f12` (`ModoEscenario.md`).
// Ata el editor puro (`src/escenarios/editor-escenario.ts`) al puntero (ratón y toque), a las acciones abstractas de la entrada (teclado y botones),
// al dibujo (`src/render/objetos-mundo.ts`), a la pantalla (`src/ui/modo-escenario.ts`) y a «Mis escenarios» (`src/escenarios/almacen.ts`).
// Como el modo «Vía», no es un `ModoJuego`: corre sobre el perfil del taller con la tabla de la vía (`EstadoEntrada.fijarModoVia`), con el taller quieto debajo.
// No toca el grafo del vehículo ni la prueba (D-11): la prueba lee una copia con `elementosParaPrueba()`.
// Lo monta `montarModoEscenario(...)`; la entrada al modo (botón «Mundo», tecla V, `?f12`) y la suma del escenario a la prueba las engancha BL-T12-CIERRE.
import { Box3, Vector3 } from 'three';
import type { AccionesEntrada, BotonEntrada } from '../contratos/entrada';
import type { Vec3 } from '../contratos/comunes';
import type { ElementoMundo } from '../contratos/mundo';
import { escenarioArmadoVacio, nombreEscenarioLibre, type EscenarioArmadoGuardado } from '../contratos/escenario-armado';
import {
  EditorEscenario,
  PASO_MOVER_OBJETO_M,
  RANGO_LADO_M,
  type AjusteElemento,
  type FichaObjeto,
} from '../escenarios/editor-escenario';
import {
  abrirAlmacenEscenarios,
  escenarioAAbrir,
  fijarUltimoAbierto,
  idEscenarioNuevo,
  leerUltimoAbierto,
  type AlmacenClaves,
  type AlmacenEscenarios,
} from '../escenarios/almacen';
import { DibujoObjetosMundo } from '../render/objetos-mundo';
import {
  ModoEscenarioUI,
  textoImportado,
  textoNoImportado,
  type AccionesModoEscenario,
  type VistaMisEscenarios,
  type VistaModoEscenario,
} from '../ui/modo-escenario';
import type { PestanaMundo } from '../ui/modo-via';

/** Un toque o clic, no un arrastre de cámara: se mueve menos que esto (px) y dura menos que esto (ms). */
const TOQUE_MAX_PX = 8;
const TOQUE_MAX_MS = 450;
/** Radio de toque de un objeto o de un punto A, B… en pantalla (la mitad de la zona de 44 px), en px. */
export const RADIO_TOQUE_OBJETO_PX = 22;
/** Espera entre el último cambio y la escritura en el almacén (varios cambios seguidos, una escritura). */
export const ESPERA_GUARDAR_MS = 250;
/** El nombre de un escenario nuevo (libre en el terreno: «Mi escenario (2)»…). */
export const NOMBRE_ESCENARIO_NUEVO = 'Mi escenario';

/** Lo que el modo necesita de la escena (así se prueba sin WebGL). Es lo mismo que pide el modo «Vía». */
export interface EscenaParaEscenario {
  raycastSuelo(x: number, y: number): { x: number; y: number; z: number } | null;
  aPantalla(p: Vec3): { x: number; y: number };
  girarOrbita(dx: number, dy: number, dt: number): void;
  enfocar(caja: Box3, acercar: boolean, duracionMs?: number): void;
}

/** El objeto bajo `(x, y)` de la pantalla, a `radioPx` o menos de su centro (o dentro de su tamaño en pantalla, si es mayor), el más cercano. Pura con `aPantalla`. */
export function objetoEnPantalla(elementos: readonly ElementoMundo[], x: number, y: number, aPantalla: (p: Vec3) => { x: number; y: number }, radioPx = RADIO_TOQUE_OBJETO_PX): string | null {
  let mejor: { id: string; d: number } | null = null;
  for (const e of elementos) {
    const c = aPantalla(e.posicion);
    const borde = aPantalla([e.posicion[0] + e.medidas[0] / 2, e.posicion[1], e.posicion[2]]);
    const radio = Math.max(radioPx, Math.hypot(borde.x - c.x, borde.y - c.y));
    const d = Math.hypot(c.x - x, c.y - y);
    if (d <= radio && (!mejor || d < mejor.d)) mejor = { id: e.id, d };
  }
  return mejor?.id ?? null;
}

/** El eje del mundo (X o Z, con signo) que más se parece a una dirección de la pantalla, para las flechas (como `ejesDeTeclado` del taller). Pura. */
export function ejeDePantalla(dir: { x: number; y: number }, centro: Vec3, aPantalla: (p: Vec3) => { x: number; y: number }): Vec3 {
  const c = aPantalla(centro);
  const candidatos: Vec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  let mejor: { v: Vec3; k: number } | null = null;
  for (const v of candidatos) {
    const s = aPantalla([centro[0] + v[0], centro[1], centro[2] + v[2]]);
    const dx = s.x - c.x;
    const dy = s.y - c.y;
    const n = Math.hypot(dx, dy) || 1;
    const k = (dx * dir.x + dy * dir.y) / n;
    if (!mejor || k > mejor.k) mejor = { v, k };
  }
  return mejor!.v;
}

export interface OpcionesModoEscenario {
  /** El terreno abierto (`EscenarioMundo.id`): «Mis escenarios» lista los de este terreno. */
  base: string;
  /** El nombre del terreno para la hoja («Pista de pruebas»). */
  nombreTerreno: string;
  /** El almacén ya abierto (por defecto, `abrirAlmacenEscenarios()`: IndexedDB o la memoria de la pestaña). */
  almacen?: Promise<{ almacen: AlmacenEscenarios; sinGuardar: boolean }>;
  /** Dónde se anota el último abierto (por defecto `localStorage`). */
  claves?: AlmacenClaves | null;
  /** Hora en ISO (pruebas). */
  ahora?: () => string;
  /** «Probar ▶»: el cierre lleva estos elementos (una copia) a la prueba. */
  alProbar?: (elementos: ElementoMundo[]) => void;
  /** Tocar la pestaña «Vía» (o salir por la pestaña). */
  alPestana?: (p: PestanaMundo) => void;
  /** Bajar un archivo (exportar .json). Por defecto, un enlace con un `Blob`. */
  descargar?: (archivo: string, texto: string) => void;
}

/** El estado de «Mis escenarios» que guarda el modo (la hoja es una foto de esto). */
interface EstadoMis {
  carga: boolean;
  filas: EscenarioArmadoGuardado[];
  elegida: string | null;
  menu: string | null;
  renombrando: string | null;
  confirmarBorrar: { id: string; nombre: string } | null;
  aviso: VistaMisEscenarios['aviso'];
}

export class ModoEscenario {
  private _abierto = false;
  private abajo: { x: number; y: number; t: number; id: number; tactil: boolean } | null = null;
  private dedos = new Set<number>();
  /** Un dedo o el ratón que bajó sobre un punto A, B… del empujador elegido: si se mueve, lo arrastra. */
  private presion: { id: number; x: number; y: number; punto: number; movido: boolean } | null = null;
  private ajustando = false;
  private teclado = false;
  private motivo: string | null = null;
  private mis: EstadoMis | null = null;
  private cargando = true;
  private sinGuardar = false;
  /** El abierto ya está en el almacén (uno nuevo no se guarda hasta que cambia algo: «se guarda solo al cambiar algo»). */
  private guardado = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private almacen: AlmacenEscenarios | null = null;
  readonly editor: EditorEscenario;
  /** Se termina de abrir el almacén y el último escenario del terreno. */
  readonly listo: Promise<void>;

  constructor(
    private readonly escena: EscenaParaEscenario,
    private readonly lienzo: HTMLElement,
    readonly ui: ModoEscenarioUI,
    readonly dibujo: DibujoObjetosMundo,
    private readonly opciones: OpcionesModoEscenario,
  ) {
    const ahora = this.ahora();
    this.editor = new EditorEscenario(escenarioArmadoVacio(idEscenarioNuevo(), opciones.base, NOMBRE_ESCENARIO_NUEVO, ahora), () => this.alCambiar());
    lienzo.addEventListener('pointerdown', (e) => this.alBajar(e));
    lienzo.addEventListener('pointermove', (e) => this.alMover(e));
    lienzo.addEventListener('pointerup', (e) => this.alSubir(e));
    lienzo.addEventListener('pointercancel', (e) => {
      this.dedos.delete(e.pointerId);
      this.abajo = null;
    });
    // Bajar sobre un punto A, B… lo toma antes que la cámara (fase de captura en el padre del lienzo, como los puntos del trazo de la vía).
    (lienzo.parentElement ?? lienzo).addEventListener('pointerdown', (e) => this.alBajarEnPunto(e), { capture: true });
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', (e) => this.alMoverPunto(e));
      window.addEventListener('pointerup', (e) => this.alSoltarPunto(e));
      window.addEventListener('pointercancel', (e) => this.alSoltarPunto(e));
      // La pestaña que pierde el foco suelta el punto donde quedó (como los ejes, que vuelven a 0).
      window.addEventListener('blur', () => this.soltarPunto());
    }
    // BL-VR-18: volver a un paso desde la lista del historial (o deshacer y rehacer con los botones) repinta la pista y la hoja enseguida. El historial avisa
    // antes de que el editor ponga su estado: el repintado va en una microtarea, una sola por tanda de avisos.
    this.editor.historial.alCambiar(() => this.refrescarLuego());
    this.listo = this.cargar();
  }

  private ahora(): string {
    return this.opciones.ahora?.() ?? new Date().toISOString();
  }

  get abierto(): boolean {
    return this._abierto;
  }

  // — Almacén —

  private async cargar(): Promise<void> {
    const r = await (this.opciones.almacen ?? abrirAlmacenEscenarios());
    this.almacen = r.almacen;
    this.sinGuardar = r.sinGuardar;
    try {
      const lista = await r.almacen.listarDeTerreno(this.opciones.base);
      const id = escenarioAAbrir(lista, leerUltimoAbierto(this.opciones.base, this.opciones.claves));
      const e = id ? lista.find((x) => x.id === id) : undefined;
      if (e) {
        this.editor.reemplazar(e);
        this.guardado = true;
      }
    } catch {
      // Si la lista no se lee, queda el escenario nuevo: se guarda al cambiar algo.
    }
    this.cargando = false;
    this.dibujo.dibujar(this.editor.elementos, null);
    this.refrescar();
  }

  /** Un cambio del editor: se redibuja y se guarda un momento después. */
  private alCambiar(): void {
    this.motivo = null;
    this.dibujo.dibujar(this.editor.elementos, this.editor.elegido, this.editor.puntoElegido);
    this.programarGuardado();
  }

  private programarGuardado(): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      void this.guardarAhora();
    }, ESPERA_GUARDAR_MS);
  }

  /** Escribe ya el escenario abierto (lo que esperaba el temporizador). */
  async guardarAhora(): Promise<void> {
    if (this.temporizador) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
    const a = this.almacen ?? (await this.listo.then(() => this.almacen));
    if (!a) return;
    let e = this.editor.escenario;
    if (!this.guardado) {
      // Uno nuevo toma un nombre libre en el terreno al guardarse por primera vez.
      const lista = await a.listarDeTerreno(this.opciones.base);
      const nombre = nombreEscenarioLibre(lista, this.opciones.base, e.nombre);
      if (nombre !== e.nombre) {
        this.editor.fijarNombre(nombre);
        e = this.editor.escenario;
      }
    }
    const r = await a.guardar(e);
    if (r.ok) {
      this.guardado = true;
      fijarUltimoAbierto(this.opciones.base, e.id, this.opciones.claves);
      if (this.mis) await this.recargarLista();
    } else this.motivo = `No se pudo guardar: ${r.motivo}`;
    this.refrescar();
  }

  // — Abrir y cerrar —

  abrir(): void {
    this._abierto = true;
    this.ui.mostrar(true);
    this.dibujo.mostrar(true);
    this.dibujo.dibujar(this.editor.elementos, this.editor.elegido, this.editor.puntoElegido);
    this.encuadrar();
    this.refrescar();
  }

  cerrar(): void {
    this.soltarPunto();
    this._abierto = false;
    this.editor.elegirHerramienta(null);
    this.editor.soltar();
    this.ajustando = false;
    this.mis = null;
    this.dibujo.mostrarFantasma(null);
    this.dibujo.marcar(null);
    this.ui.fijarPuntos([], null);
    this.ui.mostrar(false);
    if (this.temporizador) void this.guardarAhora();
  }

  /** Esc: cierra lo de más arriba — Mis escenarios, la hoja Ajustar, la ficha, lo elegido. false si no había nada (el cierre sale al taller). */
  subirNivel(): boolean {
    if (!this._abierto) return false;
    if (this.mis) this.mis = null;
    else if (this.ajustando) this.ajustando = false;
    else if (this.editor.herramienta) this.editor.elegirHerramienta(null);
    else if (this.editor.elegido) this.editor.soltar();
    else return false;
    this.refrescar();
    return true;
  }

  /** La cámara mira los objetos (o 12 m alrededor del origen sin objetos). */
  encuadrar(): void {
    const c = this.dibujo.caja();
    this.escena.enfocar(c.isEmpty() ? new Box3(new Vector3(-6, 0, -6), new Vector3(6, 1, 6)) : c, true, 0);
  }

  /** Una copia de los objetos del escenario abierto para la prueba (D-11). */
  elementosParaPrueba(): ElementoMundo[] {
    return this.editor.elementosParaPrueba();
  }

  // — Puntero —

  private enSuelo(e: { clientX: number; clientY: number }): Vec3 | null {
    const p = this.escena.raycastSuelo(e.clientX, e.clientY);
    return p ? [p.x, p.y, p.z] : null;
  }

  /** El punto A, B… del empujador elegido bajo `(x, y)`, o null. */
  puntoEn(x: number, y: number): number | null {
    const r = this.editor.elegidoElemento?.recorrido;
    if (!r) return null;
    let mejor: { i: number; d: number } | null = null;
    r.puntos.forEach((p, i) => {
      const s = this.escena.aPantalla([p[0], 0.04, p[2]]);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= RADIO_TOQUE_OBJETO_PX && (!mejor || d < mejor.d)) mejor = { i, d };
    });
    return (mejor as { i: number } | null)?.i ?? null;
  }

  private alBajarEnPunto(e: PointerEvent): void {
    if (!this._abierto || e.target !== this.lienzo) return;
    if (this.presion) {
      this.soltarPunto();
      return;
    }
    const i = this.puntoEn(e.clientX, e.clientY);
    if (i === null) return;
    e.stopPropagation();
    e.preventDefault();
    this.presion = { id: e.pointerId, x: e.clientX, y: e.clientY, punto: i, movido: false };
    this.editor.elegirPunto(i);
    this.refrescar();
  }

  private alMoverPunto(e: PointerEvent): void {
    const pr = this.presion;
    if (!pr || pr.id !== e.pointerId) return;
    if (!pr.movido && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) <= TOQUE_MAX_PX) return;
    const p = this.enSuelo(e);
    if (!p) return;
    pr.movido = true;
    const antes = this.editor.elegidoElemento?.recorrido?.puntos[pr.punto];
    // Un arrastre deja un solo paso de deshacer por celda nueva (la grilla de 0,5 m).
    if (antes && (Math.round(p[0] / PASO_MOVER_OBJETO_M) * PASO_MOVER_OBJETO_M !== antes[0] || Math.round(p[2] / PASO_MOVER_OBJETO_M) * PASO_MOVER_OBJETO_M !== antes[2])) {
      this.editor.moverPunto(pr.punto, p);
      this.refrescar();
    }
  }

  private alSoltarPunto(e: PointerEvent): void {
    if (!this.presion || this.presion.id !== e.pointerId) return;
    this.soltarPunto();
  }

  /** Suelta el punto que se arrastraba (dedo que sube o sale, pestaña sin foco, segundo dedo): queda donde está. */
  soltarPunto(): void {
    if (!this.presion) return;
    this.presion = null;
    // BL-VR-18: soltar cierra el arrastre: dos arrastres seguidos del mismo punto son dos pasos, aunque no pase la ventana de tiempo.
    this.editor.cerrarArrastre();
    this.dedos.clear();
    this.abajo = null;
    this.refrescar();
  }

  private alBajar(e: PointerEvent): void {
    if (!this._abierto) return;
    this.dedos.add(e.pointerId);
    this.abajo = this.dedos.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, tactil: e.pointerType !== 'mouse' } : null;
  }

  private alMover(e: PointerEvent): void {
    if (!this._abierto) return;
    // Con el ratón, el fantasma sigue al cursor sin apretar; con el dedo, solo al tocar (un arrastre mueve la cámara).
    if (e.pointerType === 'mouse' && e.buttons === 0 && this.editor.herramienta && this.editor.herramienta !== 'quitar') {
      this.editor.apuntar(this.enSuelo(e));
      this.refrescar();
    }
  }

  private alSubir(e: PointerEvent): void {
    const a = this.abajo;
    this.dedos.delete(e.pointerId);
    this.abajo = null;
    if (!this._abierto || !a || a.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > TOQUE_MAX_PX || performance.now() - a.t > TOQUE_MAX_MS) return;
    this.tocar(e.clientX, e.clientY, a.tactil);
  }

  /**
   * Un toque o clic en `(x, y)` de la pantalla. Con una ficha: con el ratón coloca de una vez; con el dedo pone el fantasma y la hoja espera «Colocar».
   * Con Quitar: quita el objeto tocado. Sin herramienta: elige el objeto tocado (o suelta, si toca el vacío).
   */
  tocar(x: number, y: number, tactil: boolean): void {
    this.teclado = false;
    const ed = this.editor;
    const h = ed.herramienta;
    if (this.mis) {
      this.mis = null;
      this.refrescar();
      return;
    }
    if (h && h !== 'quitar') {
      const p = this.escena.raycastSuelo(x, y);
      if (!p) return;
      ed.apuntar([p.x, p.y, p.z]);
      if (!tactil) this.resultado(ed.colocar());
    } else {
      const id = objetoEnPantalla(ed.elementos, x, y, (q) => this.escena.aPantalla(q));
      if (h === 'quitar') {
        if (id) this.resultado(ed.quitar(id));
      } else {
        ed.elegir(id);
        if (!id) this.ajustando = false;
      }
    }
    this.refrescar();
  }

  private resultado(r: { ok: true } | { ok: false; motivo: string }): void {
    this.motivo = r.ok ? null : r.motivo;
  }

  // — Botones de la paleta, las hojas y la barra del objeto —

  boton(nombre: string, id?: string): void {
    const ed = this.editor;
    const e = ed.elegidoElemento;
    const k = nombre.endsWith('-mas') ? 1 : -1;
    if (nombre.startsWith('elegir-') && nombre !== 'elegir-escenario') {
      const f = nombre.slice(7) as FichaObjeto | 'quitar';
      ed.elegirHerramienta(f);
      this.ajustando = false;
    } else if (nombre.startsWith('forma-')) this.resultado(ed.ajustar({ forma: nombre.slice(6) as AjusteElemento['forma'] }));
    else if (nombre === 'masa-mas' || nombre === 'masa-menos') {
      const m = e?.masaKg ?? 1;
      const paso = m < 1 || (m === 1 && k < 0) ? 0.1 : m < 10 || (m === 10 && k < 0) ? 1 : m < 100 || (m === 100 && k < 0) ? 5 : 50;
      this.resultado(ed.ajustar({ masaKg: m + k * paso }));
    } else if (nombre === 'lado-mas' || nombre === 'lado-menos') this.resultado(ed.ajustar({ ladoM: Math.max(RANGO_LADO_M.min, (e?.medidas[0] ?? 0.5) + k * 0.1) }));
    else if (nombre === 'largo-mas' || nombre === 'largo-menos') this.resultado(ed.ajustar({ largoM: (e?.medidas[2] ?? 4) + k * PASO_MOVER_OBJETO_M }));
    else
      switch (nombre) {
        case 'colocar':
          this.resultado(ed.colocar());
          break;
        case 'girar-mas':
        case 'girar-menos':
          this.resultado(ed.girar(k as 1 | -1));
          break;
        case 'ajustar':
          this.ajustando = !this.ajustando;
          break;
        case 'duplicar':
          this.resultado(ed.duplicar());
          break;
        case 'quitar':
          this.resultado(ed.quitar());
          this.ajustando = false;
          break;
        case 'sentido':
          this.resultado(ed.ajustar({ sentido: (e?.cinta?.velocidadMs ?? 1) < 0 ? 1 : -1 }));
          break;
        case 'vaiven':
          this.resultado(ed.ajustar({ vaiven: !e?.recorrido?.vaiven }));
          break;
        case 'punto-mas':
          this.resultado(ed.anadirPunto());
          break;
        case 'punto-quitar':
          this.resultado(ed.quitarPunto());
          break;
        case 'deshacer':
          ed.deshacer();
          break;
        case 'rehacer':
          ed.rehacer();
          break;
        default:
          void this.botonMis(nombre, id);
          return;
      }
    this.refrescar();
  }

  /** Una barra de la hoja Ajustar. */
  ajuste(a: AjusteElemento): void {
    this.resultado(this.editor.ajustar(a));
    this.refrescar();
  }

  // — Mis escenarios —

  /** Abre o cierra la hoja «Mis escenarios» (tocar el nombre en la barra). */
  async alternarEscenarios(): Promise<void> {
    if (this.mis) {
      this.mis = null;
      this.refrescar();
      return;
    }
    this.mis = { carga: true, filas: [], elegida: null, menu: null, renombrando: null, confirmarBorrar: null, aviso: null };
    this.refrescar();
    await this.listo;
    await this.recargarLista();
    if (this.mis) this.mis.elegida = this.editor.escenario.id;
    this.refrescar();
  }

  private async recargarLista(): Promise<void> {
    if (!this.mis || !this.almacen) return;
    try {
      this.mis.filas = await this.almacen.listarDeTerreno(this.opciones.base);
    } catch {
      this.mis.filas = [];
      this.mis.aviso = { texto: 'No se pudo leer la lista de escenarios de este navegador.', clase: 'worse' };
    }
    this.mis.carga = false;
    if (this.mis.elegida && !this.mis.filas.some((f) => f.id === this.mis!.elegida)) this.mis.elegida = this.mis.filas[0]?.id ?? null;
  }

  private abrirEscenario(e: EscenarioArmadoGuardado): void {
    if (this.temporizador) void this.guardarAhora();
    this.editor.reemplazar(e);
    this.guardado = true;
    this.ajustando = false;
    fijarUltimoAbierto(this.opciones.base, e.id, this.opciones.claves);
    this.dibujo.dibujar(e.elementos, null);
    this.encuadrar();
  }

  private async botonMis(nombre: string, id?: string): Promise<void> {
    const m = this.mis;
    const a = this.almacen;
    if (!m || !a) return;
    switch (nombre) {
      case 'elegir-escenario':
        m.elegida = id ?? null;
        m.menu = null;
        break;
      case 'menu':
        m.menu = m.menu === id ? null : (id ?? null);
        break;
      case 'abrir': {
        const e = m.filas.find((f) => f.id === m.elegida);
        if (e) {
          this.abrirEscenario(e);
          this.mis = null;
        }
        break;
      }
      case 'nuevo': {
        if (this.temporizador) await this.guardarAhora();
        const nombreNuevo = nombreEscenarioLibre(m.filas, this.opciones.base, NOMBRE_ESCENARIO_NUEVO);
        const e = escenarioArmadoVacio(idEscenarioNuevo(), this.opciones.base, nombreNuevo, this.ahora());
        await a.guardar(e);
        this.abrirEscenario(e);
        this.mis = null;
        break;
      }
      case 'renombrar':
        m.renombrando = id ?? null;
        m.menu = null;
        break;
      case 'renombrar-cancelar':
        m.renombrando = null;
        break;
      case 'duplicar-escenario': {
        const e = m.filas.find((f) => f.id === id);
        m.menu = null;
        if (!e) break;
        const copia: EscenarioArmadoGuardado = { ...structuredClone(e), id: idEscenarioNuevo(), nombre: nombreEscenarioLibre(m.filas, this.opciones.base, e.nombre), creado: this.ahora() };
        await a.guardar(copia);
        m.elegida = copia.id;
        await this.recargarLista();
        break;
      }
      case 'borrar': {
        const e = m.filas.find((f) => f.id === id);
        m.menu = null;
        if (e) m.confirmarBorrar = { id: e.id, nombre: e.nombre };
        break;
      }
      case 'borrar-cancelar':
        m.confirmarBorrar = null;
        break;
      case 'borrar-si': {
        const borrar = m.confirmarBorrar?.id;
        m.confirmarBorrar = null;
        if (!borrar) break;
        await a.borrar(borrar);
        await this.recargarLista();
        if (borrar === this.editor.escenario.id) {
          // Se borró el abierto: se abre el siguiente, o uno nuevo vacío (que no se guarda hasta cambiar algo).
          const sig = m.filas[0];
          if (sig) this.abrirEscenario(sig);
          else {
            this.editor.reemplazar(escenarioArmadoVacio(idEscenarioNuevo(), this.opciones.base, NOMBRE_ESCENARIO_NUEVO, this.ahora()));
            this.guardado = false;
            fijarUltimoAbierto(this.opciones.base, null, this.opciones.claves);
            this.dibujo.dibujar([], null);
          }
        }
        break;
      }
      case 'exportar': {
        const elegida = m.elegida ?? this.editor.escenario.id;
        if (elegida === this.editor.escenario.id && this.temporizador) await this.guardarAhora();
        const x = await a.exportar(elegida);
        if (x) (this.opciones.descargar ?? descargarArchivo)(x.archivo, x.texto);
        break;
      }
    }
    this.refrescar();
  }

  /** Importa un .json sobre el terreno abierto (ES11): entra como uno nuevo, se abre y la hoja dice lo que entró y lo que no. */
  async importar(texto: string): Promise<void> {
    await this.listo;
    if (!this.almacen) return;
    if (!this.mis) this.mis = { carga: false, filas: [], elegida: null, menu: null, renombrando: null, confirmarBorrar: null, aviso: null };
    const r = await this.almacen.importar(texto, this.opciones.base);
    if (!r.ok) this.mis.aviso = { texto: textoNoImportado(r.motivo), clase: 'worse' };
    else {
      this.mis.aviso = r.descartados.length ? { texto: textoImportado(r.escenario.nombre, r.escenario.elementos.length, r.descartados), clase: 'warn' } : null;
      this.abrirEscenario(r.escenario);
      this.mis.elegida = r.escenario.id;
    }
    await this.recargarLista();
    this.refrescar();
  }

  /** Cambia el nombre de un escenario (Intro en el campo). Un nombre vacío no cambia nada. */
  async renombrar(id: string, nombre: string): Promise<void> {
    if (!this.mis || this.mis.renombrando !== id || !this.almacen) return;
    this.mis.renombrando = null;
    if (id === this.editor.escenario.id && !this.guardado) {
      if (nombre.trim()) this.editor.fijarNombre(nombre.trim().slice(0, 40));
      this.refrescar();
      return;
    }
    const r = await this.almacen.renombrar(id, nombre);
    if (r.ok && id === this.editor.escenario.id) this.editor.fijarNombre(r.escenario.nombre);
    if (!r.ok) this.mis.aviso = { texto: `No se cambió el nombre: ${r.motivo}.`, clase: 'warn' };
    await this.recargarLista();
    this.refrescar();
  }

  // — Teclado y botones abstractos (una vez por cuadro) —

  /**
   * Las acciones de la tabla de la vía (`fijarModoVia`): ] y [ pasan de objeto, R gira 15°, Supr quita, Intro coloca, Ctrl+Z / Ctrl+Y deshacen.
   * Si la entrada mapea las del taller F9 en este modo (pedido), también: Tab y Mayús + Tab pasan de objeto y las flechas mueven 0,5 m.
   */
  procesar(a: AccionesEntrada, dt: number): void {
    if (!this._abierto || this.mis) return;
    const p = a.pulsados;
    const ed = this.editor;
    let cambio = false;
    const si = (b: BotonEntrada, f: () => unknown) => {
      if (p[b]) {
        f();
        cambio = true;
        this.teclado = true;
      }
    };
    si('siguientePunto', () => ed.siguiente(1));
    si('asaSiguiente', () => ed.siguiente(1));
    si('anteriorPunto', () => ed.siguiente(-1));
    si('asaAnterior', () => ed.siguiente(-1));
    si('viaGirar', () => this.resultado(ed.girar(1)));
    si('rotarInverso', () => this.resultado(ed.girar(-1)));
    si('viaQuitar', () => this.resultado(ed.quitar()));
    si('viaColocarTramo', () => (ed.herramienta && ed.herramienta !== 'quitar' ? this.resultado(ed.colocar()) : (this.ajustando = !!ed.elegido)));
    si('deshacer', () => ed.deshacer());
    si('rehacer', () => ed.rehacer());
    const e = ed.elegidoElemento;
    if (e) {
      const dirs: [BotonEntrada, { x: number; y: number }][] = [
        ['gizmoDerecha', { x: 1, y: 0 }],
        ['gizmoIzquierda', { x: -1, y: 0 }],
        ['gizmoArriba', { x: 0, y: -1 }],
        ['gizmoAbajo', { x: 0, y: 1 }],
      ];
      for (const [b, dir] of dirs) {
        si(b, () => {
          const v = ejeDePantalla(dir, e.posicion, (q) => this.escena.aPantalla(q));
          this.resultado(ed.mover([v[0] * PASO_MOVER_OBJETO_M, 0, v[2] * PASO_MOVER_OBJETO_M]));
        });
      }
    } else this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    if (p.verTodo || p.enfocar) this.encuadrar();
    if (cambio) this.refrescar();
  }

  /** La foto de ahora para la pantalla. */
  vista(): VistaModoEscenario {
    const ed = this.editor;
    const c = ed.cifras();
    const m = this.mis;
    return {
      estado: ed.estado,
      herramienta: ed.herramienta,
      nombre: ed.escenario.nombre,
      sinGuardar: this.sinGuardar,
      cargando: this.cargando,
      elegido: ed.elegidoElemento ?? null,
      ajustando: this.ajustando && !!ed.elegido,
      puntoElegido: ed.puntoElegido,
      fantasma: ed.fantasma(),
      antes: c.antes,
      despues: c.despues,
      puedeDeshacer: ed.puedeDeshacer,
      puedeRehacer: ed.puedeRehacer,
      teclado: this.teclado,
      motivo: this.motivo,
      misEscenarios: m
        ? {
            estado: m.carga ? 'carga' : m.filas.length ? 'lleno' : 'vacio',
            terreno: this.opciones.nombreTerreno,
            filas: m.filas.map((f) => ({ id: f.id, nombre: f.nombre, objetos: f.elementos.length, actualizado: f.actualizado })),
            abierto: this.guardado ? ed.escenario.id : null,
            elegida: m.elegida,
            menu: m.menu,
            renombrando: m.renombrando,
            confirmarBorrar: m.confirmarBorrar,
            aviso: m.aviso,
            sinGuardar: this.sinGuardar,
            ahoraIso: this.ahora(),
          }
        : null,
    };
  }

  /** Redibuja el fantasma, la marca del elegido, los puntos A, B… y la pantalla. */
  private refrescoPendiente = false;

  /** Repinta en la próxima microtarea (una vez aunque lleguen varios avisos seguidos). */
  private refrescarLuego(): void {
    if (this.refrescoPendiente) return;
    this.refrescoPendiente = true;
    queueMicrotask(() => {
      this.refrescoPendiente = false;
      this.refrescar();
    });
  }

  refrescar(): void {
    if (!this._abierto) return;
    const ed = this.editor;
    this.dibujo.mostrarFantasma(ed.fantasma());
    this.dibujo.dibujar(ed.elementos, ed.elegido, ed.puntoElegido);
    const r = ed.elegidoElemento?.recorrido;
    this.ui.fijarPuntos(r ? r.puntos.map((p) => [p[0], 0.04, p[2]] as [number, number, number]) : [], ed.puntoElegido);
    this.ui.pintar(this.vista());
    this.cuadro();
  }

  /** Cada cuadro: los puntos A, B… siguen a la cámara. */
  cuadro(): void {
    if (this._abierto) this.ui.moverPuntos((p) => this.escena.aPantalla(p));
  }
}

/** Baja un archivo de texto con un enlace a un `Blob` (exportar .json). */
export function descargarArchivo(archivo: string, texto: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = archivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lo que pide `montarModoEscenario`: la raíz de la interfaz (con `.bl-barra`, `.bl-paleta` y `.bl-hojas`), la escena y el lienzo, y las opciones. */
export interface MontajeModoEscenario extends OpcionesModoEscenario {
  raiz: HTMLElement;
  /** La escena de Three donde se dibujan los objetos. */
  scene: import('three').Object3D;
  escena: EscenaParaEscenario;
  lienzo: HTMLElement;
}

/**
 * Monta el modo «Escenario» (la llama el cierre de F12 con `?f12`): la pantalla, el dibujo y el modo, con «Mis escenarios» del terreno `base`.
 * Devuelve el modo: `abrir()`/`cerrar()` al tocar las pestañas, `procesar(a, dt)` y `cuadro()` en cada cuadro mientras esté abierto, `subirNivel()` con Esc,
 * `elementosParaPrueba()` al probar. El dibujo de los objetos queda en la escena aunque el modo esté cerrado (se ven en el taller del mundo).
 */
export function montarModoEscenario(m: MontajeModoEscenario): ModoEscenario {
  let modo: ModoEscenario | null = null;
  const acciones: AccionesModoEscenario = {
    boton: (n, id) => modo?.boton(n, id),
    ajuste: (a) => modo?.ajuste(a),
    escenarios: () => void modo?.alternarEscenarios(),
    importar: (texto) => void modo?.importar(texto),
    renombrar: (id, nombre) => void modo?.renombrar(id, nombre),
    probar: () => {
      if (!modo) return;
      void modo.guardarAhora();
      m.alProbar?.(modo.elementosParaPrueba());
    },
    pestana: (p) => m.alPestana?.(p),
  };
  const ui = new ModoEscenarioUI(m.raiz, acciones);
  const dibujo = new DibujoObjetosMundo(m.scene);
  modo = new ModoEscenario(m.escena, m.lienzo, ui, dibujo, m);
  return modo;
}
