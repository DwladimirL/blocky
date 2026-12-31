// Nodo `mover-mecanismo` (F22, `MoverYExplotar.md`): lo que se ve al mover el mecanismo — la barra `.bl-mover`, el recorrido punteado, la raya al dedo y la etiqueta sobre la pieza.
// Aquí solo se dibuja: qué se mueve lo dice `src/editor/mover-mecanismo.ts` y lo engancha `src/arranque/mover-mecanismo.ts`.
import './mover.css';

export type EstadoMover = 'elegida' | 'jalando' | 'prueba' | 'fija';

export interface AccionesMover {
  relacionar(): void;
  /** «Dar una vuelta» o «Parar». */
  vuelta(): void;
  separar(): void;
  volver(): void;
  /** ✕. */
  cerrar(): void;
}

export interface VistaMover {
  estado: EstadoMover;
  texto: string;
  /** Da la vuelta ahora. */
  vuelta: boolean;
  /** Se puede dar una vuelta y separar: hay una pieza móvil elegida. */
  conPieza: boolean;
  conRelacionar: boolean;
}

export interface Punto {
  x: number;
  y: number;
}
export interface MarcasMover {
  recorrido: Punto[] | null;
  cerrado: boolean;
  /** La pieza llegó a su tope y el dedo sigue. */
  raya: [Punto, Punto] | null;
  etiqueta: { x: number; y: number; texto: string } | null;
}

export const nuevo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta);
  e.className = clase;
  return e;
};
export function boton(texto: string, prueba: string, alTocar: () => void, clase = 'bl-boton'): HTMLButtonElement {
  const b = nuevo('button', clase);
  b.type = 'button';
  b.textContent = texto;
  b.dataset.prueba = prueba;
  b.addEventListener('click', alTocar);
  return b;
}
const SVG = 'http://www.w3.org/2000/svg';
export function trazo(svg: SVGSVGElement, clase: string): SVGPathElement {
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('class', clase);
  svg.append(p);
  return p;
}
export function lienzoSvg(raiz: HTMLElement, clase: string): SVGSVGElement {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', clase);
  s.setAttribute('aria-hidden', 'true');
  raiz.append(s);
  return s;
}
export const linea = (l: readonly Punto[], cerrada = false): string => (l.length ? `M${l.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}${cerrada ? 'Z' : ''}` : '');

export class PantallaMover {
  private readonly barra = nuevo('div', 'bl-mover');
  private readonly texto = nuevo('span', 'bl-mover__texto');
  private readonly bRelacionar: HTMLButtonElement;
  private readonly bVuelta: HTMLButtonElement;
  private readonly bSeparar: HTMLButtonElement;
  private readonly bVolver: HTMLButtonElement;
  private readonly svg: SVGSVGElement;
  private readonly camino: SVGPathElement;
  private readonly raya: SVGPathElement;
  private readonly medida = nuevo('div', 'bl-medida');
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    a: AccionesMover,
  ) {
    this.barra.dataset.prueba = 'mover';
    this.barra.setAttribute('role', 'toolbar');
    this.barra.setAttribute('aria-label', 'Mover el mecanismo');
    this.texto.setAttribute('role', 'status');
    this.bVolver = boton('Volver a como estaba', 'mover-volver', a.volver, 'bl-boton bl-boton--primario');
    this.bRelacionar = boton('Relacionar', 'mover-relacionar', a.relacionar);
    this.bVuelta = boton('Dar una vuelta', 'mover-vuelta', a.vuelta);
    this.bSeparar = boton('Separar', 'mover-separar', a.separar);
    this.bSeparar.title = 'Sacar la pieza (Mayús+U)';
    const cerrar = boton('✕', 'mover-cerrar', a.cerrar, 'bl-boton bl-mover__cerrar');
    cerrar.setAttribute('aria-label', 'Soltar la pieza');
    this.barra.append(this.texto, this.bVolver, this.bRelacionar, this.bVuelta, this.bSeparar, cerrar);
    this.barra.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.svg = lienzoSvg(raiz, 'bl-recorrido bl-recorrido--mover');
    this.camino = trazo(this.svg, 'bl-recorrido__camino');
    this.raya = trazo(this.svg, 'bl-recorrido__raya');
    const capa = nuevo('div', 'bl-etiquetas bl-mover-etiqueta');
    capa.append(this.medida);
    raiz.append(this.barra, capa);
    this.mostrar(null);
    this.marcar(null);
  }

  mostrar(v: VistaMover | null): void {
    const firma = JSON.stringify(v);
    if (firma === this.firma) return;
    this.firma = firma;
    this.barra.hidden = !v;
    if (v?.estado === 'jalando' || v?.estado === 'prueba') this.raiz.dataset.mover = v.estado;
    else delete this.raiz.dataset.mover;
    if (!v) return;
    this.barra.dataset.estado = v.estado;
    if (v.estado === 'fija') this.barra.dataset.motivo = 'fija';
    else delete this.barra.dataset.motivo;
    this.texto.textContent = v.texto;
    const quieta = v.estado !== 'jalando';
    this.bVolver.hidden = v.estado !== 'prueba';
    this.bRelacionar.hidden = !(v.conRelacionar && v.estado === 'elegida');
    this.bVuelta.hidden = !(quieta && v.conPieza && v.estado !== 'fija');
    this.bVuelta.textContent = v.vuelta ? 'Parar' : 'Dar una vuelta';
    this.bSeparar.hidden = !(quieta && v.conPieza);
  }

  marcar(m: MarcasMover | null): void {
    this.svg.toggleAttribute('hidden', !m);
    this.medida.hidden = !m?.etiqueta;
    if (!m) return;
    this.camino.setAttribute('d', m.recorrido ? linea(m.recorrido, m.cerrado) : '');
    this.raya.setAttribute('d', m.raya ? linea(m.raya) : '');
    if (!m.etiqueta) return;
    this.medida.textContent = m.etiqueta.texto;
    // Entera en la pantalla, aunque la pieza esté junto a un borde.
    const ancho = this.medida.offsetWidth / 2 + 8;
    const x = Math.min(window.innerWidth - ancho, Math.max(ancho, m.etiqueta.x));
    this.medida.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(8, m.etiqueta.y).toFixed(1)}px) translate(-50%, -100%)`;
  }
}
