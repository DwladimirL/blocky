// Nodo `interfaz-informacion` · selección amplia en pantalla (F10, BL-T10-SELECCION; `Seleccion.md` v3 S12, S14 y S16, D-93).
// - El gesto de la caja (marquee): con ratón, Mayús + arrastrar en vacío (o arrastrar tras «Por caja» / B); con el dedo, mantener en vacío
//   `TOQUE_LARGO_MS` y arrastrar (o arrastrar tras «Por caja»). Un dedo que se mueve antes sigue orbitando la cámara: no pelean.
// - El menú del vacío: mantener el dedo en vacío sin arrastrar, clic derecho en vacío o la tecla Menú / Mayús + F10 (Elegir todo · Por caja · Pegar).
// - Pegar varias piezas: el fantasma sigue al ratón por la superficie; un clic o un toque lo pone. Intro (`colocar`) y Esc (`subirNivel`) llegan por la
//   entrada como acciones abstractas: los oye `src/main.ts`, que llama a `colocarPegar` y `cancelarTodo`. Esta capa no lee teclas, salvo dentro de su menú.
// `GestoCaja` es la máquina de estados, pura (se prueba en Node). `SeleccionEnPantalla` la conecta al DOM y dibuja la caja, el aro y el menú.
// Esta capa no cambia el vehículo: avisa (oyentes) y el editor (`src/editor/seleccion.ts`) elige o pega. Todo con teclado y con toque.
import { TOQUE_LARGO_MS } from '../contratos/seleccion';
import { escapar } from './cifras';
import './caja-seleccion.css';

/** Cuánto puede moverse el puntero (px) sin dejar de ser un toque o un «mantener quieto» (`Seleccion.md`: 8 px). */
export const MOVIMIENTO_QUIETO_PX = 8;

export type TipoPuntero = 'mouse' | 'touch' | 'pen';

/** Un rectángulo en pantalla (px CSS), de esquina a esquina opuesta, como lo pide `CajaSeleccion` en pantalla. */
export interface RectPantalla {
  desde: [number, number];
  hasta: [number, number];
}

/** Lo que el gesto avisa. */
export type EventoGestoCaja =
  /** La caja empezó, cambió o terminó (`final`); `sumar`: suma a lo elegido (Mayús con ratón). */
  | { tipo: 'caja'; rect: RectPantalla; final: boolean; sumar: boolean; fuente: TipoPuntero }
  /** Se mantuvo el dedo quieto en vacío: el aro marca dónde (S14); la cámara deja de orbitar con ese dedo. */
  | { tipo: 'mantenido'; x: number; y: number }
  /** Abrir el menú del vacío en este punto (dedo que se soltó quieto tras mantener, o clic derecho). */
  | { tipo: 'menu'; x: number; y: number; fuente: TipoPuntero }
  /** Terminó lo que bloqueaba la cámara o se canceló (segundo dedo, foco perdido, Esc): quitar aro y caja. */
  | { tipo: 'fin' };

/** Lo que el gesto necesita saber al bajar un puntero. */
export interface Bajada {
  id: number;
  x: number;
  y: number;
  tipo: TipoPuntero;
  /** 0 principal, 2 derecho. */
  boton: number;
  shift: boolean;
  /** Bajo el puntero no hay pieza ni asa del gizmo. */
  vacio: boolean;
  /** «Por caja» está armado: el próximo arrastre es caja, empiece donde empiece (salvo un asa: lo pide quien llama con `vacio`/`asa`). */
  armada: boolean;
  /** Bajo el puntero hay un asa del gizmo (el gizmo gana siempre). */
  asa?: boolean;
}

type Estado =
  | { fase: 'libre' }
  /** Dedo quieto en vacío, esperando `TOQUE_LARGO_MS`. La cámara aún puede orbitar. */
  | { fase: 'esperando'; id: number; x: number; y: number }
  /** El dedo se mantuvo: si se mueve es caja, si se suelta es el menú. */
  | { fase: 'mantenido'; id: number; x: number; y: number }
  /** Clic derecho en vacío: si se suelta quieto es el menú (si arrastra, la cámara se desplaza). */
  | { fase: 'derecho'; id: number; x: number; y: number }
  | { fase: 'caja'; id: number; x: number; y: number; hx: number; hy: number; sumar: boolean; fuente: TipoPuntero };

/**
 * La máquina de estados de la caja y del menú del vacío. Pura: recibe las bajadas, movimientos y subidas del puntero y el aviso del temporizador
 * (`mantener`), y devuelve si se queda con el puntero (`true`: quien llama corta la propagación para que la cámara y el taller no lo vean).
 */
export class GestoCaja {
  private e: Estado = { fase: 'libre' };

  constructor(private readonly avisar: (ev: EventoGestoCaja) => void) {}

  get fase(): Estado['fase'] {
    return this.e.fase;
  }
  /** Mientras es caja o el dedo se mantuvo, la cámara no orbita con ese puntero. */
  get bloqueaCamara(): boolean {
    return this.e.fase === 'caja' || this.e.fase === 'mantenido';
  }

  bajar(b: Bajada): boolean {
    if (this.e.fase !== 'libre') {
      // Un segundo dedo (pellizcar, girar con dos) corta lo que hubiera: la cámara es suya.
      this.cancelar();
      return false;
    }
    if (b.asa) return false;
    if (b.tipo === 'mouse') {
      if (b.boton === 2 && b.vacio) {
        this.e = { fase: 'derecho', id: b.id, x: b.x, y: b.y };
        return false;
      }
      if (b.boton !== 0 || !((b.shift && b.vacio) || b.armada)) return false;
      this.e = { fase: 'caja', id: b.id, x: b.x, y: b.y, hx: b.x, hy: b.y, sumar: b.shift, fuente: 'mouse' };
      this.avisarCaja(false);
      return true;
    }
    if (b.armada) {
      this.e = { fase: 'caja', id: b.id, x: b.x, y: b.y, hx: b.x, hy: b.y, sumar: false, fuente: b.tipo };
      this.avisarCaja(false);
      return true;
    }
    if (!b.vacio) return false;
    this.e = { fase: 'esperando', id: b.id, x: b.x, y: b.y };
    return false;
  }

  /** El temporizador de `TOQUE_LARGO_MS` venció para este puntero: si sigue quieto, se mantuvo. */
  mantener(id: number): void {
    if (this.e.fase !== 'esperando' || this.e.id !== id) return;
    this.e = { fase: 'mantenido', id, x: this.e.x, y: this.e.y };
    this.avisar({ tipo: 'mantenido', x: this.e.x, y: this.e.y });
  }

  mover(id: number, x: number, y: number): boolean {
    const e = this.e;
    if (e.fase === 'libre' || e.id !== id) return false;
    const lejos = Math.hypot(x - e.x, y - e.y) > MOVIMIENTO_QUIETO_PX;
    switch (e.fase) {
      case 'esperando':
        // Se movió antes de tiempo: orbita la cámara, como siempre.
        if (lejos) this.e = { fase: 'libre' };
        return false;
      case 'derecho':
        if (lejos) this.e = { fase: 'libre' };
        return false;
      case 'mantenido':
        if (!lejos) return true;
        this.e = { fase: 'caja', id, x: e.x, y: e.y, hx: x, hy: y, sumar: false, fuente: 'touch' };
        this.avisarCaja(false);
        return true;
      case 'caja':
        e.hx = x;
        e.hy = y;
        this.avisarCaja(false);
        return true;
    }
  }

  subir(id: number, x: number, y: number, tipo: TipoPuntero = 'touch'): boolean {
    const e = this.e;
    if (e.fase === 'libre' || e.id !== id) return false;
    this.e = { fase: 'libre' };
    switch (e.fase) {
      case 'esperando':
        return false;
      case 'derecho':
        if (Math.hypot(x - e.x, y - e.y) <= MOVIMIENTO_QUIETO_PX) this.avisar({ tipo: 'menu', x: e.x, y: e.y, fuente: 'mouse' });
        return false;
      case 'mantenido':
        this.avisar({ tipo: 'menu', x: e.x, y: e.y, fuente: tipo });
        this.avisar({ tipo: 'fin' });
        return true;
      case 'caja':
        e.hx = x;
        e.hy = y;
        this.avisar({ tipo: 'caja', rect: { desde: [e.x, e.y], hasta: [x, y] }, final: true, sumar: e.sumar, fuente: e.fuente });
        this.avisar({ tipo: 'fin' });
        return true;
    }
  }

  /** Dedo fuera, foco perdido, otro dedo o Esc: nada queda a medias y la cámara vuelve. */
  cancelar(): void {
    const habia = this.e.fase === 'caja' || this.e.fase === 'mantenido';
    this.e = { fase: 'libre' };
    if (habia) this.avisar({ tipo: 'fin' });
  }

  private avisarCaja(final: boolean): void {
    const e = this.e;
    if (e.fase !== 'caja') return;
    this.avisar({ tipo: 'caja', rect: { desde: [e.x, e.y], hasta: [e.hx, e.hy] }, final, sumar: e.sumar, fuente: e.fuente });
  }
}

/** La envolvente convexa de unos puntos de la pantalla (cadena monótona), en orden. Pura. */
export function envolvente(puntos: readonly [number, number][]): [number, number][] {
  const p = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cruz = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const abajo: [number, number][] = [];
  for (const q of p) {
    while (abajo.length >= 2 && cruz(abajo[abajo.length - 2]!, abajo[abajo.length - 1]!, q) <= 0) abajo.pop();
    abajo.push(q);
  }
  const arriba: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (arriba.length >= 2 && cruz(arriba[arriba.length - 2]!, arriba[arriba.length - 1]!, q) <= 0) arriba.pop();
    arriba.push(q);
  }
  return [...abajo.slice(0, -1), ...arriba.slice(0, -1)];
}

/**
 * ¿Se cruza la silueta de una pieza (sus esquinas proyectadas: se usa su envolvente) con el rectángulo de la caja? Bordes incluidos: «lo que toca», no solo
 * lo que encierra (S12). Prueba de ejes separadores entre un polígono convexo y un rectángulo alineado. Pura.
 */
export function siluetaTocaRect(esquinas: readonly [number, number][], r: RectPantalla): boolean {
  const x0 = Math.min(r.desde[0], r.hasta[0]);
  const x1 = Math.max(r.desde[0], r.hasta[0]);
  const y0 = Math.min(r.desde[1], r.hasta[1]);
  const y1 = Math.max(r.desde[1], r.hasta[1]);
  const h = envolvente(esquinas);
  if (h.length === 0) return false;
  const xs = h.map((q) => q[0]);
  const ys = h.map((q) => q[1]);
  if (Math.max(...xs) < x0 || Math.min(...xs) > x1 || Math.max(...ys) < y0 || Math.min(...ys) > y1) return false;
  const rect: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!;
    const b = h[(i + 1) % h.length]!;
    const nx = b[1] - a[1];
    const ny = a[0] - b[0];
    if (nx === 0 && ny === 0) continue;
    const proy = (q: [number, number]) => q[0] * nx + q[1] * ny;
    const ph = h.map(proy);
    const pr = rect.map(proy);
    if (Math.max(...ph) < Math.min(...pr) || Math.min(...ph) > Math.max(...pr)) return false;
  }
  return true;
}

/** Las filas del menú del vacío (S14), en orden. Pegar solo con algo copiado. */
export type FilaMenuVacio = 'elegirTodo' | 'elegirCaja' | 'pegar';

/** El HTML del menú del vacío: filas de 48 px; las teclas solo con ratón o teclado (con el dedo no se muestran). Puro. */
export function htmlMenuVacio(o: { copia: string | null; conTeclas: boolean; hayPiezas: boolean }): string {
  const fila = (id: FilaMenuVacio, icono: string, nombre: string, tecla: string, apagada: string | null) =>
    `<button type="button" role="menuitem" class="bl-menu-vacio__fila" data-fila="${id}" data-prueba="menu-vacio-${id}"${apagada ? ` aria-disabled="true" title="${escapar(apagada)}"` : ''}><span class="bl-menu-vacio__icono" aria-hidden="true">${icono}</span><span class="bl-menu-vacio__nombre">${escapar(nombre)}</span>${o.conTeclas ? `<kbd class="bl-menu-vacio__tecla">${tecla}</kbd>` : ''}</button>`;
  const sinPiezas = o.hayPiezas ? null : 'No hay piezas que elegir.';
  return [
    fila('elegirTodo', '▣', 'Elegir todo', 'Ctrl A', sinPiezas),
    fila('elegirCaja', '⬚', 'Elegir por caja', 'Mayús', sinPiezas),
    o.copia ? fila('pegar', '⎗', `Pegar «${o.copia}»`, 'Ctrl V', null) : '',
  ].join('');
}

/**
 * BL-T11-DEUDA (S12): las marcas de lo que la caja toca mientras se arrastra: un contorno discontinuo por pieza (la envolvente de su silueta en pantalla),
 * como polígonos de un SVG que cubre la ventana. Puro.
 */
export function svgMarcasCaja(siluetas: readonly (readonly [number, number][])[]): string {
  return siluetas
    .map((s) => envolvente(s))
    .filter((h) => h.length >= 2)
    .map((h) => `<polygon class="bl-caja-sel__marca" data-prueba="caja-marca" points="${h.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(' ')}" />`)
    .join('');
}

/** El texto de la placa de la caja mientras se arrastra (S12). */
export function textoPlacaCaja(n: number): string {
  return `Caja · ${n} pieza${n === 1 ? '' : 's'}`;
}

/** Lo que `SeleccionEnPantalla` pregunta y avisa (lo engancha `src/main.ts`). */
export interface OyentesSeleccionPantalla {
  /** ¿Está el taller a la vista y sin otra cosa que tome el puntero (prueba, Vía, colocar una pieza, montar)? */
  activo(): boolean;
  /** Bajo este punto: ¿hay una pieza?, ¿hay un asa del gizmo? */
  bajo(x: number, y: number): { pieza: boolean; asa: boolean };
  /** ¿Cuántas piezas toca esta caja? (para la placa mientras se arrastra) */
  contar(rect: RectPantalla): number;
  /**
   * BL-T11-DEUDA (S12): la silueta en pantalla (esquinas proyectadas) de cada pieza que toca esta caja, para marcarlas con contorno mientras se arrastra.
   * Si está, la placa cuenta estas (y `contar` no se llama).
   */
  siluetas?(rect: RectPantalla): [number, number][][];
  /** La caja terminó: elegir lo que toca. */
  elegirCaja(rect: RectPantalla, sumar: boolean): void;
  /** Una fila del menú del vacío. */
  menu(fila: FilaMenuVacio): void;
  /** ¿Qué hay copiado (su nombre corto) y hay piezas? Para armar el menú. */
  estadoMenu(): { copia: string | null; hayPiezas: boolean };
  /** La cámara del taller deja de orbitar (true) o vuelve (false). */
  bloquearCamara(si: boolean): void;
  /** Pegando: el fantasma sigue este punto. */
  previaPegar(x: number, y: number): void;
  /** Pegando: ponerlo aquí (null: donde está el fantasma, con Intro). */
  colocarPegar(x: number | null, y: number | null): void;
  /** Pegando: dejarlo (Esc, cambio de modo). */
  cancelarPegar(): void;
}

/**
 * La selección amplia en pantalla: la caja (`.bl-caja-sel`), el aro de mantener, el menú del vacío (`.bl-menu-vacio`) y el modo pegar. Escucha el puntero
 * en la fase de captura de la ventana (como el gizmo) para que la cámara y el taller no vean lo que es suyo.
 */
export class SeleccionEnPantalla {
  readonly gesto: GestoCaja;
  private readonly cajaEl: HTMLElement;
  private readonly placaEl: HTMLElement;
  /** BL-T11-DEUDA (S12): el SVG con el contorno de lo que la caja toca. */
  private readonly marcasEl: SVGSVGElement;
  private readonly aroEl: HTMLElement;
  readonly menuEl: HTMLElement;
  private armada = false;
  private pegando = false;
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  /** El puntero que bajó en modo pegar (para colocar al soltar quieto). */
  private bajadaPegar: { id: number; x: number; y: number } | null = null;
  private ultimoRaton: { x: number; y: number } | null = null;
  private quitar: (() => void) | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly lienzo: HTMLElement,
    private readonly o: OyentesSeleccionPantalla,
  ) {
    this.gesto = new GestoCaja((ev) => this.alEvento(ev));
    this.cajaEl = document.createElement('div');
    this.cajaEl.className = 'bl-caja-sel';
    this.cajaEl.dataset.prueba = 'caja-seleccion';
    this.cajaEl.hidden = true;
    this.placaEl = document.createElement('div');
    this.placaEl.className = 'bl-caja-sel__placa';
    this.placaEl.dataset.prueba = 'caja-placa';
    this.placaEl.setAttribute('role', 'status');
    this.placaEl.hidden = true;
    this.marcasEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.marcasEl.setAttribute('class', 'bl-caja-sel__marcas');
    this.marcasEl.setAttribute('aria-hidden', 'true');
    this.marcasEl.dataset.prueba = 'caja-marcas';
    this.marcasEl.style.display = 'none';
    this.aroEl = document.createElement('div');
    this.aroEl.className = 'bl-aro-vacio';
    this.aroEl.dataset.prueba = 'aro-vacio';
    this.aroEl.hidden = true;
    this.menuEl = document.createElement('div');
    this.menuEl.className = 'bl-menu-vacio';
    this.menuEl.dataset.prueba = 'menu-vacio';
    this.menuEl.setAttribute('role', 'menu');
    this.menuEl.setAttribute('aria-label', 'Elegir o pegar');
    this.menuEl.hidden = true;
    raiz.append(this.marcasEl, this.cajaEl, this.placaEl, this.aroEl, this.menuEl);
    this.menuEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-fila]');
      if (!b || b.getAttribute('aria-disabled') === 'true') return;
      this.cerrarMenu();
      this.o.menu(b.dataset.fila as FilaMenuVacio);
    });
    this.menuEl.addEventListener('keydown', (e) => this.teclaMenu(e));
    this.menuEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /** «Por caja» está armado (el próximo arrastre es caja). */
  get cajaArmada(): boolean {
    return this.armada;
  }
  get pegandoAhora(): boolean {
    return this.pegando;
  }
  get menuAbierto(): boolean {
    return !this.menuEl.hidden;
  }

  /** «Por caja» (botón, B o la fila del menú): el próximo arrastre dibuja la caja. Otra vez lo desarma. */
  armarCaja(si = !this.armada): void {
    this.armada = si;
    if (si) this.raiz.dataset.cajaArmada = '';
    else delete this.raiz.dataset.cajaArmada;
  }

  /** Entra o sale del modo pegar varias piezas (el fantasma lo dibuja quien oye `previaPegar`). */
  ponerPegando(si: boolean): void {
    this.pegando = si;
    if (si) this.raiz.dataset.pegando = '';
    else delete this.raiz.dataset.pegando;
    if (si) {
      const r = this.lienzo.getBoundingClientRect();
      const p = this.ultimoRaton ?? { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.o.previaPegar(p.x, p.y);
    }
  }

  /** Abre el menú del vacío en un punto (con el teclado, en el centro de la escena y con el foco en la primera fila). */
  abrirMenu(x: number | null, y: number | null, fuente: TipoPuntero | 'teclado'): void {
    const r = this.lienzo.getBoundingClientRect();
    const px = x ?? r.left + r.width / 2;
    const py = y ?? r.top + r.height / 2;
    this.menuEl.innerHTML = htmlMenuVacio({ ...this.o.estadoMenu(), conTeclas: fuente !== 'touch' && fuente !== 'pen' });
    this.menuEl.hidden = false;
    // Dentro de la ventana: si no cabe a la derecha o abajo, se corre.
    const m = this.menuEl.getBoundingClientRect();
    this.menuEl.style.left = `${Math.round(Math.max(8, Math.min(px, window.innerWidth - m.width - 8)))}px`;
    this.menuEl.style.top = `${Math.round(Math.max(8, Math.min(py, window.innerHeight - m.height - 8)))}px`;
    if (fuente === 'teclado' || fuente === 'mouse') this.menuEl.querySelector<HTMLElement>('[data-fila]:not([aria-disabled="true"])')?.focus();
  }

  cerrarMenu(): void {
    if (this.menuEl.hidden) return;
    this.menuEl.hidden = true;
    this.aroEl.hidden = true;
  }

  /** Se sale del taller (prueba, Vía) o pierde el foco: nada queda a medias. */
  cancelarTodo(): void {
    this.gesto.cancelar();
    this.cerrarMenu();
    this.armarCaja(false);
    if (this.pegando) {
      this.ponerPegando(false);
      this.o.cancelarPegar();
    }
  }

  private teclaMenu(e: KeyboardEvent): void {
    const filas = [...this.menuEl.querySelectorAll<HTMLElement>('[data-fila]:not([aria-disabled="true"])')];
    const i = filas.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.cerrarMenu();
      this.lienzo.focus?.();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length;
      filas[j]?.focus();
      return;
    }
    // Las demás teclas (Intro, espacio) las maneja el botón; ninguna llega al taller.
    e.stopPropagation();
  }

  private alEvento(ev: EventoGestoCaja): void {
    switch (ev.tipo) {
      case 'mantenido':
        this.aroEl.style.left = `${ev.x}px`;
        this.aroEl.style.top = `${ev.y}px`;
        this.aroEl.hidden = false;
        this.o.bloquearCamara(true);
        return;
      case 'caja': {
        const [x0, y0] = ev.rect.desde;
        const [x1, y1] = ev.rect.hasta;
        const izq = Math.min(x0, x1);
        const arr = Math.min(y0, y1);
        this.aroEl.hidden = true;
        this.o.bloquearCamara(true);
        if (ev.final) {
          this.cajaEl.hidden = true;
          this.placaEl.hidden = true;
          this.marcar(null);
          this.armarCaja(false);
          this.o.elegirCaja(ev.rect, ev.sumar);
          return;
        }
        Object.assign(this.cajaEl.style, { left: `${izq}px`, top: `${arr}px`, width: `${Math.abs(x1 - x0)}px`, height: `${Math.abs(y1 - y0)}px` });
        this.cajaEl.hidden = false;
        const siluetas = this.o.siluetas?.(ev.rect);
        this.marcar(siluetas ?? null);
        this.placaEl.textContent = textoPlacaCaja(siluetas ? siluetas.length : this.o.contar(ev.rect));
        this.placaEl.style.left = `${izq}px`;
        this.placaEl.style.top = `${Math.max(0, arr - 34)}px`;
        this.placaEl.hidden = false;
        return;
      }
      case 'menu':
        this.abrirMenu(ev.x, ev.y, ev.fuente);
        if (ev.fuente === 'touch' || ev.fuente === 'pen') {
          this.aroEl.style.left = `${ev.x}px`;
          this.aroEl.style.top = `${ev.y}px`;
          this.aroEl.hidden = false;
        }
        return;
      case 'fin':
        this.cajaEl.hidden = true;
        this.placaEl.hidden = true;
        this.marcar(null);
        if (this.menuEl.hidden) this.aroEl.hidden = true;
        this.o.bloquearCamara(false);
        return;
    }
  }

  /** Dibuja (o quita, con null) el contorno discontinuo de lo que la caja toca; `data-marcadas` dice cuántas (para las pruebas). */
  private marcar(siluetas: readonly [number, number][][] | null): void {
    if (!siluetas || siluetas.length === 0) {
      this.marcasEl.style.display = 'none';
      this.marcasEl.innerHTML = '';
      this.marcasEl.dataset.marcadas = '0';
      return;
    }
    this.marcasEl.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    this.marcasEl.innerHTML = svgMarcasCaja(siluetas);
    this.marcasEl.dataset.marcadas = String(siluetas.length);
    this.marcasEl.style.display = '';
  }

  /** Conecta el puntero (fase de captura de la ventana), Esc e Intro mientras pega, y el foco. Devuelve cómo desconectar. */
  conectar(ventana: Window = window): () => void {
    const tipo = (e: PointerEvent): TipoPuntero => (e.pointerType === 'mouse' ? 'mouse' : e.pointerType === 'pen' ? 'pen' : 'touch');
    const enLienzo = (e: Event) => e.target === this.lienzo;
    const parar = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    /** Los punteros cuya bajada se quedó el gesto: su subida tampoco la ven la cámara ni el taller (los dedos que solo se mantuvieron, sí). */
    const tomados = new Set<number>();
    const limpiarTemporizador = () => {
      if (this.temporizador) clearTimeout(this.temporizador);
      this.temporizador = null;
    };
    const abajo = (e: PointerEvent) => {
      if (!this.menuEl.hidden && !this.menuEl.contains(e.target as Node)) this.cerrarMenu();
      if (!enLienzo(e) || !this.o.activo()) return;
      if (this.pegando) {
        // Pegando, el puntero es del pegar: ni la cámara ni el taller lo ven (Esc sale).
        if (e.button !== 0) return;
        this.bajadaPegar = { id: e.pointerId, x: e.clientX, y: e.clientY };
        parar(e);
        return;
      }
      const b = this.o.bajo(e.clientX, e.clientY);
      const tomar = this.gesto.bajar({ id: e.pointerId, x: e.clientX, y: e.clientY, tipo: tipo(e), boton: e.button, shift: e.shiftKey, vacio: !b.pieza && !b.asa, armada: this.armada, asa: b.asa });
      if (tomar) (parar(e), tomados.add(e.pointerId));
      if (this.gesto.fase === 'esperando') {
        limpiarTemporizador();
        const id = e.pointerId;
        this.temporizador = setTimeout(() => {
          this.temporizador = null;
          this.gesto.mantener(id);
        }, TOQUE_LARGO_MS);
      }
    };
    const mueve = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.ultimoRaton = { x: e.clientX, y: e.clientY };
      if (this.pegando) {
        if (e.pointerType === 'mouse' && enLienzo(e) && this.o.activo()) this.o.previaPegar(e.clientX, e.clientY);
        return;
      }
      if (this.gesto.fase === 'libre') return;
      const tomar = this.gesto.mover(e.pointerId, e.clientX, e.clientY);
      if (this.gesto.fase !== 'esperando') limpiarTemporizador();
      if (tomar) parar(e);
    };
    const arriba = (e: PointerEvent) => {
      limpiarTemporizador();
      if (this.pegando) {
        const b = this.bajadaPegar;
        this.bajadaPegar = null;
        if (!b || b.id !== e.pointerId) return;
        parar(e);
        if (Math.hypot(e.clientX - b.x, e.clientY - b.y) <= MOVIMIENTO_QUIETO_PX) this.o.colocarPegar(e.clientX, e.clientY);
        return;
      }
      if (this.gesto.fase === 'libre') return void tomados.delete(e.pointerId);
      // El gesto se queda con la subida solo si era suyo (caja o mantenido); si no, la cámara y el taller la necesitan para cerrar su gesto.
      this.gesto.subir(e.pointerId, e.clientX, e.clientY, tipo(e));
      if (tomados.delete(e.pointerId)) parar(e);
    };
    const cancela = (e: PointerEvent) => {
      limpiarTemporizador();
      tomados.delete(e.pointerId);
      this.bajadaPegar = null;
      this.gesto.cancelar();
    };
    const menuNativo = (e: Event) => {
      if (enLienzo(e) && this.o.activo()) e.preventDefault();
    };
    const foco = () => {
      limpiarTemporizador();
      this.gesto.cancelar();
      this.cerrarMenu();
    };
    const op = { capture: true } as const;
    ventana.addEventListener('pointerdown', abajo, op);
    ventana.addEventListener('pointermove', mueve, op);
    ventana.addEventListener('pointerup', arriba, op);
    ventana.addEventListener('pointercancel', cancela, op);
    ventana.addEventListener('contextmenu', menuNativo, op);
    ventana.addEventListener('blur', foco);
    this.quitar = () => {
      ventana.removeEventListener('pointerdown', abajo, op);
      ventana.removeEventListener('pointermove', mueve, op);
      ventana.removeEventListener('pointerup', arriba, op);
      ventana.removeEventListener('pointercancel', cancela, op);
      ventana.removeEventListener('contextmenu', menuNativo, op);
      ventana.removeEventListener('blur', foco);
    };
    return () => this.quitar?.();
  }
}
