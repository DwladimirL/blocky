// Historial visible (BL-MJ-22): mantener pulsado ↶ (o ↷), clic derecho, o con el foco en el botón Flecha abajo / Alt + Flecha abajo / Mayús + F10, abre la lista
// de los pasos del documento de ese botón (el vehículo en el taller, la vía o el escenario del mundo), con el de ahora marcado. Tocar uno, o elegirlo
// con las flechas e Intro, vuelve ahí (`irA` de su dueño). Esc o un toque fuera la cierra. No suma entradas de primer nivel: vive en los botones de siempre.
import type { DocumentoHistorial, PasoHistorial } from '../historial/historial';
import { historialDe, type FuenteHistorial } from '../historial/registro';
import './historial.css';

/** Qué botón ↶ ↷ es de qué documento (por su `data-prueba`). */
export const BOTONES_HISTORIAL: Readonly<Record<string, DocumentoHistorial>> = {
  deshacer: 'vehiculo',
  rehacer: 'vehiculo',
  'via-deshacer': 'via',
  'via-rehacer': 'via',
  'esc-deshacer': 'escenario',
  'esc-rehacer': 'escenario',
};

/** El par ↶ ↷ de cada documento (para ponerlos al día tras un salto). */
const PAR_DE: Record<DocumentoHistorial, [string, string]> = {
  vehiculo: ['deshacer', 'rehacer'],
  via: ['via-deshacer', 'via-rehacer'],
  escenario: ['esc-deshacer', 'esc-rehacer'],
};

export const TITULO_DOCUMENTO: Record<DocumentoHistorial, string> = { vehiculo: 'Taller', via: 'Vía', escenario: 'Escenario' };

/** Cuánto hay que mantener pulsado ↶ para abrir la lista, en ms. */
export const PULSACION_LARGA_MS = 450;
/** Si el dedo se mueve más que esto (px) antes de abrir, no es una pulsación larga. */
const MOVIMIENTO_MAX_PX = 10;

/** El evento que sale tras volver a un paso desde la lista (`detail.documento`): el modo que lo escuche puede refrescar su hoja. */
export const EVENTO_HISTORIAL_SALTO = 'bl:historial-salto';
export interface DetalleHistorialSalto {
  documento: DocumentoHistorial;
  indice: number;
}

function escapar(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * El HTML de la lista: el paso más nuevo arriba (junto al botón), el de ahora marcado («ahora»), los deshechos atenuados («deshecho»). Cada fila es un botón
 * con `role="option"` (el teclado del juego no se lleva sus flechas ni su Intro). Puro, para probarlo en Node.
 */
export function htmlListaHistorial(documento: DocumentoHistorial, pasos: readonly PasoHistorial[]): string {
  const filas = [...pasos]
    .reverse()
    .map((p) => {
      const actual = pasos.findIndex((x) => x.actual);
      const estado = p.actual ? 'ahora' : p.indice > actual ? 'deshecho' : '';
      const marca = p.actual ? '<span class="bl-historial__marca">ahora</span>' : p.indice > actual ? '<span class="bl-historial__marca">deshecho</span>' : '';
      return `<button type="button" role="option" class="bl-historial__paso" data-indice="${p.indice}" data-prueba="historial-paso"${estado ? ` data-estado="${estado}"` : ''} aria-selected="${p.actual}" tabindex="-1"><span class="bl-historial__num">${p.indice}</span><span class="bl-historial__nombre">${escapar(p.nombre)}</span>${marca}</button>`;
    })
    .join('');
  const n = pasos.length - 1;
  return `<header class="bl-historial__cabeza"><h2 class="bl-historial__titulo" id="bl-historial-titulo">Historial · ${TITULO_DOCUMENTO[documento]}</h2><span class="bl-historial__cuenta">${n} ${n === 1 ? 'paso' : 'pasos'}</span><button type="button" class="bl-boton bl-historial__cerrar" data-historial="cerrar" aria-label="Cerrar el historial">✕</button></header>
    <div class="bl-historial__lista" role="listbox" aria-labelledby="bl-historial-titulo" data-prueba="historial-lista">${filas}</div>
    <p class="bl-historial__pista">Toca un paso para volver ahí. Flechas e Intro con el teclado.</p>`;
}

/** El documento del botón ↶ ↷ bajo `t`, o null. */
export function documentoDeBoton(t: EventTarget | null): { boton: HTMLButtonElement; documento: DocumentoHistorial } | null {
  if (!(t instanceof Element)) return null;
  const b = t.closest<HTMLButtonElement>('button[data-prueba]');
  const d = b ? BOTONES_HISTORIAL[b.dataset.prueba!] : undefined;
  return b && d ? { boton: b, documento: d } : null;
}

/**
 * Monta el historial visible en `raiz` (la interfaz). Escucha en el documento, así sirve a los ↶ ↷ de la barra, de la Vía y del Escenario sin tocar sus hojas.
 * Devuelve el panel (para las pruebas) y cómo desmontarlo.
 */
export class HistorialVisible {
  readonly panel: HTMLElement;
  private abierto: { documento: DocumentoHistorial; fuente: FuenteHistorial; boton: HTMLButtonElement; soltar: () => void } | null = null;
  private presion: { id: number; x: number; y: number; boton: HTMLButtonElement; documento: DocumentoHistorial; temporizador: ReturnType<typeof setTimeout> } | null = null;
  /** Tras abrir con una pulsación larga, el clic que sigue al soltar no deshace. */
  private comerClic = false;
  private readonly quitar: (() => void)[] = [];

  constructor(private readonly raiz: HTMLElement) {
    this.panel = document.createElement('div');
    this.panel.className = 'bl-historial';
    this.panel.dataset.prueba = 'historial';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'false');
    this.panel.setAttribute('aria-labelledby', 'bl-historial-titulo');
    this.panel.hidden = true;
    raiz.appendChild(this.panel);

    const en = <K extends keyof DocumentEventMap>(tipo: K, f: (e: DocumentEventMap[K]) => void, captura = true) => {
      document.addEventListener(tipo, f, captura);
      this.quitar.push(() => document.removeEventListener(tipo, f, captura));
    };
    en('pointerdown', (e) => this.alBajar(e));
    en('pointermove', (e) => this.alMover(e));
    en('pointerup', () => this.cancelarPresion());
    en('pointercancel', () => this.cancelarPresion());
    en('click', (e) => {
      if (this.comerClic && documentoDeBoton(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
      this.comerClic = false;
    });
    en('contextmenu', (e) => {
      const d = documentoDeBoton(e.target);
      if (!d) return;
      e.preventDefault();
      this.cancelarPresion();
      this.abrir(d.documento, d.boton);
    });
    en('keydown', (e) => this.alTeclaEnBoton(e));
    this.panel.addEventListener('click', (e) => this.alClicPanel(e));
    this.panel.addEventListener('keydown', (e) => this.alTeclaPanel(e));
    window.addEventListener('blur', () => this.cancelarPresion());
  }

  get estaAbierto(): boolean {
    return this.abierto !== null;
  }

  private alBajar(e: PointerEvent): void {
    // Si tras la pulsación larga el navegador no mandó clic (algunos táctiles), el próximo toque empieza limpio.
    this.comerClic = false;
    if (this.abierto && !this.panel.contains(e.target as Node)) {
      // Un toque fuera cierra; si es en el mismo botón, solo cierra (no deshace).
      const d = documentoDeBoton(e.target);
      if (d && d.boton === this.abierto.boton) this.comerClic = true;
      this.cerrar(false);
    }
    const d = documentoDeBoton(e.target);
    if (!d || d.boton.disabled || e.button > 0) return;
    this.cancelarPresion();
    this.presion = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      boton: d.boton,
      documento: d.documento,
      temporizador: setTimeout(() => {
        const p = this.presion;
        this.presion = null;
        if (!p) return;
        this.comerClic = true;
        this.abrir(p.documento, p.boton);
      }, PULSACION_LARGA_MS),
    };
  }

  private alMover(e: PointerEvent): void {
    const p = this.presion;
    if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVIMIENTO_MAX_PX) this.cancelarPresion();
  }

  private cancelarPresion(): void {
    if (this.presion) clearTimeout(this.presion.temporizador);
    this.presion = null;
  }

  private alTeclaEnBoton(e: KeyboardEvent): void {
    if (this.abierto) return;
    const d = documentoDeBoton(e.target);
    if (!d || document.activeElement !== d.boton) return;
    const abre = e.key === 'ArrowDown' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);
    if (!abre) return;
    e.preventDefault();
    e.stopPropagation();
    this.abrir(d.documento, d.boton);
  }

  /** Abre la lista del documento junto a su botón. Sin historial registrado no abre (devuelve false). */
  abrir(documento: DocumentoHistorial, boton: HTMLButtonElement): boolean {
    const fuente = historialDe(documento);
    if (!fuente) return false;
    this.cerrar(false);
    const soltar = fuente.alCambiar(() => this.pintar());
    this.abierto = { documento, fuente, boton, soltar };
    boton.setAttribute('aria-expanded', 'true');
    this.panel.dataset.documento = documento;
    this.panel.hidden = false;
    this.pintar();
    this.colocar(boton);
    this.enfocar(this.panel.querySelector<HTMLElement>('[aria-selected="true"]'));
    return true;
  }

  cerrar(devolverFoco = true): void {
    const a = this.abierto;
    if (!a) return;
    a.soltar();
    a.boton.setAttribute('aria-expanded', 'false');
    this.abierto = null;
    this.panel.hidden = true;
    this.panel.innerHTML = '';
    if (devolverFoco && a.boton.isConnected) a.boton.focus();
  }

  private pintar(): void {
    const a = this.abierto;
    if (!a) return;
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.indice;
    this.panel.innerHTML = htmlListaHistorial(a.documento, a.fuente.pasos());
    const sel = foco !== undefined ? this.panel.querySelector<HTMLElement>(`[data-indice="${foco}"]`) : null;
    this.enfocar(sel ?? this.panel.querySelector<HTMLElement>('[aria-selected="true"]'), false);
  }

  /** Bajo el botón si cabe; si no, encima. Dentro de la ventana. */
  private colocar(boton: HTMLElement): void {
    const r = boton.getBoundingClientRect();
    const p = this.panel.getBoundingClientRect();
    const margen = 8;
    const izq = Math.max(margen, Math.min(r.right - p.width, window.innerWidth - p.width - margen));
    const abajo = r.bottom + margen;
    const arriba = r.top - margen - p.height;
    const top = abajo + p.height <= window.innerHeight - margen || arriba < margen ? Math.min(abajo, window.innerHeight - p.height - margen) : arriba;
    this.panel.style.left = `${Math.round(izq)}px`;
    this.panel.style.top = `${Math.round(Math.max(margen, top))}px`;
  }

  private enfocar(b: HTMLElement | null, mover = true): void {
    if (!b) return;
    for (const x of this.panel.querySelectorAll<HTMLElement>('[role="option"]')) x.tabIndex = x === b ? 0 : -1;
    if (mover || this.panel.contains(document.activeElement)) b.focus({ preventScroll: true });
    b.scrollIntoView?.({ block: 'nearest' });
  }

  private alClicPanel(e: MouseEvent): void {
    const t = e.target as Element;
    if (t.closest('[data-historial="cerrar"]')) return this.cerrar();
    const b = t.closest<HTMLElement>('[role="option"]');
    if (b) this.irA(Number(b.dataset.indice));
  }

  private alTeclaPanel(e: KeyboardEvent): void {
    // Las teclas de la lista son suyas: no llegan al teclado del juego (flechas = gizmo, Intro = colocar).
    e.stopPropagation();
    const ops = [...this.panel.querySelectorAll<HTMLElement>('[role="option"]')];
    const i = ops.indexOf(document.activeElement as HTMLElement);
    const ir = (k: number) => {
      e.preventDefault();
      this.enfocar(ops[Math.max(0, Math.min(ops.length - 1, k))] ?? null);
    };
    switch (e.key) {
      case 'ArrowDown':
        return ir(i + 1);
      case 'ArrowUp':
        return ir(i - 1);
      case 'Home':
        return ir(0);
      case 'End':
        return ir(ops.length - 1);
      case 'Escape':
        e.preventDefault();
        return this.cerrar();
      case 'Enter':
      case ' ':
        if (i >= 0) {
          e.preventDefault();
          this.irA(Number(ops[i]!.dataset.indice));
        }
        return;
    }
  }

  /** Vuelve al paso `k` del documento abierto, pone al día su ↶ ↷ y cierra. */
  irA(k: number): boolean {
    const a = this.abierto;
    if (!a) return false;
    const ok = a.fuente.irA(k);
    const pasos = a.fuente.pasos();
    const actual = pasos.findIndex((p) => p.actual);
    const [d, r] = PAR_DE[a.documento];
    for (const [id, activo] of [
      [d, actual > 0],
      [r, actual < pasos.length - 1],
    ] as const) {
      const b = document.querySelector<HTMLButtonElement>(`button[data-prueba="${id}"]`);
      if (b) b.disabled = !activo;
    }
    document.dispatchEvent(new CustomEvent<DetalleHistorialSalto>(EVENTO_HISTORIAL_SALTO, { detail: { documento: a.documento, indice: actual } }));
    this.cerrar();
    return ok;
  }

  desmontar(): void {
    this.cerrar(false);
    for (const q of this.quitar) q();
    this.panel.remove();
    void this.raiz;
  }
}
