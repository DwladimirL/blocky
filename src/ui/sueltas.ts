// Nodo `separar-piezas` (F18, `SepararPiezas.md`): lo que se lee al jalar una pieza (`.bl-separar`), la flecha de la elegida (`.bl-jala`), la línea de las sueltas en el panel
// (`.bl-stats-sueltas`) y el aviso antes de probar (`.bl-aviso-sueltas`). Aquí solo se dibuja: los textos los dan `src/editor/separar.ts` y `src/editor/sueltas.ts`, y lo
// engancha `src/arranque/separar.ts`. La marca de cada suelta en la escena es de `src/render/escena.ts`.
import { UMBRAL_SEPARAR_PX } from '../contratos/seleccion';
import { textoAvisoSueltas, textoLineaSueltas, textoSueltasEnMesa, type Sueltas } from '../editor/sueltas';
import type { VistaSeparar } from '../editor/taller/separar';
import './sueltas.css';

/** Cuánto queda a la vista «Volvió a su sitio» y dónde quedó, en ms. */
const AVISO_MS = 2500;
/** La flecha va así de lejos de lo que tiene debajo, en px. */
const AIRE_FLECHA_PX = 22;

export interface AccionesSueltas {
  verlas(): void;
  probarIgual(): void;
}

const nuevo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta);
  e.className = clase;
  return e;
};

function boton(texto: string, prueba: string, alTocar: () => void, clase = 'bl-boton'): HTMLButtonElement {
  const b = nuevo('button', clase);
  b.type = 'button';
  b.textContent = texto;
  b.dataset.prueba = prueba;
  b.addEventListener('click', alTocar);
  return b;
}

/** Una cadena abierta: dos eslabones que no se tocan. */
const CADENA = '<svg class="bl-suelta" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M10 8.5H7a3.5 3.5 0 0 0 0 7h3M14 8.5h3a3.5 3.5 0 0 1 0 7h-3" transform="rotate(-45 12 12)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export class PantallaSueltas {
  private readonly placa = nuevo('div', 'bl-separar');
  private readonly titulo = nuevo('b', 'bl-separar__que');
  private readonly nota = nuevo('small', 'bl-separar__nota');
  private readonly aro = nuevo('div', 'bl-separar-aro');
  private readonly flecha = nuevo('div', 'bl-jala');
  private readonly aviso = nuevo('div', 'bl-aviso-sueltas');
  private readonly textoAviso = nuevo('span', 'bl-aviso-sueltas__texto');
  private readonly lineas: { linea: HTMLElement; texto: HTMLElement }[];
  private reloj = 0;

  constructor(
    private readonly raiz: HTMLElement,
    acciones: AccionesSueltas,
  ) {
    const icono = nuevo('span', 'bl-separar__icono');
    icono.innerHTML = CADENA;
    const textos = nuevo('span', 'bl-separar__textos');
    textos.append(this.titulo, this.nota);
    this.placa.append(icono, textos);
    this.placa.setAttribute('role', 'status');
    this.placa.dataset.prueba = 'separar';
    this.flecha.textContent = '↑';
    this.flecha.setAttribute('aria-hidden', 'true');
    this.aro.setAttribute('aria-hidden', 'true');
    this.aviso.setAttribute('role', 'alert');
    this.aviso.dataset.prueba = 'aviso-sueltas';
    this.aviso.append(this.textoAviso, boton('Verlas', 'aviso-verlas', acciones.verlas), boton('Probar igual ▶', 'aviso-probar-igual', acciones.probarIgual, 'bl-boton bl-boton--primario'));
    this.placa.hidden = this.aro.hidden = this.flecha.hidden = this.aviso.hidden = true;
    raiz.append(this.placa, this.aro, this.flecha, this.aviso);
    this.lineas = [0, 1].map(() => {
      const linea = nuevo('div', 'bl-stats-sueltas');
      const texto = nuevo('span', 'bl-stats-sueltas__texto');
      linea.innerHTML = CADENA;
      linea.append(texto, boton('Verlas', 'verlas', acciones.verlas));
      linea.dataset.prueba = 'sueltas';
      return { linea, texto };
    });
  }

  /** Lo que se jala; null cuando ya no. */
  mostrar(v: VistaSeparar | null): void {
    const d = this.raiz.dataset;
    this.aro.hidden = v?.estado !== 'antes';
    if (!v) {
      delete d.separar;
      delete d.separarVan;
      delete d.separarConjunto;
      this.placa.hidden = true;
      return;
    }
    this.quitarAviso();
    d.separar = v.estado;
    d.separarVan = String(v.seVa.van.length);
    if (v.seVa.conjunto !== null) d.separarConjunto = '';
    if (v.estado === 'antes') {
      const lado = 2 * UMBRAL_SEPARAR_PX[v.dedo ? 'dedo' : 'raton'];
      Object.assign(this.aro.style, { left: `${v.inicio.x}px`, top: `${v.inicio.y}px`, width: `${lado}px`, height: `${lado}px` });
    }
    // Donde se puede dejar, primero qué pasa al soltar.
    const sitio = v.estado === 'conector' || v.estado === 'suelo';
    this.escribir(sitio ? v.alSoltar! : v.texto, sitio ? v.texto : v.alSoltar);
  }

  private escribir(que: string, nota: string | null): void {
    this.titulo.textContent = que;
    this.nota.textContent = nota ?? '';
    this.nota.hidden = !nota;
    this.placa.hidden = false;
  }

  private quitarAviso(): void {
    window.clearTimeout(this.reloj);
    delete this.raiz.dataset.separarAviso;
  }

  /** Terminó: volvió a su sitio (`cancelada`) o quedó en otro. Se quita solo. */
  avisar(tipo: 'cancelada' | 'suelta' | 'unida', texto: string): void {
    this.quitarAviso();
    this.raiz.dataset.separarAviso = tipo;
    this.escribir(texto, tipo === 'suelta' ? 'Se deshace con un solo Deshacer' : null);
    this.reloj = window.setTimeout(() => {
      delete this.raiz.dataset.separarAviso;
      if (this.raiz.dataset.separar === undefined) this.placa.hidden = true;
    }, AVISO_MS);
  }

  /** La flecha de lo elegido, encima de él y del gizmo, en px de la ventana. */
  ponerFlecha(p: { x: number; y: number } | null): void {
    this.flecha.hidden = !p;
    if (p) this.flecha.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y - AIRE_FLECHA_PX)}px) translate(-50%, -50%)`;
  }

  /** La línea del panel, en el del vehículo o en el de la mesa. Los paneles se redibujan enteros: si se la llevaron, vuelve. */
  ponerLinea(s: Sueltas, enMesa: boolean): void {
    const d = this.raiz.dataset;
    if (s.uids.length) d.sueltas = String(s.uids.length);
    else delete d.sueltas;
    for (const [i, { linea, texto }] of this.lineas.entries()) {
      if (!s.uids.length || enMesa !== (i === 1)) {
        linea.remove();
        continue;
      }
      const dice = enMesa ? textoSueltasEnMesa(s) : textoLineaSueltas(s);
      if (texto.textContent !== dice) texto.textContent = dice;
      const cuerpo = this.raiz.querySelector<HTMLElement>(enMesa ? '.bl-mesa-panel .bl-stats__cuerpo' : '[data-prueba="panel-stats"] .bl-stats__cuerpo');
      if (enMesa && linea.nextElementSibling !== cuerpo) cuerpo?.before(linea);
      else if (!enMesa && cuerpo && linea.parentElement !== cuerpo) cuerpo.prepend(linea);
    }
  }

  /** Cuántas se recorren con «Verlas»; null si no. */
  ponerRecorrido(de: number | null): void {
    if (de === null) delete this.raiz.dataset.sueltaDe;
    else this.raiz.dataset.sueltaDe = String(de);
  }

  /** El aviso antes de probar; null lo quita. */
  avisarAlProbar(s: Sueltas | null): void {
    this.aviso.hidden = !s;
    if (!s) return void (this.raiz.dataset.aviso === 'sueltas' && delete this.raiz.dataset.aviso);
    this.quitarAviso();
    this.placa.hidden = true;
    this.raiz.dataset.aviso = 'sueltas';
    this.textoAviso.textContent = textoAvisoSueltas(s);
    this.aviso.querySelector<HTMLButtonElement>('.bl-boton--primario')!.focus({ preventScroll: true });
  }

  get avisando(): boolean {
    return !this.aviso.hidden;
  }
}
