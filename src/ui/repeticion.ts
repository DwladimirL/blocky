// Nodo `interfaz-informacion` (F15, BL-T15-REPETICION, `Repeticion.md` v2): la pantalla de la repetición. El botón «Repetición» de la prueba, la barra de arriba
// (salir, velocidad, altitud y cámara), el tablero de abajo (marcas, barra de tiempo y mandos), las placas y «Prueba en pausa». Aquí solo se pinta
// `EstadoRepeticion` y se avisa lo que se toca: las teclas pasan por `src/entrada/` y las órdenes las da `src/arranque/repeticion.ts`.
// Lo que se calcula (textos, marcas juntas) son funciones puras. Los nombres de pieza entran siempre como texto, nunca como HTML: un plano puede llegar por un enlace.
import type { BotonEntrada } from '../contratos/entrada';
import {
  DURACION_REPETICION_S,
  mismaCamara,
  VELOCIDADES_REPETICION,
  type CamaraRepeticion,
  type DisponibilidadRepeticion,
  type EstadoRepeticion,
  type MarcaRepeticion,
  type OrigenRepeticion,
  type VelocidadRepeticion,
} from '../contratos/repeticion';
import { articuloDe } from './modelar/hoja-modelar';
import './repeticion.css';

/** Dos marcas a menos de esto, en px, se dibujan como una (es también la zona de toque). */
export const MARCA_PX = 44;
/** A esta distancia de una marca, en s, sale su placa; tocarla lleva a este tiempo antes. */
export const CERCA_DE_MARCA_S = 0.5;
/** Cuánto se ven la placa de un motivo y la pista del gesto, en ms. */
const MOTIVO_MS = 5000;
const PISTA_MS = 6000;

export const SIN_PIEZA_CAMARA = 'Este vehículo no tiene pieza cámara. Colócale una en el taller para ver desde a bordo.';
export const TEXTO_VELOCIDAD: Record<VelocidadRepeticion, string> = { 1: '1×', 0.5: '½×', 0.25: '¼×' };

const coma = (x: number, d = 1) => x.toFixed(d).replace('.', ',').replace(/^-(?=[0,]+$)/, '').replace('-', '−');

/** «6,4 de 10,0 s». Pura. */
export function textoTiempo(instanteS: number, duracionS: number): string {
  return `${coma(instanteS)} de ${coma(duracionS)} s`;
}

/** Lo que dice un lector de pantalla en la barra de tiempo: «6,4 de 10 segundos». Pura. */
export function textoTiempoHablado(instanteS: number, duracionS: number): string {
  return `${coma(instanteS)} de ${coma(duracionS).replace(/,0$/, '')} segundos`;
}

const VERBO: Record<MarcaRepeticion['tipo'], string> = { 'se-solto': 'Se soltó', 'se-abollo': 'Se abolló', reaparicion: 'Reapareció' };

/** Qué pasó en una marca: «Se soltó el Brazo», «Se abolló la Rueda y 2 más», «Reapareció». Es texto: quien lo pinta no lo pone como HTML. Pura. */
export function textoMarca(m: MarcaRepeticion, masDeOtras = 0): string {
  const nombre = m.nombres[0];
  const mas = Math.max(0, m.nombres.length - 1) + masDeOtras;
  return `${VERBO[m.tipo]}${nombre ? ` ${articuloDe(nombre)} ${nombre}` : ''}${mas > 0 ? ` y ${mas} más` : ''}`;
}

/** Una marca como se dibuja: sola, o varias juntas con su cuenta. */
export interface MarcaDibujada {
  /** Dónde va, en s. */
  enS: number;
  /** Cuándo pasó lo primero, en s. */
  primeraS: number;
  /** La que da la forma: si algo se soltó, eso; si no, lo abollado. */
  principal: MarcaRepeticion;
  /** Cuántas cosas pasaron (piezas y reapariciones). */
  cuenta: number;
  juntas: boolean;
}

const PESO: Record<MarcaRepeticion['tipo'], number> = { 'se-solto': 0, 'se-abollo': 1, reaparicion: 2 };
const masImportante = (a: MarcaRepeticion, b: MarcaRepeticion) => (PESO[b.tipo] < PESO[a.tipo] ? b : a);
const cuantas = (m: MarcaRepeticion) => Math.max(1, m.piezas.length);

/** Junta las marcas que quedarían a menos de `MARCA_PX`, hasta que ninguna pise a otra. `pxPorS`: el largo de un segundo en la barra. Pura. */
export function juntarMarcas(marcas: readonly MarcaRepeticion[], pxPorS: number): MarcaDibujada[] {
  const cerca = MARCA_PX / Math.max(1e-6, pxPorS);
  const grupos: MarcaRepeticion[][] = [];
  const centro = (g: readonly MarcaRepeticion[]) => (g[0]!.instanteS + g[g.length - 1]!.instanteS) / 2;
  for (const m of marcas) {
    grupos.push([m]);
    while (grupos.length > 1 && centro(grupos[grupos.length - 1]!) - centro(grupos[grupos.length - 2]!) < cerca) {
      const ultimo = grupos.pop()!;
      grupos[grupos.length - 1]!.push(...ultimo);
    }
  }
  return grupos.map((g) => ({ enS: centro(g), primeraS: g[0]!.instanteS, principal: g.reduce(masImportante), cuenta: g.reduce((s, m) => s + cuantas(m), 0), juntas: g.length > 1 }));
}

/** «Ir a 5,6 s: Se abolló el Bloque y 1 más». Pura. */
export function textoIrAMarca(d: MarcaDibujada): string {
  return `Ir a ${coma(d.primeraS)} s: ${textoMarca(d.principal, d.cuenta - cuantas(d.principal))}`;
}

/** La marca de la placa: la más cercana al instante, a `CERCA_DE_MARCA_S` o menos; a igual distancia, la más importante. Pura. */
export function marcaCercana(marcas: readonly MarcaRepeticion[], instanteS: number): MarcaRepeticion | null {
  let mejor: MarcaRepeticion | null = null;
  for (const m of marcas) {
    const lejos = Math.abs(m.instanteS - instanteS);
    if (lejos > CERCA_DE_MARCA_S + 1e-6) continue;
    const antes = mejor ? Math.abs(mejor.instanteS - instanteS) : Infinity;
    if (lejos < antes - 1e-6 || (lejos < antes + 1e-6 && masImportante(mejor!, m) === m)) mejor = m;
  }
  return mejor;
}

/** El rótulo de «Pieza»: con varias piezas cámara, cuál («Pieza (1 de 2)»). Pura. */
export function textoCamaraPieza(camaras: readonly CamaraRepeticion[], camara: CamaraRepeticion): string {
  const piezas = camaras.filter((c) => c.tipo === 'pieza');
  const i = piezas.findIndex((c) => mismaCamara(c, camara));
  return i >= 0 && piezas.length > 1 ? `Pieza (${i + 1} de ${piezas.length})` : 'Pieza';
}

/** La cámara a la que lleva tocar `tipo`: en «Pieza», la primera o, si ya se mira desde una, la siguiente. null si el vehículo no tiene. Pura. */
export function camaraAlTocar(tipo: CamaraRepeticion['tipo'], camaras: readonly CamaraRepeticion[], actual: CamaraRepeticion): CamaraRepeticion | null {
  const de = camaras.filter((c) => c.tipo === tipo);
  return de[(de.findIndex((c) => mismaCamara(c, actual)) + 1) % Math.max(1, de.length)] ?? null;
}

/** La cámara siguiente de la lista, dando la vuelta (C). Pura. */
export function camaraQueSigue(camaras: readonly CamaraRepeticion[], actual: CamaraRepeticion): CamaraRepeticion {
  return camaras[(camaras.findIndex((c) => mismaCamara(c, actual)) + 1) % Math.max(1, camaras.length)] ?? actual;
}

/** Lo que se toca en la pantalla. Lo que es también una tecla sale como botón abstracto; lo demás (un instante, una cámara) trae su valor. */
export interface MandosRepeticion {
  pulsar(b: BotonEntrada): void;
  irA(instanteS: number): void;
  /** Empieza (true) o termina el arrastre de la barra: la repetición se detiene mientras dura. */
  arrastrar(si: boolean): void;
  velocidad(v: VelocidadRepeticion): void;
  camara(c: CamaraRepeticion): void;
}

const svg = (dibujo: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${dibujo}</svg>`;
const ICONO = {
  repeticion: svg('<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4M10.5 9v6l5-3z"/>'),
  atras: svg('<path d="M14 6l-6 6 6 6"/>'),
  adelante: svg('<path d="M10 6l6 6-6 6"/>'),
  marcha: svg('<path d="M8 5v14l11-7z" fill="currentColor"/>'),
  pausa: svg('<path d="M8 5v14M16 5v14" stroke-width="4"/>'),
  otra: svg('<path d="M5 12a7 7 0 1 0 2.3-5.2M5 4v4h4"/>'),
  camara: svg('<path d="M3 7h11v10H3zM14 11l6-3v8l-6-3"/>'),
};
/** Tres formas distintas, no solo color (D-131). */
const DIBUJO_MARCA: Record<MarcaRepeticion['tipo'], string> = {
  'se-solto': svg('<circle cx="12" cy="12" r="10" fill="var(--diag-pasado)" stroke="var(--hud-ink)" stroke-width="2"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="var(--hud-ink)" stroke-width="2.6"/>'),
  'se-abollo': svg('<path d="M12 2l10 10-10 10L2 12z" fill="var(--hud-ink)" stroke="var(--world-outline)" stroke-width="1.5"/><path d="M13 6l-3 5 4 2-3 5" stroke="var(--world-outline)" stroke-width="2"/>'),
  reaparicion: svg('<rect x="2" y="2" width="20" height="20" rx="5" fill="var(--world-outline)" stroke="var(--hud-ink)" stroke-width="2"/><path d="M8 12a4.2 4.2 0 1 0 1.4-3.1M8 6.5v3h3" stroke="var(--hud-ink)" stroke-width="2"/>'),
};

const QUE_MUEVE_VELOCIDAD = 'La del vehículo en ese instante de la prueba. La subió más potencia; la bajó el freno, un choque o una cuesta.';
const QUE_MUEVE_ALTITUD = 'La del vehículo en ese instante. La sube el empuje o una rampa; la baja caer.';
const boton = (b: BotonEntrada, etiqueta: string, dentro: string, clase = '') => `<button type="button" class="bl-repeticion-b ${clase}" data-boton="${b}" aria-label="${etiqueta}" title="${etiqueta}">${dentro}</button>`;

const HTML = `
<section class="bl-repeticion" data-prueba="repeticion" aria-label="Repetición" hidden>
  <div class="bl-repeticion-barra">
    <button type="button" class="bl-repeticion-b" data-boton="subirNivel" data-prueba="repeticion-salir"></button>
    <span class="bl-repeticion-titulo">Repetición</span>
    <div class="bl-repeticion-cifras">
      <span class="bl-repeticion-cifra" title="${QUE_MUEVE_VELOCIDAD}"><small>Velocidad</small><b data-prueba="repeticion-velocidad"></b></span>
      <span class="bl-repeticion-cifra" title="${QUE_MUEVE_ALTITUD}"><small>Altitud</small><b data-prueba="repeticion-altitud"></b></span>
    </div>
    <div class="bl-repeticion-camara" role="group" aria-label="Cámara">
      <button type="button" class="bl-repeticion-b" data-camara="libre" title="Gira a mano alrededor del vehículo (C pasa a la siguiente)">Libre</button>
      <button type="button" class="bl-repeticion-b" data-camara="persecucion" title="Sigue al vehículo por detrás (C pasa a la siguiente)">Persecución</button>
      <button type="button" class="bl-repeticion-b" data-camara="pieza" title="Desde una pieza cámara (C pasa a la siguiente)">Pieza</button>
    </div>
    ${boton('camaraSiguiente', 'Cámara', ICONO.camara, 'bl-repeticion-camara1')}
  </div>
  <div class="bl-repeticion-tablero">
    <div class="bl-repeticion-marcas" hidden><div class="bl-repeticion-eje"></div></div>
    <div class="bl-repeticion-tiempo" data-prueba="repeticion-tiempo" role="slider" tabindex="0" aria-label="Instante" aria-valuemin="0">
      <div class="bl-repeticion-eje">
        <i class="bl-repeticion-riel"></i><i class="bl-repeticion-sin" hidden><span>sin grabar</span></i><i class="bl-repeticion-visto"></i><span class="bl-repeticion-cortes"></span>
        <i class="bl-repeticion-cabeza"></i><b class="bl-repeticion-burbuja" hidden></b>
        <span class="bl-repeticion-rayas" aria-hidden="true">${Array.from({ length: DURACION_REPETICION_S + 1 }, (_, s) => `<small style="left:${(s * 100) / DURACION_REPETICION_S}%">${s % 2 ? '' : s === DURACION_REPETICION_S ? `${s} s` : s}</small>`).join('')}</span>
      </div>
    </div>
    <div class="bl-repeticion-mandos">
      <b class="bl-repeticion-ahora" data-prueba="repeticion-ahora"></b>
      <div class="bl-repeticion-pasos">
        ${boton('repeticionCuadroAtras', 'Un cuadro atrás', `${ICONO.atras}<span data-cuadro></span>`, 'bl-repeticion-cuadro')}
        ${boton('repeticionAtras', 'Atrás 0,5 s (←)', '−0,5 s')}
        ${boton('repeticionMarcha', '', '', 'bl-repeticion-marcha')}
        ${boton('repeticionAdelante', 'Adelante 0,5 s (→)', '+0,5 s')}
        ${boton('repeticionCuadroAdelante', 'Un cuadro adelante', `<span data-cuadro></span>${ICONO.adelante}`, 'bl-repeticion-cuadro')}
      </div>
      <div class="bl-repeticion-velocidad" role="group" aria-label="Velocidad de la repetición">${[...VELOCIDADES_REPETICION]
        .reverse()
        .map((v) => `<button type="button" class="bl-repeticion-b" data-velocidad="${v}" title="Velocidad ${TEXTO_VELOCIDAD[v]} (↓ más lenta, ↑ más rápida)">${TEXTO_VELOCIDAD[v]}</button>`)
        .join('')}</div>
    </div>
    <p class="bl-repeticion-guia"><span><kbd>Espacio</kbd> Pausa</span><span><kbd>← →</kbd> 0,5 s</span><span><kbd>Mayús ← →</kbd> 1 cuadro</span><span><kbd>↑ ↓</kbd> Velocidad</span><span><kbd>C</kbd> Cámara</span><span><kbd>W A S D</kbd> Girarla</span><span><kbd>+ −</kbd> Acercarla</span><span><kbd>Esc</kbd> Volver</span></p>
  </div>
</section>
<button type="button" class="bl-repeticion-abrir" data-prueba="repeticion-abrir" title="Ver los últimos ${DURACION_REPETICION_S} s de la prueba (Mayús + P)" hidden>${ICONO.repeticion}Repetición</button>
<div class="bl-repeticion-placas">
  <div class="bl-prueba-pausa" data-prueba="prueba-pausa" role="status" hidden><b>Prueba en pausa</b><button type="button" class="bl-repeticion-b bl-repeticion-b--si" data-prueba="seguir" title="Seguir la prueba (Espacio)">▶ Seguir</button></div>
  <p class="bl-repeticion-suceso" data-prueba="repeticion-suceso" role="status" hidden><span></span><span></span></p>
  <p class="bl-repeticion-motivo" data-prueba="repeticion-motivo" role="status" hidden></p>
  <p class="bl-repeticion-pista" data-prueba="repeticion-pista" hidden></p>
</div>`;

/** Cambia el texto solo si es otro: se llama en cada cuadro. */
function texto(e: Element, t: string): void {
  if (e.textContent !== t) e.textContent = t;
}
function atributo(e: Element, nombre: string, valor: string): void {
  if (e.getAttribute(nombre) !== valor) e.setAttribute(nombre, valor);
}

export class RepeticionUI {
  private readonly caja: HTMLElement;
  private readonly botonAbrir: HTMLButtonElement;
  private readonly placas: HTMLElement;
  private readonly pausa: HTMLElement;
  private readonly tiempo: HTMLElement;
  private readonly eje: HTMLElement;
  private readonly carril: HTMLElement;
  private estado: EstadoRepeticion | null = null;
  /** Lo dibujado en el carril: las marcas y el ancho con que se juntaron. */
  private marcasDe: { marcas: readonly MarcaRepeticion[]; ancho: number } | null = null;
  private arrastre: number | null = null;
  private ancho = 0;
  private pistaVista = false;
  private relojMotivo: ReturnType<typeof setTimeout> | undefined;
  private relojPista: ReturnType<typeof setTimeout> | undefined;

  constructor(
    raiz: HTMLElement,
    private readonly mandos: MandosRepeticion,
  ) {
    const t = document.createElement('template');
    t.innerHTML = HTML;
    this.caja = t.content.querySelector('.bl-repeticion')!;
    this.botonAbrir = t.content.querySelector('.bl-repeticion-abrir')!;
    this.placas = t.content.querySelector('.bl-repeticion-placas')!;
    this.pausa = t.content.querySelector('.bl-prueba-pausa')!;
    this.tiempo = this.caja.querySelector('.bl-repeticion-tiempo')!;
    this.eje = this.tiempo.querySelector('.bl-repeticion-eje')!;
    this.carril = this.caja.querySelector('.bl-repeticion-marcas')!;
    raiz.append(t.content);
    for (const e of [this.caja, this.placas, this.botonAbrir]) {
      // Un botón tocado con el dedo o el ratón suelta el foco: Espacio sigue siendo correr y pausar. Con Tab e Intro (`detail` 0) se queda.
      e.addEventListener('click', (ev) => {
        const b = (ev.target as Element).closest<HTMLButtonElement>('button');
        if (!b) return;
        this.tocar(b);
        if (ev.detail > 0) b.blur();
      });
    }
    this.conectarTiempo();
    new ResizeObserver(() => {
      this.ancho = this.eje.clientWidth;
      if (this.estado) this.pintar(this.estado);
    }).observe(this.eje);
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    return this.caja.querySelector<T>(selector)!;
  }

  private tocar(b: HTMLButtonElement): void {
    const { boton: nombre, camara, velocidad, marca } = b.dataset;
    if (b === this.botonAbrir) this.mandos.pulsar('repeticion');
    else if (b.dataset.prueba === 'seguir') this.mandos.pulsar('seguirPrueba');
    else if (nombre) this.mandos.pulsar(nombre as BotonEntrada);
    else if (velocidad) this.mandos.velocidad(Number(velocidad) as VelocidadRepeticion);
    else if (marca) this.mandos.irA(Math.max(0, Number(b.dataset.instante) - CERCA_DE_MARCA_S));
    else if (camara && this.estado) {
      const c = camaraAlTocar(camara as CamaraRepeticion['tipo'], this.estado.camaras, this.estado.camara);
      if (c) this.mandos.camara(c);
      else this.motivo(SIN_PIEZA_CAMARA);
    }
  }

  /** La barra de tiempo: lo que empieza en ella es suyo hasta soltar, aunque el dedo cruce a la escena (captura del puntero). */
  private conectarTiempo(): void {
    const ir = (e: PointerEvent) => {
      const r = this.eje.getBoundingClientRect();
      const s = ((e.clientX - r.left) / Math.max(1, r.width)) * DURACION_REPETICION_S;
      this.mandos.irA(Math.min(this.estado?.duracionS ?? 0, Math.max(0, s)));
    };
    this.tiempo.addEventListener('pointerdown', (e) => {
      if (this.arrastre !== null || e.button !== 0) return;
      this.arrastre = e.pointerId;
      this.tiempo.setPointerCapture(e.pointerId);
      this.mandos.arrastrar(true);
      ir(e);
    });
    this.tiempo.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.arrastre) ir(e);
    });
    const soltar = (e: PointerEvent) => {
      if (e.pointerId !== this.arrastre) return;
      this.arrastre = null;
      this.tiempo.blur();
      this.mandos.arrastrar(false);
    };
    for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.tiempo.addEventListener(tipo, soltar);
  }

  /** El botón de la prueba (null lo esconde), en `lugar` (px): encima de «Gráficas». Apagado sigue recibiendo foco y toque, para decir su motivo. */
  mostrarBoton(d: DisponibilidadRepeticion | null, lugar?: { izquierda: string; arriba: string }): void {
    this.botonAbrir.hidden = d === null;
    if (!d) return;
    atributo(this.botonAbrir, 'aria-disabled', String(!d.ok));
    if (!lugar) return;
    this.botonAbrir.style.left = lugar.izquierda;
    this.botonAbrir.style.top = lugar.arriba;
  }

  /** «Prueba en pausa · ▶ Seguir». */
  mostrarPausa(si: boolean): void {
    this.pausa.hidden = !si;
  }

  /** Dónde empiezan las placas, en px desde arriba (bajo el HUD de la prueba o la barra del taller). null: bajo la barra de la repetición. */
  colocarPlacas(arriba: number | null): void {
    this.placas.style.top = arriba === null ? '' : `${Math.round(arriba)}px`;
  }

  /** Por qué no se puede: sale un momento. null la quita. */
  motivo(t: string | null): void {
    const e = this.placas.querySelector<HTMLElement>('.bl-repeticion-motivo')!;
    clearTimeout(this.relojMotivo);
    texto(e, t ?? '');
    e.hidden = t === null;
    if (t !== null) this.relojMotivo = setTimeout(() => this.motivo(null), MOTIVO_MS);
  }

  /** Muestra la pantalla. La pista del gesto sale una vez por sesión. */
  abrir(desde: OrigenRepeticion, tactil: boolean): void {
    document.body.dataset.repeticion = desde;
    this.motivo(null);
    this.colocarPlacas(null);
    const salir = this.q('[data-prueba="repeticion-salir"]');
    texto(salir, desde === 'taller' ? '◀ Volver al taller' : '◀ Volver a la prueba');
    salir.title = `${desde === 'taller' ? 'Volver al taller' : 'Volver a la prueba'} (Esc)`;
    this.marcasDe = null;
    this.caja.hidden = false;
    this.ancho = this.eje.clientWidth;
    if (this.pistaVista) return;
    this.pistaVista = true;
    const pista = this.placas.querySelector<HTMLElement>('.bl-repeticion-pista')!;
    texto(pista, tactil ? 'Un dedo gira la vista · dos la acercan y la mueven' : 'Arrastra para girar · rueda para acercar · W A S D');
    pista.hidden = false;
    this.relojPista = setTimeout(() => (pista.hidden = true), PISTA_MS);
  }

  cerrar(): void {
    delete document.body.dataset.repeticion;
    this.caja.hidden = true;
    this.estado = null;
    this.arrastre = null;
    clearTimeout(this.relojPista);
    this.motivo(null);
    for (const e of this.placas.querySelectorAll<HTMLElement>('.bl-repeticion-pista, .bl-repeticion-suceso')) e.hidden = true;
  }

  /** Pone al día la pantalla. Se llama en cada cuadro: solo escribe lo que cambió. */
  pintar(e: EstadoRepeticion): void {
    this.estado = e;
    const pct = (s: number) => `${((s / DURACION_REPETICION_S) * 100).toFixed(3)}%`;
    const fin = e.alFinal && !e.enMarcha;
    atributo(this.caja, 'data-estado', e.enMarcha ? 'marcha' : fin ? 'fin' : 'pausa');
    texto(this.q('[data-prueba="repeticion-velocidad"]'), e.lectura ? `${Math.round(Math.abs(e.lectura.velocidadKmh))} km/h` : '— km/h');
    texto(this.q('[data-prueba="repeticion-altitud"]'), e.lectura ? `${coma(e.lectura.altitudM)} m` : '— m');
    this.pintarCamara(e);

    // Tiempo.
    texto(this.q('.bl-repeticion-ahora'), textoTiempo(e.instanteS, e.duracionS));
    atributo(this.tiempo, 'aria-valuemax', e.duracionS.toFixed(1));
    atributo(this.tiempo, 'aria-valuenow', e.instanteS.toFixed(1));
    atributo(this.tiempo, 'aria-valuetext', textoTiempoHablado(e.instanteS, e.duracionS));
    this.q('.bl-repeticion-visto').style.width = pct(e.instanteS);
    this.q('.bl-repeticion-cabeza').style.left = pct(e.instanteS);
    const sin = this.q('.bl-repeticion-sin');
    // Con 10 s menos un cuadro no hay nada que rayar.
    sin.hidden = e.duracionS > DURACION_REPETICION_S - 0.1;
    sin.style.left = pct(e.duracionS);
    const burbuja = this.q('.bl-repeticion-burbuja');
    burbuja.hidden = this.arrastre === null;
    this.tiempo.classList.toggle('bl-repeticion-tiempo--arrastra', this.arrastre !== null);
    texto(burbuja, `${coma(e.instanteS, 2)} s`);
    burbuja.style.left = pct(e.instanteS);

    // Mandos.
    const marcha = this.q('[data-boton="repeticionMarcha"]');
    const [icono, que] = e.enMarcha ? (['pausa', 'Pausar (Espacio)'] as const) : fin ? (['otra', 'Ver de nuevo (Espacio)'] as const) : (['marcha', 'Reproducir (Espacio)'] as const);
    if (marcha.dataset.icono !== icono) {
      marcha.dataset.icono = icono;
      marcha.innerHTML = ICONO[icono];
      marcha.title = que;
      marcha.setAttribute('aria-label', que);
    }
    for (const c of this.caja.querySelectorAll('[data-cuadro]')) texto(c, `1/${e.muestrasPorSegundo} s`);
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-velocidad]')) atributo(b, 'aria-pressed', String(Number(b.dataset.velocidad) === e.velocidad));

    // Marcas.
    if (this.ancho > 0 && (this.marcasDe?.marcas !== e.marcas || this.marcasDe.ancho !== this.ancho)) this.pintarMarcas(e.marcas, pct);
    const cerca = marcaCercana(e.marcas, e.instanteS);
    const placa = this.placas.querySelector<HTMLElement>('.bl-repeticion-suceso')!;
    placa.hidden = cerca === null;
    if (!cerca) return;
    if (placa.dataset.tipo !== cerca.tipo) {
      placa.dataset.tipo = cerca.tipo;
      placa.firstElementChild!.innerHTML = DIBUJO_MARCA[cerca.tipo];
    }
    texto(placa.lastElementChild!, `${coma(cerca.instanteS)} s · ${textoMarca(cerca)}`);
  }

  private pintarCamara(e: EstadoRepeticion): void {
    const hayPieza = e.camaras.some((c) => c.tipo === 'pieza');
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-camara]')) {
      atributo(b, 'aria-pressed', String(b.dataset.camara === e.camara.tipo));
      if (b.dataset.camara !== 'pieza') continue;
      atributo(b, 'aria-disabled', String(!hayPieza));
      texto(b, textoCamaraPieza(e.camaras, e.camara));
    }
    const cual = e.camara.tipo === 'libre' ? 'Libre' : e.camara.tipo === 'persecucion' ? 'Persecución' : textoCamaraPieza(e.camaras, e.camara);
    atributo(this.q('.bl-repeticion-camara1'), 'aria-label', `Cámara: ${cual}. Pasar a la siguiente (C)`);
  }

  private pintarMarcas(marcas: readonly MarcaRepeticion[], pct: (s: number) => string): void {
    this.marcasDe = { marcas, ancho: this.ancho };
    this.carril.hidden = marcas.length === 0;
    this.carril.firstElementChild!.replaceChildren(
      ...juntarMarcas(marcas, this.ancho / DURACION_REPETICION_S).map((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bl-repeticion-marca';
        b.dataset.marca = d.juntas ? 'juntas' : d.principal.tipo;
        b.dataset.instante = String(d.primeraS);
        b.style.left = pct(d.enS);
        b.title = textoIrAMarca(d);
        b.setAttribute('aria-label', b.title);
        b.innerHTML = `${DIBUJO_MARCA[d.principal.tipo]}${d.cuenta > 1 ? `<i>${d.cuenta}</i>` : ''}`;
        return b;
      }),
    );
    this.q('.bl-repeticion-cortes').replaceChildren(
      ...marcas
        .filter((m) => m.tipo === 'reaparicion')
        .map((m) => {
          const i = document.createElement('i');
          i.style.left = pct(m.instanteS);
          return i;
        }),
    );
  }
}
