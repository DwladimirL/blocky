// Nodo `pasos-pieza` (F23 · BL-T23-PASOS, `PasosPieza.md`): los pasos como se ven: la lista del panel con las medidas del elegido, la misma lista bajo su pieza en el árbol, la barra «Ver hasta» y la
// pregunta antes de juntarlos. Dibuja un `EstadoPasos` y avisa de cada toque; no sabe del vehículo.
import { escapar } from '../cifras';
import { textoPeso } from './operar-panel';
import type { EstadoPasos, FilaPaso } from './pasos-control';
import type { MedidaDePaso } from '../../editor/pasos';
import './pasos.css';

export interface AccionesPasos {
  elegir(id: string | null): void;
  sumar(medida: string, signo: number): void;
  escribir(medida: string, valor: number): void;
  apagar(id: string, apagar: boolean): void;
  quitar(id: string): void;
  dibujar(id: string): void;
  verHasta(n: number | null): void;
}

const NOMBRE_ESTADO: Record<FilaPaso['estado'], string> = { bien: '', apagado: 'apagado', perdido: 'perdido' };

const fila = (f: FilaPaso, elegido: string | null, donde: 'panel' | 'arbol'): string =>
  `<button type="button" class="bl-paso" role="option" aria-selected="${f.id === elegido}" data-paso="${escapar(f.id)}" data-estado="${f.estado}"${f.tenue ? ' data-tenue' : ''} data-prueba="${donde}-paso-${f.n}"><span class="bl-paso__nombre">${f.n}. ${escapar(f.nombre)}</span>${NOMBRE_ESTADO[f.estado] ? `<span class="bl-paso__estado">${NOMBRE_ESTADO[f.estado]}</span>` : donde === 'panel' ? `<small>${escapar(f.detalle)}</small>` : ''}</button>`;

const campo = (m: MedidaDePaso): string => {
  const n = escapar(m.nombre);
  return `<div class="bl-paso-campo"><span class="bl-paso-campo__nombre" id="bl-paso-${m.id}">${n}</span><button type="button" class="bl-boton" data-paso-suma="-1" data-campo="${m.id}" data-prueba="paso-${m.id}-menos" aria-label="${n}: menos">−</button><input type="text" inputmode="decimal" autocomplete="off" value="${String(m.valor).replace('.', ',')}" data-campo="${m.id}" data-prueba="paso-${m.id}" aria-labelledby="bl-paso-${m.id}" aria-describedby="bl-paso-mueve-${m.id}"><span class="bl-forma__unidad">${m.unidad}</span><button type="button" class="bl-boton" data-paso-suma="1" data-campo="${m.id}" data-prueba="paso-${m.id}-mas" aria-label="${n}: más">＋</button><small id="bl-paso-mueve-${m.id}">${escapar(m.mueve)}</small></div>`;
};
const boton = (acto: string, texto: string, prueba: string, resto = '') => `<button type="button" class="bl-boton" data-paso-acto="${acto}" data-prueba="paso-${prueba}"${resto}>${texto}</button>`;

/** El cuerpo de la sección «Pasos». Pura. */
export function htmlPasos(e: EstadoPasos): string {
  const n = e.filas.length;
  if (!n) return `<div class="bl-pasos" data-n="0" data-prueba="pasos"><p class="bl-insp-nota"><b>Sin pasos todavía</b>Está como salió de la paleta. Lo que le hagas en «Modelar» queda aquí, y se puede cambiar después.</p></div>`;
  const cambio = e.cambioKg !== null && Math.abs(e.cambioKg) >= 0.005 ? `<span class="${e.cambioKg < 0 ? 'bl-mejor' : 'bl-pasos__sube'}" data-prueba="pasos-cambio">${e.cambioKg < 0 ? '▼' : '▲'} ${textoPeso(Math.abs(e.cambioKg))}</span>` : '';
  const peso = `<p class="bl-pasos__peso"><span>${n} ${n === 1 ? 'paso' : 'pasos'}</span><b data-prueba="pasos-peso">${textoPeso(e.pesoKg)}</b>${cambio}</p><p class="bl-pasos__mueve">El peso baja con lo que se quita y sube con lo que se suma.</p>`;
  const lista = `<div class="bl-pasos__lista" role="listbox" aria-label="Pasos de la pieza">${e.filas.map((f) => fila(f, e.elegido?.id ?? null, 'panel')).join('')}</div>`;
  const aviso = e.aviso
    ? `<div class="bl-pasos__aviso" role="status" data-motivo="${e.aviso.motivo}" data-prueba="pasos-aviso"><p>${escapar(e.aviso.texto)}</p>${e.aviso.encender ? boton('encender', `Encender ${escapar(e.aviso.encender.nombre)}`, 'encender-otro', ` data-de="${escapar(e.aviso.encender.id)}"`) : ''}</div>`
    : '';
  const x = e.elegido;
  const suyo = x
    ? `<div class="bl-pasos__elegido" role="group" aria-label="${escapar(x.nombre)}">${e.medidas.map(campo).join('')}<div class="bl-pasos__actos">${e.esDibujo && x.estado !== 'apagado' ? boton('dibujar', 'Cambiar el dibujo', 'dibujar') : ''}${
        x.estado === 'apagado' ? boton('encender', 'Encender este paso', 'encender') : e.puedeApagar ? boton('apagar', 'Apagar este paso', 'apagar') : ''
      }${boton('quitar', 'Quitar este paso', 'quitar')}</div></div>`
    : '<p class="bl-pasos__mueve">Toca un paso para cambiarlo. También puedes tocarlo en la pieza.</p>';
  const choque = e.choque ? `<p class="bl-pasos__mueve" data-prueba="pasos-choque">${escapar(e.choque)}</p>` : '';
  const rehace = e.rehaciendo ? '<p class="bl-pasos__rehace" role="status" data-prueba="pasos-rehaciendo">Rehaciendo…</p>' : '';
  return `<div class="bl-pasos" data-n="${n}"${e.rehaciendo ? ' data-estado="rehaciendo" aria-busy="true"' : ''} data-prueba="pasos">${peso}${rehace}${lista}${aviso}${suyo}${choque}${e.hasta === null ? boton('ver', 'Ver paso a paso', 'ver') : ''}</div>`;
}

/** Lo que dice la barra «Ver hasta». Pura. */
export const textoHasta = (e: Pick<EstadoPasos, 'filas' | 'hasta'>): string => (e.hasta === null || e.hasta >= e.filas.length ? 'Pieza terminada' : `Vista hasta el paso ${e.hasta}: ${e.filas[e.hasta - 1]!.nombre}`);

/** Un número escrito a mano, con coma o punto; NaN si no lo es. Pura. */
export const leerNumero = (s: string): number => (/^\s*-?\d+([.,]\d+)?\s*$/.test(s) ? Number(s.trim().replace(',', '.')) : NaN);

/** Los toques y el teclado de la lista y de sus campos, en el panel o en el árbol. */
function conectar(caja: HTMLElement, a: AccionesPasos, elegido: () => string | null, repintar: () => void): void {
  caja.addEventListener('click', (ev) => {
    const t = (ev.target as Element).closest<HTMLElement>('[data-paso], [data-paso-suma], [data-paso-acto]');
    if (!t) return;
    const { paso, pasoSuma, pasoActo, campo: medida, de } = t.dataset;
    const id = de ?? elegido();
    if (paso !== undefined) return a.elegir(paso === elegido() ? null : paso);
    if (pasoSuma !== undefined) return a.sumar(medida!, Number(pasoSuma));
    if (pasoActo === 'ver') return a.verHasta(1);
    if (id === null) return;
    if (pasoActo === 'apagar' || pasoActo === 'encender') return a.apagar(id, pasoActo === 'apagar');
    if (pasoActo === 'quitar') return a.quitar(id);
    if (pasoActo === 'dibujar') a.dibujar(id);
  });
  const escribir = (i: HTMLInputElement) => a.escribir(i.dataset.campo!, leerNumero(i.value));
  caja.addEventListener('change', (ev) => ev.target instanceof HTMLInputElement && ev.target.dataset.hecho === undefined && escribir(ev.target));
  caja.addEventListener('focusin', (ev) => ev.target instanceof HTMLInputElement && ev.target.select());
  caja.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (t instanceof HTMLInputElement) {
      ev.stopPropagation();
      const suPaso = caja.querySelector<HTMLElement>('.bl-paso[aria-selected="true"]');
      if (ev.key === 'Enter') {
        // Como en la hoja «Dibujar», el foco sale del campo: con él dentro, Ctrl + Z sería del campo y no del taller. Al irse el foco, el campo no repite el cambio.
        ev.preventDefault();
        t.dataset.hecho = '';
        suPaso?.focus({ preventScroll: true });
        escribir(t);
      } else if ((ev.ctrlKey || ev.metaKey) && /^[zy]$/i.test(ev.key) && t.value === t.defaultValue && suPaso) {
        // Sin nada a medio escribir (se cambió con ↑ ↓), deshacer es del taller.
        ev.preventDefault();
        suPaso.focus({ preventScroll: true });
        suPaso.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, code: ev.code, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, shiftKey: ev.shiftKey, bubbles: true, cancelable: true }));
      }
      else if (ev.key === 'Escape') (ev.preventDefault(), repintar());
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') (ev.preventDefault(), a.sumar(t.dataset.campo!, ev.key === 'ArrowUp' ? 1 : -1));
      return;
    }
    if (!t.classList.contains('bl-paso') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    // En la lista, ↑ ↓ pasan de un paso a otro; Intro o Espacio lo eligen, como cualquier botón.
    const filas = [...t.parentElement!.querySelectorAll<HTMLElement>('.bl-paso')];
    const otra = ev.key === 'ArrowDown' ? filas[filas.indexOf(t) + 1] : ev.key === 'ArrowUp' ? filas[filas.indexOf(t) - 1] : null;
    if (otra !== null) (ev.preventDefault(), otra?.focus());
    if (otra !== null || ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation();
  });
}

export class PasosEnPantalla {
  private readonly barra: HTMLElement;
  private readonly titulo: HTMLElement;
  private readonly corredera: HTMLInputElement;
  private readonly enArbol: HTMLElement;
  private readonly juntar: HTMLDialogElement;
  private readonly etiqueta: HTMLElement;
  private alSi: (() => void) | null = null;
  private e: EstadoPasos | null = null;
  private htmlArbol = '';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly a: AccionesPasos,
  ) {
    this.barra = document.createElement('section');
    this.barra.className = 'bl-pasos-hasta';
    this.barra.hidden = true;
    this.barra.dataset.prueba = 'pasos-hasta';
    this.barra.setAttribute('aria-label', 'Ver hasta un paso');
    this.barra.innerHTML = `<h3 aria-live="polite" data-prueba="pasos-hasta-titulo"></h3><div class="bl-pasos-hasta__fila"><button type="button" class="bl-boton" data-va="-1" data-prueba="pasos-hasta-menos" aria-label="Paso anterior">◀</button><input type="range" min="1" step="1" aria-label="Ver hasta el paso" data-prueba="pasos-hasta-barra"><button type="button" class="bl-boton" data-va="1" data-prueba="pasos-hasta-mas" aria-label="Paso siguiente">▶</button><button type="button" class="bl-boton bl-boton--primario" data-va="todo" data-prueba="pasos-hasta-listo">Verla entera</button></div><p>Es solo una vista: no borra nada.</p>`;
    this.titulo = this.barra.querySelector('h3')!;
    this.corredera = this.barra.querySelector('input')!;
    this.barra.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.barra.addEventListener('click', (ev) => {
      const va = (ev.target as Element).closest<HTMLElement>('[data-va]')?.dataset.va;
      if (va) a.verHasta(va === 'todo' ? null : (this.e?.hasta ?? 1) + Number(va));
    });
    this.corredera.addEventListener('input', () => a.verHasta(Number(this.corredera.value)));

    this.etiqueta = document.createElement('div');
    this.etiqueta.className = 'bl-pasos-etiqueta';
    this.etiqueta.hidden = true;
    this.etiqueta.dataset.prueba = 'pasos-etiqueta';

    this.juntar = document.createElement('dialog');
    this.juntar.className = 'bl-juntar';
    this.juntar.dataset.prueba = 'juntar';
    this.juntar.setAttribute('aria-labelledby', 'bl-juntar-titulo');
    this.juntar.setAttribute('aria-describedby', 'bl-juntar-texto');
    this.juntar.innerHTML = `<h2 id="bl-juntar-titulo"></h2><p id="bl-juntar-texto"></p><div class="bl-juntar__fila"><button type="button" class="bl-boton bl-boton--primario" data-juntar="no" data-prueba="juntar-no" autofocus>Seguir con los pasos</button><button type="button" class="bl-boton" data-juntar="si" data-prueba="juntar-si">Juntar y esculpir</button></div>`;
    this.juntar.addEventListener('click', (ev) => {
      const que = (ev.target as Element).closest<HTMLElement>('[data-juntar]')?.dataset.juntar;
      if (!que) return;
      const si = this.alSi;
      this.juntar.close();
      if (que === 'si') si?.();
    });
    this.juntar.addEventListener('close', () => (this.alSi = null));
    // Mientras pregunta, ninguna tecla es del taller.
    for (const t of ['keydown', 'keyup', 'pointerdown'] as const) this.juntar.addEventListener(t, (ev) => ev.stopPropagation());
    raiz.append(this.etiqueta, this.barra, this.juntar);

    this.enArbol = document.createElement('div');
    this.enArbol.className = 'bl-pasos-arbol';
    this.enArbol.setAttribute('role', 'listbox');
    this.enArbol.setAttribute('aria-label', 'Pasos de la pieza elegida');
    this.enArbol.dataset.prueba = 'arbol-pasos';
    this.enArbol.hidden = true;
    conectar(this.enArbol, a, () => this.e?.elegido?.id ?? null, () => {});
    this.vigilarArbol();
  }

  /** Escribe la sección del panel. */
  pintarSeccion(cuerpo: HTMLElement, e: EstadoPasos): void {
    const caja = document.createElement('div');
    caja.innerHTML = htmlPasos(e);
    const raiz = caja.firstElementChild as HTMLElement;
    conectar(raiz, this.a, () => e.elegido?.id ?? null, () => (raiz.querySelectorAll('input').forEach((i) => (i.value = i.defaultValue)), (document.activeElement as HTMLElement | null)?.blur()));
    cuerpo.append(raiz);
    // Recién elegido (en la pieza, en el árbol o aquí), su medida queda a la vista; el panel repone su altura después de pintar.
    const id = e.elegido?.id ?? null;
    if (id !== null && id !== this.elegidoVisto)
      requestAnimationFrame(() => {
        for (const x of raiz.querySelectorAll('.bl-pasos__elegido > :first-child, .bl-paso[aria-selected="true"]')) x.scrollIntoView({ block: 'nearest' });
      });
    this.elegidoVisto = id;
  }
  private elegidoVisto: string | null = null;

  /** La barra «Ver hasta» y la lista del árbol. */
  mostrar(e: EstadoPasos | null): void {
    this.e = e;
    const ve = !!e && e.hasta !== null;
    if (!ve && this.barra.contains(document.activeElement)) document.getElementById('bl-lienzo')?.focus({ preventScroll: true });
    this.barra.hidden = !ve;
    this.raiz.toggleAttribute('data-ver-hasta', ve);
    if (ve) {
      this.titulo.textContent = textoHasta(e);
      this.corredera.max = String(e.filas.length);
      this.corredera.value = String(e.hasta);
      this.corredera.setAttribute('aria-valuetext', textoHasta(e));
      const va = (d: string) => this.barra.querySelector<HTMLButtonElement>(`[data-va="${d}"]`)!;
      va('-1').disabled = e.hasta! <= 1;
      va('1').disabled = e.hasta! >= e.filas.length;
    }
    const html = e?.filas.map((f) => fila(f, e.elegido?.id ?? null, 'arbol')).join('') ?? '';
    if (html !== this.htmlArbol) {
      const foco = this.enArbol.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.paso : undefined;
      this.htmlArbol = this.enArbol.innerHTML = html;
      if (foco !== undefined) this.enArbol.querySelector<HTMLElement>(`[data-paso="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
      this.enArbol.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }
    this.ponerEnArbol();
  }

  /** La medida del paso elegido, sobre lo que hizo; null la quita. */
  etiquetar(en: { x: number; y: number } | null): void {
    const x = this.e?.elegido;
    this.etiqueta.hidden = !en || !x;
    if (!en || !x) return;
    const texto = `${x.n} · ${x.detalle}`;
    if (this.etiqueta.textContent !== texto) this.etiqueta.textContent = texto;
    this.etiqueta.style.transform = `translate(${en.x.toFixed(1)}px, ${en.y.toFixed(1)}px) translate(-50%, -50%)`;
  }

  /** La barra va en lo que dejan libre el árbol y el panel, encima de la tira de piezas si está abajo. */
  ponerBarra(): void {
    if (this.barra.hidden) return;
    const [w, h] = [window.innerWidth, window.innerHeight];
    const caja = (s: string) => {
      const r = this.raiz.querySelector(s)?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? r : null;
    };
    const paleta = caja('.bl-paleta');
    const arbol = caja('.bl-izq-arbol');
    const panel = caja('.bl-insp');
    const izq = Math.max(paleta && paleta.width < w * 0.5 ? paleta.right : 0, arbol && arbol.width < w * 0.5 ? arbol.right : 0);
    const der = panel && panel.width < w * 0.7 ? w - panel.left : 0;
    const abajo = paleta && paleta.width >= w * 0.5 && paleta.top > h / 2 ? h - paleta.top : 0;
    const texto = `--ps-izq:${Math.round(izq)}px;--ps-der:${Math.round(der)}px;--ps-abajo:${Math.round(abajo)}px`;
    if (this.barra.style.cssText.replace(/\s/g, '') !== `${texto};`) this.barra.style.cssText = texto;
  }

  /** Pregunta antes de juntar; el foco queda en seguir con los pasos, y Esc también es eso. */
  preguntar(cuantos: number, nombre: string, si: () => void): void {
    if (this.juntar.open) return;
    this.alSi = si;
    this.juntar.querySelector('h2')!.textContent = cuantos === 1 ? 'Se va a juntar 1 paso' : `Se van a juntar los ${cuantos} pasos`;
    this.juntar.querySelector('p')!.textContent = `Al esculpir a mano, «${nombre}» guarda su forma de ahora como un solo paso, y las medidas de antes ya no se cambian. Puedes volver con Deshacer.`;
    this.juntar.showModal();
  }

  // — Bajo su pieza en el árbol —

  /**
   * El árbol dibuja sus filas a mano, solo las que se ven, y no sabe de pasos: la lista va encajada bajo la fila de la pieza, y las de después se corren. Con más de cinco pasos, la lista se desliza
   * por dentro: el árbol dibuja seis filas de sobra, así que nunca queda un hueco.
   */
  private vigilarArbol(): void {
    if (typeof MutationObserver === 'undefined') return;
    const buscar = () => {
      const alto = this.raiz.querySelector('.bl-arbol-alto');
      if (!alto) return false;
      alto.parentElement!.append(this.enArbol);
      new MutationObserver(() => this.ponerEnArbol()).observe(alto, { childList: true });
      return true;
    };
    if (!buscar()) queueMicrotask(buscar);
  }

  private activa = '';
  private ponerEnArbol(): void {
    const lista = this.enArbol.parentElement;
    const alto = lista?.querySelector<HTMLElement>('.bl-arbol-alto');
    if (!lista || !alto) return;
    const filas = [...alto.querySelectorAll<HTMLElement>('.bl-arbol-fila')];
    const suya = this.e?.filas.length ? filas.find((f) => f.dataset.claseFila === 'pieza' && f.getAttribute('aria-selected') === 'true') : undefined;
    // Deslizada lejos, su fila no está dibujada: la lista se queda donde estaba.
    const lejos = !suya && !!this.e?.filas.length && !this.enArbol.hidden && filas.length > 0 && !filas.some((f) => Number(f.dataset.i) === Number(this.enArbol.dataset.i));
    if (!suya && !lejos) {
      this.enArbol.hidden = true;
      alto.style.marginBottom = '';
      for (const f of filas) f.style.transform = '';
      return;
    }
    if (suya) {
      this.enArbol.hidden = false;
      this.enArbol.dataset.i = suya.dataset.i!;
      this.enArbol.style.top = `${suya.offsetTop + suya.offsetHeight}px`;
      this.enArbol.style.setProperty('--nivel', suya.style.getPropertyValue('--nivel') || '1');
    }
    const corre = this.enArbol.offsetHeight;
    alto.style.marginBottom = `${corre}px`;
    for (const f of filas) f.style.transform = Number(f.dataset.i) > Number(this.enArbol.dataset.i) ? `translateY(${corre}px)` : '';
    // Con el teclado, la fila activa que quedó corrida fuera de la vista se trae.
    const activa = filas.find((f) => f.dataset.activa !== undefined);
    if (activa && activa.id !== this.activa) {
      this.activa = activa.id;
      const abajo = activa.offsetTop + activa.offsetHeight + (activa.style.transform ? corre : 0) - (lista.scrollTop + lista.clientHeight);
      if (abajo > 0 && document.activeElement === lista) lista.scrollTop += abajo;
    }
  }
}
