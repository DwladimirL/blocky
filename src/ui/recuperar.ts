// Nodo `interfaz-informacion` (BL-MJ-2; rescate de BL-VR-10): la hoja «Seguir con lo de la última vez · Empezar de cero» que sale al abrir cuando el autoguardado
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
  /** BL-VR-10: false si no hay autoguardado que ofrecer (solo el rescate): sin el botón «Seguir». Por defecto true. */
  seguir?: boolean;
  /** BL-VR-10: la copia de rescate de la placa «Algo falló», más nueva que lo autoguardado: añade «Recuperar el vehículo de antes del fallo». */
  rescate?: { piezas: number; guardado: string; nombre?: string };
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

/** La hora del reloj, «20:31». Pura. */
export function textoHora(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'sin hora';
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** El HTML de la hoja: título, resumen(es) y botones según lo que hay que ofrecer. Pura (se prueba en Node). */
export function htmlHojaRecuperar(datos: DatosRecuperar, ahora?: Date): string {
  const seguir = datos.seguir !== false;
  const r = datos.rescate;
  const titulo = r ? 'Algo falló la última vez: tu vehículo quedó guardado' : 'Tu vehículo de la última vez está guardado';
  const nombre = datos.nombre ? `«${escapar(datos.nombre)}» · ` : '';
  const lineaRescate = r
    ? `<p class="bl-recuperar__linea" data-campo="rescate">Antes del fallo: ${r.nombre ? `«${escapar(r.nombre)}» · ` : ''}${escapar(textoPiezasRecuperar(r.piezas))} · guardado a las ${escapar(textoHora(r.guardado))} (${escapar(textoCuando(r.guardado, ahora))})</p>`
    : '';
  const lineaSeguir = seguir ? `<p class="bl-recuperar__linea" data-campo="resumen">${r ? 'Lo autoguardado: ' : ''}${nombre}${escapar(resumenRecuperar(datos, ahora))}</p>` : '';
  const botonRescate = r
    ? `<button type="button" class="bl-boton bl-boton--primario" data-accion="recuperar-rescate">Recuperar el vehículo de antes del fallo (${escapar(textoHora(r.guardado))})</button>`
    : '';
  const botonSeguir = seguir
    ? `<button type="button" class="bl-boton${r ? '' : ' bl-boton--primario'}" data-accion="recuperar-seguir">Seguir con lo de la última vez</button>`
    : '';
  return `
      <h3 class="bl-recuperar__titulo" id="bl-recuperar-titulo">${titulo}</h3>
      ${lineaRescate}${lineaSeguir}
      <p class="bl-recuperar__ayuda">Se guarda solo, 2 s después de cada cambio.</p>
      <div class="bl-recuperar__botones">
        ${botonRescate}${botonSeguir}
        <button type="button" class="bl-boton" data-accion="recuperar-cero">Empezar de cero</button>
      </div>`;
}

/**
 * BL-VR-14: los diálogos que tapan la hoja de recuperar, o que ella taparía (en el teléfono, «Cargar» de Planos quedaba debajo): mientras uno está a la
 * vista, la hoja se aparta (se esconde sin elegir nada) y vuelve igual al cerrarlo.
 */
export const SELECTOR_DIALOGOS_ENCIMA = '.bl-modal:not([hidden]), .bl-vista-fondo:not([hidden]), .bl-ayuda:not([hidden])';

/** ¿Se aparta la hoja? Sí si alguno de los diálogos está a la vista (ni él ni un contenedor suyo con `hidden`). Pura. */
export function apartarHojaRecuperar(dialogos: readonly { visible: boolean }[]): boolean {
  return dialogos.some((d) => d.visible);
}

export type EleccionRecuperar = 'seguir' | 'cero' | 'rescate';

export class HojaRecuperar {
  readonly caja: HTMLElement;
  private cerrada = false;
  private vigia: MutationObserver | null = null;
  /** BL-VR-14: escondida porque hay un diálogo a la vista (Planos, Vista, ?). */
  apartada = false;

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
    caja.innerHTML = htmlHojaRecuperar(datos, ahora);
    caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-accion]');
      if (b?.dataset.accion === 'recuperar-rescate') this.elegir('rescate');
      else if (b?.dataset.accion === 'recuperar-seguir') this.elegir('seguir');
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
    // BL-VR-14: con Planos (u otro diálogo) abierto, la hoja se aparta para no tapar «Cargar»; vuelve al cerrarlo, sin perder lo que ofrece.
    if (typeof MutationObserver !== 'undefined') {
      const doc = raiz.ownerDocument;
      this.vigia = new MutationObserver(() => this.revisarDialogos(doc));
      // Solo el atributo `hidden` (así abren y cierran esos diálogos): sin medir nada, para no forzar el dibujo en cada cambio de la página.
      this.vigia.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
      this.revisarDialogos(doc);
    }
    // El foco va al primer botón: «Recuperar…» si hay rescate, si no «Seguir».
    caja.querySelector<HTMLButtonElement>('.bl-recuperar__botones button')?.focus({ preventScroll: true });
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
    this.vigia?.disconnect();
    this.caja.remove();
  }

  private revisarDialogos(doc: Document): void {
    if (this.cerrada) return;
    const dialogos = [...doc.querySelectorAll<HTMLElement>(SELECTOR_DIALOGOS_ENCIMA)].map((d) => ({ visible: d.isConnected && !d.closest('[hidden]') }));
    const apartar = apartarHojaRecuperar(dialogos);
    if (apartar === this.apartada) return;
    this.apartada = apartar;
    this.caja.hidden = apartar;
  }
}
