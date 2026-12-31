// Nodo `vista-explotada` (F22, `MoverYExplotar.md`): su barra (`.bl-explotar`) y las líneas punteadas que llevan cada pieza a su sitio. Aquí solo se dibuja: el orden y las distancias son
// de `src/editor/explotar.ts` y lo engancha `src/arranque/explotar.ts`.
import { boton, lienzoSvg, linea, nuevo, trazo, type Punto } from './mover';
import './explotar.css';

export interface AccionesExplotar {
  /** El dedo en la barra, de 0 a 1. */
  irA(avance: number): void;
  paso(sentido: 1 | -1): void;
  /** «Separar solo», «Armar solo» o «Parar». */
  solo(): void;
  listo(): void;
}

export interface VistaExplotar {
  /** De 0 a 1. */
  avance: number;
  titulo: string;
  nota: string;
  solo: 'Separar solo' | 'Armar solo' | 'Parar';
  /** Hacen falta dos piezas: solo el texto y Listo. */
  una: boolean;
}

export class PantallaExplotar {
  private readonly barra = nuevo('div', 'bl-explotar');
  private readonly titulo = nuevo('b', 'bl-explotar__titulo');
  private readonly nota = nuevo('span', 'bl-explotar__nota');
  private readonly rango = nuevo('input', 'bl-explotar__barra');
  private readonly porCiento = nuevo('span', 'bl-explotar__por-ciento');
  private readonly bAntes: HTMLButtonElement;
  private readonly bDespues: HTMLButtonElement;
  private readonly bSolo: HTMLButtonElement;
  private readonly bListo: HTMLButtonElement;
  private readonly svg: SVGSVGElement;
  private readonly guias: SVGPathElement;

  constructor(
    private readonly raiz: HTMLElement,
    a: AccionesExplotar,
  ) {
    this.barra.dataset.prueba = 'explotar';
    this.barra.setAttribute('role', 'toolbar');
    this.barra.setAttribute('aria-label', 'Vista explotada');
    const textos = nuevo('span', 'bl-explotar__textos');
    textos.setAttribute('role', 'status');
    textos.append(this.titulo, this.nota);
    this.bAntes = boton('◀', 'explotar-antes', () => a.paso(-1));
    this.bAntes.setAttribute('aria-label', 'Un paso menos');
    this.bDespues = boton('▶', 'explotar-despues', () => a.paso(1));
    this.bDespues.setAttribute('aria-label', 'Un paso más');
    this.bSolo = boton('', 'explotar-solo', a.solo);
    this.bListo = boton('Listo', 'explotar-listo', a.listo, 'bl-boton bl-boton--primario');
    Object.assign(this.rango, { type: 'range', min: '0', max: '100', step: '1' });
    this.rango.dataset.prueba = 'explotar-barra';
    this.rango.setAttribute('aria-label', 'Cuánto se separan las piezas');
    this.rango.addEventListener('input', () => a.irA(Number(this.rango.value) / 100));
    this.barra.append(textos, this.bAntes, this.rango, this.bDespues, this.porCiento, this.bSolo, this.bListo);
    this.barra.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.svg = lienzoSvg(raiz, 'bl-explotar-guias');
    this.guias = trazo(this.svg, '');
    raiz.append(this.barra);
    this.mostrar(null);
  }

  mostrar(v: VistaExplotar | null): void {
    this.barra.hidden = !v;
    this.svg.toggleAttribute('hidden', !v || v.una);
    if (!v) {
      delete this.raiz.dataset.explotar;
      this.guias.setAttribute('d', '');
      return;
    }
    this.raiz.dataset.explotar = '';
    // 0 y 100 son solo las puntas.
    const cien = v.avance <= 0 ? 0 : v.avance >= 1 ? 100 : Math.min(99, Math.max(1, Math.round(v.avance * 100)));
    this.barra.dataset.avance = String(cien);
    if (v.una) this.barra.dataset.motivo = 'una';
    else delete this.barra.dataset.motivo;
    for (const e of [this.bAntes, this.bDespues, this.bSolo, this.rango, this.porCiento]) e.hidden = v.una;
    if (this.titulo.textContent !== v.titulo) this.titulo.textContent = v.titulo;
    if (this.nota.textContent !== v.nota) this.nota.textContent = v.nota;
    this.rango.value = String(cien);
    this.rango.setAttribute('aria-valuetext', `${cien} %, ${v.titulo}`);
    this.porCiento.textContent = `${cien} %`;
    this.bSolo.textContent = v.solo;
    this.bAntes.disabled = v.avance <= 0;
    this.bDespues.disabled = v.avance >= 1;
  }

  /** Una línea por pieza, de donde está a su sitio. */
  guiar(l: readonly (readonly Punto[])[]): void {
    this.guias.setAttribute('d', l.map((x) => linea(x)).join(''));
  }

  enfocar(): void {
    (this.bSolo.hidden ? this.bListo : this.rango).focus({ preventScroll: true });
  }
}
