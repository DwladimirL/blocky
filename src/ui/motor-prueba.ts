// Nodo `interfaz-informacion` (F17, `MotorChico.md` v2, R1 a R7): lo del motor armado a mano en la prueba. El botón «Ver por dentro», encima de «Repetición» (su sitio lo
// pone `src/arranque/repeticion.ts`, que coloca esa columna), y el aviso de motor quieto, sin combustible o con una pieza suelta, bajo las cifras. El botón y la tecla X
// son la misma acción abstracta (`verPorDentro`); el aviso, `subirNivel`, la de «◀ Taller».
import type { AvisoMotor } from '../manejo/textos-prueba';
import type { VistaMotor } from '../render/motor-interior';
import { escapar } from './cifras';
import './motor-prueba.css';

/** Lo que se ve de los motores armados de la prueba. */
export interface EstadoMotorPrueba {
  /** Hay un motor armado con piezas chicas y no es el banco: sale el botón. */
  conBoton: boolean;
  encendido: boolean;
  /** Cómo se ve el motor que más ocupa en la pantalla; null sin motores armados. */
  vista: VistaMotor | null;
  /** Todos parados; null sin motores armados. */
  quieto: boolean | null;
  aviso: AvisoMotor | null;
}

/** Cuánto lleva parado el motor antes de decir por qué, en ms: al acelerar enseguida, el aviso no llega a salir. */
export const ESPERA_QUIETO_MS = 1000;

/** «Gira cuando el vehículo avanza» se dice una vez: sale con el motor parado `ESPERA_QUIETO_MS` y se va, para no volver, cuando gira. Pura salvo su estado. */
export class AvisoQuieto {
  private desdeMs: number | null = null;
  private saliendo = false;
  private dicho = false;

  /** `quieto`: null sin motores armados. Devuelve si toca decirlo ahora. */
  toca(quieto: boolean | null, ahoraMs: number): boolean {
    if (!quieto) {
      if (quieto === false && this.saliendo) this.dicho = true;
      this.desdeMs = null;
      this.saliendo = false;
      return false;
    }
    this.desdeMs ??= ahoraMs;
    this.saliendo = !this.dicho && ahoraMs - this.desdeMs >= ESPERA_QUIETO_MS;
    return this.saliendo;
  }
}

export class MotorPruebaUI {
  readonly boton: HTMLButtonElement;
  readonly aviso: HTMLElement;
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    mandos: { verPorDentro(): void; alTaller(): void },
  ) {
    const t = document.createElement('template');
    t.innerHTML = `<button type="button" class="bl-ver-dentro" data-prueba="ver-dentro" aria-pressed="false" title="Ver el motor por dentro, en corte (X)" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18M19 3v18M5 8h14M8 8v4h8V8M12 12v4"/><circle cx="12" cy="18" r="2"/></svg>
        <span>Ver por dentro</span></button>
      <div class="bl-aviso-motor" role="status" hidden><p></p><button type="button" class="bl-boton" data-prueba="aviso-motor-taller">Taller</button></div>`;
    this.boton = t.content.querySelector('.bl-ver-dentro')!;
    this.aviso = t.content.querySelector('.bl-aviso-motor')!;
    for (const e of [this.boton, this.aviso]) {
      // Un gesto que empieza aquí no mueve la cámara.
      e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      raiz.appendChild(e);
    }
    this.boton.addEventListener('click', () => mandos.verPorDentro());
    this.aviso.querySelector('button')!.addEventListener('click', () => mandos.alTaller());
  }

  /** null: fuera de la prueba. */
  mostrar(e: EstadoMotorPrueba | null): void {
    const boton = !!e?.conBoton;
    this.boton.hidden = !boton;
    document.body.toggleAttribute('data-ver-dentro', boton);
    this.boton.setAttribute('aria-pressed', String(!!e?.encendido));
    const { dataset } = this.raiz;
    if (e?.vista) dataset.motorVista = e.vista;
    else delete dataset.motorVista;
    if (e && e.quieto !== null) dataset.motorChico = e.quieto ? 'quieto' : 'gira';
    else delete dataset.motorChico;
    this.ponerAviso(e?.aviso ?? null);
  }

  private ponerAviso(a: AvisoMotor | null): void {
    const firma = a ? `${a.aviso}|${a.titulo}|${a.detalle}` : '';
    if (firma !== this.firma) {
      this.firma = firma;
      this.aviso.hidden = !a;
      if (a) {
        this.aviso.dataset.aviso = a.aviso;
        this.aviso.dataset.tono = a.tono;
        this.aviso.querySelector('p')!.innerHTML = `<strong>${escapar(a.titulo)}</strong> ${escapar(a.detalle)}`;
        // Un motor quieto se arregla acelerando: no hace falta volver.
        this.aviso.querySelector('button')!.hidden = a.aviso === 'motor-quieto';
      } else delete this.aviso.dataset.aviso;
    }
    if (a) this.colocar();
  }

  /** Bajo las cifras y la banda de avisos. En el teléfono no hay ancho para él y para la columna de botones: va dentro del HUD. */
  private colocar(): void {
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    const dentro = !!hud && !!document.body.dataset.clase?.startsWith('C');
    const padre = dentro ? hud! : this.raiz;
    if (this.aviso.parentElement !== padre) padre.appendChild(this.aviso);
    if (dentro) {
      this.aviso.style.removeProperty('top');
      return;
    }
    let abajo = 0;
    for (const e of this.raiz.querySelectorAll<HTMLElement>('.bl-hud, .bl-aviso12')) {
      const r = e.getBoundingClientRect();
      if (r.height > 0) abajo = Math.max(abajo, r.bottom);
    }
    const top = `${Math.round(abajo - this.raiz.getBoundingClientRect().top + 8)}px`;
    if (this.aviso.style.top !== top) this.aviso.style.top = top;
  }
}
