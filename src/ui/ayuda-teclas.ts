// Nodo `interfaz-informacion` · BL-MJ-5 (H12 del inventario de F9): la hoja «?» con los atajos del modo actual. El contenido sale de `hojaDeAtajos`
// (`src/entrada/atajos.ts`), que lo arma desde las tablas de teclas y las descripciones del contrato `entrada.ts`: aquí solo se dibuja.
import type { FrenteF16, FrenteF17, FrenteF18, FrenteF19, ModoAyuda } from '../contratos/entrada';
import { hojaDeAtajos, TITULO_MODO_AYUDA, type GrupoHojaAtajos } from '../entrada/atajos';
import './ayuda-teclas.css';

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const listos = new Set<FrenteF16 | FrenteF17 | FrenteF18 | FrenteF19>();

/** F16 a F19: el frente ya funciona, así que la hoja «?» lista sus teclas. Lo llama su `registrar…` (`src/arranque/encaje.ts`, `dibujo.ts`, `mesa.ts`, `medidas.ts`, `guia-motor.ts`, `kit.ts`, `separar.ts`, `paleta.ts` o `instrucciones.ts`) al enganchar la entrada. */
export function mostrarEnAyuda(frente: FrenteF16 | FrenteF17 | FrenteF18 | FrenteF19): void {
  listos.add(frente);
}

/** El HTML de los grupos de la hoja (puro, para probarlo sin navegador). */
export function htmlHojaAtajos(grupos: readonly GrupoHojaAtajos[]): string {
  return grupos
    .map(
      (g) => `<section class="bl-ayuda__grupo" data-grupo="${g.grupo}">
        <h3 class="bl-ayuda__titulo">${escapar(g.titulo)}</h3>
        <dl class="bl-ayuda__lista">${g.filas
          .map((f) => {
            const teclas = f.soloPantalla
              ? `<span class="bl-ayuda__pantalla">Botón: ${escapar(f.soloPantalla)}</span>`
              : f.teclas.map((t) => `<kbd>${escapar(t)}</kbd>`).join('<span class="bl-ayuda__o"> o </span>');
            const contexto = f.contexto ? ` <span class="bl-ayuda__contexto">(${escapar(f.contexto)})</span>` : '';
            return `<div class="bl-ayuda__fila" data-accion="${f.accion}"><dt>${teclas}</dt><dd>${escapar(f.texto)}${contexto}</dd></div>`;
          })
          .join('')}</dl>
      </section>`,
    )
    .join('');
}

/**
 * La hoja «?»: un diálogo sobre la escena. Se abre con «?» (la acción abstracta `ayudaTeclas`) o con el botón «?» de la barra; se cierra con Esc, «?», ✕ o
 * tocando fuera. Esc la cierra sin subir un nivel en el taller (lo corta aquí con `preventDefault`, como los demás diálogos).
 */
export class HojaAyudaTeclas {
  private readonly fondo: HTMLDivElement;
  private readonly cuerpo: HTMLElement;
  private readonly titulo: HTMLElement;
  private focoAntes: HTMLElement | null = null;
  private modo: ModoAyuda = 'taller';

  constructor(raiz: HTMLElement) {
    raiz.insertAdjacentHTML(
      'beforeend',
      `<div class="bl-ayuda" data-prueba="ayuda-teclas" hidden>
        <section class="bl-ayuda__hoja" role="dialog" aria-modal="true" aria-labelledby="bl-ayuda-titulo">
          <header class="bl-ayuda__cabeza">
            <h2 id="bl-ayuda-titulo">Atajos</h2>
            <button type="button" class="bl-boton bl-ayuda__cerrar" data-prueba="ayuda-cerrar" aria-label="Cerrar la hoja de atajos">✕</button>
          </header>
          <p class="bl-ayuda__nota">Con el dedo, todo esto está en los botones en pantalla. Las teclas cambian con el modo: esta hoja muestra las de ahora.</p>
          <div class="bl-ayuda__cuerpo"></div>
        </section>
      </div>`,
    );
    this.fondo = raiz.lastElementChild as HTMLDivElement;
    this.cuerpo = this.fondo.querySelector('.bl-ayuda__cuerpo')!;
    this.titulo = this.fondo.querySelector('#bl-ayuda-titulo')!;
    this.fondo.querySelector('.bl-ayuda__cerrar')!.addEventListener('click', () => this.cerrar());
    this.fondo.addEventListener('pointerdown', (e) => {
      if (e.target === this.fondo) this.cerrar();
    });
    this.fondo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        e.stopPropagation();
        this.cerrar();
      }
    });
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  get modoMostrado(): ModoAyuda {
    return this.modo;
  }

  abrir(modo: ModoAyuda): void {
    this.modo = modo;
    this.titulo.textContent = `Atajos · ${TITULO_MODO_AYUDA[modo]}`;
    this.cuerpo.innerHTML = htmlHojaAtajos(hojaDeAtajos(modo, listos));
    if (!this.abierta) this.focoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.fondo.hidden = false;
    this.fondo.querySelector<HTMLButtonElement>('.bl-ayuda__cerrar')!.focus();
  }

  cerrar(): void {
    if (!this.abierta) return;
    this.fondo.hidden = true;
    this.focoAntes?.focus?.();
    this.focoAntes = null;
  }

  alternar(modo: ModoAyuda): void {
    if (this.abierta) this.cerrar();
    else this.abrir(modo);
  }
}
