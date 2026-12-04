// Nodo `interfaz-informacion` (BL-MEC): el panel de la herramienta «Unir». Usa la tarjeta y los estilos del panel de forma (`forma.css`): no trae colores ni medidas propias.
// Dice qué tocar, dónde quedó el giro y deja elegir el tipo de unión, el eje y, en la corredera, su recorrido. Todo con ratón, teclado (botones) y toque.
import type { TipoUnion } from '../contratos/catalogo';
import type { EstadoHerramientaUnir } from '../editor/herramienta-unir';
import type { EjeVehiculo } from '../editor/unir';
import { escapar, formatear } from './cifras';
import { ID_EJEMPLO_BIELA } from '../editor/ejemplos-mecanismos';
import type { MecanismoReconocido } from '../vehiculo/reconocer-mecanismos';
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

const el = <T extends HTMLElement>(raiz: ParentNode, sel: string): T => {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

export class PanelUnir {
  private readonly caja: HTMLElement;
  private ultimoToqueEscenaMs = -1e9;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelUnir,
  ) {
    const recorrido = (extremo: 0 | 1, nombre: string) => `
      <div class="bl-forma__linea" data-prueba="unir-recorrido-${extremo}">
        <span class="bl-forma__nombre">${nombre}</span>
        <span class="bl-forma__valor"><span data-campo="recorrido-${extremo}"></span> <span class="bl-forma__unidad">m</span></span>
      </div>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-extremo="${extremo}" data-sentido="-1" aria-label="${nombre}: menos 0,05 m">−</button>
        <button type="button" class="bl-boton" data-extremo="${extremo}" data-sentido="1" aria-label="${nombre}: más 0,05 m">+</button>
      </div>`;
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-unir';
    this.caja.dataset.prueba = 'panel-unir';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Unir dos piezas');
    this.caja.innerHTML = `
      <h3 class="bl-forma__titulo">Unir</h3>
      <p class="bl-forma__ayuda" data-campo="ayuda" data-prueba="unir-ayuda" aria-live="polite"></p>
      <section class="bl-forma__seccion">
        <p class="bl-forma__linea-texto" data-campo="piezas" data-prueba="unir-piezas"></p>
        <p class="bl-forma__linea-texto" data-campo="ancla" data-prueba="unir-ancla"></p>
      </section>
      <section class="bl-forma__seccion" data-seccion="tipo">
        <div class="bl-forma__ejes" role="radiogroup" aria-label="Tipo de unión">
          ${TIPOS.map((t) => `<button type="button" class="bl-boton" data-tipo="${t.tipo}" data-prueba="unir-tipo-${t.tipo}" role="radio" aria-checked="false" title="${t.ayuda}">${t.texto}</button>`).join('')}
        </div>
        <small class="bl-forma__mueve" data-campo="tipo-ayuda"></small>
      </section>
      <section class="bl-forma__seccion" data-seccion="eje">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Eje</span></div>
        <div class="bl-forma__ejes" role="radiogroup" aria-label="Eje de la unión">
          <button type="button" class="bl-boton bl-forma__eje" data-eje="x" data-prueba="unir-eje-x" role="radio" aria-checked="false" title="Eje X: de izquierda a derecha del vehículo">X</button>
          <button type="button" class="bl-boton bl-forma__eje" data-eje="y" data-prueba="unir-eje-y" role="radio" aria-checked="false" title="Eje Y: vertical">Y</button>
          <button type="button" class="bl-boton bl-forma__eje" data-eje="z" data-prueba="unir-eje-z" role="radio" aria-checked="false" title="Eje Z: hacia adelante">Z</button>
        </div>
      </section>
      <section class="bl-forma__seccion" data-seccion="recorrido">
        ${recorrido(0, 'Recorrido mínimo')}
        ${recorrido(1, 'Recorrido máximo')}
        <small class="bl-forma__mueve">Lo que se desliza la segunda pieza desde como está armada (0 m). Más recorrido deja más carrera; un tope corto la frena antes.</small>
      </section>
      <section class="bl-forma__seccion" data-seccion="reconocidos" data-prueba="unir-reconocidos" aria-live="polite"></section>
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
      </details>
      <section class="bl-forma__seccion" data-seccion="en-vivo">
        <button type="button" class="bl-boton bl-forma__libre" data-prueba="mecanismos-en-vivo" aria-pressed="false" title="Apagado: lo que unes se mueve solo en el banco (?escenario=banco) y en el vehículo cuenta rígido, para que el teléfono vaya fluido. Encendido: también se mueve al probar el vehículo; pide una computadora potente (baja los FPS con muchos mecanismos).">
          <span aria-hidden="true">⚙</span> <span class="bl-forma__libre-texto">Mecanismos en vivo al probar</span> <span class="bl-forma__estado" data-campo="en-vivo-estado">solo banco</span>
        </button>
      </section>
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-prueba="unir-confirmar" data-accion-unir="unir">Unir</button>
        <button type="button" class="bl-boton" data-prueba="unir-quitar" data-accion-unir="quitar">Quitar unión</button>
        <button type="button" class="bl-boton" data-prueba="unir-de-nuevo" data-accion-unir="de-nuevo">De nuevo</button>
      </div>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    // Un toque sobre la escena termina en un «clic» fantasma sobre lo que quedó bajo el dedo: se ignora (igual que en el panel de forma).
    document.addEventListener('pointerup', (e) => { if (!this.caja.contains(e.target as Node)) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!t || t.disabled || performance.now() - this.ultimoToqueEscenaMs < 450) return;
      if (t.dataset.tipo) return this.acciones.fijarTipo(t.dataset.tipo as TipoUnion);
      if (t.dataset.eje) return this.acciones.fijarEje(t.dataset.eje as EjeVehiculo);
      if (t.dataset.extremo) return this.acciones.empujarRecorrido(Number(t.dataset.extremo) as 0 | 1, Number(t.dataset.sentido) as 1 | -1);
      if (t.dataset.accionUnir === 'unir') return this.acciones.unir();
      if (t.dataset.accionUnir === 'quitar') return this.acciones.quitar();
      if (t.dataset.accionUnir === 'de-nuevo') return this.acciones.deNuevo();
      if (t.dataset.accionUnir === 'ejemplo') return this.acciones.cargarEjemplo();
      if (t.dataset.prueba === 'mecanismos-en-vivo') return this.acciones.fijarEnVivo(t.getAttribute('aria-pressed') !== 'true');
    });
  }

  /** null cierra el panel (otra herramienta). */
  actualizar(e: EstadoHerramientaUnir | null, enVivo = false, reconocidos: readonly MecanismoReconocido[] = []): void {
    this.caja.hidden = e === null;
    if (!e) return;
    // Como el panel de forma: en el teléfono esconde la hoja de stats y deja la vista previa encima (distribucion.css y forma.css). Al cambiar de herramienta lo apaga el panel de forma.
    this.raiz.classList.add('bl-con-forma');
    el(this.caja, '[data-campo="ayuda"]').textContent = e.ayuda;
    el(this.caja, '[data-campo="piezas"]').textContent = e.nombreA ? `${e.nombreA}${e.nombreB ? ` ↔ ${e.nombreB}` : ' ↔ …'}${e.existente ? ` (ya unidas: ${TIPOS.find((t) => t.tipo === e.existente)!.texto.toLowerCase()})` : ''}` : 'Ninguna pieza elegida.';
    el(this.caja, '[data-campo="ancla"]').textContent = e.tipo === 'engranaje' || e.tipo === 'correa' || e.tipo === 'leva' ? '' : e.ancla ? `Giro ${e.enAgujero ? 'en un agujero' : 'en'}: ${e.ancla.map((x) => formatear(x, 2)).join(' · ')} m` : '';
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-tipo]')) b.setAttribute('aria-checked', String(b.dataset.tipo === e.tipo));
    el(this.caja, '[data-campo="tipo-ayuda"]').textContent = TIPOS.find((t) => t.tipo === e.tipo)!.ayuda;
    el(this.caja, '[data-seccion="eje"]').hidden = e.tipo === 'rotula' || e.tipo === 'fija' || e.tipo === 'engranaje' || e.tipo === 'correa' || e.tipo === 'leva';
    for (const b of this.caja.querySelectorAll<HTMLButtonElement>('[data-eje]')) b.setAttribute('aria-checked', String(b.dataset.eje === e.eje));
    el(this.caja, '[data-seccion="recorrido"]').hidden = e.tipo !== 'corredera';
    el(this.caja, '[data-campo="recorrido-0"]').textContent = formatear(e.recorrido[0], 2);
    el(this.caja, '[data-campo="recorrido-1"]').textContent = formatear(e.recorrido[1], 2);
    el<HTMLButtonElement>(this.caja, '[data-prueba="unir-confirmar"]').disabled = !e.puede;
    el(this.caja, '[data-prueba="mecanismos-en-vivo"]').setAttribute('aria-pressed', String(enVivo));
    el(this.caja, '[data-campo="en-vivo-estado"]').textContent = enVivo ? 'también en el vehículo' : 'solo banco';
    el<HTMLButtonElement>(this.caja, '[data-prueba="unir-quitar"]').disabled = e.existente === null;
    el(this.caja, '[data-seccion="reconocidos"]').innerHTML = htmlReconocidos(reconocidos);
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
