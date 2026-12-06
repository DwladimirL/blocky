// Nodo `interfaz-informacion` (BL-MOD parte 8): el panel de «Boceto»: dibujar un contorno en una vista exacta y extruirlo. F9: Boceto es la primera pieza
// del catálogo (no una herramienta) y su hoja abre como la de colocar cualquier pieza, con ✕ para cerrarla.
// Usa la tarjeta y los estilos del panel de forma (`forma.css`): no trae colores ni medidas propias. Todo con ratón, teclado (botones) y toque.
import { ALTO_EXTRUIR_M, PASOS_BOCETO_M } from '../editor/boceto';
import type { IdVista } from '../render/vistas-taller';
import { formatear } from './cifras';
import { htmlCabezaHoja, instalarHoja } from './barra-contextual';
import './forma.css';

export interface EstadoPanelBoceto {
  /** La vista exacta en que se dibuja, o null en la vista libre (no se puede dibujar). */
  vista: string | null;
  puntos: number;
  pasoM: number;
  altoM: number;
  /** Área del contorno, en m² (null con menos de 3 puntos). */
  areaM2: number | null;
  /** Por qué no se puede extruir todavía. */
  motivo: string | null;
}

export interface AccionesPanelBoceto {
  ponerVista(id: IdVista): void;
  elegirPaso(m: number): void;
  empujarAlto(sentido: 1 | -1): void;
  quitarUltimo(): void;
  borrar(): void;
  extruir(): void;
}

const el = <T extends HTMLElement>(raiz: ParentNode, sel: string): T => {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

const VISTAS: [IdVista, string][] = [['frente', 'Frente'], ['izquierda', 'Izquierda'], ['arriba', 'Arriba']];

export class PanelBoceto {
  private readonly caja: HTMLElement;
  private ultimoToqueEscenaMs = -1e9;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelBoceto,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-boceto';
    this.caja.dataset.prueba = 'panel-boceto';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Boceto y extruir');
    this.caja.innerHTML = `
      ${htmlCabezaHoja({ herramienta: 'boceto' })}
      <p class="bl-forma__ayuda" data-campo="ayuda" data-prueba="boceto-ayuda" aria-live="polite"></p>
      <section class="bl-forma__seccion">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Vista</span><span class="bl-forma__valor" data-campo="vista" data-prueba="boceto-vista"></span></div>
        <div class="bl-forma__botones">
          ${VISTAS.map(([id, n]) => `<button type="button" class="bl-boton" data-vista="${id}" data-prueba="boceto-vista-${id}">${n}</button>`).join('')}
        </div>
      </section>
      <section class="bl-forma__seccion">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Imán</span></div>
        <div class="bl-forma__ejes" role="radiogroup" aria-label="Paso del imán al dibujar">
          ${PASOS_BOCETO_M.map((m) => `<button type="button" class="bl-boton" data-paso="${m}" data-prueba="boceto-paso-${m}" role="radio" aria-checked="false">${formatear(m, 2)} m</button>`).join('')}
        </div>
        <p class="bl-forma__linea-texto" data-campo="puntos" data-prueba="boceto-puntos"></p>
        <div class="bl-forma__botones">
          <button type="button" class="bl-boton" data-accion-boceto="quitar" data-prueba="boceto-quitar">Quitar el último</button>
          <button type="button" class="bl-boton" data-accion-boceto="borrar" data-prueba="boceto-borrar">Borrar</button>
        </div>
      </section>
      <section class="bl-forma__seccion" title="Cuánto sale la pieza hacia ti. Sube el volumen y la masa; baja con menos alto.">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Alto</span><span class="bl-forma__valor"><span data-campo="alto" data-prueba="boceto-alto"></span> <span class="bl-forma__unidad">m</span></span></div>
        <div class="bl-forma__botones">
          <button type="button" class="bl-boton" data-alto="-1" data-prueba="boceto-alto-menos" aria-label="Menos alto, un paso del imán">−</button>
          <button type="button" class="bl-boton" data-alto="1" data-prueba="boceto-alto-mas" aria-label="Más alto, un paso del imán">+</button>
        </div>
        <small class="bl-forma__mueve">Más alto sube el volumen y la masa (área × alto × densidad); menos, los baja. Sale hacia ti y se apoya en lo que haya detrás del boceto.</small>
      </section>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-accion-boceto="extruir" data-prueba="boceto-extruir" title="Enter">Extruir</button>
      </div>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => (this.caja.hidden ? null : 'boceto'));
    document.addEventListener('pointerup', (e) => { if (e.target instanceof HTMLCanvasElement) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!t || t.disabled || performance.now() - this.ultimoToqueEscenaMs < 450) return;
      if (t.dataset.vista) return this.acciones.ponerVista(t.dataset.vista as IdVista);
      if (t.dataset.paso) return this.acciones.elegirPaso(Number(t.dataset.paso));
      if (t.dataset.alto) return this.acciones.empujarAlto(Number(t.dataset.alto) as 1 | -1);
      if (t.dataset.accionBoceto === 'quitar') return this.acciones.quitarUltimo();
      if (t.dataset.accionBoceto === 'borrar') return this.acciones.borrar();
      if (t.dataset.accionBoceto === 'extruir') return this.acciones.extruir();
    });
  }

  actualizar(e: EstadoPanelBoceto | null): void {
    this.caja.hidden = e === null;
    if (!e) return;
    this.raiz.classList.add('bl-con-forma');
    el(this.caja, '[data-campo="ayuda"]').textContent = e.vista
      ? 'Toca para poner los puntos del contorno, en orden. Se cierra solo entre el último y el primero. Después, «Extruir».'
      : 'Elige una vista exacta (abajo, o teclas 1–6) para dibujar sobre su plano.';
    el(this.caja, '[data-campo="vista"]').textContent = e.vista ?? 'libre (no se dibuja)';
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-paso]')) b.setAttribute('aria-checked', String(Number(b.dataset.paso) === e.pasoM));
    el(this.caja, '[data-campo="puntos"]').textContent = `${e.puntos} ${e.puntos === 1 ? 'punto' : 'puntos'}${e.areaM2 !== null ? ` · área ${formatear(e.areaM2, 3)} m²` : ''}${e.motivo && e.puntos >= 3 ? ` · ${e.motivo}` : ''}`;
    el(this.caja, '[data-campo="alto"]').textContent = formatear(e.altoM, 2);
    el<HTMLButtonElement>(this.caja, '[data-alto="-1"]').disabled = e.altoM <= ALTO_EXTRUIR_M.min + 1e-9;
    el<HTMLButtonElement>(this.caja, '[data-alto="1"]').disabled = e.altoM >= ALTO_EXTRUIR_M.max - 1e-9;
    el<HTMLButtonElement>(this.caja, '[data-accion-boceto="quitar"]').disabled = e.puntos === 0;
    el<HTMLButtonElement>(this.caja, '[data-accion-boceto="borrar"]').disabled = e.puntos === 0;
    el<HTMLButtonElement>(this.caja, '[data-accion-boceto="extruir"]').disabled = e.motivo !== null;
  }
}
