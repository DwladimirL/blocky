// Nodo `interfaz-informacion` (BL-MOD parte 5): el panel de la herramienta «Mover»: varias piezas como una. Usa la tarjeta y los estilos del
// panel de forma (`forma.css`): no trae colores ni medidas propias. Todo con ratón, teclado (botones) y toque.
import type { EjeGiro } from '../editor/giro';
import { FACTORES_ESCALA, PASOS_GIRO_GRUPO, PASOS_GRUPO_M } from '../editor/grupo';
import { formatear } from './cifras';
import './forma.css';

export interface EstadoPanelGrupo {
  /** Piezas tocadas. */
  elegidas: number;
  /** Piezas que se mueven (con las soldadas a ellas). */
  piezas: number;
  /** Medidas de la caja del grupo, en m (X, Y, Z). */
  medidas: [number, number, number] | null;
  pasoM: number;
  pasoGiro: number;
  hayCopia: boolean;
}

export interface AccionesPanelGrupo {
  elegirPaso(m: number): void;
  elegirPasoGiro(grados: number): void;
  escalar(factor: number): void;
  mover(eje: EjeGiro, sentido: 1 | -1): void;
  girar(eje: EjeGiro, sentido: 1 | -1): void;
  duplicar(): void;
  copiar(): void;
  pegar(): void;
  loUnido(): void;
  todo(): void;
  ninguna(): void;
  /** F6 (D-48): abre la hoja «Guardar como ensamble» con lo elegido (con menos de 2 piezas, la hoja lo pide: EG3). */
  guardarEnsamble(): void;
}

const el = <T extends HTMLElement>(raiz: ParentNode, sel: string): T => {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

const NOMBRE_EJE: Record<EjeGiro, string> = { x: 'X (a los lados)', y: 'Y (arriba)', z: 'Z (adelante)' };

export class PanelGrupo {
  private readonly caja: HTMLElement;
  private ultimoToqueEscenaMs = -1e9;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelGrupo,
  ) {
    const fila = (eje: EjeGiro) => `
      <div class="bl-forma__linea"><span class="bl-forma__nombre">${eje.toUpperCase()}</span>
        <span class="bl-forma__botones">
          <button type="button" class="bl-boton" data-mover="${eje}" data-sentido="-1" data-prueba="grupo-mover-${eje}-menos" aria-label="Mover en ${NOMBRE_EJE[eje]}: menos">${eje.toUpperCase()}−</button>
          <button type="button" class="bl-boton" data-mover="${eje}" data-sentido="1" data-prueba="grupo-mover-${eje}-mas" aria-label="Mover en ${NOMBRE_EJE[eje]}: más">${eje.toUpperCase()}+</button>
          <button type="button" class="bl-boton" data-girar="${eje}" data-sentido="-1" data-prueba="grupo-girar-${eje}-menos" aria-label="Girar en ${NOMBRE_EJE[eje]}: menos un paso de giro">↺</button>
          <button type="button" class="bl-boton" data-girar="${eje}" data-sentido="1" data-prueba="grupo-girar-${eje}-mas" aria-label="Girar en ${NOMBRE_EJE[eje]}: más un paso de giro">↻</button>
        </span>
      </div>`;
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-grupo';
    this.caja.dataset.prueba = 'panel-grupo';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Mover varias piezas como una');
    this.caja.innerHTML = `
      <h3 class="bl-forma__titulo">Mover</h3>
      <p class="bl-forma__ayuda" data-prueba="grupo-ayuda">Toca piezas para sumarlas o quitarlas. Se mueven, giran y duplican juntas; las soldadas van con ellas.</p>
      <section class="bl-forma__seccion">
        <p class="bl-forma__linea-texto" data-campo="cuenta" data-prueba="grupo-cuenta" aria-live="polite"></p>
        <p class="bl-forma__linea-texto" data-campo="medidas" data-prueba="grupo-medidas"></p>
        <div class="bl-forma__botones">
          <button type="button" class="bl-boton" data-accion-grupo="unido" data-prueba="grupo-lo-unido" title="Suma todo lo que está unido (en cadena) a lo elegido">Lo unido</button>
          <button type="button" class="bl-boton" data-accion-grupo="todo" data-prueba="grupo-todo">Todo</button>
          <button type="button" class="bl-boton" data-accion-grupo="ninguna" data-prueba="grupo-ninguna">Ninguna</button>
        </div>
      </section>
      <section class="bl-forma__seccion">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Paso</span></div>
        <div class="bl-forma__ejes" role="radiogroup" aria-label="Paso al mover">
          ${PASOS_GRUPO_M.map((m) => `<button type="button" class="bl-boton" data-paso="${m}" data-prueba="grupo-paso-${m}" role="radio" aria-checked="false">${formatear(m, 2)} m</button>`).join('')}
        </div>
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Giro</span></div>
        <div class="bl-forma__ejes" role="radiogroup" aria-label="Paso al girar">
          ${PASOS_GIRO_GRUPO.map((g) => `<button type="button" class="bl-boton" data-paso-giro="${g}" data-prueba="grupo-giro-${g}" role="radio" aria-checked="false">${g}°</button>`).join('')}
        </div>
        ${fila('x')}${fila('y')}${fila('z')}
        <small class="bl-forma__mueve">Arrastra una pieza elegida para mover todo el grupo sobre el plano de la pantalla (en una vista exacta, 1–6, sobre ese plano), con el paso elegido. Mover y girar es sobre los ejes del vehículo, alrededor del centro del grupo. Al soltarlo, lo que quede apoyado en otra pieza se une fijo; si no toca nada, queda suelto.</small>
      </section>
      <section class="bl-forma__seccion">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Tamaño</span></div>
        <div class="bl-forma__botones">
          ${FACTORES_ESCALA.map((f) => `<button type="button" class="bl-boton" data-escala="${f}" data-prueba="grupo-escala-${f}" aria-label="Escalar el grupo ×${String(f).replace('.', ',')}">${f === 0.5 ? '×½' : f === 2 ? '×2' : f < 1 ? '−10 %' : '+10 %'}</button>`).join('')}
        </div>
        <small class="bl-forma__mueve">Agranda o achica todo el grupo: distancias, bloques (también esculpidos) y ruedas. Motores y baterías no cambian de tamaño, solo se corren.</small>
      </section>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-accion-grupo="duplicar" data-prueba="grupo-duplicar" title="Ctrl+D">Duplicar</button>
        <button type="button" class="bl-boton" data-accion-grupo="copiar" data-prueba="grupo-copiar" title="Ctrl+C">Copiar</button>
        <button type="button" class="bl-boton" data-accion-grupo="pegar" data-prueba="grupo-pegar" title="Ctrl+V">Pegar</button>
        <button type="button" class="bl-boton" data-accion-grupo="ensamble" data-prueba="grupo-ensamble" title="Guarda lo elegido en la biblioteca de ensambles, para montarlo en otra creación">Guardar como ensamble</button>
      </div>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    // Un toque sobre la escena termina en un «clic» fantasma sobre lo que quedó bajo el dedo: se ignora (igual que en el panel de forma).
    document.addEventListener('pointerup', (e) => { if (e.target instanceof HTMLCanvasElement) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!t || t.disabled || performance.now() - this.ultimoToqueEscenaMs < 450) return;
      const s = Number(t.dataset.sentido) as 1 | -1;
      if (t.dataset.paso) return this.acciones.elegirPaso(Number(t.dataset.paso));
      if (t.dataset.pasoGiro) return this.acciones.elegirPasoGiro(Number(t.dataset.pasoGiro));
      if (t.dataset.escala) return this.acciones.escalar(Number(t.dataset.escala));
      if (t.dataset.mover) return this.acciones.mover(t.dataset.mover as EjeGiro, s);
      if (t.dataset.girar) return this.acciones.girar(t.dataset.girar as EjeGiro, s);
      switch (t.dataset.accionGrupo) {
        case 'unido': return this.acciones.loUnido();
        case 'todo': return this.acciones.todo();
        case 'ninguna': return this.acciones.ninguna();
        case 'duplicar': return this.acciones.duplicar();
        case 'copiar': return this.acciones.copiar();
        case 'pegar': return this.acciones.pegar();
        case 'ensamble': return this.acciones.guardarEnsamble();
        default: return;
      }
    });
  }

  /** null cierra el panel (otra herramienta). */
  actualizar(e: EstadoPanelGrupo | null): void {
    this.caja.hidden = e === null;
    if (!e) return;
    this.raiz.classList.add('bl-con-forma');
    el(this.caja, '[data-campo="cuenta"]').textContent = e.elegidas
      ? `${e.elegidas} ${e.elegidas === 1 ? 'pieza elegida' : 'piezas elegidas'}${e.piezas > e.elegidas ? ` · se mueven ${e.piezas} con las soldadas` : ''}`
      : 'Ninguna pieza elegida.';
    el(this.caja, '[data-campo="medidas"]').textContent = e.medidas ? `Grupo: ${e.medidas.map((m) => formatear(m, 2)).join(' × ')} m (X × Y × Z)` : '';
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-paso]')) b.setAttribute('aria-checked', String(Number(b.dataset.paso) === e.pasoM));
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-paso-giro]')) b.setAttribute('aria-checked', String(Number(b.dataset.pasoGiro) === e.pasoGiro));
    const sin = e.elegidas === 0;
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-mover], [data-girar], [data-escala], [data-accion-grupo="duplicar"], [data-accion-grupo="copiar"], [data-accion-grupo="unido"], [data-accion-grupo="ninguna"], [data-accion-grupo="ensamble"]')) b.disabled = sin;
    el<HTMLButtonElement>(this.caja, '[data-accion-grupo="pegar"]').disabled = !e.hayCopia;
  }
}
