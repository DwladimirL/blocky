// Nodo `vista-piezas` (F20, contrato visual `VerYCorte.md`): lo que se toca para ver a través y cortar. Los modos de una pieza, la barra del corte y la placa de lo que falta por ver.
// Aquí no se decide nada: cada toque llama a `VerEnJuego`.
import type { Uid } from '../contratos/comunes';
import { modoComun, MODOS_VISTA, NOMBRE_MODO_VISTA, type PlanoCorte, type VerEnJuego } from '../contratos/vista-piezas';
import { restoTransparente } from '../render/ver/estado';
import { textoAyuda } from './barra-contextual';
import './ver.css';

/** Los cuatro modos y los dos botones. Sirve igual en el panel derecho que encima de la barra contextual. `modo` null: «Mezcla». Pura. */
export function htmlVer(modo: ReturnType<typeof modoComun>, esTodo: boolean): string {
  const resto = esTodo ? ' disabled' : '';
  return `<div class="bl-ver" data-prueba="ver">
    <div class="bl-ver-modos" role="group" aria-label="Cómo se ve">${MODOS_VISTA.map(
      (m) => `<button type="button" class="bl-boton bl-ver-modo" data-modo-vista="${m}" data-prueba="ver-${m}" aria-pressed="${m === modo}"><i aria-hidden="true"></i>${NOMBRE_MODO_VISTA[m]}</button>`,
    ).join('')}</div>
    <div class="bl-ver-fila">
      <button type="button" class="bl-boton" data-ver="solo" data-prueba="ver-solo" title="Esconde lo demás y lo encuadra (Mayús + I)"${resto}>Solo esto</button>
      <button type="button" class="bl-boton" data-ver="resto" data-prueba="ver-resto" title="Lo elegido macizo y lo demás transparente"${resto}>Resto transparente</button>
    </div>
    <p class="bl-ver-nota">Solo cambia lo que ves en el taller. No se guarda.</p>
  </div>`;
}

/** Escribe los modos de lo elegido en `cuerpo`. No se pone al día solo: quien lo abre lo vuelve a pintar con `ver.alCambiar`. */
export function pintarVer(cuerpo: HTMLElement, ver: VerEnJuego, elegidas: readonly Uid[], piezas: readonly { uid: Uid }[]): void {
  cuerpo.innerHTML = htmlVer(modoComun(ver.vista, elegidas), elegidas.length >= piezas.length);
  cuerpo.querySelector('.bl-ver')!.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    const modo = MODOS_VISTA.find((m) => m === b?.dataset.modoVista);
    if (modo) ver.fijarModo(elegidas, modo);
    else if (b?.dataset.ver === 'solo') ver.soloEsto(elegidas);
    else if (b?.dataset.ver === 'resto') restoTransparente(ver, elegidas, piezas);
  });
}

type Eje = PlanoCorte['eje'];
const EJES: Record<Eje, string> = { x: 'de lado a lado', y: 'de abajo arriba', z: 'de atrás adelante' };
/** Cuánto pasa la barra de cada punta: ahí ya no se ve nada, o se ve todo. */
const DE_MAS_M = 0.01;
/** Lo que mueve una flecha del teclado, y con Mayús. */
const PASO_M = 0.05;
const PASO_FINO_M = 0.01;

/** Hasta dónde va la barra, en m. Pura. */
export const recorridoDe = (minM: number, maxM: number): { min: number; max: number } => ({ min: Math.floor((minM - DE_MAS_M) * 100) / 100, max: Math.ceil((maxM + DE_MAS_M) * 100) / 100 });

export interface AccionesCorte {
  cambiar(c: Partial<PlanoCorte>): void;
  /** Cambiar de eje lo vuelve a poner en el centro. */
  eje(eje: Eje): void;
  quitar(): void;
  /** Esc con el foco en la barra: suelta lo mismo que en la escena. */
  escape(): void;
}

/** Lo que otros nodos ponen abajo, al centro. */
const TAPAN = '.bl-ctx-caja > *, .bl-mano, .bl-separar, .bl-aviso-sueltas, .bl-vivos-aviso, .bl-vivos-motivo, .bl-medir, .bl-choques, .bl-relacionar, .bl-relacionar-movida, .bl-operar-barra, .bl-mover, .bl-explotar';

/** La barra del corte: abajo, encima de la contextual. */
export class BarraCorte {
  readonly raiz = document.createElement('div');
  private readonly lugar: HTMLInputElement;
  private corte: PlanoCorte | null = null;
  private cuadros = 0;

  constructor(
    contenedor: HTMLElement,
    private readonly hacer: AccionesCorte,
  ) {
    const { raiz } = this;
    raiz.className = 'bl-corte';
    raiz.dataset.prueba = 'corte';
    raiz.hidden = true;
    raiz.setAttribute('role', 'toolbar');
    raiz.setAttribute('aria-label', 'Corte');
    raiz.innerHTML = `
      <div class="bl-corte-fila">
        <div class="bl-corte-ejes" role="group" aria-label="Hacia dónde corta">${(Object.keys(EJES) as Eje[])
          .map((e) => `<button type="button" class="bl-boton" data-eje="${e}" data-prueba="corte-${e}" aria-pressed="false" aria-label="Cortar ${EJES[e]} (${e.toUpperCase()})" title="Cortar ${EJES[e]}">${e.toUpperCase()}</button>`)
          .join('')}</div>
        <input type="range" class="bl-corte-lugar" data-prueba="corte-lugar" step="0.001" aria-label="Dónde corta">
        <button type="button" class="bl-boton" data-corte="quitar" data-prueba="corte-quitar" aria-label="Quitar el corte" title="${textoAyuda('Quitar el corte', '8, Esc')}">✕</button>
      </div>
      <div class="bl-corte-fila">
        <button type="button" class="bl-boton" data-corte="voltear" data-prueba="corte-voltear" title="${textoAyuda('Ver la otra mitad', 'Mayús + 8')}">Voltear el corte</button>
        <button type="button" class="bl-boton" data-corte="entero" data-prueba="corte-entero" aria-pressed="false" title="Lo elegido no se corta">Elegido entero</button>
      </div>`;
    contenedor.append(raiz);
    this.lugar = raiz.querySelector('input')!;
    raiz.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b || !this.corte) return;
      if (b.dataset.eje) this.hacer.eje(b.dataset.eje as Eje);
      else if (b.dataset.corte === 'quitar') this.hacer.quitar();
      else if (b.dataset.corte === 'voltear') this.voltear();
      else if (b.dataset.corte === 'entero') this.hacer.cambiar({ elegidoEntero: !this.corte.elegidoEntero });
    });
    this.lugar.addEventListener('input', () => this.hacer.cambiar({ sitioM: Number(this.lugar.value) }));
    // Tras arrastrarla, las teclas vuelven al taller.
    this.lugar.addEventListener('pointerup', () => setTimeout(() => this.lugar.blur()));
    // Un campo se queda con sus teclas: las del corte las atiende la barra.
    this.lugar.addEventListener('keydown', (e) => this.alTeclear(e));
    raiz.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  private voltear(): void {
    if (this.corte) this.hacer.cambiar({ lado: this.corte.lado === 1 ? -1 : 1 });
  }

  private alTeclear(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const paso = (e.shiftKey ? PASO_FINO_M : PASO_M) * ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] ?? 0);
    if (paso) {
      this.lugar.value = String(Number(this.lugar.value) + paso);
      this.hacer.cambiar({ sitioM: Number(this.lugar.value) });
    } else if (e.code === 'Digit8') {
      if (e.shiftKey) this.voltear();
      else this.hacer.quitar();
    } else if (e.key === 'Escape') this.hacer.escape();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** `caja`: de dónde a dónde va lo que se ve en ese eje. */
  poner(corte: PlanoCorte | null, caja: { min: number; max: number } | null, hayElegido: boolean): void {
    this.corte = corte;
    // Al quitarla con el foco dentro, el teclado no se queda en un botón que ya no está.
    if (!corte && this.raiz.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.raiz.hidden = !corte;
    if (!corte) return;
    if (caja && Number.isFinite(caja.min)) {
      const r = recorridoDe(caja.min, caja.max);
      this.lugar.min = String(r.min);
      this.lugar.max = String(r.max);
      this.lugar.value = String(corte.sitioM);
      const cm = Math.round((corte.sitioM - caja.min) * 100);
      this.lugar.setAttribute('aria-valuetext', `a ${Math.max(0, cm)} cm de ${Math.round((caja.max - caja.min) * 100)} cm, ${EJES[corte.eje]}`);
    }
    for (const b of this.raiz.querySelectorAll<HTMLElement>('[data-eje]')) b.setAttribute('aria-pressed', String(b.dataset.eje === corte.eje));
    const entero = this.raiz.querySelector<HTMLButtonElement>('[data-corte="entero"]')!;
    entero.setAttribute('aria-pressed', String(corte.elegidoEntero));
    entero.disabled = !hayElegido && !corte.elegidoEntero;
    entero.title = hayElegido ? 'Lo elegido no se corta' : 'Elige una pieza: no se cortará';
  }

  enfocar(): void {
    this.lugar.focus({ preventScroll: true });
  }

  /** Sube si algo de abajo la taparía: la barra contextual va junto a lo elegido y se mueve con la cámara. */
  cuadro(): void {
    if (this.raiz.hidden || this.cuadros++ % 6) return;
    const { raiz } = this;
    const subida = -parseFloat(raiz.style.marginBottom || '0');
    const r = raiz.getBoundingClientRect();
    // Dónde estaría sin subir.
    const [arriba, abajo] = [r.top - subida, r.bottom - subida];
    let sube = 0;
    const cajas = [...document.querySelectorAll(TAPAN)].map((e) => e.getBoundingClientRect()).filter((c) => c.width && c.right > r.left && c.left < r.right).sort((a, b) => b.top - a.top);
    for (const c of cajas) if (c.bottom > arriba - sube && c.top < abajo - sube) sube = Math.ceil(abajo - c.top + 8);
    // Antes que irse a media escena, se queda abajo.
    if (arriba - sube < innerHeight * 0.3) sube = 0;
    if (sube !== -subida) raiz.style.marginBottom = `${sube}px`;
  }
}

/** «Solo Motor V8 · 23 sin mostrar». Pura. */
export const textoFaltan = (faltan: number, solo: string | null): string => `${solo ? `Solo ${solo} · ` : ''}${faltan} sin mostrar`;

/** La placa de arriba: mientras no se vea algo, dice cuánto falta y lo trae de vuelta. */
export class PlacaFaltan {
  readonly raiz = document.createElement('div');

  constructor(contenedor: HTMLElement, mostrarTodo: () => void) {
    this.raiz.className = 'bl-faltan';
    this.raiz.dataset.prueba = 'faltan';
    this.raiz.hidden = true;
    this.raiz.innerHTML = `<span role="status"></span><button type="button" class="bl-boton" data-prueba="mostrar-todo" title="${textoAyuda('Mostrar todo', 'Mayús + 7')}">Mostrar todo</button>`;
    this.raiz.querySelector('button')!.addEventListener('click', mostrarTodo);
    contenedor.append(this.raiz);
  }

  poner(faltan: number, solo: string | null): void {
    this.raiz.hidden = !faltan;
    this.raiz.querySelector('span')!.textContent = faltan ? textoFaltan(faltan, solo) : '';
  }
}
