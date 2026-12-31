// Nodo `interfaz-informacion`, parte de `ensambles` (D-48, contrato visual BibliotecaEnsambles.md de BL-P4): la pestaña «Mis piezas» de la paleta y, por fuera, la hoja de guardar un
// ensamble, la de montar y la biblioteca (pestaña «Mis piezas» de Planos). Lo de dentro de esas tres es `src/perezoso/biblioteca-ensambles.ts` y llega al abrirlas (F20, BL-T20-PESO). Todo con
// ratón, teclado y toque; colores y medidas de src/estilo/tokens.css (vía biblioteca-ensambles.css). Los componentes no tocan el grafo: avisan con sus acciones y quien los usa (el
// taller, la pantalla de Planos) aplica el cambio por `ModeloVehiculo`.
import type { CambioStat } from '../contratos/stats';
import type { EnsambleGuardado, PuntoMontaje } from '../contratos/ensambles';
import { CATEGORIA_MIS_PIEZAS, ETIQUETA_CLASE_ENSAMBLE, miPiezaDesde } from '../contratos/ensambles';
import type { AlmacenEnsambles, FichaEnsamble } from '../ensambles/almacen';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { guardarLugar } from '../perezoso/lugar';
import { escapar, formatear } from './cifras';
import { EVENTO_MIS_PIEZAS, type MiaEnPaleta } from './paleta';
import './forma.css';
import './biblioteca-ensambles.css';
import './guardar-pieza.css';
import { EVENTO_PIEZA_GUARDADA, type DetallePiezaGuardada } from './guardar-pieza';

/** «6 piezas», «1 pieza». */
export const piezasTexto = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

export const htmlMiniatura = (src: string | null, clase = 'bl-ens__mini') => (src ? `<img class="${clase}" src="${escapar(src)}" alt="" />` : `<span class="${clase} ${clase}--sin" aria-hidden="true">▦</span>`);

// ——— 1. Las hojas de guardar (EG1–EG4) y de montar (EM1, EM2, EM4), por fuera ———

const trozoBiblioteca = crearTrozo('tus piezas y ensambles', () => import('../perezoso/biblioteca-ensambles'));
type Modulo = typeof import('../perezoso/biblioteca-ensambles');
type Biblioteca = import('../perezoso/biblioteca-ensambles').Biblioteca;

/** Un punto de montaje como lo ve el jugador: su tipo, el nombre de su pieza y su lugar («abajo», «atrás», «entrada»). */
export interface PuntoHoja {
  tipo: PuntoMontaje['tipo'];
  pieza: string;
  lugar: string;
}

export interface EstadoHojaGuardar {
  /** Piezas elegidas (con las soldadas). Con menos de 2, la hoja pide elegir más (EG3). */
  piezas: number;
  miniatura: string | null;
  masaKg: number;
  cifras: EnsambleGuardado['cifras'];
  puntos: PuntoHoja[];
  nombre: string;
  /** El nombre ya lo usa otro ensamble de la biblioteca (EG2). */
  nombreUsado: boolean;
  /** «+ Punto»: se está eligiendo un punto en la escena (EG4). */
  eligiendoPunto: boolean;
  /** Si tiene lógica que viaja con él. */
  conLogica: boolean;
}

export interface AccionesHojaGuardar {
  cambiarNombre(nombre: string): void;
  guardar(nombre: string): void;
  reemplazar(nombre: string): void;
  cancelar(): void;
  quitarPunto(i: number): void;
  sumarPunto(): void;
  /** «Listo» de la franja de elegir punto. */
  terminarPunto(): void;
}

export interface EstadoHojaMontar {
  nombre: string;
  ok: boolean;
  /** Por qué no encaja (EM2). */
  motivo?: string;
  /** El tipo del punto de montaje elegido. */
  por: PuntoMontaje['tipo'];
  /** Los tipos de los puntos que encajan, y cuántos puntos tiene el ensamble. */
  encajan: PuntoMontaje['tipo'][];
  total: number;
  /** Las cifras que cambian al montarlo (▲▼). */
  cambios: readonly CambioStat[];
  /** Nombres de los tipos de pieza que ya no existen (EM4). */
  faltantes: string[];
}

export interface AccionesHojaMontar {
  girar(grados: -15 | 15): void;
  montar(): void;
  cancelar(): void;
  quitarHueco(): void;
}

/** Una hoja que se crea la primera vez que se muestra; mientras llega, guarda lo último que le pidieron mostrar. Cerrar la placa es cancelarla. */
class HojaPerezosa<E> {
  private readonly enHojas: ReturnType<typeof guardarLugar>;
  private readonly enRaiz: ReturnType<typeof guardarLugar>;
  private real: { mostrar(e: E | null): void } | null = null;
  private pidiendo = false;
  private ultimo: E | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly crear: (m: Modulo) => { mostrar(e: E | null): void },
    private readonly cancelar: () => void,
  ) {
    this.enHojas = guardarLugar(raiz.querySelector<HTMLElement>('.bl-hojas') ?? raiz);
    this.enRaiz = guardarLugar(raiz);
  }

  /** null cierra la hoja. */
  mostrar(e: E | null): void {
    if (this.real) return this.real.mostrar(e);
    this.ultimo = e;
    if (!e || this.pidiendo) return;
    this.pidiendo = true;
    abrirTrozo(
      trozoBiblioteca,
      (m) => {
        this.pidiendo = false;
        this.real = this.enRaiz(() => this.enHojas(() => this.crear(m)));
        if (this.ultimo) this.real.mostrar(this.ultimo);
      },
      () => {
        this.pidiendo = false;
        if (this.ultimo) this.cancelar();
      },
    );
  }
}

export class HojaGuardarEnsamble extends HojaPerezosa<EstadoHojaGuardar> {
  constructor(raiz: HTMLElement, acciones: AccionesHojaGuardar) {
    super(raiz, (m) => new m.HojaGuardar(raiz, acciones), acciones.cancelar);
  }
}

export class HojaMontarEnsamble extends HojaPerezosa<EstadoHojaMontar> {
  constructor(raiz: HTMLElement, acciones: AccionesHojaMontar) {
    super(raiz, (m) => new m.HojaMontar(raiz, acciones), acciones.cancelar);
  }
}

// ——— 2. Pestaña «Mis piezas» de la paleta (EM3, EM5; F10: BibliotecaEnsambles.md v3, D-94) ———

/** La etiqueta de «Mis piezas» de una ficha: «Mía» si se guardó como pieza, «Ensamble» si no (BL-P8). Pura. */
export function etiquetaFicha(f: Pick<FichaEnsamble, 'clase'>): string {
  return ETIQUETA_CLASE_ENSAMBLE[f.clase ?? 'ensamble'];
}

/** La línea de datos de una entrada de «Mis piezas»: «3 piezas · 59 kg» (cuenta de piezas y masa con su unidad). Pura. */
export function datosFicha(f: Pick<FichaEnsamble, 'piezas' | 'masaKg'>): string {
  return `${piezasTexto(f.piezas)} · ${formatear(f.masaKg, f.masaKg < 10 ? 1 : 0)} kg`;
}

/** La lista con las recién guardadas primero (y sin repetir), en el orden de la biblioteca para las demás. Pura. */
export function conNuevasPrimero(fichas: readonly FichaEnsamble[], nuevas: readonly string[]): FichaEnsamble[] {
  const orden = new Map(nuevas.map((id, i) => [id, i]));
  return [...fichas].sort((a, b) => (orden.get(b.id) ?? -1) - (orden.get(a.id) ?? -1));
}

export interface AccionesPaletaEnsambles {
  /** Cambió la pestaña: con «ensambles», quien usa la paleta esconde sus piezas (este componente ya las tapa). */
  cambiarPestana(p: 'piezas' | 'ensambles'): void;
  elegir(id: string): void;
  abrirBiblioteca(): void;
}

/**
 * El botón «Mis piezas», junto al campo «Buscar» de la paleta, y la lista de lo guardado. Se pone dentro del elemento de la paleta (`.bl-paleta`):
 * con «Ensambles» elegida, la paleta lleva `data-pestana-paleta="ensambles"` y su CSS esconde las piezas.
 */
export class PaletaEnsambles {
  readonly pestanas: HTMLElement;
  readonly lista: HTMLElement;
  private pestana: 'piezas' | 'ensambles' = 'piezas';
  private elegido: string | null = null;

  constructor(
    private readonly paleta: HTMLElement,
    private readonly acciones: AccionesPaletaEnsambles,
  ) {
    // F18 (D-166): el campo «Buscar» de la paleta ocupa el sitio de la pestaña «Piezas»; aquí queda «Mis piezas». De su lista se vuelve con «Todas las piezas» o yendo al campo.
    const boton = `<button type="button" class="bl-ens-pestana bl-paleta-mias" id="bl-pestana-ensambles" data-pestana-boton="ensambles" data-prueba="pestana-mis-piezas" aria-pressed="false" aria-controls="bl-lista-ensambles" title="Lo que guardaste: tus piezas y tus ensambles">${CATEGORIA_MIS_PIEZAS}</button>`;
    const cabeza = paleta.querySelector<HTMLElement>('.bl-paleta-cabeza');
    cabeza?.querySelector('.bl-paleta-mias')?.remove();
    this.pestanas = cabeza ?? document.createElement('div');
    if (cabeza) cabeza.querySelector('.bl-paleta-buscar')!.insertAdjacentHTML('afterend', boton);
    else {
      this.pestanas.className = 'bl-ens-pestanas';
      this.pestanas.innerHTML = boton;
      paleta.prepend(this.pestanas);
    }
    this.lista = document.createElement('div');
    this.lista.className = 'bl-ens-lista';
    this.lista.id = 'bl-lista-ensambles';
    this.lista.setAttribute('role', 'group');
    this.lista.setAttribute('aria-labelledby', 'bl-pestana-ensambles');
    this.lista.hidden = true;
    this.pestanas.after(this.lista);
    this.pestanas.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-pestana-boton]')) this.elegirPestana('ensambles');
    });
    // Ir al campo «Buscar» vuelve a las piezas.
    this.pestanas.addEventListener('focusin', (e) => {
      if (e.target instanceof HTMLInputElement && this.pestana === 'ensambles') this.elegirPestana('piezas');
    });
    this.lista.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.ens === 'piezas') return this.volverAPiezas();
      if (b.dataset.ens === 'biblioteca') return this.acciones.abrirBiblioteca();
      if (b.dataset.ensamble) this.acciones.elegir(b.dataset.ensamble);
    });
    // F10 (S19): lo recién guardado con «Guardar como pieza» va primero, con «Nueva», y la paleta pasa a «Mis piezas».
    document.addEventListener(EVENTO_PIEZA_GUARDADA, (ev) => {
      const f = (ev as CustomEvent<DetallePiezaGuardada>).detail?.ficha;
      if (!f || !this.paleta.isConnected) return;
      this.nuevas = [...this.nuevas.filter((x) => x !== f.id), f.id];
      this.fichas = [f, ...this.fichas.filter((x) => x.id !== f.id)];
      this.elegirPestana('ensambles');
      this.mostrar(this.fichas);
    });
  }

  /** Lo guardado en esta sesión con «Guardar como pieza» (etiqueta «Nueva» y aro de acento hasta la próxima sesión). */
  private nuevas: string[] = [];
  private fichas: FichaEnsamble[] = [];

  /** Los ids de lo marcado «Nueva», el más reciente al final. */
  get recienGuardadas(): readonly string[] {
    return this.nuevas;
  }

  elegirPestana(p: 'piezas' | 'ensambles'): void {
    this.pestana = p;
    this.paleta.dataset.pestanaPaleta = p;
    this.pestanas.querySelector('[data-pestana-boton]')?.setAttribute('aria-pressed', String(p === 'ensambles'));
    this.lista.hidden = p !== 'ensambles';
    this.acciones.cambiarPestana(p);
  }

  private volverAPiezas(): void {
    this.elegirPestana('piezas');
    this.paleta.scrollTo(0, 0);
    // El foco no se pierde con el botón que se esconde.
    this.pestanas.querySelector<HTMLElement>('[data-pestana-boton="ensambles"]')?.focus({ preventScroll: true });
  }

  /** La lista de «Mis piezas» (vacía: EM5): silueta, nombre, cuenta de piezas, masa y etiqueta. `elegido` resalta la que se está poniendo. */
  mostrar(fichas: readonly FichaEnsamble[], elegido: string | null = this.elegido): void {
    this.elegido = elegido;
    this.fichas = conNuevasPrimero(fichas, this.nuevas);
    // F18: el buscador de la paleta también las encuentra.
    document.dispatchEvent(new CustomEvent<MiaEnPaleta[]>(EVENTO_MIS_PIEZAS, { detail: this.fichas.map((f) => ({ id: miPiezaDesde(f).idCatalogo, nombre: f.nombre, descripcion: datosFicha(f) })) }));
    const n = this.fichas.length;
    this.paleta.dataset.state = n ? 'normal' : 'vacio';
    const boton = this.pestanas.querySelector<HTMLElement>('[data-pestana-boton="ensambles"]');
    if (boton) boton.textContent = n ? `${CATEGORIA_MIS_PIEZAS} (${n})` : CATEGORIA_MIS_PIEZAS;
    const biblio = `<button type="button" class="bl-herramienta bl-ens-pieza bl-ens-pieza--biblio" data-ens="biblioteca">Biblioteca ›</button>`;
    const volver = `<button type="button" class="bl-herramienta bl-ens-pieza bl-ens-pieza--biblio" data-ens="piezas" data-prueba="mias-volver">‹ Todas las piezas</button>`;
    this.lista.innerHTML = n
      ? `${volver}${this.fichas
          .map((f) => {
            const m = miPiezaDesde(f);
            const nueva = this.nuevas.includes(f.id);
            const clases = `bl-herramienta bl-ens-pieza${m.clase === 'pieza' ? ' bl-ens-pieza--mia' : ''}${nueva ? ' bl-ens-pieza--nueva' : ''}${f.faltantes.length ? ' bl-ens-pieza--falta' : ''}`;
            const titulo = `${f.nombre} · ${m.etiqueta} · ${datosFicha(f)} · ${f.puntosMontaje} ${f.puntosMontaje === 1 ? 'punto' : 'puntos'} de montaje${f.faltantes.length ? ` · ${f.faltantes.length} pieza(s) faltante(s)` : ''}`;
            return `<button type="button" class="${clases}" data-ensamble="${escapar(f.id)}" data-id-catalogo="${escapar(m.idCatalogo)}" data-clase="${m.clase}" aria-pressed="${f.id === elegido}" title="${escapar(titulo)}">
                ${htmlMiniatura(f.miniatura, 'bl-ens-pieza__mini')}<span class="bl-ens-pieza__datos"><span class="bl-ens-pieza__nombre">${escapar(f.nombre)}</span><span class="bl-ens-pieza__linea"><small>${escapar(datosFicha(f))}</small>${nueva ? '<span class="bl-ens-etiqueta bl-ens-etiqueta--nueva">Nueva</span>' : `<span class="bl-ens-etiqueta bl-ens-etiqueta--${m.clase}">${escapar(m.etiqueta)}</span>`}</span></span></button>`;
          })
          .join('')}${biblio}`
      : `${volver}<p class="bl-ens-lista__vacio">Todavía no tienes piezas tuyas: elige lo que quieras guardar y toca «Guardar» en la barra. También salen aquí tus ensambles.</p>${biblio}`;
  }
}

// ——— 3. Biblioteca (Planos, pestaña «Mis piezas»: EB1–EB5), por fuera ———

export interface AccionesBiblioteca {
  montar(id: string): void;
  /** Un aviso corto para la barra de avisos (exportado, importado, borrado). */
  avisar(texto: string): void;
  /** Para «Borrar…»: confirmar antes de borrar (por defecto, un diálogo propio dentro de la tarjeta). */
}

/** El sitio de la biblioteca dentro de `contenedor` (la pestaña «Mis piezas» de Planos: `[data-pestana="ensambles"]`); se llena la primera vez que se abre. */
export class BibliotecaEnsambles {
  readonly raiz: HTMLElement;
  private real: Biblioteca | null = null;

  constructor(
    contenedor: HTMLElement,
    private readonly almacen: AlmacenEnsambles,
    private readonly acciones: AccionesBiblioteca,
  ) {
    this.raiz = document.createElement('section');
    this.raiz.className = 'bl-ens-biblio';
    this.raiz.dataset.pestana = 'ensambles';
    this.raiz.setAttribute('aria-label', `${CATEGORIA_MIS_PIEZAS}: piezas tuyas y ensambles`);
    contenedor.appendChild(this.raiz);
  }

  /** Lee la biblioteca y la pinta. */
  async cargar(): Promise<void> {
    await (await this.traer())?.cargar();
  }

  /** Lo de «Importar archivo», con el texto ya leído. */
  async importarTexto(nombreArchivo: string, texto: string): Promise<void> {
    await (await this.traer())?.importarTexto(nombreArchivo, texto);
  }

  /** La biblioteca de verdad; null si se cerró la placa sin que llegara. */
  private traer(): Promise<Biblioteca | null> {
    if (this.real) return Promise.resolve(this.real);
    return new Promise((listo) => abrirTrozo(trozoBiblioteca, (m) => listo((this.real ??= new m.Biblioteca(this.raiz, this.almacen, this.acciones))), () => listo(null)));
  }
}

/**
 * Las pestañas «Planos · Ensambles» de la pantalla de Planos: pone la barra de pestañas al principio de `cuerpo` y alterna entre lo que ya había
 * (los planos) y `biblioteca`. Devuelve la función para elegir una pestaña.
 */
export function pestanasPlanos(cuerpo: HTMLElement, biblioteca: BibliotecaEnsambles, alElegir?: (p: 'planos' | 'ensambles') => void): (p: 'planos' | 'ensambles') => void {
  const barra = document.createElement('div');
  barra.className = 'bl-ens-pestanas bl-ens-pestanas--planos';
  barra.setAttribute('role', 'tablist');
  barra.setAttribute('aria-label', `Planos o ${CATEGORIA_MIS_PIEZAS}`);
  barra.innerHTML = `<button type="button" role="tab" class="bl-ens-pestana" data-pestana-boton="planos" aria-selected="true">Planos</button><button type="button" role="tab" class="bl-ens-pestana" data-pestana-boton="ensambles" aria-selected="false" tabindex="-1">${CATEGORIA_MIS_PIEZAS}</button>`;
  const deLosPlanos = [...cuerpo.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== biblioteca.raiz && !c.matches('.bl-modal__cabeza'));
  const cabeza = cuerpo.querySelector('.bl-modal__cabeza');
  if (cabeza) cabeza.after(barra);
  else cuerpo.prepend(barra);
  const elegir = (p: 'planos' | 'ensambles') => {
    for (const b of barra.querySelectorAll<HTMLButtonElement>('[data-pestana-boton]')) {
      const si = b.dataset.pestanaBoton === p;
      b.setAttribute('aria-selected', String(si));
      b.tabIndex = si ? 0 : -1;
    }
    for (const c of deLosPlanos) c.hidden = p !== 'planos';
    biblioteca.raiz.hidden = p !== 'ensambles';
    if (p === 'ensambles') void biblioteca.cargar();
    alElegir?.(p);
  };
  barra.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pestana-boton]');
    if (b) elegir(b.dataset.pestanaBoton as 'planos' | 'ensambles');
  });
  barra.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const ahora = barra.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.dataset.pestanaBoton;
    const otra = ahora === 'planos' ? 'ensambles' : 'planos';
    elegir(otra);
    barra.querySelector<HTMLButtonElement>(`[data-pestana-boton="${otra}"]`)?.focus();
  });
  biblioteca.raiz.hidden = true;
  return elegir;
}
