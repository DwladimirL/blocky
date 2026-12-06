// Nodo `interfaz-informacion` (BL-MEC; F9: Conectar · Unir, `Herramientas.md`): el panel de «Unir». Usa la tarjeta y los estilos del panel de forma (`forma.css`):
// no trae colores ni medidas propias. Dice qué tocar (Base y Brazo), deja elegir el tipo de unión (Bisagra, Corredera, Fija a la vista; Rótula, Engranaje,
// Correa y Leva en «Otra ▾»), el eje y, en la corredera, su recorrido; «Unir» siempre a la vista. Lo avanzado («Lo que armaste», Quitar unión, De nuevo,
// Mecanismos en vivo y la guía) tras «Más (N) ▾». Todo con ratón, teclado y toque.
import type { TipoUnion } from '../contratos/catalogo';
import type { EstadoHerramientaUnir } from '../editor/herramienta-unir';
import type { EjeVehiculo } from '../editor/unir';
import { escapar, formatear } from './cifras';
import { ID_EJEMPLO_BIELA } from '../editor/ejemplos-mecanismos';
import type { MecanismoReconocido } from '../vehiculo/reconocer-mecanismos';
import type { PestanaConectar } from '../contratos/seleccion';
import { aplicarMas, contarControles, htmlAvanzado, htmlBotonMas, htmlCabezaHoja, instalarHoja, masAbierto } from './barra-contextual';
import './forma.css';
import './unir.css';

export interface AccionesPanelUnir {
  fijarTipo(t: TipoUnion): void;
  fijarEje(e: EjeVehiculo): void;
  empujarRecorrido(extremo: 0 | 1, sentido: 1 | -1): void;
  unir(): void;
  quitar(): void;
  deNuevo(): void;
  /** BL-MEC: enciende o apaga «Mecanismos en vivo» (ajuste de rendimiento). */
  fijarEnVivo(si: boolean): void;
  /** BL-MEC parte 3: pone el ejemplo «Mi primera biela» en el taller (se deshace con Deshacer). */
  cargarEjemplo(): void;
}

const TIPOS: { tipo: TipoUnion; texto: string; ayuda: string }[] = [
  { tipo: 'bisagra', texto: 'Bisagra', ayuda: 'Giran sobre un eje que pasa por el giro (una manivela, una biela, una puerta).' },
  { tipo: 'corredera', texto: 'Corredera', ayuda: 'La segunda se desliza a lo largo del eje, dentro de su recorrido (un pistón en su cilindro, una guía).' },
  { tipo: 'rotula', texto: 'Rótula', ayuda: 'Giran libres en todas direcciones alrededor del giro (una articulación de bola).' },
  { tipo: 'engranaje', texto: 'Engranaje', ayuda: 'Dos engranajes que se tocan giran al revés, con la relación de sus dientes; un engranaje con una cremallera la hace avanzar.' },
  { tipo: 'correa', texto: 'Correa', ayuda: 'Dos poleas o engranajes con una correa giran en el mismo sentido, con la relación de sus radios, a cualquier distancia.' },
  { tipo: 'leva', texto: 'Leva', ayuda: 'La leva, al girar, empuja arriba y abajo a la segunda pieza, que debe deslizar en su guía (corredera) apuntando a la leva.' },
  { tipo: 'fija', texto: 'Fija', ayuda: 'Vuelven a ser un solo cuerpo.' },
];

/** Los tipos a la vista; los demás van en «Otra ▾». */
export const TIPOS_A_LA_VISTA: readonly TipoUnion[] = ['bisagra', 'corredera', 'fija'];

const SIN_EJE: readonly TipoUnion[] = ['rotula', 'fija', 'engranaje', 'correa', 'leva'];

/** Opciones con que se dibuja la hoja de Conectar · Unir. */
export interface OpcionesHojaUnir {
  enVivo?: boolean;
  reconocidos?: readonly MecanismoReconocido[];
  /** Las pestañas de Conectar que aplican (`pestanasConectar`); sin el dato, Unir y Soldar. */
  pestanas?: readonly PestanaConectar[];
  abierto?: boolean;
}

/** La hoja de Conectar · Unir como HTML. Pura: las pruebas la cuentan con `contarControles` igual que se dibuja. */
export function htmlUnir(e: EstadoHerramientaUnir, o: OpcionesHojaUnir = {}): string {
  const abierto = o.abierto ?? masAbierto('conectar');
  const pestanas = o.pestanas && o.pestanas.length > 0 ? o.pestanas : (['unir', 'soldar'] as PestanaConectar[]);
  const detalle = e.nombreA ? `${e.nombreA} → ${e.nombreB ?? '…'}` : '';
  const cabeza = htmlCabezaHoja({ herramienta: 'conectar', detalle, pestanas, activa: 'unir' });
  const piezas = e.nombreA
    ? `<strong>Base</strong> ${escapar(e.nombreA)} (donde va el giro) con <strong>Brazo</strong> ${e.nombreB ? escapar(e.nombreB) : '…'}. Toca otra pieza para cambiar el brazo.${e.existente ? ` Ya unidas: ${TIPOS.find((t) => t.tipo === e.existente)!.texto.toLowerCase()}.` : ''}`
    : 'Toca la pieza Base (donde va el giro) y después el Brazo.';
  const ancla = e.tipo === 'engranaje' || e.tipo === 'correa' || e.tipo === 'leva' ? '' : e.ancla ? `Giro ${e.enAgujero ? 'en un agujero' : 'en'}: ${e.ancla.map((x) => formatear(x, 2)).join(' · ')} m` : '';
  const tipoBoton = (t: (typeof TIPOS)[number]) =>
    `<button type="button" class="bl-boton${t.tipo === e.tipo ? ' bl-herramienta--activa' : ''}" data-tipo="${t.tipo}" data-prueba="unir-tipo-${t.tipo}" role="radio" aria-checked="${t.tipo === e.tipo}" title="${escapar(t.ayuda)}">${t.texto}</button>`;
  const otras = TIPOS.filter((t) => !TIPOS_A_LA_VISTA.includes(t.tipo));
  const otraElegida = otras.some((t) => t.tipo === e.tipo);
  const otra = `<select class="bl-selector${otraElegida ? ' bl-herramienta--activa' : ''}" data-unir-otra data-prueba="unir-tipo-otra" aria-label="Otro tipo de unión"><option value=""${otraElegida ? '' : ' selected'}>Otra ▾</option>${otras.map((t) => `<option value="${t.tipo}"${t.tipo === e.tipo ? ' selected' : ''}>${t.texto}</option>`).join('')}</select>`;
  const conEje = !SIN_EJE.includes(e.tipo);
  const eje = conEje
    ? `<label class="bl-campo-fila" data-seccion="eje"><span class="bl-campo-fila__nombre">Eje</span><select class="bl-selector" data-unir-eje data-prueba="unir-eje" aria-label="Eje de la unión">${(['x', 'y', 'z'] as const).map((x) => `<option value="${x}"${x === e.eje ? ' selected' : ''}>${x.toUpperCase()}</option>`).join('')}</select></label>`
    : '';
  const recorrido = (extremo: 0 | 1, nombre: string) => `
      <div class="bl-forma__linea" data-prueba="unir-recorrido-${extremo}">
        <span class="bl-forma__nombre">${nombre}</span>
        <span class="bl-forma__valor"><span data-campo="recorrido-${extremo}">${formatear(e.recorrido[extremo], 2)}</span> <span class="bl-forma__unidad">m</span></span>
      </div>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-extremo="${extremo}" data-sentido="-1" aria-label="${nombre}: menos 0,05 m">−</button>
        <button type="button" class="bl-boton" data-extremo="${extremo}" data-sentido="1" aria-label="${nombre}: más 0,05 m">+</button>
      </div>`;
  const avanzado = `<section class="bl-forma__seccion" data-seccion="reconocidos" data-prueba="unir-reconocidos" aria-live="polite">${htmlReconocidos(o.reconocidos ?? [])}</section>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-prueba="unir-quitar" data-accion-unir="quitar"${e.existente === null ? ' disabled' : ''}>Quitar unión</button>
        <button type="button" class="bl-boton" data-prueba="unir-de-nuevo" data-accion-unir="de-nuevo">De nuevo</button>
      </div>
      <section class="bl-forma__seccion" data-seccion="en-vivo">
        <button type="button" class="bl-boton bl-forma__libre" data-prueba="mecanismos-en-vivo" aria-pressed="${!!o.enVivo}" title="Apagado: lo que unes se mueve solo en el banco (?escenario=banco) y en el vehículo cuenta rígido, para que el teléfono vaya fluido. Encendido: también se mueve al probar el vehículo; pide una computadora potente (baja los FPS con muchos mecanismos).">
          <span aria-hidden="true">⚙</span> <span class="bl-forma__libre-texto">Mecanismos en vivo al probar</span> <span class="bl-forma__estado" data-campo="en-vivo-estado">${o.enVivo ? 'también en el vehículo' : 'solo banco'}</span>
        </button>
      </section>
      <details class="bl-forma__seccion bl-unir__guia" data-prueba="guia-biela">
        <summary class="bl-forma__nombre">Guía: Mi primera biela</summary>
        <ol class="bl-unir__pasos">
          <li>«Cargar el ejemplo»: una manivela en un motor, una biela y un pistón en su guía, unidos con Unir. Deshacer vuelve a tu vehículo.</li>
          <li>Pruébalo en el banco (<a href="?escenario=banco&amp;ejemplo=${ID_EJEMPLO_BIELA}" target="_blank" rel="noopener" data-prueba="guia-banco">abrir en el banco</a>) y pulsa 1: la manivela gira y el pistón sube y baja la carrera que dice «Lo que armaste».</li>
          <li>Con Unir, toca la manivela y la biela y después otro punto de la manivela: el pasador se mueve y la carrera cambia (2 × manivela).</li>
          <li>Toca la bancada y el pistón: con «Recorrido» achica la guía. Si corta la carrera, aquí sale «El tope corta la carrera».</li>
          <li>Pon el pasador más lejos que lo que mide la biela: sale «Lazo imposible», porque la manivela ya no da la vuelta.</li>
        </ol>
        <button type="button" class="bl-boton" data-prueba="guia-cargar" data-accion-unir="ejemplo">Cargar el ejemplo</button>
      </details>`;
  return `${cabeza}
    <p class="bl-forma__ayuda" data-campo="ayuda" data-prueba="unir-ayuda" aria-live="polite">${escapar(e.ayuda)}</p>
    <section class="bl-forma__seccion">
      <p class="bl-forma__linea-texto" data-campo="piezas" data-prueba="unir-piezas">${piezas}</p>
      <p class="bl-forma__linea-texto" data-campo="ancla" data-prueba="unir-ancla">${ancla}</p>
    </section>
    <section class="bl-forma__seccion" data-seccion="tipo">
      <div class="bl-forma__ejes bl-unir__tipos" role="radiogroup" aria-label="Tipo de unión">${TIPOS.filter((t) => TIPOS_A_LA_VISTA.includes(t.tipo)).map(tipoBoton).join('')}${otra}</div>
      <small class="bl-forma__mueve" data-campo="tipo-ayuda">${escapar(TIPOS.find((t) => t.tipo === e.tipo)!.ayuda)}</small>
      ${eje}
    </section>
    ${e.tipo === 'corredera' ? `<section class="bl-forma__seccion" data-seccion="recorrido">${recorrido(0, 'Recorrido mínimo')}${recorrido(1, 'Recorrido máximo')}<small class="bl-forma__mueve">Lo que se desliza la segunda pieza desde como está armada (0 m). Más recorrido deja más carrera; un tope corto la frena antes.</small></section>` : ''}
    <div class="bl-forma__botones">
      <button type="button" class="bl-boton bl-boton--primario" data-prueba="unir-confirmar" data-accion-unir="unir"${e.puede ? '' : ' disabled'}>Unir</button>
    </div>
    ${htmlBotonMas(contarControles(avanzado), abierto)}
    ${htmlAvanzado(avanzado)}`;
}

export class PanelUnir {
  private readonly caja: HTMLElement;
  private ultimoToqueEscenaMs = -1e9;
  private ultimo: { e: EstadoHerramientaUnir; enVivo: boolean; reconocidos: readonly MecanismoReconocido[] } | null = null;
  private firma = '';
  /** Las pestañas de Conectar que aplican a lo elegido (las pone el cierre con `fijarPestanas`). */
  private pestanas: readonly PestanaConectar[] = ['unir', 'soldar'];

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelUnir,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-unir';
    this.caja.dataset.prueba = 'panel-unir';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Conectar: unir dos piezas');
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => (this.ultimo ? 'conectar' : null), () => this.repintar());
    // Un toque sobre la escena termina en un «clic» fantasma sobre lo que quedó bajo el dedo: se ignora (igual que en el panel de forma).
    document.addEventListener('pointerup', (e) => { if (e.target instanceof HTMLCanvasElement) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!t || t.disabled || performance.now() - this.ultimoToqueEscenaMs < 450) return;
      if (t.dataset.tipo) return this.acciones.fijarTipo(t.dataset.tipo as TipoUnion);
      if (t.dataset.extremo) return this.acciones.empujarRecorrido(Number(t.dataset.extremo) as 0 | 1, Number(t.dataset.sentido) as 1 | -1);
      if (t.dataset.accionUnir === 'unir') return this.acciones.unir();
      if (t.dataset.accionUnir === 'quitar') return this.acciones.quitar();
      if (t.dataset.accionUnir === 'de-nuevo') return this.acciones.deNuevo();
      if (t.dataset.accionUnir === 'ejemplo') return this.acciones.cargarEjemplo();
      if (t.dataset.prueba === 'mecanismos-en-vivo') return this.acciones.fijarEnVivo(t.getAttribute('aria-pressed') !== 'true');
    });
    this.caja.addEventListener('change', (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.unirOtra !== undefined && t.value) return this.acciones.fijarTipo(t.value as TipoUnion);
      if (t.dataset.unirEje !== undefined) return this.acciones.fijarEje(t.value as EjeVehiculo);
    });
    // Las teclas en las listas no llegan al taller.
    this.caja.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'SELECT') e.stopPropagation();
    });
  }

  /** F9: las pestañas de Conectar que aplican a lo elegido (`pestanasConectar` del contrato). */
  fijarPestanas(p: readonly PestanaConectar[]): void {
    this.pestanas = p;
    this.repintar();
  }

  private repintar(): void {
    this.firma = '';
    if (this.ultimo) this.actualizar(this.ultimo.e, this.ultimo.enVivo, this.ultimo.reconocidos);
  }

  /** null cierra el panel (otra herramienta). */
  actualizar(e: EstadoHerramientaUnir | null, enVivo = false, reconocidos: readonly MecanismoReconocido[] = []): void {
    this.caja.hidden = e === null;
    if (!e) {
      this.ultimo = null;
      this.firma = '';
      return;
    }
    this.ultimo = { e, enVivo, reconocidos };
    // Como el panel de forma: en el teléfono esconde la hoja de stats y deja la vista previa encima (distribucion.css y forma.css). Al cambiar de herramienta lo apaga el panel de forma.
    this.raiz.classList.add('bl-con-forma');
    const abierto = masAbierto('conectar');
    const firma = JSON.stringify([e, enVivo, reconocidos, this.pestanas, abierto]);
    if (firma === this.firma) return;
    this.firma = firma;
    const enfocado = (document.activeElement as HTMLElement | null)?.dataset?.prueba;
    const guiaAbierta = this.caja.querySelector<HTMLDetailsElement>('[data-prueba="guia-biela"]')?.open ?? false;
    this.caja.innerHTML = htmlUnir(e, { enVivo, reconocidos, pestanas: this.pestanas, abierto });
    if (guiaAbierta) this.caja.querySelector<HTMLDetailsElement>('[data-prueba="guia-biela"]')!.open = true;
    aplicarMas(this.caja, 'conectar');
    if (enfocado && !this.caja.contains(document.activeElement)) this.caja.querySelector<HTMLElement>(`[data-prueba="${enfocado}"]`)?.focus({ preventScroll: true });
  }
}

/** «Lo que armaste» (BL-MEC parte 3): cada mecanismo reconocido con sus cifras (unidad y qué las mueve) y sus avisos. */
export function htmlReconocidos(ms: readonly MecanismoReconocido[]): string {
  if (ms.length === 0) return '<p class="bl-forma__mueve" data-campo="sin-mecanismos">Lo que armaste: todavía no hay un mecanismo reconocido (una biela-manivela, una leva o un tren de engranajes con motor).</p>';
  return `<p class="bl-forma__nombre">Lo que armaste</p>${ms
    .map(
      (m) => `<div class="bl-unir__mecanismo" data-prueba="mecanismo-reconocido" data-tipo="${m.tipo}">
      <p class="bl-forma__linea-texto">${escapar(m.titulo)}</p>
      ${m.cifras
        .map(
          (c) => `<div class="bl-forma__linea" data-prueba="cifra-mecanismo" title="${escapar(c.queLaMueve)}"><span class="bl-forma__nombre">${escapar(c.nombre)}</span><span class="bl-forma__valor"><span class="bl-cifra__numero">${escapar(c.valor)}</span> <span class="bl-forma__unidad">${escapar(c.unidad)}</span></span></div><small class="bl-forma__mueve">${escapar(c.queLaMueve)}</small>`,
        )
        .join('')}
      ${m.avisos.map((a) => `<p class="bl-alerta bl-alerta--amarillo" role="status" data-prueba="aviso-mecanismo-armado">${escapar(a)}</p>`).join('')}
    </div>`,
    )
    .join('')}`;
}
