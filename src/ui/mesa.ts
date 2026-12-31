// Nodo `mesa-detalle` (F17, D-148, `MesaDetalle.md`): la pantalla de la mesa donde se arman las piezas chicas. Reusa la barra de arriba, la paleta y el panel del taller con lo suyo
// adentro: «‹ Vehículo» y el nombre, las 11 piezas chicas, y la masa del conjunto. Solo dibuja y avisa; el taller decide (`src/editor/taller/mesa.ts`).
import { esChica } from '../catalogo/chicas/comunes';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Cifra } from '../contratos/stats';
import { escapar, htmlCifra } from './cifras';
import { entradasDePaleta } from '../catalogo/paleta';
import { htmlPaleta, type OpcionesPaleta, PaletaConBuscador } from './paleta';
import './mesa.css';

/** La «pieza» de la paleta del taller que abre una mesa vacía. No es del catálogo. */
export const ID_PIEZAS_CHICAS = 'piezas-chicas';
/** Lo pide la paleta del taller; lo oye `src/arranque/mesa.ts`. */
export const EVENTO_ABRIR_MESA = 'bl:abrir-mesa';
/** El largo del nombre de un conjunto, en caracteres (`nombreConjuntoBienFormado`). */
export const LARGO_NOMBRE_CONJUNTO = 24;

const svg = (dentro: string) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dentro}</svg>`;
/** El dibujo de cada pieza chica en la paleta: su silueta de costado. */
const DIBUJOS: Record<string, string> = {
  'motor-bloque': svg('<rect x="5" y="2.5" width="10" height="15" rx="1.5"/><path d="M8 2.5v6h4v-6"/><circle cx="10" cy="13" r="2"/>'),
  'motor-ciguenal': svg('<path d="M2 12h4V7h3v5M9 7h2v5M11 7h3v5h4"/>'),
  'motor-biela': svg('<circle cx="10" cy="14.5" r="3"/><circle cx="10" cy="4.5" r="2"/><path d="M9 6.5 8.5 12M11 6.5l.5 5.5"/>'),
  'motor-piston': svg('<rect x="4.5" y="3" width="11" height="7" rx="1"/><path d="M4.5 5.5h11M10 10v7"/>'),
  'motor-culata': svg('<rect x="2.5" y="8" width="15" height="6" rx="1"/><path d="M8.5 8V5h3v3"/>'),
  'motor-volante': svg('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2"/>'),
  'viga-chica': svg('<rect x="1.5" y="7" width="17" height="6" rx="1"/><circle cx="5.5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="14.5" cy="10" r="1"/>'),
  'eje-chico': svg('<path d="m4.5 13.5 9-9 2 2-9 9z"/>'),
  pasador: svg('<rect x="3" y="7.5" width="14" height="5" rx="2.5"/><path d="M10 6v8"/>'),
  casquillo: svg('<circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2.6"/>'),
  'engranaje-chico': svg('<circle cx="10" cy="10" r="4.5"/><circle cx="10" cy="10" r="1.4"/><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M15.3 4.7l-2.1 2.1M6.8 13.2l-2.1 2.1"/>'),
  collarin: svg('<path d="M6 5h3v3h2V5h3M6 15h3v-3h2v3h3M6 5v10M14 5v10"/><path d="M2 10h4M14 10h4"/>'),
  'brida-chica': svg('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2"/><path d="M10 5v.01M10 15v.01M5 10v.01M15 10v.01"/>'),
};
const DIBUJO_CHICAS = svg('<circle cx="7" cy="12.5" r="4"/><circle cx="7" cy="12.5" r="1.2"/><path d="m11.5 8.5 4-4 2 2-4 4z"/>');

/** El botón «Piezas chicas» de la paleta del taller, al final de la lista. */
export const htmlPiezasChicas = (): string =>
  `<button type="button" class="bl-herramienta bl-herramienta--chicas" data-pieza="${ID_PIEZAS_CHICAS}" data-prueba="pieza-${ID_PIEZAS_CHICAS}" title="Piezas chicas: abre la mesa donde se arman motores, ejes y engranajes chicos (K)"><span aria-hidden="true">${DIBUJO_CHICAS}</span>Piezas chicas</button>`;

/** El dibujo de una pieza chica; undefined si no es una de ellas. */
export const dibujoDeChica = (id: string): string | undefined => DIBUJOS[id];

/** La paleta de la mesa: el buscador, las de motor y, debajo, las de armar (`TABLA_PALETA`). Pura. */
export const htmlPaletaMesa = (piezas: readonly DefinicionPieza[]): string => htmlPaleta(entradasDePaleta(piezas.filter(esChica)), { enMesa: true, icono: (id) => DIBUJOS[id] ?? '◆' });

const piezasTexto = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;
const formatoKg = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const enKg = (kg: number) => `${formatoKg.format(kg)} kg`;

/** «5 piezas · 7,4 kg · unido al Chasis»: lo que dice la placa de un conjunto elegido desde afuera. `unidoA`: con quién, con su artículo. Pura. */
export function detalleDeConjunto(d: { piezas: number; masaKg: number; unidoA: readonly string[] }): string {
  const a = d.unidoA[0];
  const unido = !a ? 'suelto' : `unido a ${a}${d.unidoA.length > 1 ? ` y ${d.unidoA.length - 1} más` : ''}`.replace('unido a el ', 'unido al ');
  return `${piezasTexto(d.piezas)} · ${enKg(d.masaKg)} · ${unido}`;
}

// — Los huecos que llena la guía del motor (BL-T17-GUIA) —

/** `guia`: en el panel derecho, el de la mesa y el del vehículo. `medida`: el primero de la barra contextual y de la barra de la mano. */
export type NombreHueco = 'guia' | 'medida';

/**
 * Los huecos con ese nombre que hay en la página; el que se ve es el del panel abierto. Son elementos fijos: la barra y los paneles se redibujan alrededor y lo que se ponga
 * adentro queda. Vacíos no ocupan nada.
 */
export const huecosDe = (raiz: ParentNode, nombre: NombreHueco): HTMLElement[] => [...raiz.querySelectorAll<HTMLElement>(`[data-hueco="${nombre}"]`)];

export const nuevoHueco = (nombre: NombreHueco): HTMLElement => {
  const e = document.createElement('div');
  e.className = `bl-hueco bl-hueco--${nombre}`;
  e.dataset.hueco = nombre;
  return e;
};

export interface DatosMesa {
  nombre: string;
  piezas: number;
  masaKg: number;
  vehiculoKg: number | null;
}

export interface AvisoMesa {
  /** Para las pruebas y para el estilo: cómo se salió de la mesa o, `completado`, lo que puso la guía del motor. */
  tipo: 'sitio' | 'suelto' | 'deshizo' | 'completado';
  titulo: string;
  texto: string;
  boton: string;
  alTocar(): void;
  /** Cuánto queda a la vista, en ms; sin él, hasta que se cierre o se resuelva. */
  duraMs?: number;
}

export interface AccionesMesa {
  salir(): void;
  /** Devuelve false si el nombre no vale. */
  nombrar(nombre: string): boolean;
}

/** Lo que la paleta de la mesa comparte con la del taller. */
export type PaletaDeMesa = Omit<OpcionesPaleta, 'enMesa'>;

export class PantallaDeMesa {
  /** La paleta y el panel del taller: se ven ellos o los de la mesa. */
  private readonly deAfuera: HTMLElement[];
  private readonly barra: HTMLElement;
  private readonly paleta: HTMLElement;
  private readonly panel: HTMLElement;
  /** F18 (D-166): el buscador de la paleta de la mesa. */
  readonly buscador: PaletaConBuscador;
  private readonly aviso: HTMLElement;
  private readonly dedo: SVGSVGElement;
  private datos: DatosMesa | null = null;
  private editando = false;
  private nombreFijo = false;
  private reloj = 0;
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    piezas: readonly DefinicionPieza[],
    private readonly acciones: AccionesMesa,
    paleta: PaletaDeMesa,
  ) {
    this.barra = document.createElement('div');
    this.barra.className = 'bl-mesa-barra';
    this.barra.hidden = true;
    this.barra.innerHTML = `<button type="button" class="bl-boton bl-mesa-volver" data-mesa="salir" data-prueba="mesa-salir" title="Volver al vehículo (K o Esc)" aria-label="Volver al vehículo"><span aria-hidden="true">‹</span> Vehículo</button><div class="bl-mesa-nombre" data-prueba="mesa-nombre"></div>`;
    raiz.querySelector('.bl-barra')!.prepend(this.barra);

    this.paleta = document.createElement('nav');
    this.paleta.className = 'bl-paleta bl-mesa-paleta';
    this.paleta.dataset.prueba = 'mesa-paleta';
    this.paleta.setAttribute('aria-label', 'Piezas chicas');
    this.paleta.hidden = true;
    this.paleta.innerHTML = htmlPaletaMesa(piezas);
    const [paletaTaller, panelTaller] = [raiz.querySelector<HTMLElement>('.bl-paleta')!, raiz.querySelector<HTMLElement>('.bl-hojas .bl-stats')!];
    this.deAfuera = [paletaTaller, panelTaller];
    paletaTaller.after(this.paleta);
    this.buscador = new PaletaConBuscador(this.paleta, { ...paleta, enMesa: true });

    this.panel = document.createElement('aside');
    this.panel.className = 'bl-stats bl-mesa-panel';
    this.panel.dataset.prueba = 'mesa-panel';
    this.panel.setAttribute('aria-label', 'Conjunto en la mesa');
    this.panel.hidden = true;
    this.panel.innerHTML = `<h2 class="bl-mesa-panel__titulo"><span data-campo="nombre"></span> <span class="bl-mesa-panel__cuantas" data-campo="cuantas"></span></h2><div class="bl-stats__cuerpo" data-campo="cifras"></div>`;
    // La guía va primero: es lo que dice qué sigue.
    this.panel.querySelector('.bl-stats__cuerpo')!.before(nuevoHueco('guia'));
    panelTaller.after(this.panel);

    this.aviso = document.createElement('div');
    this.aviso.className = 'bl-mesa-aviso';
    this.aviso.setAttribute('role', 'status');
    this.aviso.hidden = true;
    this.dedo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.dedo.setAttribute('class', 'bl-mesa-dedo');
    this.dedo.setAttribute('aria-hidden', 'true');
    this.dedo.innerHTML = '<line/><circle class="bl-mesa-dedo__yema" r="16"/><circle class="bl-mesa-dedo__aro" r="20"/>';
    this.dedo.style.display = 'none';
    const pista = document.createElement('p');
    pista.className = 'bl-pista bl-mesa-pista';
    pista.textContent = 'Toca una pieza de la lista: la primera cae sola en el centro';
    raiz.append(pista, this.aviso, this.dedo);

    this.barra.addEventListener('click', (e) => this.alClic(e));
    this.barra.addEventListener('submit', (e) => (e.preventDefault(), this.terminarNombre(true)));
    this.barra.addEventListener('keydown', (e) => {
      if (!(e.target instanceof HTMLInputElement)) return;
      // Mientras se escribe el nombre, las teclas no llegan al taller.
      e.stopPropagation();
      if (e.key === 'Escape') this.terminarNombre(false);
      else if (e.key === 'Enter') (e.preventDefault(), this.terminarNombre(true));
    });
    this.barra.addEventListener('focusout', (e) => {
      if (this.editando && e.target instanceof HTMLInputElement && !this.barra.contains(e.relatedTarget as Node | null)) this.terminarNombre(true);
    });
  }

  /** La mesa abierta, con lo que lleva; null la cierra. */
  mostrar(d: DatosMesa | null): void {
    const abierta = d !== null;
    const antes = this.datos !== null;
    this.datos = d;
    this.raiz.classList.toggle('bl-mesa', abierta);
    if (abierta !== antes) {
      this.barra.hidden = this.paleta.hidden = this.panel.hidden = !abierta;
      for (const otro of this.deAfuera) otro.hidden = abierta;
      this.editando = false;
      this.buscador.cerrar();
      this.firma = '';
      if (abierta) this.quitarAviso();
    }
    if (!d) {
      delete this.raiz.dataset.piezas;
      return;
    }
    this.raiz.dataset.piezas = String(d.piezas);
    const firma = JSON.stringify(d);
    if (firma === this.firma) return;
    this.firma = firma;
    if (!this.editando) this.pintarNombre();
    const poner = (campo: string, t: string) => (this.panel.querySelector<HTMLElement>(`[data-campo="${campo}"]`)!.textContent = t);
    poner('nombre', d.nombre);
    poner('cuantas', piezasTexto(d.piezas));
    const cifra = (nombre: string, valor: number | null, queLaMueve: string, motivo: string): Cifra => ({ nombre, valor, unidad: 'kg', queLaMueve, estimada: false, decimales: 1, ...(valor === null ? { motivo } : {}) }) as Cifra;
    this.panel.querySelector('[data-campo="cifras"]')!.innerHTML =
      htmlCifra(cifra('Masa del conjunto', d.piezas ? d.masaKg : null, 'Sube con cada pieza y con medidas más grandes; baja al quitarlas o achicarlas.', 'todavía no hay piezas'), { clase: 'bl-stats__fila' }) +
      htmlCifra(cifra('Masa del vehículo', d.vehiculoKg, 'Suma este conjunto y todo lo de afuera; baja al quitar piezas.', 'todavía no hay piezas'), { clase: 'bl-stats__fila' });
  }

  /** Con un kit abierto el nombre es el de su referencia: se lee, pero no se cambia (y no cuenta como entrada, `KitEtapas.md`). */
  fijarNombre(si: boolean): void {
    if (si === this.nombreFijo) return;
    if (si) this.terminarNombre(true);
    this.nombreFijo = si;
    this.pintarNombre();
  }

  private pintarNombre(): void {
    const caja = this.barra.querySelector<HTMLElement>('.bl-mesa-nombre')!;
    const n = escapar(this.datos?.nombre ?? '');
    const dentro = `<span class="bl-mesa-nombre__que">Mesa</span> <b>${n}</b>`;
    caja.innerHTML = this.nombreFijo
      ? `<span class="bl-mesa-nombre__fijo">${dentro}</span>`
      : this.editando
        ? `<form><label>Mesa <input type="text" value="${n}" maxlength="${LARGO_NOMBRE_CONJUNTO}" aria-label="Nombre del conjunto" enterkeyhint="done" autocomplete="off" data-prueba="mesa-nombre-campo"/></label><button type="submit" class="bl-boton" data-prueba="mesa-nombre-listo">Listo</button></form><p class="bl-mesa-nombre__ayuda">Con este nombre lo encuentras en el vehículo. Hasta ${LARGO_NOMBRE_CONJUNTO} letras.</p>`
        : `<button type="button" data-mesa="nombrar" data-prueba="mesa-nombrar" title="Toca para cambiarle el nombre">${dentro} <span aria-hidden="true">✎</span></button>`;
  }

  private alClic(e: Event): void {
    const que = (e.target as HTMLElement).closest<HTMLElement>('[data-mesa]')?.dataset.mesa;
    if (que === 'salir') this.acciones.salir();
    if (que !== 'nombrar') return;
    this.editando = true;
    this.pintarNombre();
    const campo = this.barra.querySelector('input')!;
    campo.focus();
    campo.select();
  }

  private terminarNombre(guardar: boolean): void {
    if (!this.editando) return;
    const t = this.barra.querySelector('input')!.value.trim();
    this.editando = false;
    if (guardar && t && t !== this.datos?.nombre && this.acciones.nombrar(t) && this.datos) this.datos = { ...this.datos, nombre: t };
    this.pintarNombre();
    this.barra.querySelector<HTMLElement>('[data-mesa="nombrar"]')?.focus();
  }

  // — Al salir —

  mostrarAviso(a: AvisoMesa): void {
    window.clearTimeout(this.reloj);
    const que = a.tipo === 'suelto' ? 'data-conjunto="suelto"' : a.tipo === 'completado' ? 'data-guia-aviso="completado"' : `data-mesa-salida="${a.tipo}"`;
    this.aviso.innerHTML = `<div class="bl-mesa-aviso__placa" ${que}><span class="bl-mesa-aviso__icono" aria-hidden="true">${a.tipo === 'sitio' || a.tipo === 'completado' ? '✓' : '!'}</span><span class="bl-mesa-aviso__texto"><b>${escapar(a.titulo)}</b> <small>${escapar(a.texto)}</small></span><button type="button" class="bl-boton" data-prueba="mesa-aviso-boton">${escapar(a.boton)}</button><button type="button" class="bl-mesa-aviso__cerrar" aria-label="Cerrar el aviso" data-prueba="mesa-aviso-cerrar">✕</button></div>`;
    this.aviso.hidden = false;
    this.raiz.dataset.mesaAviso = a.tipo;
    const [accion, cerrar] = this.aviso.querySelectorAll('button');
    accion!.addEventListener('click', () => (this.quitarAviso(), a.alTocar()));
    cerrar!.addEventListener('click', () => this.quitarAviso());
    if (a.duraMs) this.reloj = window.setTimeout(() => this.quitarAviso(), a.duraMs);
  }

  quitarAviso(): void {
    window.clearTimeout(this.reloj);
    this.aviso.hidden = true;
    delete this.raiz.dataset.mesaAviso;
    this.aviso.replaceChildren();
  }

  /** El conjunto va en la mano recién salido de la mesa. */
  marcarEnMano(si: boolean): void {
    if (si) this.raiz.dataset.mesaSalida = 'mano';
    else delete this.raiz.dataset.mesaSalida;
  }

  /** La guía de la yema a la pieza que va por encima; null la quita. */
  mostrarDedo(d: { yema: { x: number; y: number }; pieza: { x: number; y: number } } | null): void {
    this.dedo.style.display = d ? '' : 'none';
    if (!d) return;
    const poner = (e: Element, a: Record<string, number>) => Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v.toFixed(1)));
    const [linea, yema, aro] = this.dedo.children;
    poner(linea!, { x1: d.yema.x, y1: d.yema.y, x2: d.pieza.x, y2: d.pieza.y });
    poner(yema!, { cx: d.yema.x, cy: d.yema.y });
    poner(aro!, { cx: d.pieza.x, cy: d.pieza.y });
  }
}
