// Nodo `interfaz-informacion` (F7, BL-T7-CAPAS): el botón «Capas» con su menú, la leyenda de cada capa, el túnel de viento, las etiquetas sobre la escena
// y el detalle al tocar (`CapasAnalisis.md`, `TunelViento.md`, `Distribucion.md` v1.4). En el taller y en la prueba (Wlady 1a), con teclado y con toque:
// cada botón pasa por las acciones abstractas de `entrada-controles` (`alternarCapa…`, `vientoSubir/Bajar`), como las teclas G, H, J, − y +.
// Solo lee: los datos llegan de un proveedor con las firmas del contrato (`src/contratos/vistas.ts`); ver no cambia el grafo (D-11, criterio 8).
// Enganche para el cierre de la tanda (una línea en `src/main.ts`): `capas.ponerProveedor({ esfuerzo: calcularEsfuerzo, aire: calcularAire, flujo: calcularFlujo })`.
import './capas.css';
import { Color, Matrix4, Vector3 } from 'three';
import { META_FPS } from '../rendimiento/medidor';
import { EVENTO_VISTA_CAMBIO, movimientoReducido, type DetalleVista } from './vista';
import type { AccionesEntrada, BotonEntrada, FuenteEntrada } from '../contratos/entrada';
import type { EstadoFisico, Telemetria } from '../contratos/fisica';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import {
  alternarCapa,
  AVISO_APROXIMACION,
  BOTON_CAPA,
  CAPAS_VISTA,
  cambiarViento,
  erroresCapaAire,
  erroresCapaFlujo,
  erroresEsfuerzo,
  estadoVistasInicial,
  LINEAS_AIRE_MIN,
  LINEAS_AIRE_POR_DEFECTO,
  RANGO_VIENTO_KMH,
  type BuscarDefinicion,
  type CapaFlujo,
  type CapaVista,
  type DatosFlujo,
  type EstadoVistas,
} from '../contratos/vistas';
import type { PinturaCapa } from '../render/capa-esfuerzo-material';
import { DibujoCapas } from '../render/capas-dibujo';
import { lineasSegunFluidez, RAMPA_ESFUERZO, tramoEsfuerzo } from '../render/capas-tramos';
import type { Escena } from '../render/escena';
import { escapar } from './cifras';
import { engancharAyuda, textoAyuda } from './barra-contextual';
import { claseTamano, EVENTO_CLASE_TAMANO, type ClaseTamano } from './clase-tamano';
import { avisoEsfuerzoTaller } from '../vistas/esfuerzo';
import { PROVEEDOR_SIN_CALCULO, type CapaAireConExtras, type EsfuerzoConExtras, type ProveedorCapas } from './capas-ejemplos';
import {
  AVISO_CORTO,
  causantesDeCapa,
  centroRespectoDeMasa,
  COMO_SE_CALCULA,
  ESPACIO,
  etiquetaEsfuerzo,
  etiquetaTramo,
  formaCorta,
  motivoSinAire,
  NOMBRE_CAPA,
  nombresDePiezas,
  numeroCapa,
  porcentajeUso,
  QUE_LA_MUEVE,
  quietosDeFlujo,
  lineaResumenEsfuerzo,
  resumenEsfuerzo,
  salidasDeFuentes,
} from './capas-texto';

/**
 * El borde de abajo del HUD respecto de `caja`, en px. En CH el HUD es `display: contents` (su caja mide 0): cuentan sus hijos de la mitad de arriba
 * (la barra con el botón «Capas»), no el joystick ni el freno (hallazgo 1 de BL-F7-VIVO).
 */
export function bordeInferiorHud(hud: HTMLElement, caja: DOMRect): number {
  const propia = hud.getBoundingClientRect();
  if (propia.height > 0) return propia.bottom - caja.top;
  let abajo = 0;
  for (const h of hud.children) {
    const r = h.getBoundingClientRect();
    if (r.height > 0 && r.top - caja.top < caja.height / 2) abajo = Math.max(abajo, r.bottom - caja.top);
  }
  return abajo;
}

/** Lo que las capas leen de la partida en cada cálculo (lo arma `main.ts`). */
export interface ContextoCapas {
  grafo: GrafoVehiculo;
  def: BuscarDefinicion;
  /** La telemetría del paso en la prueba; null en el taller. */
  telemetria: Telemetria | null;
  /** El estado físico del paso en la prueba, si la sesión lo da; null en el taller. */
  estado: EstadoFisico | null;
  datosFlujo: DatosFlujo;
  /** Los causantes que nombra el diagnóstico de ahora: la capa pone la insignia «!» en los mismos. */
  causantes: string[];
  fps: number;
  fluidezBaja: boolean;
}

export interface OpcionesCapasUI {
  /** Pasa un botón por la entrada (como una tecla): las capas cambian en el siguiente cuadro, por `procesar`. */
  pulsar(b: BotonEntrada, fuente: FuenteEntrada): void;
  contexto(): ContextoCapas;
  /** Suelta todo lo pulsado (ejes a 0): al abrir el detalle en el teléfono vertical se esconden joystick y freno. */
  soltar(): void;
  /** ¿Tocar una pieza abre su detalle? (en el taller, solo sin herramienta elegida, para no colocar ni quitar por error). */
  puedeTocarPieza(): boolean;
  esTactil(): boolean;
  avisar(texto: string): void;
}

type Datos = { esfuerzo: EsfuerzoConExtras[] | null; aire: CapaAireConExtras | null; flujo: CapaFlujo | null };

/** Cada cuánto se recalculan las capas en la prueba (como el HUD), y el esfuerzo con fluidez baja (`CapasAnalisis.md` ES3). */
export const CADA_MS = 100;
export const CADA_MS_FLUIDEZ_BAJA = 500;
/** Cada cuánto se rearma el dibujo del aire en la prueba (las líneas son lo más caro de rearmar). */
export const CADA_MS_AIRE = 250;

/** BL-MJ-10: lo que dice la ayuda del botón «Capas» (mantener el dedo o Tab), con sus teclas. */
export const AYUDA_BOTON_CAPAS = textoAyuda('Capas de análisis', 'G, H, J');
const ICONO_CAPAS = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3 21 8 12 13 3 8Z"/><path d="M3 12 12 17 21 12"/><path d="M3 16 12 21 21 16"/></g></svg>`;
/** BL-MJ-10: qué lleva por dentro el botón «Capas»: el ícono, su nombre (a la vista solo en la clase amplia) y la insignia. */
export const HTML_BOTON_CAPAS = `${ICONO_CAPAS}<span class="bl-capas__nombre-boton" aria-hidden="true">Capas</span><span class="bl-capas__insignia" hidden></span>`;

/** BL-MJ-10: el ⓘ de la leyenda («Cómo se calcula»), con su ayuda. Puro. */
export function htmlBotonInfoLeyenda(abierta: boolean): string {
  return `<button type="button" class="bl-leyenda__info" data-info aria-expanded="${abierta}" aria-label="Cómo se calcula" title="Cómo se calcula" data-ayuda="${abierta ? 'Esconder cómo se calcula' : 'Cómo se calcula'}">ⓘ</button>`;
}

/** BL-MJ-10: el ✕ del detalle de una pieza, con su ayuda (Esc también lo cierra). */
export const HTML_CERRAR_DETALLE_CAPA = `<button type="button" class="bl-boton bl-capa-detalle__cerrar" data-cerrar aria-label="Cerrar el detalle" title="Cerrar el detalle (Esc)" data-ayuda="${textoAyuda('Cerrar el detalle', 'Esc')}">✕</button>`;

/** BL-MJ-10: los botones − y + del túnel de viento, con su nombre y su tecla. Puro. */
export function htmlBotonViento(sube: boolean, apagado: boolean): string {
  return sube
    ? `<button type="button" class="bl-boton bl-tunel__mas" data-boton="vientoSubir" aria-label="Más viento" title="Más viento (+)" data-ayuda="${textoAyuda('Más viento', '+')}"${apagado ? ' disabled' : ''}>+</button>`
    : `<button type="button" class="bl-boton bl-tunel__menos" data-boton="vientoBajar" aria-label="Menos viento" title="Menos viento (−)" data-ayuda="${textoAyuda('Menos viento', '−')}"${apagado ? ' disabled' : ''}>−</button>`;
}

export class CapasUI {
  readonly dibujo: DibujoCapas;
  private estado: EstadoVistas = estadoVistasInicial('taller');
  private vientoTaller = estadoVistasInicial('taller').vientoKmh!;
  private proveedor: ProveedorCapas = PROVEEDOR_SIN_CALCULO;
  private datos: Datos = { esfuerzo: null, aire: null, flujo: null };
  private pestana: CapaVista | null = null;
  private infoAbierta = false;
  private detalle: { capa: CapaVista; id: string } | null = null;
  private sucio = true;
  private ultimoCalculo = 0;
  private ultimoAire = 0;
  private ultimoCuadro = 0;
  private firmaLeyenda = '';
  private firmaEtiquetas = '';
  private causantes = new Set<string>();
  private nombres = new Map<string, string>();
  private contextoUltimo: ContextoCapas | null = null;
  private readonly boton: HTMLButtonElement;
  private readonly menu: HTMLElement;
  private readonly leyenda: HTMLElement;
  private readonly etiquetas: HTMLElement;
  private readonly hojaDetalle: HTMLElement;
  private readonly fila: HTMLElement;
  /** BL-VR-13: «Menos movimiento» de la hoja Vista (`ui/vista.ts`), o el del sistema si no se eligió; se sigue con `bl:vista-cambio`. */
  private movimientoReducido: boolean;
  private colorToken = new Map<string, Color>();
  private readonly matriz = new Matrix4();

  constructor(
    private readonly raiz: HTMLElement,
    private readonly escena: Escena,
    private readonly op: OpcionesCapasUI,
  ) {
    this.dibujo = new DibujoCapas(escena);
    this.movimientoReducido = movimientoReducido();
    if (typeof document !== 'undefined')
      document.addEventListener(EVENTO_VISTA_CAMBIO, (e) => {
        this.movimientoReducido = (e as CustomEvent<DetalleVista>).detail?.movimientoReducido ?? movimientoReducido();
      });
    this.boton = document.createElement('button');
    this.boton.type = 'button';
    this.boton.className = 'bl-boton bl-capas';
    this.boton.dataset.prueba = 'capas';
    this.boton.setAttribute('aria-pressed', 'false');
    this.boton.setAttribute('aria-expanded', 'false');
    this.boton.setAttribute('aria-label', 'Capas de análisis');
    this.boton.title = 'Capas de análisis: esfuerzo (G), aire (H) y flujo (J)';
    this.boton.dataset.ayuda = AYUDA_BOTON_CAPAS;
    this.boton.innerHTML = HTML_BOTON_CAPAS;

    this.menu = document.createElement('div');
    this.menu.className = 'bl-capas__menu';
    this.menu.dataset.prueba = 'menu-capas';
    this.menu.setAttribute('role', 'group');
    this.menu.setAttribute('aria-label', 'Capas');
    this.menu.hidden = true;
    this.menu.innerHTML = `<h3 class="bl-capas__titulo">Capas</h3>${CAPAS_VISTA.map(
      (c) => `<button type="button" class="bl-capas__fila" role="switch" aria-checked="false" data-capa="${c}" data-prueba="capa-${c}">
        <span class="bl-capas__muestra bl-capas__muestra--${c}" aria-hidden="true"></span>
        <span class="bl-capas__texto"><span class="bl-capas__nombre">${NOMBRE_CAPA[c].nombre}</span><span class="bl-capas__sub">${NOMBRE_CAPA[c].subtitulo}</span></span>
        <kbd class="bl-capas__tecla">${NOMBRE_CAPA[c].tecla}</kbd>
        <span class="bl-capas__interruptor" aria-hidden="true"></span>
      </button>`,
    ).join('')}<p class="bl-capas__pie">Son aproximaciones, no simulaciones. Se encienden por separado; ver no cambia el vehículo.</p>`;

    this.leyenda = document.createElement('section');
    this.leyenda.className = 'bl-leyenda';
    this.leyenda.dataset.prueba = 'leyenda-capas';
    this.leyenda.setAttribute('aria-live', 'polite');
    this.leyenda.hidden = true;

    this.hojaDetalle = document.createElement('section');
    this.hojaDetalle.className = 'bl-hoja bl-capa-detalle';
    this.hojaDetalle.dataset.prueba = 'detalle-capa';
    this.hojaDetalle.hidden = true;

    this.etiquetas = document.createElement('div');
    this.etiquetas.className = 'bl-capas-etiquetas';
    this.etiquetas.dataset.prueba = 'etiquetas-capas';
    this.etiquetas.setAttribute('aria-hidden', 'false');

    this.fila = document.createElement('div');
    this.fila.className = 'bl-capas-fila';

    raiz.append(this.etiquetas, this.menu);

    // Botones: todos pasan por la entrada como acciones abstractas (los mismos de las teclas).
    const fuente = (): FuenteEntrada => (this.op.esTactil() ? 'toque' : 'raton');
    this.boton.addEventListener('click', () => this.abrirMenu(this.menu.hidden !== false));
    this.menu.addEventListener('click', (e) => {
      const f = (e.target as HTMLElement).closest<HTMLElement>('[data-capa]');
      if (f) this.op.pulsar(BOTON_CAPA[f.dataset.capa as CapaVista], fuente());
    });
    this.leyenda.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      if (b.dataset.pestana) {
        this.pestana = b.dataset.pestana as CapaVista;
        this.pintarLeyenda(true);
      } else if (b.dataset.info !== undefined) {
        this.infoAbierta = !this.infoAbierta;
        this.pintarLeyenda(true);
      } else if (b.dataset.boton) this.op.pulsar(b.dataset.boton as BotonEntrada, fuente());
    });
    this.etiquetas.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-detalle]');
      if (b) this.abrirDetalle(b.dataset.detalleCapa as CapaVista, b.dataset.detalle!);
    });
    this.hojaDetalle.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-cerrar]')) this.cerrarDetalle();
    });
    // Que tocar la interfaz de las capas no gire la cámara ni coloque piezas debajo.
    for (const el of [this.boton, this.menu, this.leyenda, this.hojaDetalle, this.etiquetas]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    // BL-MJ-10: cada botón dice qué hace y su tecla al mantener el dedo o al llegar con Tab (el ratón usa el `title`).
    for (const el of [this.boton, this.menu, this.leyenda, this.hojaDetalle]) engancharAyuda(el);
    // El menú se cierra al tocar fuera o con Esc (es lo único que puede tapar la creación, y solo mientras está abierto).
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.menu.hidden) return;
        const t = e.target as Node;
        if (!this.menu.contains(t) && !this.boton.contains(t)) this.abrirMenu(false);
      },
      true,
    );
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // F9: el Esc que cierra el menú o el detalle queda usado (`defaultPrevented`): `subirNivel` no suelta además lo elegido.
      if (!this.menu.hidden) (e.preventDefault(), this.abrirMenu(false));
      else if (this.detalle) (e.preventDefault(), this.cerrarDetalle());
    });
    // Tocar una pieza, el centro de presión o un cable con su capa encendida abre el detalle (un toque, no un arrastre).
    let bajada: { x: number; y: number; t: number } | null = null;
    escena.lienzo.addEventListener('pointerdown', (e) => (bajada = { x: e.clientX, y: e.clientY, t: performance.now() }));
    escena.lienzo.addEventListener('pointerup', (e) => {
      const b = bajada;
      bajada = null;
      if (!b || Math.hypot(e.clientX - b.x, e.clientY - b.y) > 8 || performance.now() - b.t > 500) return;
      this.tocarEscena(e.clientX, e.clientY);
    });
    document.addEventListener(EVENTO_CLASE_TAMANO, () => this.colocar());
    this.colocar();
  }

  // ——— Estado ———

  /** Conecta el cálculo de las capas (el cierre de la tanda pasa las funciones de `src/vistas/`). */
  ponerProveedor(p: ProveedorCapas | null): void {
    this.proveedor = p ?? PROVEEDOR_SIN_CALCULO;
    this.invalidar();
  }

  /** El grafo cambió, o se cambió de modo: recalcular en el próximo cuadro. */
  invalidar(): void {
    this.sucio = true;
  }

  get estadoVistas(): EstadoVistas {
    return { ...this.estado, encendidas: [...this.estado.encendidas] };
  }

  /** Al probar y al volver al taller: las capas encendidas siguen encendidas; el túnel solo existe en el taller. */
  fijarModo(modo: 'taller' | 'manejo'): void {
    const origen = modo === 'taller' ? 'taller' : 'prueba';
    const encendidas = [...this.estado.encendidas];
    this.estado = { ...estadoVistasInicial(origen), encendidas };
    if (origen === 'taller') this.estado.vientoKmh = this.vientoTaller;
    this.cerrarDetalle();
    this.abrirMenu(false);
    this.colocar();
    this.invalidar();
  }

  /** Lee las acciones del cuadro (teclas y botones): alterna capas y mueve el túnel (solo en el taller y con Aire encendida). */
  procesar(a: AccionesEntrada): void {
    let cambio = false;
    for (const c of CAPAS_VISTA) {
      if (!a.pulsados[BOTON_CAPA[c]]) continue;
      this.estado = alternarCapa(this.estado, c);
      if (this.estado.encendidas.includes(c)) this.pestana = c;
      cambio = true;
    }
    if (this.estado.origen === 'taller' && this.estado.encendidas.includes('aire')) {
      const pasos = (a.pulsados.vientoSubir ? 1 : 0) - (a.pulsados.vientoBajar ? 1 : 0);
      if (pasos !== 0) {
        this.estado = cambiarViento(this.estado, pasos);
        this.vientoTaller = this.estado.vientoKmh!;
        cambio = true;
      }
    }
    if (cambio) this.alCambiarEstado();
  }

  private alCambiarEstado(): void {
    const on = this.estado.encendidas;
    if (!this.pestana || !on.includes(this.pestana)) this.pestana = on[on.length - 1] ?? null;
    if (this.detalle && !on.includes(this.detalle.capa)) this.cerrarDetalle();
    this.boton.setAttribute('aria-pressed', String(on.length > 0));
    const ins = this.boton.querySelector<HTMLElement>('.bl-capas__insignia')!;
    ins.hidden = on.length === 0;
    ins.textContent = String(on.length);
    this.boton.setAttribute('aria-label', on.length ? `Capas de análisis: ${on.length} encendida${on.length > 1 ? 's' : ''}` : 'Capas de análisis');
    for (const f of this.menu.querySelectorAll<HTMLElement>('[data-capa]')) f.setAttribute('aria-checked', String(on.includes(f.dataset.capa as CapaVista)));
    if (on.length) document.body.dataset.capas = on.join(' ');
    else delete document.body.dataset.capas;
    this.colocar();
    this.invalidar();
  }

  private abrirMenu(si: boolean): void {
    this.menu.hidden = !si;
    this.boton.setAttribute('aria-expanded', String(si));
    if (si) this.colocarMenu();
  }

  // ——— Cálculo y dibujo ———

  /** Cada cuadro, desde el dibujo: recalcula cuando toca, pinta y pone las etiquetas sobre la escena. */
  actualizar(ahora: number): void {
    const dt = this.ultimoCuadro ? (ahora - this.ultimoCuadro) / 1000 : 0;
    this.ultimoCuadro = ahora;
    const on = this.estado.encendidas;
    if (on.length === 0) {
      if (this.datos.esfuerzo || this.datos.aire || this.datos.flujo || this.dibujo.objetos > 0) this.apagarTodo();
      return;
    }
    const enPrueba = this.estado.origen === 'prueba';
    const ctx = this.contextoUltimo;
    const cada = ctx?.fluidezBaja && on.length === 1 && on[0] === 'esfuerzo' ? CADA_MS_FLUIDEZ_BAJA : CADA_MS;
    if (this.sucio || (enPrueba && ahora - this.ultimoCalculo >= cada)) this.calcular(ahora);
    else if (!enPrueba && ahora - this.ultimoCalculo >= 1000) {
      // En el taller los datos solo cambian con el grafo o el túnel; la línea de fluidez de la leyenda se pone al día cada segundo.
      this.ultimoCalculo = ahora;
      this.contextoUltimo = this.op.contexto();
      this.pintarLeyenda(false);
    }
    const fluidezBaja = !!this.contextoUltimo?.fluidezBaja;
    this.dibujo.avanzar(dt, { aire: !this.movimientoReducido, flujo: !this.movimientoReducido && !fluidezBaja });
    this.colocarEtiquetas();
    if (enPrueba) this.colocarFlotantes();
  }

  private apagarTodo(): void {
    this.datos = { esfuerzo: null, aire: null, flujo: null };
    this.escena.pintarCapa(null);
    this.dibujo.vaciarTodo();
    this.etiquetas.replaceChildren();
    this.firmaEtiquetas = '';
    this.leyenda.hidden = true;
    this.firmaLeyenda = '';
  }

  private calcular(ahora: number): void {
    this.sucio = false;
    this.ultimoCalculo = ahora;
    const ctx = this.op.contexto();
    this.contextoUltimo = ctx;
    const on = this.estado.encendidas;
    this.nombres = nombresDePiezas(ctx.grafo.piezas, (t) => ctx.def(t)?.nombre);
    const errores: string[] = [];
    const seguro = <T>(capa: CapaVista, f: () => T, validar: (x: T) => string[]): T | null => {
      try {
        const r = f();
        const e = validar(r);
        if (e.length) throw new Error(e[0]);
        return r;
      } catch (err) {
        // CE: la capa se apaga sola y lo dice; las demás siguen.
        errores.push(`No se pudo calcular ${NOMBRE_CAPA[capa].nombre.toLowerCase()}: ${err instanceof Error ? err.message : String(err)}`);
        this.estado = alternarCapa(this.estado, capa);
        return null;
      }
    };
    const kmh = this.kmhAire(ctx);
    this.datos.esfuerzo = on.includes('esfuerzo') ? seguro('esfuerzo', () => this.proveedor.esfuerzo(ctx.grafo, ctx.def, ctx.telemetria) as EsfuerzoConExtras[], erroresEsfuerzo) : null;
    if (on.includes('aire')) {
      // El aire en la prueba se rearma cada `CADA_MS_AIRE` (rearmar las líneas es lo más caro); en el taller, cuando algo cambia.
      if (this.estado.origen === 'taller' || ahora - this.ultimoAire >= CADA_MS_AIRE || !this.datos.aire) {
        this.ultimoAire = ahora;
        const pedidas = lineasSegunFluidez(ctx.fps, ctx.fluidezBaja ? META_FPS : null, LINEAS_AIRE_POR_DEFECTO, LINEAS_AIRE_MIN);
        this.datos.aire = seguro('aire', () => this.proveedor.aire(ctx.grafo, ctx.def, ctx.estado, kmh, pedidas) as CapaAireConExtras, erroresCapaAire);
        this.dibujarAire(ctx, kmh);
      }
    } else if (this.datos.aire) {
      this.datos.aire = null;
      this.dibujo.dibujarAire(null, { kmh: 0, centroMasa: null, tunel: null });
    }
    this.datos.flujo = on.includes('flujo') ? seguro('flujo', () => this.proveedor.flujo(ctx.grafo, ctx.def, ctx.datosFlujo), (x) => erroresCapaFlujo(x, ctx.grafo)) : null;
    this.dibujo.dibujarFlujo(this.datos.flujo, ctx.grafo);
    if (errores.length) {
      for (const e of errores) this.op.avisar(e);
      this.alCambiarEstado();
    }
    this.pintarEsfuerzo(ctx);
    this.pintarLeyenda(false);
    if (this.detalle) this.pintarDetalle();
  }

  private dibujarAire(ctx: ContextoCapas, kmh: number): void {
    const capa = this.datos.aire;
    let tunel: { min: [number, number, number]; max: [number, number, number] } | null = null;
    if (capa && this.estado.origen === 'taller' && ctx.grafo.piezas.length) {
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const p of ctx.grafo.piezas) for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i]!, p.posicion[i]! - 0.25);
        max[i] = Math.max(max[i]!, p.posicion[i]! + 0.25);
      }
      tunel = { min, max };
    }
    this.dibujo.dibujarAire(capa, { kmh, centroMasa: capa?.centroMasa ?? null, tunel });
  }

  /** La velocidad del aire: la del túnel en el taller, la real en la prueba (km/h). */
  private kmhAire(ctx: ContextoCapas | null): number {
    if (this.estado.origen === 'taller') return this.estado.vientoKmh ?? 0;
    return Math.abs(ctx?.telemetria?.velocidadKmh ?? 0);
  }

  private token(nombre: string): Color {
    let c = this.colorToken.get(nombre);
    if (!c) {
      const v = getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim();
      c = new Color(v || '#a3a9ae');
      this.colorToken.set(nombre, c);
    }
    return c;
  }

  private pintarEsfuerzo(ctx: ContextoCapas): void {
    const lista = this.datos.esfuerzo;
    if (!lista) {
      this.escena.pintarCapa(null);
      this.causantes.clear();
      return;
    }
    this.causantes = causantesDeCapa(lista, ctx.causantes);
    const m = new Map<string, PinturaCapa>();
    for (const e of lista) {
      const tramo = tramoEsfuerzo(e.uso);
      const marcada = tramo === 'diag-cerca' || tramo === 'diag-pasado';
      m.set(e.uid, { color: this.token(tramo), grueso: marcada, insignia: marcada && this.causantes.has(e.uid), rayado: tramo === 'esfuerzo-sin-dato' });
    }
    this.escena.pintarCapa(m);
  }

  // ——— Leyenda ———

  private pintarLeyenda(forzar: boolean): void {
    const on = this.estado.encendidas;
    if (!on.length) {
      this.leyenda.hidden = true;
      return;
    }
    const capa = this.pestana && on.includes(this.pestana) ? this.pestana : on[on.length - 1]!;
    const html = this.htmlLeyenda(capa);
    const firma = `${capa}|${this.infoAbierta}|${html}`;
    if (!forzar && firma === this.firmaLeyenda && !this.leyenda.hidden) return;
    this.firmaLeyenda = firma;
    this.leyenda.dataset.capa = capa;
    this.leyenda.innerHTML = html;
    this.leyenda.hidden = !!this.detalle && this.leyenda.dataset.lugar !== 'fila';
  }

  private htmlLeyenda(capa: CapaVista): string {
    const on = this.estado.encendidas;
    const fila = this.leyenda.dataset.lugar === 'fila';
    const corto = fila || claseTamano() === 'CV';
    const ctx = this.contextoUltimo;
    const titulo =
      on.length > 1
        ? `<div class="bl-leyenda__pestanas" role="tablist" aria-label="Capa de la leyenda">${on
            .slice()
            .sort((a, b) => CAPAS_VISTA.indexOf(a) - CAPAS_VISTA.indexOf(b))
            .map((c) => `<button type="button" role="tab" class="bl-leyenda__pestana" data-pestana="${c}" aria-selected="${c === capa}">${NOMBRE_CAPA[c].nombre}</button>`)
            .join('')}</div>`
        : `<h3 class="bl-leyenda__titulo">${NOMBRE_CAPA[capa].nombre}${corto ? '' : ` <span class="bl-leyenda__sub">${NOMBRE_CAPA[capa].subtitulo}</span>`}</h3>`;
    const info = htmlBotonInfoLeyenda(this.infoAbierta);
    const aprox = `<p class="bl-leyenda__aprox">${corto ? AVISO_CORTO : `≈ ${escapar(AVISO_APROXIMACION[capa])}`}</p>`;
    if (fila) {
      // CV en la prueba: una fila de 44 px con nombre, «≈ aproximación», la forma corta y ⓘ.
      const cuerpo = `<span class="bl-leyenda__fila-nombre">${NOMBRE_CAPA[capa].nombre}</span><span class="bl-leyenda__aprox">≈ aproximación</span><span class="bl-leyenda__corta" data-prueba="leyenda-corta">${escapar(formaCorta(capa, this.datos, this.causantes))}</span>${info}`;
      const abierto = this.infoAbierta ? `<div class="bl-leyenda__calculo">${this.htmlCuerpo(capa, ctx, true)}<p class="bl-leyenda__formula">${escapar(AVISO_APROXIMACION[capa])} ${escapar(COMO_SE_CALCULA[capa])}</p></div>` : '';
      return `${on.length > 1 ? titulo : ''}<div class="bl-leyenda__fila">${cuerpo}</div>${abierto}`;
    }
    const calculo = this.infoAbierta ? `<div class="bl-leyenda__calculo"><p class="bl-leyenda__formula">${corto ? `${escapar(AVISO_APROXIMACION[capa])} ` : ''}${escapar(COMO_SE_CALCULA[capa])}</p></div>` : '';
    return `<header class="bl-leyenda__cabeza">${titulo}${info}</header>${aprox}${this.htmlCuerpo(capa, ctx, false)}${calculo}`;
  }

  private htmlCuerpo(capa: CapaVista, ctx: ContextoCapas | null, enFila: boolean): string {
    const conMueve = !(claseTamano() === 'CV' && !this.infoAbierta) || enFila;
    const mueve = (t: string) => (conMueve ? `<small class="lc-mueve">${escapar(t)}</small>` : '');
    const avisoFluidez = (t: string) => (ctx?.fluidezBaja ? `<p class="lc-aviso" role="status">Fluidez baja (${Math.round(ctx.fps)}${ESPACIO}FPS): ${escapar(t)}</p>` : '');
    const estimado = this.estado.origen === 'taller' ? '≈ ' : '';
    if (capa === 'esfuerzo') {
      const lista = this.datos.esfuerzo ?? [];
      const r = resumenEsfuerzo(lista, this.nombres, this.causantes);
      const rampa = `<div class="bl-leyenda__rampa" aria-label="Rampa de uso por tramos de 20 %">${RAMPA_ESFUERZO.map((t) => `<span class="lc-tramo" style="background:var(--${t})"></span>`).join('')}<span class="lc-tramo lc-tramo--sindato"></span></div>
        <div class="bl-leyenda__marcas" aria-hidden="true"><span>0</span><span>20</span><span>40</span><span>60</span><b>80</b><b>100+${ESPACIO}%</b><span>—</span></div>`;
      const resumen = r.ningunaCalculable
        ? `<p class="lc-sindato">${escapar(r.ningunaCalculable)}</p>`
        : `<p class="lc-resumen" data-prueba="resumen-esfuerzo">${escapar(estimado)}${escapar(lineaResumenEsfuerzo(r, lista.length - r.sinDato))}</p>`;
      const electrico = this.estado.origen === 'taller' && ctx ? avisoEsfuerzoTaller(ctx.grafo, ctx.def) : null;
      const nota = electrico ? `<p class="lc-sindato" data-prueba="esfuerzo-electrico">${escapar(electrico)}</p>` : '';
      return `${rampa}${resumen}${nota}${mueve(`Uso (%): ${QUE_LA_MUEVE.uso}`)}${avisoFluidez('colores cada 0,5 s. Esta capa casi no cuesta.')}`;
    }
    if (capa === 'aire') {
      const a = this.datos.aire;
      const kmh = this.kmhAire(ctx);
      const tunel = this.estado.origen === 'taller' ? this.htmlTunel() : `<p class="lc-origen">Aire a ${numeroCapa(kmh)}${ESPACIO}km/h (tu velocidad)</p>`;
      const muestras = `<div class="bl-leyenda__muestras"><span><i class="lc-linea" style="background:var(--aire-0)"></i>poco desvío</span><span><i class="lc-linea" style="background:var(--aire-2)"></i>mucho desvío</span><span><i class="lc-disco lc-disco--cp"></i>centro de presión</span>${a?.centroMasa ? '<span><i class="lc-disco lc-disco--cm"></i>centro de masa</span>' : ''}</div>`;
      if (!a || a.centroPresion === null) {
        const motivo = a ? motivoSinAire(a, this.estado.origen, kmh) : 'Sin datos de aire.';
        // Sin alas ni aletas el cuerpo igual arrastra: la cifra se da aunque no haya centro de presión (criterio 4).
        const cifras =
          a && a.arrastreN > 0
            ? `${estimado}Sustentación <b>${numeroCapa(a.sustentacionN)}${ESPACIO}N</b> · Arrastre <b>${numeroCapa(a.arrastreN)}${ESPACIO}N</b>`
            : `Sustentación <b>—${ESPACIO}N</b> · Arrastre <b>—${ESPACIO}N</b>`;
        return `${tunel}<p class="lc-cifra" data-prueba="aire-cifras">${cifras}</p><p class="lc-sindato">— Sin centro de presión: ${escapar(motivo)}</p>`;
      }
      const cm = a.centroMasa ? `<p class="lc-cifra">Centro de presión: ${escapar(centroRespectoDeMasa(a.centroPresion, a.centroMasa))}</p>` : '<p class="lc-cifra">Centro de presión respecto del de masa: <b>—</b> <small>(los datos no traen el centro de masa)</small></p>';
      const menos = a.lineasDibujadas < LINEAS_AIRE_POR_DEFECTO;
      const fluidez = menos && (ctx?.fluidezBaja || a.motivoLineas)
        ? ctx?.fluidezBaja
          ? avisoFluidez(`dibujo ${a.lineasDibujadas} de ${LINEAS_AIRE_POR_DEFECTO} líneas.`)
          : `<p class="lc-aviso" role="status">${escapar(a.motivoLineas ?? '')}</p>`
        : '';
      return `${tunel}${enFila ? '' : muestras}<p class="lc-cifra" data-prueba="aire-cifras">${estimado}Sustentación <b>${numeroCapa(a.sustentacionN)}${ESPACIO}N</b> · Arrastre <b>${numeroCapa(a.arrastreN)}${ESPACIO}N</b></p>${mueve(`Sustentación (N): ${QUE_LA_MUEVE.sustentacion} Arrastre (N): ${QUE_LA_MUEVE.arrastre}`)}${cm}${fluidez}`;
    }
    const f = this.datos.flujo;
    const muestras = `<div class="bl-leyenda__muestras"><span><i class="lc-linea lc-linea--w"></i>eléctrico (W)</span><span><i class="lc-gota"></i>combustible (L/h)</span><span><i class="lc-linea" style="background:var(--flujo-quieto)"></i>quieto</span></div>`;
    if (!f || f.tramos.length === 0) return `${enFila ? '' : muestras}<p class="lc-sindato">— Sin cables: une una fuente con un consumidor para ver el flujo.</p>`;
    const salidas = salidasDeFuentes(f, this.nombres).filter((s) => s.caudal > 0);
    const quietos = quietosDeFlujo(f, this.nombres);
    const unidades = new Set(f.tramos.map((t) => t.unidad));
    return `${enFila ? '' : muestras}${salidas.length ? `<p class="lc-cifra" data-prueba="flujo-fuentes">${escapar(salidas.map((s) => s.texto).join(' · '))}</p>` : ''}${quietos.map((q) => `<p class="lc-sindato">${escapar(q)}</p>`).join('')}${[...unidades].map((u) => mueve(`${u === 'W' ? 'Caudal (W)' : 'Caudal (L/h)'}: ${QUE_LA_MUEVE[u]}`)).join('')}${this.movimientoReducido ? '' : avisoFluidez('rayas quietas; las cifras siguen.')}`;
  }

  private htmlTunel(): string {
    const kmh = this.estado.vientoKmh ?? 0;
    const [min, max] = RANGO_VIENTO_KMH;
    const lleno = ((kmh - min) / (max - min)) * 100;
    const cifra = kmh >= max ? `${numeroCapa(kmh)}${ESPACIO}km/h (máximo)` : `${numeroCapa(kmh)}${ESPACIO}km/h`;
    const mueve = claseTamano() === 'CV' && !this.infoAbierta ? '' : `<small class="lc-mueve">${escapar(QUE_LA_MUEVE.tunel)}</small>`;
    return `<div class="bl-tunel" data-kmh="${kmh}" data-prueba="tunel">
      <span class="bl-tunel__rotulo">Túnel</span>
      ${htmlBotonViento(false, kmh <= min)}
      <span class="bl-tunel__riel" role="meter" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${kmh}" aria-label="Velocidad del túnel"><span style="width:${lleno}%"></span></span>
      ${htmlBotonViento(true, kmh >= max)}
      <span class="bl-tunel__cifra" data-prueba="tunel-kmh">${cifra}</span>
    </div>${mueve}`;
  }

  // ——— Etiquetas sobre la escena ———

  private colocarEtiquetas(): void {
    const items = this.itemsEtiquetas();
    const firma = items.map((i) => `${i.id}|${i.texto}|${i.clase}`).join(';');
    if (firma !== this.firmaEtiquetas) {
      this.firmaEtiquetas = firma;
      this.etiquetas.innerHTML = items
        .map(
          (i) =>
            `<button type="button" class="bl-capa-etiqueta ${i.clase}" data-id="${escapar(i.id)}"${i.detalle ? ` data-detalle="${escapar(i.detalle.id)}" data-detalle-capa="${i.detalle.capa}"` : ' tabindex="-1"'} aria-label="${escapar(i.aria ?? i.texto)}">${escapar(i.texto)}</button>`,
        )
        .join('');
    }
    const p = new Vector3();
    const m = this.escena.matrizVehiculo(this.matriz);
    const nodos = this.etiquetas.children;
    const caja = this.raiz.getBoundingClientRect();
    // Las medidas de cada etiqueta se leen una vez, cuando cambia su texto (leerlas cada cuadro obligaría a recalcular la página).
    if (this.medidas.length !== items.length || firma !== this.firmaMedidas) {
      this.firmaMedidas = firma;
      this.medidas = [...nodos].map((n) => ({ w: (n as HTMLElement).offsetWidth, h: (n as HTMLElement).offsetHeight }));
    }
    const puestas: { x: number; y: number; w: number; h: number }[] = [];
    for (let k = 0; k < items.length; k++) {
      const i = items[k]!;
      const el = nodos[k] as HTMLElement | undefined;
      if (!el) continue;
      let mundo: Vector3 | null;
      if (i.uid) mundo = this.escena.centroPieza(i.uid, p);
      else mundo = p.set(...i.punto!).applyMatrix4(m);
      const s = mundo ? this.escena.mundoAPantalla(mundo) : null;
      el.hidden = !s;
      if (!s) continue;
      // Dos etiquetas no se tapan: la que choca con una ya puesta baja hasta quedar libre (pocas etiquetas: basta un recorrido).
      let md = this.medidas[k];
      if (!md || md.w === 0) {
        md = { w: el.offsetWidth, h: el.offsetHeight };
        this.medidas[k] = md;
      }
      const r = { x: s.x - caja.left - md.w / 2, y: s.y - caja.top - md.h / 2, w: md.w, h: md.h };
      if (md.w > 0 && md.h > 0 && !i.clase.includes('--toque')) {
        for (let vuelta = 0; vuelta < 6; vuelta++) {
          const choca = puestas.find((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h);
          if (!choca) break;
          r.y = choca.y + choca.h + 2;
        }
        puestas.push(r);
      }
      el.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px)`;
    }
  }

  private medidas: { w: number; h: number }[] = [];
  private firmaMedidas = '';

  private itemsEtiquetas(): { id: string; texto: string; clase: string; uid?: string; punto?: [number, number, number]; detalle?: { capa: CapaVista; id: string }; aria?: string }[] {
    const r: ReturnType<CapasUI['itemsEtiquetas']> = [];
    const e = this.datos.esfuerzo;
    if (e) {
      const ninguna = e.length > 0 && e.every((x) => x.uso === null);
      for (const x of e) {
        if (ninguna && x.uso === null) continue;
        const texto = etiquetaEsfuerzo(x, this.causantes.has(x.uid));
        if (!texto) continue;
        const clase = x.uso === null ? 'bl-capa-etiqueta--sindato' : this.causantes.has(x.uid) ? 'bl-capa-etiqueta--pasado' : 'bl-capa-etiqueta--marcada';
        r.push({ id: `e:${x.uid}`, texto, clase, uid: x.uid, detalle: { capa: 'esfuerzo', id: x.uid }, aria: `${this.nombres.get(x.uid) ?? x.uid}: ${texto}` });
      }
    }
    const a = this.datos.aire;
    if (a && a.centroPresion) {
      for (const an of this.dibujo.anclas) {
        if (an.capa === 'aire' && an.id === 'sust') r.push({ id: 'a:sust', texto: `Sust. ${numeroCapa(a.sustentacionN)}${ESPACIO}N`, clase: 'bl-capa-etiqueta--fuerza', punto: an.punto });
        if (an.capa === 'aire' && an.id === 'arrastre') r.push({ id: 'a:arr', texto: `Arrastre ${numeroCapa(a.arrastreN)}${ESPACIO}N`, clase: 'bl-capa-etiqueta--fuerza', punto: an.punto });
        if (an.capa === 'aire' && an.id === 'cp') r.push({ id: 'a:cp', texto: '', clase: 'bl-capa-etiqueta--toque', punto: an.punto, detalle: { capa: 'aire', id: 'cp' }, aria: 'Centro de presión: ver detalle' });
      }
    }
    if (a) for (const an of this.dibujo.anclas) if (an.capa === 'tunel') r.push({ id: 't', texto: `Túnel ${numeroCapa(this.estado.vientoKmh ?? 0)}${ESPACIO}km/h →`, clase: 'bl-capa-etiqueta--tunel', punto: an.punto });
    const f = this.datos.flujo;
    if (f) {
      const salidas = new Map(salidasDeFuentes(f, this.nombres).map((s) => [s.uid, s]));
      for (const an of this.dibujo.anclas) {
        if (an.capa !== 'flujo') continue;
        if (an.id.startsWith('cable:')) {
          const t = f.tramos.find((x) => x.cable === an.id.slice(6));
          if (t) r.push({ id: `f:${t.cable}`, texto: etiquetaTramo(t), clase: t.caudal > 0 ? `bl-capa-etiqueta--${t.unidad === 'W' ? 'w' : 'lh'}` : 'bl-capa-etiqueta--quieto', punto: an.punto, detalle: { capa: 'flujo', id: t.cable } });
        } else if (an.id.startsWith('fuente:')) {
          const s = salidas.get(an.id.slice(7));
          if (s && s.caudal > 0) r.push({ id: `s:${s.uid}`, texto: `Sale ${s.texto.slice(s.texto.indexOf(' da ') + 4)}`, clase: 'bl-capa-etiqueta--fuente', punto: an.punto });
        }
      }
    }
    return r;
  }

  // ——— Detalle al tocar ———

  private tocarEscena(x: number, y: number): void {
    const on = this.estado.encendidas;
    if (!on.length || !this.op.puedeTocarPieza()) return;
    if (on.includes('esfuerzo') && this.datos.esfuerzo) {
      const uid = this.escena.piezaBajo(x, y);
      if (uid && this.datos.esfuerzo.some((e) => e.uid === uid)) this.abrirDetalle('esfuerzo', uid);
    }
  }

  private abrirDetalle(capa: CapaVista, id: string): void {
    this.detalle = { capa, id };
    this.colocar();
    this.pintarDetalle();
    this.hojaDetalle.hidden = false;
    document.body.dataset.capaDetalle = capa;
    if (this.leyenda.dataset.lugar !== 'fila') this.leyenda.hidden = true;
    // En el teléfono vertical durante la prueba la hoja esconde joystick y freno: los ejes vuelven a 0.
    if (this.estado.origen === 'prueba' && claseTamano() === 'CV') this.op.soltar();
  }

  private cerrarDetalle(): void {
    if (!this.detalle) return;
    this.detalle = null;
    this.hojaDetalle.hidden = true;
    delete document.body.dataset.capaDetalle;
    if (this.estado.encendidas.length) this.pintarLeyenda(true);
  }

  private pintarDetalle(): void {
    const d = this.detalle;
    if (!d) return;
    const cerrar = HTML_CERRAR_DETALLE_CAPA;
    const fila = (n: string, v: string, mueve?: string) => `<div class="bl-cifra"><span class="bl-cifra__nombre">${escapar(n)}</span> <span class="bl-cifra__valor">${v}</span>${mueve ? `<small class="bl-cifra__mueve">${escapar(mueve)}</small>` : ''}</div>`;
    let titulo = '';
    let cuerpo = '';
    if (d.capa === 'esfuerzo') {
      const e = this.datos.esfuerzo?.find((x) => x.uid === d.id);
      const nombre = this.nombres.get(d.id) ?? d.id;
      if (!e || e.uso === null) {
        titulo = `${nombre} · —`;
        cuerpo = fila('Uso', '<b>—</b> %', e?.motivo ?? 'Sin dato.');
      } else {
        titulo = `${nombre} · ${porcentajeUso(e.uso)}${this.causantes.has(e.uid) ? ' !' : ''}`;
        const pedido = e.pedido !== undefined && e.capacidad !== undefined ? `<b>${numeroCapa(e.pedido)} / ${numeroCapa(e.capacidad)}</b> ${escapar(e.unidad ?? '')}` : '<b>—</b>';
        cuerpo = fila('Uso', `<b>${numeroCapa(e.uso * 100)}</b> %`, QUE_LA_MUEVE.uso) + fila('Pedido / lo que aguanta', pedido, e.pedido === undefined ? 'Los datos de la capa no traen lo pedido ni lo que aguanta.' : undefined);
      }
    } else if (d.capa === 'aire') {
      const a = this.datos.aire;
      titulo = 'Centro de presión';
      if (a?.centroPresion) {
        cuerpo =
          fila('Respecto del centro de masa', a.centroMasa ? `<b>${escapar(centroRespectoDeMasa(a.centroPresion, a.centroMasa))}</b>` : '<b>—</b> m', QUE_LA_MUEVE.centro) +
          fila('Sustentación', `<b>${numeroCapa(a.sustentacionN)}</b> N`, QUE_LA_MUEVE.sustentacion) +
          (a.porPieza?.length
            ? a.porPieza.map((p) => fila(this.nombres.get(p.uid) ?? p.uid, `<b>${numeroCapa(p.sustentacionN ?? null)}</b> N`)).join('')
            : fila('Sustentación por pieza', '<b>—</b> N', 'Los datos de la capa no la traen por pieza.'));
      } else cuerpo = fila('Centro de presión', '<b>—</b>', a ? motivoSinAire(a, this.estado.origen, this.kmhAire(this.contextoUltimo)) : 'Sin datos.');
    } else {
      const t = this.datos.flujo?.tramos.find((x) => x.cable === d.id);
      if (t) {
        titulo = `Cable · ${this.nombres.get(t.desde) ?? t.desde} → ${this.nombres.get(t.hasta) ?? t.hasta}`;
        const total = (this.datos.flujo?.tramos ?? []).filter((x) => x.desde === t.desde).reduce((s, x) => s + (x.caudal > 0 ? x.caudal : 0), 0);
        cuerpo =
          fila('Caudal', t.caudal > 0 ? `<b>${escapar(etiquetaTramo(t).replace(`${ESPACIO}${t.unidad}`, ''))}</b> ${t.unidad}` : `<b>0</b> ${t.unidad}`, t.caudal > 0 ? QUE_LA_MUEVE[t.unidad] : t.motivo) +
          fila(`Parte de ${this.nombres.get(t.desde) ?? t.desde}`, total > 0 ? `<b>${numeroCapa((t.caudal / total) * 100)}</b> %` : '<b>—</b> %', total > 0 ? 'Su parte de lo que da la fuente ahora.' : 'La fuente no da nada ahora.');
      } else titulo = 'Cable';
    }
    this.hojaDetalle.innerHTML = `<header class="bl-capa-detalle__cabeza"><h3>${escapar(titulo)}</h3>${cerrar}</header>${cuerpo}`;
  }

  // ——— Dónde va cada cosa (`Distribucion.md` v1.4) ———

  private colocar(): void {
    const clase: ClaseTamano = claseTamano();
    const enPrueba = this.estado.origen === 'prueba';
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    const hojas = this.raiz.querySelector<HTMLElement>('.bl-hojas');
    let lugar: 'hoja' | 'franja' | 'lado' | 'tarjeta' | 'fila';
    if (!enPrueba) {
      if (clase === 'CH') {
        const barra = this.raiz.querySelector<HTMLElement>('.bl-barra');
        const logica = barra?.querySelector('[data-accion="logica"]');
        if (barra) barra.insertBefore(this.boton, logica ?? null);
      } else {
        const columna = this.raiz.querySelector<HTMLElement>('.bl-camara-taller__columna');
        if (columna) columna.appendChild(this.boton);
      }
      lugar = clase === 'CV' || clase === 'CH' ? 'hoja' : 'franja';
    } else if (clase === 'CV') {
      if (hud) hud.appendChild(this.fila);
      this.fila.appendChild(this.boton);
      lugar = 'fila';
    } else {
      const filaHud = hud?.querySelector<HTMLElement>('.bl-hud__fila');
      const reiniciar = filaHud?.querySelector('[data-accion="reiniciar"]');
      if (filaHud) filaHud.insertBefore(this.boton, reiniciar ?? null);
      lugar = clase === 'CH' ? 'lado' : 'tarjeta';
    }
    this.leyenda.dataset.lugar = lugar;
    this.hojaDetalle.dataset.lugar = lugar;
    if (lugar === 'hoja' && hojas) {
      hojas.insertBefore(this.leyenda, hojas.firstChild);
      hojas.insertBefore(this.hojaDetalle, hojas.firstChild);
    } else if (lugar === 'fila') {
      this.fila.appendChild(this.leyenda);
      this.raiz.appendChild(this.hojaDetalle);
    } else {
      this.raiz.appendChild(this.leyenda);
      this.raiz.appendChild(this.hojaDetalle);
    }
    if (this.fila.parentElement && lugar !== 'fila') this.fila.remove();
    this.firmaLeyenda = '';
    if (this.estado.encendidas.length) this.pintarLeyenda(true);
    if (!this.menu.hidden) this.colocarMenu();
    this.colocarFlotantes();
  }

  /** En la prueba (CH, M, A) la leyenda y el detalle van bajo el HUD: su alto cambia con lo que muestra. */
  private colocarFlotantes(): void {
    const lugar = this.leyenda.dataset.lugar;
    if (lugar !== 'lado' && lugar !== 'tarjeta') {
      this.leyenda.style.top = '';
      this.hojaDetalle.style.top = '';
      return;
    }
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    const caja = this.raiz.getBoundingClientRect();
    const abajo = hud && !hud.hidden ? bordeInferiorHud(hud, caja) : 0;
    const top = `${Math.round(abajo + 8)}px`;
    if (this.leyenda.style.top !== top) this.leyenda.style.top = top;
    if (this.hojaDetalle.style.top !== top) this.hojaDetalle.style.top = top;
    // Que no baje hasta el freno ni el joystick de la derecha (CH): se desplaza por dentro.
    let piso = caja.height - 8;
    for (const o of this.raiz.querySelectorAll<HTMLElement>('.bl-boton--freno, .bl-joystick--vuelo')) {
      const r = o.getBoundingClientRect();
      if (r.width > 0 && r.left - caja.left > caja.width / 2) piso = Math.min(piso, r.top - caja.top - 8);
    }
    const alto = `${Math.max(120, Math.round(piso - abajo - 8))}px`;
    if (this.leyenda.style.maxHeight !== alto) this.leyenda.style.maxHeight = alto;
    if (this.hojaDetalle.style.maxHeight !== alto) this.hojaDetalle.style.maxHeight = alto;
  }

  private colocarMenu(): void {
    const b = this.boton.getBoundingClientRect();
    const caja = this.raiz.getBoundingClientRect();
    const ancho = Math.min(344, caja.width - 24);
    this.menu.style.width = `${ancho}px`;
    const alto = this.menu.offsetHeight || 260;
    // Junto al botón: a su derecha si está en la columna de la izquierda; si no, debajo, sin salir de la pantalla.
    let left = b.right + 8 - caja.left;
    let top = b.top - caja.top;
    if (left + ancho > caja.width - 12) {
      left = Math.min(Math.max(12, b.left - caja.left), caja.width - ancho - 12);
      top = b.bottom + 8 - caja.top;
    }
    if (top + alto > caja.height - 8) top = Math.max(8, b.top - caja.top - alto - 8);
    this.menu.style.left = `${Math.round(left)}px`;
    this.menu.style.top = `${Math.round(top)}px`;
  }

  // ——— Pruebas y depuración ———

  /** Lo que hay ahora (para `__blocky.capas` en las pruebas de punta a punta). */
  resumen(): { encendidas: CapaVista[]; vientoKmh: number | null; objetos: number; pintadas: number; etiquetas: number; datos: Datos } {
    return {
      encendidas: [...this.estado.encendidas],
      vientoKmh: this.estado.vientoKmh ?? null,
      objetos: this.dibujo.objetos,
      pintadas: this.escena.piezasPintadasPorCapa.size,
      etiquetas: this.etiquetas.childElementCount,
      datos: this.datos,
    };
  }
}
