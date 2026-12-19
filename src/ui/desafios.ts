// Desafíos (BL-MJ-8) · lo que se ve: la hoja «Desafíos» (cada reto con su estado Logrado · Falta · Sin intentar, su mejor cifra e «Intentar»),
// la franja del reto activo en la prueba y la placa del resultado («Logrado» o «Falta» con la cifra y su unidad). Sin estrellas ni puntajes.
// Teclado (Tab recorre, Enter elige, Esc cierra) y toque. Colores y medidas de tokens.css. Sin lógica de los retos: la da `src/desafios/`.
import type { Desafio, ProgresoDesafio, ResultadoIntento } from '../contratos/desafios';
import { formatear } from './cifras';
import { teclasDeBotonPropias } from './primeros-pasos';
import './desafios.css';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const TEXTO_ESTADO: Record<ProgresoDesafio['estado'], string> = { logrado: 'Logrado', falta: 'Falta', 'sin-intentar': 'Sin intentar' };

/** «Mejor: 143 m de 200 m» (o «menos de 15 m»), o «Sin cifra todavía». */
export function textoMejor(d: Desafio, p: ProgresoDesafio): string {
  if (p.mejor === null) return 'Sin cifra todavía';
  const c = d.condicion;
  const metaTxt = `${formatear(c.meta, Number.isInteger(c.meta) ? 0 : c.decimales)} ${c.unidad}`;
  const meta = c.comparacion === 'al-menos' ? `de ${metaTxt}` : `· pide ${c.comparacion === 'menos-de' ? 'menos de' : 'hasta'} ${metaTxt}`;
  return `Mejor: ${formatear(p.mejor, c.decimales)} ${c.unidad} ${meta}`;
}

export interface AccionesHojaDesafios {
  intentar: (d: Desafio) => void;
}

/** La hoja «Desafíos»: modal, una fila por reto. */
export class HojaDesafios {
  readonly fondo: HTMLElement;
  private readonly caja: HTMLElement;
  private volverFoco: HTMLElement | null = null;
  private desafios: readonly Desafio[] = [];

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaDesafios,
  ) {
    this.fondo = document.createElement('div');
    this.fondo.className = 'bl-modal bl-desafios';
    this.fondo.dataset.prueba = 'hoja-desafios';
    this.fondo.hidden = true;
    this.fondo.innerHTML = `<div class="bl-modal__caja" role="dialog" aria-modal="true" aria-labelledby="bl-desafios-titulo"></div>`;
    this.caja = this.fondo.querySelector('.bl-modal__caja')!;
    raiz.append(this.fondo);
    teclasDeBotonPropias(this.fondo);
    this.fondo.addEventListener('click', (e) => {
      if (e.target === this.fondo) return this.cerrar();
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ds]');
      if (!b) return;
      if (b.dataset.ds === 'cerrar') return this.cerrar();
      const d = this.desafios.find((x) => x.id === b.dataset.id);
      if (d && b.dataset.ds === 'intentar') {
        this.cerrar(false);
        this.acciones.intentar(d);
      }
    });
    this.fondo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.cerrar();
      } else if (e.key === 'Tab') atraparTab(e, this.caja);
    });
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  abrir(desafios: readonly Desafio[], progreso: (d: Desafio) => ProgresoDesafio, activo: string | null): void {
    this.desafios = desafios;
    this.volverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const filas = desafios
      .map((d) => {
        const p = progreso(d);
        return `<li class="bl-desafio" data-prueba="desafio-${esc(d.id)}" data-estado="${p.estado}">
          <div class="bl-desafio__datos">
            <span class="bl-desafio__nombre">${esc(d.nombre)}</span>
            <span class="bl-desafio__pide">${esc(d.pide)}</span>
            <span class="bl-desafio__mejor" data-prueba="mejor-${esc(d.id)}">${esc(textoMejor(d, p))}${p.intentos > 0 ? ` · ${p.intentos} ${p.intentos === 1 ? 'intento' : 'intentos'}` : ''}</span>
          </div>
          <span class="bl-desafio__estado bl-desafio__estado--${p.estado}" data-prueba="estado-${esc(d.id)}">${TEXTO_ESTADO[p.estado]}</span>
          <button type="button" class="bl-boton${d.id === activo ? '' : ' bl-boton--primario'}" data-ds="intentar" data-id="${esc(d.id)}" data-prueba="intentar-${esc(d.id)}" aria-label="Intentar «${esc(d.nombre)}»">${d.id === activo ? 'Otra vez' : 'Intentar'}</button>
        </li>`;
      })
      .join('');
    this.caja.innerHTML = `<div class="bl-modal__cabeza"><h2 id="bl-desafios-titulo">Desafíos</h2><button type="button" class="bl-boton" data-ds="cerrar" data-prueba="cerrar-desafios" aria-label="Cerrar">✕</button></div>
      <p class="bl-desafios__nota">Retos con tu propia creación. Cada uno dice «Logrado» o «Falta» con la cifra que lo mide. «Intentar» abre la prueba en su terreno.</p>
      <ul class="bl-desafios__lista">${filas}</ul>`;
    this.fondo.hidden = false;
    this.caja.querySelector<HTMLElement>('[data-ds="intentar"]')?.focus({ preventScroll: true });
  }

  cerrar(devolverFoco = true): void {
    if (this.fondo.hidden) return;
    this.fondo.hidden = true;
    if (devolverFoco) this.volverFoco?.focus({ preventScroll: true });
  }
}

/** Tab y Mayús + Tab no salen de la caja. */
function atraparTab(e: KeyboardEvent, caja: HTMLElement): void {
  const foco = Array.from(caja.querySelectorAll<HTMLElement>('button:not([disabled])'));
  if (foco.length === 0) return;
  const primero = foco[0]!;
  const ultimo = foco[foco.length - 1]!;
  if (e.shiftKey && document.activeElement === primero) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && document.activeElement === ultimo) {
    e.preventDefault();
    primero.focus();
  }
}

export interface AccionesFranja {
  dejar: () => void;
}

/** La franja del reto activo (arriba, en el taller y en la prueba): su nombre, qué pide y «Dejar el reto». No tapa el resto (no es modal). */
export const TEXTO_FRANJA_CARGANDO = 'Cargando la física…';

/** Lo que dice la franja bajo el nombre del reto: lo que pide; en el taller, cómo intentarlo, o que la física carga (BL-VR-22). Pura. */
export function ayudaFranja(pide: string, enPrueba: boolean, cargando = false): string {
  if (enPrueba) return pide;
  return cargando ? `${pide} ${TEXTO_FRANJA_CARGANDO}` : `${pide} Pulsa «Probar ▶» para intentarlo.`;
}

export class FranjaDesafio {
  readonly caja: HTMLElement;

  constructor(raiz: HTMLElement, acciones: AccionesFranja) {
    this.caja = document.createElement('div');
    this.caja.className = 'bl-desafio-franja';
    this.caja.dataset.prueba = 'desafio-activo';
    this.caja.setAttribute('role', 'status');
    this.caja.hidden = true;
    raiz.append(this.caja);
    teclasDeBotonPropias(this.caja);
    this.caja.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-ds="dejar"]')) acciones.dejar();
    });
  }

  /** `cargando` (BL-VR-22): «Probar ▶» ya se pidió y la física aún carga; la franja lo dice en vez de pedir que se pulse. */
  mostrar(d: Desafio | null, enPrueba: boolean, cargando = false): void {
    this.caja.hidden = !d;
    // En la prueba va abajo al centro: arriba están el HUD y sus avisos (entre el joystick y el freno queda libre).
    this.caja.classList.toggle('bl-desafio-franja--prueba', enPrueba);
    if (!d) return;
    const ayuda = ayudaFranja(d.pide, enPrueba, cargando);
    this.caja.innerHTML = `<span class="bl-desafio-franja__nombre">Desafío: ${esc(d.nombre)}</span><span class="bl-desafio-franja__pide">${esc(ayuda)}</span>
      <button type="button" class="bl-boton" data-ds="dejar" data-prueba="dejar-desafio">Dejar el reto</button>`;
  }
}

export interface AccionesPlaca {
  otraVez: () => void;
  lista: () => void;
  cerrar: () => void;
}

/** «Logrado: …» o «Falta: …» con la cifra alcanzada, la meta y qué mueve la cifra. Las dos con texto: no depende solo del color. */
export class PlacaResultado {
  readonly fondo: HTMLElement;
  private readonly caja: HTMLElement;
  private volverFoco: HTMLElement | null = null;
  ultimo: ResultadoIntento | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesPlaca,
  ) {
    this.fondo = document.createElement('div');
    this.fondo.className = 'bl-modal bl-desafio-placa';
    this.fondo.dataset.prueba = 'placa-desafio';
    this.fondo.hidden = true;
    this.fondo.innerHTML = `<div class="bl-modal__caja" role="alertdialog" aria-modal="true" aria-labelledby="bl-desafio-placa-titulo" aria-describedby="bl-desafio-placa-motivo"></div>`;
    this.caja = this.fondo.querySelector('.bl-modal__caja')!;
    raiz.append(this.fondo);
    teclasDeBotonPropias(this.fondo);
    this.fondo.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ds]');
      if (!b) return;
      const a = b.dataset.ds;
      this.cerrar(a === 'cerrar');
      if (a === 'otra-vez') this.acciones.otraVez();
      else if (a === 'lista') this.acciones.lista();
      else this.acciones.cerrar();
    });
    this.fondo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.cerrar(true);
        this.acciones.cerrar();
      } else if (e.key === 'Tab') atraparTab(e, this.caja);
    });
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  mostrar(d: Desafio, r: ResultadoIntento): void {
    this.ultimo = r;
    if (this.fondo.hidden) this.volverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const a = r.alcanzada;
    const valor = a.valor === null ? '—' : `${formatear(a.valor, a.decimales)} ${a.unidad}`;
    const meta = `${r.meta.valor === null ? '—' : formatear(r.meta.valor, r.meta.decimales)} ${r.meta.unidad}`;
    const titulo = r.estado === 'logrado' ? 'Logrado' : 'Falta';
    this.caja.innerHTML = `<p class="bl-desafio-placa__reto">${esc(d.nombre)}</p>
      <h2 id="bl-desafio-placa-titulo" class="bl-desafio-placa__titulo bl-desafio-placa__titulo--${r.estado}" data-prueba="placa-estado">${titulo}</h2>
      <p id="bl-desafio-placa-motivo" class="bl-desafio-placa__motivo" data-prueba="placa-motivo">${esc(r.motivo.charAt(0).toUpperCase() + r.motivo.slice(1))}</p>
      <dl class="bl-desafio-placa__cifras">
        <div><dt>${esc(a.nombre)}</dt><dd data-prueba="placa-cifra">${esc(valor)}</dd></div>
        <div><dt>Meta</dt><dd>${esc(meta)}</dd></div>
      </dl>
      <p class="bl-desafio-placa__mueve">${esc(a.valor === null ? (a.motivo ?? '') : a.queLaMueve)}</p>
      ${r.estado === 'falta' ? `<p class="bl-desafio-placa__pista">${esc(d.pista)}</p>` : ''}
      <div class="bl-desafio-placa__botones">
        <button type="button" class="bl-boton" data-ds="lista" data-prueba="placa-lista">Desafíos</button>
        <button type="button" class="bl-boton" data-ds="otra-vez" data-prueba="placa-otra-vez">Otra vez</button>
        <button type="button" class="bl-boton bl-boton--primario" data-ds="cerrar" data-prueba="placa-cerrar">Seguir</button>
      </div>`;
    this.fondo.hidden = false;
    this.caja.querySelector<HTMLElement>('[data-ds="cerrar"]')?.focus({ preventScroll: true });
  }

  cerrar(devolverFoco: boolean): void {
    if (this.fondo.hidden) return;
    this.fondo.hidden = true;
    if (devolverFoco && this.volverFoco?.isConnected) this.volverFoco.focus({ preventScroll: true });
  }
}
