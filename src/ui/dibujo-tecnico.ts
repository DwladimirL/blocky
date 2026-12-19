// Nodo `interfaz-informacion` · BL-MJ-15: la hoja «Plano con cotas». Vista previa del plano de ingeniería (A4 apaisado, `planos/dibujo/hoja.ts`), las cotas
// como cifras con unidad y qué las mueve, «Líneas ocultas», «Descargar SVG» e «Imprimir» (el navegador lo pasa a PDF). Todo son botones nativos: teclado
// y toque. Esc, ✕ o tocar fuera la cierran (Esc se corta aquí, como en los demás diálogos, para no subir un nivel en el taller).
import type { Cifra } from '../contratos/stats';
import type { HojaDibujo } from '../planos/dibujo/hoja';
import type { ClaveMedida } from '../planos/dibujo/medidas';
import { textoCifra } from '../planos/dibujo/medidas';
import './dibujo-tecnico.css';

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Lo que pide la hoja para dibujarse: el plano con o sin líneas ocultas, y el nombre del archivo. */
export interface FuenteDibujo {
  dibujar(ocultas: boolean): HojaDibujo;
  nombreArchivo(): string;
  /** La masa del vehículo (de la hoja de stats). */
  masa(): Cifra;
}

const ORDEN: ClaveMedida[] = ['largo', 'ancho', 'alto', 'entreEjes', 'alturaSuelo'];

/** El HTML de la lista de cotas (puro, para probarlo sin navegador): cada cifra con su unidad y qué la sube o la baja, o «—» con su motivo. */
export function htmlCifrasDibujo(h: Pick<HojaDibujo, 'medidas' | 'escala' | 'cabe'>, masa: Cifra): string {
  const fila = (c: Cifra, clave: string) =>
    `<div class="bl-dt__cifra" data-cifra="${clave}"><dt>${escapar(c.nombre)}</dt><dd><strong>${escapar(textoCifra(c))}</strong><small>${escapar(c.queLaMueve)}</small></dd></div>`;
  const escala = `<div class="bl-dt__cifra" data-cifra="escala"><dt>Escala</dt><dd><strong>1:${h.escala}</strong><small>${
    h.cabe ? 'La más grande que cabe en A4. Pasa a 1:20, 1:50… si el vehículo crece; a 1:10, 1:5 si se achica.' : 'Ni a 1:1000 cabe en A4: el dibujo se sale de la hoja.'
  }</small></dd></div>`;
  return `<dl class="bl-dt__cifras">${ORDEN.map((k) => fila(h.medidas.cifras[k], k)).join('')}${fila(masa, 'masa')}${escala}</dl>`;
}

export class HojaDibujoTecnico {
  private readonly fondo: HTMLDivElement;
  private readonly previa: HTMLElement;
  private readonly cifras: HTMLElement;
  private readonly ocultas: HTMLInputElement;
  private ultima: HojaDibujo | null = null;
  private focoAntes: HTMLElement | null = null;

  constructor(
    private readonly fuente: FuenteDibujo,
    contenedor: HTMLElement = document.body,
  ) {
    contenedor.insertAdjacentHTML(
      'beforeend',
      `<div class="bl-dt" data-prueba="dibujo-tecnico" hidden>
        <section class="bl-dt__caja" role="dialog" aria-modal="true" aria-labelledby="bl-dt-titulo">
          <header class="bl-dt__cabeza">
            <h2 id="bl-dt-titulo">Plano con cotas</h2>
            <button type="button" class="bl-boton bl-dt__cerrar" data-prueba="dt-cerrar" aria-label="Cerrar el plano con cotas">✕</button>
          </header>
          <div class="bl-dt__acciones">
            <label class="bl-dt__opcion"><input type="checkbox" data-prueba="dt-ocultas" /> Líneas ocultas</label>
            <button type="button" class="bl-boton" data-prueba="dt-descargar">Descargar SVG</button>
            <button type="button" class="bl-boton bl-boton--primario" data-prueba="dt-imprimir">Imprimir</button>
          </div>
          <div class="bl-dt__previa" data-prueba="dt-previa"></div>
          <p class="bl-dt__nota">Tamaño A4 apaisado. Al imprimir sale en negro sobre blanco; para un PDF, elige «Guardar como PDF» en la ventana de imprimir.</p>
          <div class="bl-dt__lista"></div>
        </section>
      </div>`,
    );
    this.fondo = contenedor.lastElementChild as HTMLDivElement;
    this.previa = this.fondo.querySelector('.bl-dt__previa')!;
    this.cifras = this.fondo.querySelector('.bl-dt__lista')!;
    this.ocultas = this.fondo.querySelector('[data-prueba="dt-ocultas"]')!;
    this.fondo.querySelector('.bl-dt__cerrar')!.addEventListener('click', () => this.cerrar());
    this.fondo.querySelector('[data-prueba="dt-descargar"]')!.addEventListener('click', () => this.descargar());
    this.fondo.querySelector('[data-prueba="dt-imprimir"]')!.addEventListener('click', () => this.imprimir());
    this.ocultas.addEventListener('change', () => this.dibujar());
    this.fondo.addEventListener('pointerdown', (e) => {
      if (e.target === this.fondo) this.cerrar();
    });
    // En captura y en el documento: aunque el foco se haya ido al cuerpo (tras imprimir), Esc cierra la hoja y no llega al taller.
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.abierta) {
          e.preventDefault();
          e.stopPropagation();
          this.cerrar();
        }
      },
      true,
    );
    window.addEventListener('afterprint', () => document.body.classList.remove('bl-dt-imprimiendo'));
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  /** La última hoja dibujada (para las pruebas en el navegador). */
  get hoja(): HojaDibujo | null {
    return this.ultima;
  }

  abrir(): void {
    if (!this.abierta) this.focoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.fondo.hidden = false;
    this.dibujar();
    this.fondo.querySelector<HTMLButtonElement>('.bl-dt__cerrar')!.focus();
  }

  cerrar(): void {
    if (!this.abierta) return;
    this.fondo.hidden = true;
    document.body.classList.remove('bl-dt-imprimiendo');
    this.focoAntes?.focus?.();
    this.focoAntes = null;
  }

  private dibujar(): void {
    const h = this.fuente.dibujar(this.ocultas.checked);
    this.ultima = h;
    this.previa.innerHTML = h.svg;
    this.cifras.innerHTML = htmlCifrasDibujo(h, this.fuente.masa());
  }

  private descargar(): void {
    if (!this.ultima) return;
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${this.ultima.svg}`], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = this.fuente.nombreArchivo();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  private imprimir(): void {
    document.body.classList.add('bl-dt-imprimiendo');
    window.print();
  }
}
