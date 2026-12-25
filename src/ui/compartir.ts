// Nodo `interfaz-informacion` (BL-T15-ENLACE, D-13): la hoja «Compartir por enlace», que abren los botones «Copiar enlace» de Planos. Arma el enlace, lo copia
// y lo deja a la vista en un campo que se puede seleccionar: si el navegador no deja copiar solo (Safari pide otro toque; sin HTTPS no hay portapapeles), queda
// «Copiar» y el campo ya seleccionado. Dice cuánto mide, qué lleva dentro y, si no cabe, ofrece «Exportar».
import { formatear } from './cifras';
import { TOPE_ENLACE_CARACTERES, type EnlaceCreado } from '../planos/enlace';
import './compartir.css';

export interface FuenteCompartir {
  nombre: string;
  /** F18: cuántas etapas lleva, si es un kit. */
  etapas?: number;
  crear(): Promise<EnlaceCreado>;
  exportar(): void;
}

/** La línea de tamaño, con su unidad y qué la mueve; «—» con su motivo si no se pudo medir. Pura. */
export function textoTamanoEnlace(r: EnlaceCreado): string {
  if (r.caracteres === undefined) return r.ok ? '' : `Tamaño del enlace: — (${r.motivo}).`;
  return `Mide ${formatear(r.caracteres, 0)} de ${formatear(TOPE_ENLACE_CARACTERES, 0)} caracteres. Sube con más piezas, formas moldeadas o esculpidas y reglas de Lógica; baja al quitarlas.`;
}

/** Copia un texto; false si el navegador no deja. No lanza. */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

/** F18 (`Instrucciones.md`): qué recibe quien abre el enlace de un kit. Vacío si no es un kit. Pura. */
export const textoKitCompartido = (nombre: string, etapas: number): string =>
  etapas ? `El enlace lleva «${nombre}» con ${etapas === 1 ? 'su etapa' : `sus ${etapas} etapas`}. Quien lo abra puede armarlo pieza por pieza o verlo ya armado.` : '';

export class HojaCompartir {
  private readonly fondo: HTMLDivElement;
  private readonly titulo: HTMLElement;
  private readonly estado: HTMLElement;
  private readonly kit: HTMLElement;
  private readonly tamano: HTMLElement;
  private readonly nota: HTMLElement;
  private readonly fila: HTMLElement;
  private readonly campo: HTMLInputElement;
  private readonly botonExportar: HTMLButtonElement;
  private focoAntes: HTMLElement | null = null;
  private fuente: FuenteCompartir | null = null;
  /** Cada apertura tiene su número: un enlace que termina tarde no pisa la hoja de otro plano. */
  private turno = 0;

  constructor(contenedor: HTMLElement = document.body) {
    contenedor.insertAdjacentHTML(
      'beforeend',
      `<div class="bl-compartir" data-prueba="compartir" hidden>
        <section class="bl-compartir__caja" role="dialog" aria-modal="true" aria-labelledby="bl-compartir-titulo">
          <header class="bl-compartir__cabeza"><h2 id="bl-compartir-titulo"></h2><button type="button" class="bl-boton bl-compartir__cerrar" aria-label="Cerrar Compartir">✕</button></header>
          <p class="bl-compartir__estado" data-prueba="compartir-kit" hidden></p>
          <p class="bl-compartir__estado" role="status" data-prueba="compartir-estado"></p>
          <div class="bl-compartir__fila">
            <input type="text" readonly aria-label="Enlace del vehículo" data-prueba="compartir-enlace" />
            <button type="button" class="bl-boton bl-boton--primario" data-prueba="compartir-copiar">Copiar</button>
          </div>
          <button type="button" class="bl-boton bl-boton--primario bl-compartir__exportar" data-prueba="compartir-exportar" hidden>Exportar archivo</button>
          <p class="bl-compartir__nota" data-prueba="compartir-tamano"></p>
          <p class="bl-compartir__nota" data-prueba="compartir-nota">Quien tenga el enlace ve el vehículo, su nombre, los nombres de sus piezas y las notas de Lógica. No lleva la foto, la fecha ni tus otros planos, y no pasa por ningún servidor del juego. Es una copia de ahora: si cambias el vehículo, copia otro enlace.</p>
        </section>
      </div>`,
    );
    this.fondo = contenedor.lastElementChild as HTMLDivElement;
    const parte = <T extends HTMLElement>(s: string) => this.fondo.querySelector<T>(s)!;
    this.titulo = parte('h2');
    this.estado = parte('[data-prueba="compartir-estado"]');
    this.kit = parte('[data-prueba="compartir-kit"]');
    this.tamano = parte('[data-prueba="compartir-tamano"]');
    this.nota = parte('[data-prueba="compartir-nota"]');
    this.fila = parte('.bl-compartir__fila');
    this.campo = parte('input');
    this.botonExportar = parte('[data-prueba="compartir-exportar"]');
    parte('.bl-compartir__cerrar').addEventListener('click', () => this.cerrar());
    parte('[data-prueba="compartir-copiar"]').addEventListener('click', () => void this.copiarAhora());
    this.botonExportar.addEventListener('click', () => this.fuente?.exportar());
    this.campo.addEventListener('focus', () => this.campo.select());
    this.fondo.addEventListener('pointerdown', (e) => {
      if (e.target === this.fondo) this.cerrar();
    });
    // Con la hoja abierta las teclas son del navegador (Intro y Espacio en el botón, Tab, Ctrl + C en el campo) y no llegan al teclado del juego.
    this.fondo.addEventListener('keydown', (e) => e.stopPropagation());
    // En captura: Esc cierra esta hoja y no llega a Planos ni al taller.
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !this.abierta) return;
        e.preventDefault();
        e.stopPropagation();
        this.cerrar();
      },
      true,
    );
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  async abrir(fuente: FuenteCompartir): Promise<void> {
    if (!this.abierta) this.focoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const turno = ++this.turno;
    this.fuente = fuente;
    this.titulo.textContent = `Compartir «${fuente.nombre}»`;
    const etapas = fuente.etapas ?? 0;
    this.fondo.toggleAttribute('data-instr-compartir', etapas > 0);
    this.kit.textContent = textoKitCompartido(fuente.nombre, etapas);
    this.fila.querySelector('button')!.textContent = etapas ? 'Copiar enlace' : 'Copiar';
    this.botonExportar.textContent = etapas ? 'Guardar archivo .json' : 'Exportar archivo';
    // Con el enlace a la vista, el archivo es la otra salida; si no hay enlace, la principal (abajo).
    this.botonExportar.classList.toggle('bl-boton--primario', !etapas);
    this.kit.hidden = !etapas;
    this.estado.textContent = 'Armando el enlace…';
    this.tamano.textContent = '';
    this.campo.value = '';
    this.fila.hidden = this.nota.hidden = this.botonExportar.hidden = true;
    this.fondo.hidden = false;
    this.fondo.querySelector<HTMLButtonElement>('.bl-compartir__cerrar')!.focus();
    const r = await fuente.crear().catch((): EnlaceCreado => ({ ok: false, motivo: 'algo falló al comprimir el vehículo' }));
    if (turno !== this.turno || !this.abierta) return;
    this.tamano.textContent = textoTamanoEnlace(r);
    if (!r.ok) {
      this.estado.textContent = `No hay enlace: ${r.motivo}. Mándalo como archivo con «${this.botonExportar.textContent}»; se abre con «Importar archivo…» en Planos.`;
      this.botonExportar.classList.add('bl-boton--primario');
      this.botonExportar.hidden = false;
      this.botonExportar.focus();
      return;
    }
    this.campo.value = r.enlace;
    this.fila.hidden = this.nota.hidden = false;
    // El archivo lleva lo mismo que el enlace: con un kit se ofrecen los dos.
    this.botonExportar.hidden = !fuente.etapas;
    this.fila.querySelector('button')!.focus();
    await this.copiarAhora(turno);
  }

  cerrar(): void {
    if (!this.abierta) return;
    this.turno++;
    this.fondo.hidden = true;
    this.focoAntes?.focus?.();
    this.focoAntes = null;
  }

  private async copiarAhora(turno = this.turno): Promise<void> {
    const bien = await copiar(this.campo.value);
    if (turno !== this.turno) return;
    this.estado.textContent = bien ? 'Enlace copiado. Pégalo donde quieras: al abrirlo, el vehículo aparece en el taller.' : `El navegador no dejó copiar solo. Toca «${this.fila.querySelector('button')!.textContent}» o copia el texto del campo.`;
  }
}
