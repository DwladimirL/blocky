// La banda de avisos de la prueba (`AvisosInteraccion.md`, `.bl-aviso12`). Está desde el arranque, aparte del modo «Escenario» (`src/ui/modo-escenario.ts`), que llega al usarlo
// (F20, BL-T20-PESO): sale en cualquier prueba.
import type { AvisoBanda } from '../render/objetos-mundo';

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 2, `AvisosInteraccion.md` A8, A9, A11, A12): los avisos de F13 en la misma banda. Su `tipo` (el `data-tipo`) es suyo, por eso no
 * entran en `AvisoBanda` (de `render/objetos-mundo.ts`); `tono` dice el borde: `worse` (A8 se hunde, A9 se soltó) o `warn` (A11, A12). Los `worse` van primero.
 */
export interface AvisoBandaF13 extends Omit<AvisoBanda, 'tipo'> {
  tipo: 'se-hunde' | 'se-solto' | 'helice-fuera-del-agua' | 'helice-sin-motor';
  tono: 'worse' | 'warn';
}

/** Un aviso de la banda: de F12 (siempre `warn`) o de F13 (con su tono). */
export type AvisoDeBanda = AvisoBanda | AvisoBandaF13;

/** El tono de un aviso de la banda: el suyo en F13; `warn` en los de F12. Pura. */
export const tonoDeAviso = (a: AvisoDeBanda): 'worse' | 'warn' => ('tono' in a ? a.tono : 'warn');

/**
 * Dónde entra un aviso nuevo en la cola de la banda: un `worse` va tras los `worse` que ya esperan (antes de los `warn`, aunque uno de ellos se esté viendo:
 * «con A9 y otro a la vez, se ve A9 con «+1»»); un `warn`, al final. Pura.
 */
export function indiceEnCola(cola: readonly AvisoDeBanda[], nuevo: AvisoDeBanda): number {
  if (tonoDeAviso(nuevo) !== 'worse') return cola.length;
  const i = cola.findIndex((a) => tonoDeAviso(a) !== 'worse');
  return i < 0 ? cola.length : i;
}
import { escapar } from '../ui/cifras';
import '../ui/modo-escenario.css';

/** El HTML de la banda de avisos de F12 (`AvisosInteraccion.md`): uno a la vez, «+N» con los demás, ⌄ abre «Qué hacer», ✕ cierra. */
export function htmlBandaAviso(a: AvisoDeBanda, mas: number, abierta: boolean): string {
  return `<div class="bl-aviso12__fila"><strong class="bl-aviso12__titulo">${escapar(a.titulo)}</strong> <span class="bl-aviso12__cifra">${escapar(a.cifra)}</span>
      ${mas > 0 ? `<button type="button" class="bl-boton bl-aviso12__mas" data-aviso12="mas" aria-label="Ver ${mas} aviso${mas === 1 ? '' : 's'} más">+${mas}</button>` : ''}
      <button type="button" class="bl-boton bl-aviso12__abrir" data-aviso12="abrir" aria-expanded="${abierta}" aria-label="${abierta ? 'Cerrar el detalle' : 'Qué hacer'}">${abierta ? '⌃' : '⌄'}</button>
      <button type="button" class="bl-boton bl-aviso12__cerrar" data-aviso12="cerrar" aria-label="Cerrar el aviso">✕</button></div>
    ${abierta ? `<p class="bl-aviso12__que"><strong>Qué hacer:</strong> ${escapar(a.queHacer)}</p>` : ''}`;
}

/**
 * La banda de avisos de F12 en la prueba (`AvisosInteraccion.md`, `.bl-aviso12[data-tipo]`): uno a la vez con «+N»; ⌄ suma «Qué hacer»; ✕ lo cierra.
 * Un mismo aviso (por `clave`) sale una vez por prueba; `vaciar` al reiniciar o al volver al taller. La monta el cierre de F12 bajo el HUD.
 */
export class BandaAvisos12 {
  readonly el: HTMLElement;
  private cola: AvisoDeBanda[] = [];
  private vistos = new Set<string>();
  private abierta = false;

  constructor(padre: HTMLElement) {
    padre.insertAdjacentHTML('beforeend', '<div class="bl-aviso12 aviso12--warn" role="status" data-prueba="aviso12" hidden></div>');
    this.el = padre.lastElementChild as HTMLElement;
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-aviso12]');
      if (!b) return;
      const a = b.dataset.aviso12;
      if (a === 'abrir') this.abierta = !this.abierta;
      else if (a === 'cerrar' || a === 'mas') {
        this.cola.shift();
        this.abierta = false;
      }
      this.pintar();
    });
  }

  /** Suma un aviso (si no salió ya en esta prueba). */
  avisar(a: AvisoDeBanda): void {
    if (this.vistos.has(a.clave)) return;
    this.vistos.add(a.clave);
    this.cola.splice(indiceEnCola(this.cola, a), 0, a);
    this.pintar();
  }

  /**
   * BL-T13-REPARAR (BL-F13-VIVO pasada 2): quita un aviso que ya no vale (la hélice vuelve a empujar) de la cola y lo olvida, para que pueda volver a salir si
   * vuelve a pasar. Sin ese aviso no hace nada.
   */
  quitar(clave: string): void {
    this.vistos.delete(clave);
    const i = this.cola.findIndex((a) => a.clave === clave);
    if (i < 0) return;
    this.cola.splice(i, 1);
    if (i === 0) this.abierta = false;
    this.pintar();
  }

  /** Los avisos que esperan (el primero es el que se ve). */
  get pendientes(): readonly AvisoDeBanda[] {
    return this.cola;
  }

  vaciar(): void {
    this.cola = [];
    this.vistos.clear();
    this.abierta = false;
    this.pintar();
  }

  /**
   * BL-T12-ARREGLOS (BL-F12-VIVO 2): la banda va bajo el HUD de la prueba (`AvisosInteraccion.md`, «Regla»), no encima de sus cifras. El alto del HUD cambia
   * con la clase y con sus avisos, así que se mide: lo llama `pintar` y el bucle cada vez que pone al día el HUD (cada 100 ms). Sin HUD a la vista queda en su sitio del CSS.
   */
  colocar(): void {
    if (this.el.hidden) return;
    const hud = this.el.parentElement?.querySelector<HTMLElement>('[data-prueba="hud"]');
    const padre = this.el.offsetParent as HTMLElement | null;
    if (!hud || hud.hidden || !padre) {
      this.el.style.removeProperty('top');
      return;
    }
    const r = hud.getBoundingClientRect();
    if (r.height <= 0) {
      this.el.style.removeProperty('top');
      return;
    }
    const arriba = Math.round(r.bottom - padre.getBoundingClientRect().top + 8);
    if (this.el.style.top !== `${arriba}px`) this.el.style.top = `${arriba}px`;
  }

  private pintar(): void {
    const a = this.cola[0];
    this.el.hidden = !a;
    if (!a) {
      this.el.innerHTML = '';
      delete this.el.dataset.tipo;
      delete this.el.dataset.tono;
      return;
    }
    this.el.dataset.tipo = a.tipo;
    this.el.dataset.tono = tonoDeAviso(a);
    this.el.classList.toggle('bl-aviso12--abierto', this.abierta);
    this.el.innerHTML = htmlBandaAviso(a, this.cola.length - 1, this.abierta);
    this.colocar();
  }
}
