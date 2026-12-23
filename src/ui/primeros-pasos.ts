// Primeros pasos (BL-MJ-4) · lo que se ve: el menú «Más» de la barra (Guía · Ejemplos), la placa de la guía con el resaltado del control
// (coach mark: contorno alrededor del control y la placa con el texto al lado, «Siguiente · Saltar») y la hoja «Ejemplos» con la pregunta antes de
// reemplazar lo que hay en el taller. Con teclado (Tab recorre, Enter elige, Esc cierra) y con toque. Sin lógica de la guía: la da `src/primeros-pasos/`.
import type { EjemploGaleria } from '../primeros-pasos/galeria';
import './primeros-pasos.css';

/**
 * Enter y Espacio sobre un botón propio lo pulsan (lo de siempre del navegador): no siguen hasta el teclado del juego (`conectarTeclado`, en la
 * ventana), que los toma como acciones y les quita el pulsado con `preventDefault`.
 */
export function teclasDeBotonPropias(el: HTMLElement): void {
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) e.stopPropagation();
  });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** El primer elemento visible (con tamaño en pantalla) de la lista de selectores, o null. */
export function primeroVisible(raiz: ParentNode, selectores: readonly string[]): HTMLElement | null {
  for (const s of selectores) {
    for (const el of Array.from(raiz.querySelectorAll<HTMLElement>(s))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && !el.closest('[hidden]')) return el;
    }
  }
  return null;
}

export interface DatosPlacaGuia {
  numero: number;
  total: number;
  titulo: string;
  texto: string;
  objetivo: readonly string[];
}

export interface AccionesMenuMas {
  guia: () => void;
  ejemplos: () => void;
}

/** «Más» en la barra de arriba: un botón que abre un menú corto con «Guía de primeros pasos» y «Ejemplos». */
export class MenuMas {
  readonly boton: HTMLButtonElement;
  readonly menu: HTMLElement;

  constructor(barra: HTMLElement, acciones: AccionesMenuMas) {
    const caja = document.createElement('div');
    caja.className = 'bl-pp-mas';
    caja.innerHTML = `<button type="button" class="bl-boton bl-boton--planos" data-prueba="primeros-mas" aria-haspopup="menu" aria-expanded="false" aria-label="Más: guía y ejemplos" title="Más: guía de primeros pasos y ejemplos"><span class="bl-boton__icono" aria-hidden="true">⋯</span><span class="bl-boton__texto">Más</span></button>
      <div class="bl-pp-mas__menu" role="menu" hidden data-prueba="menu-mas">
        <button type="button" role="menuitem" class="bl-pp-mas__item" data-prueba="abrir-guia">Guía de primeros pasos</button>
        <button type="button" role="menuitem" class="bl-pp-mas__item" data-prueba="abrir-ejemplos">Ejemplos</button>
      </div>`;
    // Antes de «Probar ▶» (el último de la barra), si está.
    const probar = barra.querySelector('[data-accion="probar"]');
    barra.insertBefore(caja, probar);
    this.boton = caja.querySelector('button')!;
    this.menu = caja.querySelector('.bl-pp-mas__menu')!;
    this.boton.addEventListener('click', () => this.alternar());
    teclasDeBotonPropias(caja);
    const elegir = (f: () => void) => () => {
      this.cerrar(false);
      f();
    };
    caja.querySelector('[data-prueba="abrir-guia"]')!.addEventListener('click', elegir(acciones.guia));
    caja.querySelector('[data-prueba="abrir-ejemplos"]')!.addEventListener('click', elegir(acciones.ejemplos));
    caja.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.menu.hidden) {
        e.preventDefault();
        this.cerrar(true);
      }
    });
    // Tocar fuera lo cierra.
    document.addEventListener('pointerdown', (e) => {
      if (!this.menu.hidden && !caja.contains(e.target as Node)) this.cerrar(false);
    });
  }

  get abierto(): boolean {
    return !this.menu.hidden;
  }

  alternar(): void {
    if (this.menu.hidden) {
      this.menu.hidden = false;
      this.boton.setAttribute('aria-expanded', 'true');
      this.menu.querySelector<HTMLElement>('button')?.focus();
    } else this.cerrar(true);
  }

  cerrar(devolverFoco: boolean): void {
    this.menu.hidden = true;
    this.boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) this.boton.focus();
  }
}

/**
 * La placa de la guía y el contorno sobre el control del paso. La placa no tapa el resto (no es modal): se puede usar el taller con ella abierta.
 * Sigue al control mientras está abierta (un cuadro por vez) por si la interfaz se mueve (paleta, hojas, HUD al probar).
 */
export class PlacaGuia {
  readonly placa: HTMLElement;
  readonly resalte: HTMLElement;
  private datos: DatosPlacaGuia | null = null;
  private cuadro = 0;

  constructor(
    private readonly raiz: HTMLElement,
    acciones: { siguiente: () => void; saltar: () => void },
  ) {
    this.resalte = document.createElement('div');
    this.resalte.className = 'bl-pp-resalte';
    this.resalte.dataset.prueba = 'guia-resalte';
    this.resalte.hidden = true;
    this.placa = document.createElement('aside');
    this.placa.className = 'bl-pp-placa';
    this.placa.dataset.prueba = 'guia';
    this.placa.setAttribute('role', 'dialog');
    this.placa.setAttribute('aria-modal', 'false');
    this.placa.setAttribute('aria-label', 'Guía de primeros pasos');
    this.placa.hidden = true;
    this.placa.innerHTML = `<p class="bl-pp-placa__paso" data-prueba="guia-paso"></p>
      <h2 class="bl-pp-placa__titulo" data-prueba="guia-titulo"></h2>
      <p class="bl-pp-placa__texto" aria-live="polite"></p>
      <div class="bl-pp-placa__botones">
        <button type="button" class="bl-boton" data-prueba="guia-saltar">Saltar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-prueba="guia-siguiente">Siguiente</button>
      </div>`;
    raiz.append(this.resalte, this.placa);
    teclasDeBotonPropias(this.placa);
    this.placa.querySelector('[data-prueba="guia-siguiente"]')!.addEventListener('click', acciones.siguiente);
    this.placa.querySelector('[data-prueba="guia-saltar"]')!.addEventListener('click', acciones.saltar);
    // Esc con el foco en la placa la salta (y no sube otro nivel del taller: `preventDefault`, como los demás diálogos).
    this.placa.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        acciones.saltar();
      }
    });
  }

  get abierta(): boolean {
    return !this.placa.hidden;
  }

  /** Muestra (o cambia) el paso. Con `foco`, el foco va a «Siguiente» (al abrirla desde «Más» o si el foco ya estaba en la placa). */
  mostrar(d: DatosPlacaGuia, foco: boolean): void {
    const teniaFoco = this.placa.contains(document.activeElement);
    this.datos = d;
    this.placa.hidden = false;
    this.placa.querySelector('[data-prueba="guia-paso"]')!.textContent = `Paso ${d.numero} de ${d.total}`;
    this.placa.querySelector('[data-prueba="guia-titulo"]')!.textContent = d.titulo;
    this.placa.querySelector('.bl-pp-placa__texto')!.textContent = d.texto;
    this.placa.querySelector('[data-prueba="guia-siguiente"]')!.textContent = d.numero === d.total ? 'Listo' : 'Siguiente';
    this.colocar();
    if (foco || teniaFoco) this.placa.querySelector<HTMLElement>('[data-prueba="guia-siguiente"]')!.focus({ preventScroll: true });
    if (!this.cuadro) this.seguir();
  }

  esconder(): void {
    this.datos = null;
    this.placa.hidden = true;
    this.resalte.hidden = true;
    if (this.cuadro) cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
  }

  private seguir(): void {
    this.cuadro = requestAnimationFrame(() => {
      this.cuadro = 0;
      if (!this.datos) return;
      this.colocar();
      this.seguir();
    });
  }

  /** Pone el contorno sobre el control y la placa donde dice `lugarDePlaca`. */
  private colocar(): void {
    if (!this.datos) return;
    const el = primeroVisible(this.raiz, this.datos.objetivo);
    const r = el?.getBoundingClientRect() ?? null;
    if (r) Object.assign(this.resalte.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    this.resalte.hidden = !r;
    const mano = this.raiz.querySelector('.bl-mano:not([hidden])')?.getBoundingClientRect();
    const mejor = lugarDePlaca({
      ventana: [window.innerWidth, window.innerHeight],
      placa: [this.placa.offsetWidth, this.placa.offsetHeight],
      control: r,
      bajoBarra: this.raiz.querySelector('.bl-barra')?.getBoundingClientRect().bottom ?? 0,
      mano: mano?.width ? mano : null,
      tapables: this.tapables(),
    });
    this.placa.style.left = `${Math.round(mejor[0])}px`;
    this.placa.style.top = `${Math.round(mejor[1])}px`;
  }

  /** Lo que la placa no debe tapar: las hojas, la barra contextual con su placa, la de la pieza en la mano y los diálogos a la vista. */
  private tapables(): DOMRect[] {
    const sel = 'aside:not(.bl-pp-placa), .bl-mano, .bl-ctx, .bl-ctx-nom, [role="dialog"]:not(.bl-pp-placa), .bl-hud';
    return Array.from(this.raiz.querySelectorAll<HTMLElement>(sel))
      .filter((e) => !e.closest('[hidden]') && !this.placa.contains(e))
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
  }
}

interface CajaPx {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Dónde va la placa, en px: a la derecha, abajo, arriba o a la izquierda del control, sobre la barra de la mano, y arriba al centro bajo la barra; el primer lugar que cabe en la
 * ventana sin tapar una hoja, una barra u otro diálogo (o el que tape menos). Pura.
 */
export function lugarDePlaca(d: {
  ventana: [ancho: number, alto: number];
  placa: [ancho: number, alto: number];
  /** El control del paso, o null si no está a la vista. */
  control: CajaPx | null;
  bajoBarra: number;
  /** La barra de la pieza en la mano, o null con la mano vacía. */
  mano: CajaPx | null;
  tapables: readonly CajaPx[];
}): [number, number] {
  const [vw, vh] = d.ventana;
  const [pw, ph] = d.placa;
  const m = 8;
  const candidatos: [number, number][] = [];
  const r = d.control;
  if (r) {
    const cy = (r.top + r.bottom) / 2 - ph / 2;
    const cx = (r.left + r.right) / 2 - pw / 2;
    candidatos.push([r.right + 2 * m, cy], [cx, r.bottom + 2 * m], [cx, r.top - 2 * m - ph], [r.left - 2 * m - pw, cy], [r.right - pw, r.top - 2 * m - ph], [r.left, r.top - 2 * m - ph]);
  }
  // Con una pieza en la mano, encima de su barra: «Colocar» es lo que sigue y no se puede tapar.
  if (d.mano) candidatos.push([(d.mano.left + d.mano.right) / 2 - pw / 2, d.mano.top - 2 * m - ph]);
  candidatos.push([vw / 2 - pw / 2, d.bajoBarra + m], [vw / 2 - pw / 2, vh - ph - 6 * m]);
  let mejor = candidatos[candidatos.length - 1]!;
  let menor = Infinity;
  for (const [x0, y0] of candidatos) {
    const cabe = x0 >= m && y0 >= m && x0 + pw <= vw - m && y0 + ph <= vh - m;
    const x = Math.max(m, Math.min(vw - pw - m, x0));
    const y = Math.max(m, Math.min(vh - ph - m, y0));
    const caja = { left: x, top: y, right: x + pw, bottom: y + ph };
    let tapa = d.tapables.reduce((s, t) => s + solape(caja, t), 0);
    if (r) tapa += 10 * solape(caja, r);
    if (!cabe) tapa += 1;
    if (tapa < menor) {
      menor = tapa;
      mejor = [x, y];
    }
    if (tapa === 0) break;
  }
  return mejor;
}

/** Área común de dos cajas de pantalla, en px². */
function solape(a: CajaPx, b: CajaPx): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

export interface AccionesHojaEjemplos {
  /** Abrir el ejemplo (ya con la pregunta contestada si hacía falta). */
  abrir: (e: EjemploGaleria, guardarAntes: boolean) => void;
}

/**
 * La hoja «Ejemplos»: una tarjeta por ejemplo con su miniatura de texto, su nombre y qué enseña. Elegir uno con el taller vacío lo abre; con piezas
 * en el taller pregunta antes (guardar como plano y abrir · abrir sin guardar · cancelar), para no perder lo que había.
 */
export class HojaEjemplos {
  readonly fondo: HTMLElement;
  private readonly caja: HTMLElement;
  private volverFoco: HTMLElement | null = null;
  private ejemplos: readonly EjemploGaleria[] = [];
  private piezasEnTaller = 0;
  private puedeGuardar = false;
  private notaF12 = false;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaEjemplos,
  ) {
    this.fondo = document.createElement('div');
    this.fondo.className = 'bl-modal bl-pp-ejemplos';
    this.fondo.dataset.prueba = 'hoja-ejemplos';
    this.fondo.hidden = true;
    this.fondo.innerHTML = `<div class="bl-modal__caja" role="dialog" aria-modal="true" aria-labelledby="bl-pp-ejemplos-titulo"></div>`;
    this.caja = this.fondo.querySelector('.bl-modal__caja')!;
    raiz.append(this.fondo);
    teclasDeBotonPropias(this.fondo);
    this.fondo.addEventListener('click', (e) => {
      if (e.target === this.fondo) this.cerrar();
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ejemplo],[data-pp]');
      if (!b) return;
      if (b.dataset.pp === 'cerrar' || b.dataset.pp === 'cancelar') {
        if (b.dataset.pp === 'cancelar') this.lista();
        else this.cerrar();
        return;
      }
      const e2 = this.ejemplos.find((x) => x.id === (b.dataset.ejemplo ?? b.dataset.id));
      if (!e2) return;
      if (b.dataset.ejemplo !== undefined) {
        if (this.piezasEnTaller > 0) this.preguntar(e2);
        else this.elegir(e2, false);
      } else if (b.dataset.pp === 'guardar') this.elegir(e2, true);
      else if (b.dataset.pp === 'sin-guardar') this.elegir(e2, false);
    });
    this.fondo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.caja.querySelector('[data-pp="cancelar"]')) this.lista();
        else this.cerrar();
      }
    });
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  /** Abre la hoja con los ejemplos; `piezas` es lo que hay en el taller ahora (con piezas, pregunta antes de reemplazar). */
  abrir(ejemplos: readonly EjemploGaleria[], piezas: number, puedeGuardar: boolean, conF12: boolean): void {
    this.ejemplos = ejemplos;
    this.piezasEnTaller = piezas;
    this.puedeGuardar = puedeGuardar;
    this.notaF12 = !conF12;
    this.volverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.fondo.hidden = false;
    this.lista();
  }

  cerrar(): void {
    this.fondo.hidden = true;
    this.volverFoco?.focus?.({ preventScroll: true });
    this.volverFoco = null;
  }

  private elegir(e: EjemploGaleria, guardarAntes: boolean): void {
    this.fondo.hidden = true;
    this.volverFoco = null;
    this.acciones.abrir(e, guardarAntes);
  }

  private lista(): void {
    const tarjetas = this.ejemplos
      .map(
        (e) => `<li><button type="button" class="bl-pp-ejemplo" data-ejemplo="${esc(e.id)}" data-prueba="ejemplo-${esc(e.id)}">
          <pre class="bl-pp-ejemplo__mini" aria-hidden="true">${esc(e.miniatura)}</pre>
          <span class="bl-pp-ejemplo__datos"><span class="bl-pp-ejemplo__nombre">${esc(e.nombre)}</span><span class="bl-pp-ejemplo__ensena">${esc(e.ensena)}</span>${
            e.requiere === 'f12' && this.notaF12 ? '<span class="bl-pp-ejemplo__nota">Abre el modo Escenario: la página se vuelve a cargar.</span>' : ''
          }</span></button></li>`,
      )
      .join('');
    this.caja.innerHTML = `<div class="bl-modal__cabeza"><h2 id="bl-pp-ejemplos-titulo">Ejemplos</h2><button type="button" class="bl-boton" data-pp="cerrar" data-prueba="cerrar-ejemplos" aria-label="Cerrar">✕</button></div>
      <p class="bl-pp-ejemplos__nota">Ábrelos para ver cómo están armados y pruébalos: cada uno enseña una idea.</p>
      <ul class="bl-pp-ejemplos__lista">${tarjetas}</ul>`;
    this.caja.querySelector<HTMLElement>('[data-ejemplo]')?.focus({ preventScroll: true });
  }

  /** La pregunta antes de reemplazar lo que hay en el taller. */
  private preguntar(e: EjemploGaleria): void {
    const n = this.piezasEnTaller;
    this.caja.innerHTML = `<div class="bl-modal__cabeza"><h2 id="bl-pp-ejemplos-titulo">Abrir «${esc(e.nombre)}»</h2></div>
      <p class="bl-pp-ejemplos__pregunta" data-prueba="pregunta-reemplazar">Abrir el ejemplo reemplaza lo que hay en el taller (${n} ${n === 1 ? 'pieza' : 'piezas'}). Después puedes volver con Deshacer, o guardarlo antes como plano.</p>
      <div class="bl-pp-ejemplos__botones">
        ${this.puedeGuardar ? `<button type="button" class="bl-boton bl-boton--primario" data-pp="guardar" data-id="${esc(e.id)}" data-prueba="guardar-y-abrir">Guardar como plano y abrir</button>` : ''}
        <button type="button" class="bl-boton" data-pp="sin-guardar" data-id="${esc(e.id)}" data-prueba="abrir-sin-guardar">Abrir sin guardar</button>
        <button type="button" class="bl-boton" data-pp="cancelar" data-prueba="cancelar-ejemplo">Cancelar</button>
      </div>`;
    this.caja.querySelector<HTMLElement>('[data-pp="guardar"],[data-pp="sin-guardar"]')?.focus({ preventScroll: true });
  }
}
