// Nodo `interfaz-informacion` (BL-MJ-2): la hoja «Seguir con lo de la última vez · Empezar de cero» que sale al abrir cuando el autoguardado
// (`src/planos/autoguardado.ts`) trae un vehículo distinto del de inicio. No es modal: la escena sigue a la vista y usable; se cierra al elegir.
// Dos botones nativos (ratón, toque, Tab + Intro/Espacio); al abrir, el foco va a «Seguir». Colores y medidas de tokens.css.
import { escapar } from './cifras';
import './recuperar.css';

export interface DatosRecuperar {
  /** Piezas del vehículo guardado. */
  piezas: number;
  /** Cuándo se guardó (ISO 8601). */
  guardado: string;
  /** Nombre del vehículo guardado, si trae uno. */
  nombre?: string;
}

/** «1 pieza», «12 piezas». Pura. */
export const textoPiezasRecuperar = (n: number): string => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

/** Cuándo, en palabras: «hace 5 s», «hace 3 min», «hace 2 h», o la fecha «18-12 20:05». Pura (con `ahora` para las pruebas). */
export function textoCuando(iso: string, ahora: Date = new Date()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'sin fecha';
  const s = Math.max(0, Math.round((ahora.getTime() - t) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const d = new Date(t);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getDate())}-${dos(d.getMonth() + 1)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** La línea de la hoja: «12 piezas · guardado hace 3 min». Pura. */
export function resumenRecuperar(d: DatosRecuperar, ahora?: Date): string {
  return `${textoPiezasRecuperar(d.piezas)} · guardado ${textoCuando(d.guardado, ahora)}`;
}

export type EleccionRecuperar = 'seguir' | 'cero';

export class HojaRecuperar {
  readonly caja: HTMLElement;
  private cerrada = false;

  constructor(
    raiz: HTMLElement,
    datos: DatosRecuperar,
    private readonly alElegir: (e: EleccionRecuperar) => void,
    ahora?: Date,
  ) {
    const caja = document.createElement('section');
    caja.className = 'bl-recuperar';
    caja.setAttribute('role', 'dialog');
    caja.setAttribute('aria-modal', 'false');
    caja.setAttribute('aria-labelledby', 'bl-recuperar-titulo');
    caja.dataset.prueba = 'recuperar';
    const nombre = datos.nombre ? `«${escapar(datos.nombre)}» · ` : '';
    caja.innerHTML = `
      <h3 class="bl-recuperar__titulo" id="bl-recuperar-titulo">Tu vehículo de la última vez está guardado</h3>
      <p class="bl-recuperar__linea" data-campo="resumen">${nombre}${escapar(resumenRecuperar(datos, ahora))}</p>
      <p class="bl-recuperar__ayuda">Se guarda solo, 2 s después de cada cambio.</p>
      <div class="bl-recuperar__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-accion="recuperar-seguir">Seguir con lo de la última vez</button>
        <button type="button" class="bl-boton" data-accion="recuperar-cero">Empezar de cero</button>
      </div>`;
    caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-accion]');
      if (b?.dataset.accion === 'recuperar-seguir') this.elegir('seguir');
      else if (b?.dataset.accion === 'recuperar-cero') this.elegir('cero');
    });
    // El teclado del juego (src/entrada/) escucha en la ventana y se queda con Intro y Espacio: dentro de la hoja, esas dos teclas son del botón
    // con foco (como en la hoja «Guardar como pieza», que atiende Esc en su caja) y no llegan al taller.
    caja.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-accion]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      b.click();
    });
    raiz.appendChild(caja);
    this.caja = caja;
    caja.querySelector<HTMLButtonElement>('[data-accion="recuperar-seguir"]')?.focus({ preventScroll: true });
  }

  get abierta(): boolean {
    return !this.cerrada;
  }

  /** Cierra como si se hubiera elegido (lo usa el arranque si el jugador abre otro plano antes de responder). */
  elegir(e: EleccionRecuperar): void {
    if (this.cerrada) return;
    this.cerrar();
    this.alElegir(e);
  }

  /** Cierra sin elegir nada. */
  cerrar(): void {
    if (this.cerrada) return;
    this.cerrada = true;
    this.caja.remove();
  }
}
