// Nodo `paleta-piezas` (F18, D-166, contrato visual `Paleta.md`): la paleta con buscador, grupos, favoritas y recientes. La usan la del taller (`interfaz.ts`) y la de la mesa
// (`mesa.ts`); qué hay en cada grupo y cómo se busca vive en `src/catalogo/paleta.ts`. Solo dibuja y avisa: tomar la pieza es de quien la monta.
import {
  alternarFavorita,
  buscarEnPaleta,
  CLAVE_GUSTOS,
  conReciente,
  type EntradaPaleta,
  GRUPOS_MESA,
  GRUPOS_PALETA,
  type GrupoMesa,
  type GrupoPaleta,
  type Gustos,
  type IndicePaleta,
  indiceDePaleta,
  leerGustos,
  MAX_FAVORITAS,
  type ResultadoPaleta,
} from '../catalogo/paleta';
import { conArticulo } from '../editor/conectores/nombres';
import { escapar } from './cifras';
import { vigilarPaleta } from './paleta-mas';
import './paleta.css';

/** Avisa cuáles son las «Mis piezas» de ahora (`detail`: `MiaEnPaleta[]`). Lo emite `biblioteca-ensambles.ts`. */
export const EVENTO_MIS_PIEZAS = 'bl:mis-piezas';
export interface MiaEnPaleta {
  /** El id de catálogo, `ensamble:<id>`. */
  id: string;
  /** Lo escribió una persona, quizá otra: siempre escapado. */
  nombre: string;
  descripcion: string;
}
export const PREFIJO_MIA = 'ensamble:';
/** F24: un motor guardado o de fábrica (`motor:mio:<nombre>`). */
export const PREFIJO_MOTOR = 'motor:';

/** F24: quien usa el campo para buscar en lo suyo («Todos los motores»). Mientras lo tiene, lo escrito y las teclas son suyas. */
export interface InquilinoDelCampo {
  buscar(texto: string): void;
  tecla(e: KeyboardEvent): void;
  cerrar(): void;
}

/** El almacenamiento del navegador, o null si no deja usarlo (modo privado). */
export function almacenDelNavegador(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Las favoritas y las recientes de este navegador. Sin almacenamiento duran la sesión. */
export class GustosPaleta {
  private g: Gustos;
  private readonly oyentes: (() => void)[] = [];
  /** Si una pieza todavía existe; la pone la paleta del taller, que conoce el catálogo y «Mis piezas». */
  existe: (id: string) => boolean = () => true;

  constructor(private readonly almacen: Pick<Storage, 'getItem' | 'setItem'> | null) {
    let texto: string | null = null;
    try {
      texto = almacen?.getItem(CLAVE_GUSTOS) ?? null;
    } catch {
      // Sin permiso para leer: se empieza sin favoritas.
    }
    this.g = leerGustos(texto);
  }

  get favoritas(): string[] {
    return this.g.favoritas.filter((i) => this.existe(i));
  }
  get recientes(): string[] {
    return this.g.recientes.filter((i) => this.existe(i));
  }
  esFavorita(id: string): boolean {
    return this.g.favoritas.includes(id);
  }
  alCambiar(f: () => void): void {
    this.oyentes.push(f);
  }

  /** Devuelve false si ya no caben más. */
  alternar(id: string): boolean {
    const g = alternarFavorita(this.g, id, this.existe);
    if (g) this.fijar(g);
    return g !== null;
  }

  usar(id: string): void {
    this.fijar(conReciente(this.g, id, this.existe));
  }

  private fijar(g: Gustos): void {
    if (g === this.g) return;
    this.g = g;
    try {
      this.almacen?.setItem(CLAVE_GUSTOS, JSON.stringify(g));
    } catch {
      // Lleno o sin permiso: queda en memoria.
    }
    for (const f of this.oyentes) f();
  }
}

const trazo = (dentro: string, clase = '') => `<svg class="${clase}" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dentro}</svg>`;
export const LUPA = trazo('<circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4.5 4.5"/>');
const ESTRELLA = trazo('<path d="m10 2.5 2.3 4.9 5.2.7-3.8 3.7.9 5.3-4.6-2.6-4.6 2.6.9-5.3-3.8-3.7 5.2-.7z"/>', 'bl-paleta-estrella__dibujo');

/** La estrella de una pieza: en los resultados y en la placa de la mano. */
export function pintarEstrella(b: HTMLElement, id: string, nombre: string, favorita: boolean): void {
  b.dataset.estrella = id;
  if (favorita) b.dataset.favorita = id;
  else delete b.dataset.favorita;
  b.setAttribute('aria-pressed', String(favorita));
  b.setAttribute('aria-label', `${favorita ? 'Quitar de' : 'Sumar a'} favoritas: ${nombre}`);
  b.title = favorita ? 'Quitar de favoritas' : 'Sumar a favoritas';
}

export function nuevaEstrella(clase = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `bl-paleta-estrella ${clase}`.trim();
  b.innerHTML = ESTRELLA;
  return b;
}

/** Lo que se dice al querer una favorita de más. */
export const AVISO_LLENAS = `Ya hay ${MAX_FAVORITAS}: quita una primero.`;

export type IconoDePieza = (id: string) => string;

const htmlSeccion = (grupo: string, rotulo: string, dentro: string, clase = 'bl-paleta-piezas') =>
  `<div class="bl-paleta-seccion" data-grupo="${grupo}" role="group" aria-label="${rotulo.replace('★ ', '')}"><span class="bl-paleta-grupo" aria-hidden="true">${rotulo}</span><div class="${clase}">${dentro}</div></div>`;

/** El nombre corto de una chica en la lista de la mesa, donde no hay otro Pistón. */
const nombreEnLista = (e: EntradaPaleta) => (e.id === 'motor-piston' ? 'Pistón' : e.nombre);

const htmlPieza = (e: EntradaPaleta, icono: IconoDePieza) =>
  `<button type="button" class="bl-herramienta${e.id === 'boceto' ? ' bl-herramienta--boceto' : ''}" data-pieza="${e.id}" data-prueba="pieza-${e.id}" aria-pressed="false" title="${escapar(e.descripcion)}"><span aria-hidden="true">${icono(e.id)}</span>${escapar(nombreEnLista(e))}</button>`;

/**
 * Lo de adentro de una paleta: el buscador, las favoritas y recientes (vacías), los grupos, los resultados y la placa «+N». `alFinal` va tras los grupos: en el taller, «Piezas
 * chicas», que abre la mesa. Pura.
 */
export function htmlPaleta(entradas: readonly EntradaPaleta[], op: { enMesa: boolean; icono: IconoDePieza; alFinal?: string }): string {
  const secciones = op.enMesa
    ? (Object.keys(GRUPOS_MESA) as GrupoMesa[]).map((g) => [g, GRUPOS_MESA[g], entradas.filter((e) => e.mesa === g)] as const)
    : (Object.keys(GRUPOS_PALETA) as GrupoPaleta[]).filter((g) => g !== 'chicas').map((g) => [g, GRUPOS_PALETA[g].nombre, entradas.filter((e) => e.grupo === g)] as const);
  const id = op.enMesa ? 'bl-resultados-mesa' : 'bl-resultados-paleta';
  // F20 (`Paleta.md` v4): el campo es la pestaña «Piezas»; la otra, «Árbol», es un botón a su lado. `PaletaEnsambles` pone «Mis piezas» tras `.bl-paleta-buscar`: queda como la primera
  // fila de la lista, que se desliza con ella.
  return `<div class="bl-paleta-cuerpo">
    <div class="bl-paleta-cabeza">
      <div class="bl-paleta-buscar"><div class="bl-paleta-caja">${LUPA}<input type="text" class="bl-paleta-campo" role="combobox" aria-label="Buscar pieza (Ctrl + F)" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}" placeholder="${op.enMesa ? 'Buscar' : 'Piezas'}" title="Busca una pieza por su nombre o por como la llames (Ctrl + F)" inputmode="search" enterkeyhint="go" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" data-prueba="${op.enMesa ? 'mesa-buscar' : 'paleta-buscar'}"/></div>
      <button type="button" class="bl-boton bl-paleta-borrar" data-paleta-accion="borrar" data-prueba="paleta-borrar" aria-label="Borrar y volver a la lista" title="Borrar y volver a la lista (Esc)" hidden>✕</button>${op.enMesa ? '' : `
      <button type="button" class="bl-boton bl-izq-pestana" data-izq="arbol" data-prueba="izq-arbol" title="Lo que ya está armado (9)">Árbol</button>`}</div>
    </div>
    <div class="bl-paleta-lista">
      <div class="bl-paleta-fichas-caja"></div>
      ${secciones.filter(([, , de]) => de.length).map(([g, nombre, de]) => htmlSeccion(g, nombre, de.map((e) => htmlPieza(e, op.icono)).join(''))).join('')}
      ${op.alFinal ? `<div class="bl-paleta-seccion" data-grupo="chicas"><span class="bl-paleta-grupo" aria-hidden="true">En la mesa</span><div class="bl-paleta-piezas">${op.alFinal}</div></div>` : ''}
    </div>
    <div class="bl-paleta-resultados" hidden>
      <div class="bl-paleta-filtros" role="radiogroup" aria-label="Filtrar por grupo" hidden></div>
      <div class="bl-paleta-hallazgos" id="${id}" role="listbox" aria-label="Resultados"></div>
      <div class="bl-paleta-aviso" role="status"></div>
    </div>
  </div>
  <span class="bl-paleta__mas" data-prueba="paleta-mas" aria-hidden="true" hidden><span class="bl-paleta__placa"></span></span>`;
}

/** Qué sale al buscar: en la mesa, solo las chicas; si nada de allí cuadra pero sí algo del vehículo, esa pieza va en `afuera`. Pura. */
export function resultadosEn(indice: IndicePaleta, texto: string, enMesa: boolean): { salen: ResultadoPaleta[]; afuera: EntradaPaleta | null } {
  const todos = buscarEnPaleta(indice, texto);
  if (!enMesa) return { salen: todos, afuera: null };
  const salen = todos.filter((r) => r.entrada.mesa);
  return { salen, afuera: salen.length ? null : (todos[0]?.entrada ?? null) };
}

/** La segunda línea de un resultado: que abre la mesa, por qué palabra salió o su grupo. Pura. */
export function detalleDeResultado(r: ResultadoPaleta, enMesa: boolean): string {
  if (r.entrada.mesa && !enMesa) return 'Pieza chica · abre la mesa';
  if (r.entrada.detalle) return r.entrada.detalle;
  if (r.por) return `también «${r.por}»`;
  return r.entrada.mesa ? GRUPOS_MESA[r.entrada.mesa] : GRUPOS_PALETA[r.entrada.grupo].nombre;
}

export interface OpcionesPaleta {
  /** Boceto y el catálogo entero (`entradasDePaleta`): en la mesa también, para decir qué es del vehículo. */
  entradas: readonly EntradaPaleta[];
  enMesa: boolean;
  icono: IconoDePieza;
  gustos: GustosPaleta;
  /** Pone en la mano lo elegido en los resultados. */
  tomar(id: string): void;
  /** En la mesa: vuelve al vehículo con esa pieza en la mano. */
  volverYTomar?(id: string): void;
  aviso(texto: string): void;
}

const ICONO_MIA = '▦';
let serie = 0;

/** El buscador, las favoritas y las recientes de una paleta ya puesta en la página con `htmlPaleta`. */
export class PaletaConBuscador {
  private readonly cuerpo: HTMLElement;
  private readonly campo: HTMLInputElement;
  private readonly borrar: HTMLButtonElement;
  private readonly lista: HTMLElement;
  private readonly fichas: HTMLElement;
  private readonly resultados: HTMLElement;
  private readonly filtros: HTMLElement;
  private readonly hallazgos: HTMLElement;
  private readonly nota: HTMLElement;
  private readonly medirMas: () => void;
  private readonly prefijo = `bl-res${++serie}`;
  private mias: EntradaPaleta[] = [];
  private motores: readonly EntradaPaleta[] = [];
  private inquilino: InquilinoDelCampo | null = null;
  private miasLeidas = false;
  private sinMias = false;
  private indice!: IndicePaleta;
  private porId!: Map<string, EntradaPaleta>;
  private salen: ResultadoPaleta[] = [];
  private filtro: string | null = null;
  private marcado = 0;
  private enMano: string | null = null;
  private firmaFichas = '';

  constructor(
    private readonly nav: HTMLElement,
    private readonly op: OpcionesPaleta,
  ) {
    const el = <T extends HTMLElement>(c: string) => nav.querySelector<T>(c)!;
    this.cuerpo = el('.bl-paleta-cuerpo');
    this.campo = el('.bl-paleta-campo');
    this.borrar = el('.bl-paleta-borrar');
    this.lista = el('.bl-paleta-lista');
    this.fichas = el('.bl-paleta-fichas-caja');
    this.resultados = el('.bl-paleta-resultados');
    this.filtros = el('.bl-paleta-filtros');
    this.hallazgos = el('.bl-paleta-hallazgos');
    this.nota = el('.bl-paleta-aviso');
    this.medirMas = vigilarPaleta(nav);
    this.rehacerIndice();
    if (!op.enMesa) op.gustos.existe = (id) => this.porId.has(id) || (!this.miasLeidas && id.startsWith(PREFIJO_MIA));
    op.gustos.alCambiar(() => {
      this.pintarFichas();
      this.pintarEstrellas();
    });
    this.pintarFichas();

    this.campo.addEventListener('focus', () => this.abrir());
    this.campo.addEventListener('input', () => this.buscar());
    this.cuerpo.addEventListener('keydown', (e) => this.alTeclear(e));
    this.cuerpo.addEventListener('click', (e) => this.alTocar(e));
    // Con el buscador abierto, tocar algo de la paleta no le quita el foco al campo: el teclado del iPad no se va ni la lista se mueve bajo el dedo.
    this.cuerpo.addEventListener('mousedown', (e) => {
      if (this.abierta && e.target !== this.campo) e.preventDefault();
    });
    nav.addEventListener('focusout', (e) => {
      if (!this.abierta || this.campo.value || nav.contains(e.relatedTarget as Node | null)) return;
      if (!this.inquilino) return this.cerrar();
      if (document.body.dataset.clase !== 'A') return;
      delete this.nav.dataset.buscando;
      this.borrar.hidden = true;
      this.medirMas();
    });
    const medir = () => this.medirTeclado();
    window.visualViewport?.addEventListener('resize', medir);
    window.visualViewport?.addEventListener('scroll', medir);
  }

  get abierta(): boolean {
    return this.nav.dataset.buscando !== undefined;
  }

  /** ¿Se puede ir al campo? No, con la paleta escondida (la prueba, Lógica, otra herramienta). */
  get aLaVista(): boolean {
    return this.campo.offsetParent !== null && getComputedStyle(this.campo).visibility === 'visible';
  }

  enfocar(): void {
    this.campo.focus();
    this.campo.select();
  }

  /** Borra lo escrito, suelta el campo y vuelve a la lista de siempre. */
  cerrar(): void {
    if (this.inquilino) return this.inquilino.cerrar();
    if (!this.abierta) return;
    delete this.nav.dataset.buscando;
    this.campo.value = '';
    this.filtro = null;
    this.buscar();
    if (this.nav.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.borrar.hidden = true;
    this.nav.scrollTo(0, 0);
    this.medirMas();
  }

  /** Las de «Mis piezas» que hay ahora. */
  fijarMias(mias: readonly MiaEnPaleta[]): void {
    this.mias = mias.map((m) => ({ ...m, grupo: 'mias', palabras: [] }));
    this.miasLeidas = true;
    this.rehacerIndice();
    this.pintarFichas();
    if (this.campo.value) this.buscar();
  }

  /** F24: los motores guardados, para que salgan al buscar. Van primero: a igual parecido, gana el del jugador. */
  fijarMotores(motores: readonly EntradaPaleta[]): void {
    this.motores = motores;
    this.rehacerIndice();
    if (this.campo.value && !this.inquilino) this.buscar();
  }

  /** F24: presta el campo, o lo devuelve (null) y cierra el buscador. El rótulo del campo lo cambia y lo repone quien lo toma. */
  prestar(a: InquilinoDelCampo | null): void {
    this.inquilino = null;
    this.cerrar();
    this.inquilino = a;
    this.lista.hidden = a !== null;
    // En la columna ancha, la lista cabe tal cual; en la tira de abajo, sube a la columna del buscador.
    if (a && document.body.dataset.clase !== 'A') this.abrir();
    this.medirMas();
  }
  /** Lo que hay en la lista cambió desde afuera: la cuenta «+N» se mide otra vez. */
  medir(): void {
    this.medirMas();
  }

  /** Con un kit abierto, «Mis piezas» no se ve ni sale al buscar. */
  esconderMias(si: boolean): void {
    this.sinMias = si;
    this.nav.toggleAttribute('data-sin-mias', si);
    this.rehacerIndice();
    this.pintarFichas();
  }

  /** La pieza que va en la mano: su ficha se marca. */
  marcarEnMano(id: string | null): void {
    this.enMano = id;
    this.marcarFichas();
  }

  nombreDe(id: string): string | null {
    return this.porId.get(id)?.nombre ?? null;
  }

  private rehacerIndice(): void {
    const todas = this.sinMias ? this.op.entradas : [...this.motores, ...this.op.entradas, ...this.mias];
    this.indice = indiceDePaleta(todas);
    this.porId = new Map(todas.map((e) => [e.id, e]));
  }

  private icono(e: EntradaPaleta): string {
    return e.icono ?? (e.grupo === 'mias' ? ICONO_MIA : this.op.icono(e.id));
  }

  // — Favoritas y recientes —

  private pintarFichas(): void {
    if (this.op.enMesa) return;
    const ficha = (id: string) => {
      const e = this.porId.get(id);
      return e
        ? `<button type="button" class="bl-herramienta bl-paleta-ficha" data-pieza="${escapar(id)}" data-prueba="ficha-${escapar(id)}" aria-pressed="false" title="${escapar(e.nombre)}"><span aria-hidden="true">${this.icono(e)}</span><b>${escapar(e.nombre)}</b></button>`
        : '';
    };
    const caja = (grupo: string, rotulo: string, ids: string[]) => {
      const dentro = ids.map(ficha).join('');
      return dentro ? htmlSeccion(grupo, rotulo, dentro, 'bl-paleta-piezas bl-paleta-fichas') : '';
    };
    const html = caja('favoritas', '★ Favoritas', this.op.gustos.favoritas) + caja('recientes', 'Recientes', this.op.gustos.recientes);
    if (html === this.firmaFichas) return;
    this.firmaFichas = html;
    // Con la lista bajada, lo que se está viendo se queda donde estaba; arriba del todo, lo nuevo se ve entrar.
    const bajada = this.nav.scrollTop > 0 || this.nav.scrollLeft > 0;
    const fija = this.fichas.nextElementSibling;
    const antes = fija?.getBoundingClientRect();
    this.fichas.innerHTML = html;
    this.marcarFichas();
    const ahora = fija?.getBoundingClientRect();
    if (bajada && antes?.width && ahora && !this.abierta) this.nav.scrollBy(ahora.left - antes.left, ahora.top - antes.top);
    this.medirMas();
  }

  private marcarFichas(): void {
    for (const b of this.fichas.querySelectorAll<HTMLElement>('.bl-paleta-ficha')) {
      const activa = b.dataset.pieza === this.enMano;
      b.classList.toggle('bl-herramienta--activa', activa);
      b.setAttribute('aria-pressed', String(activa));
    }
  }

  private pintarEstrellas(): void {
    for (const b of this.hallazgos.querySelectorAll<HTMLElement>('.bl-paleta-estrella')) {
      const id = b.dataset.estrella!;
      pintarEstrella(b, id, this.nombreDe(id) ?? '', this.op.gustos.esFavorita(id));
    }
  }

  // — Buscar —

  private abrir(): void {
    if (this.abierta) return;
    this.nav.dataset.buscando = '';
    this.borrar.hidden = false;
    this.medirTeclado();
    this.medirMas();
  }

  /** Cuánto tapa el teclado en pantalla y cuánto corrió la página el navegador para dejar ver el campo: la paleta se queda entre los dos. */
  private medirTeclado(): void {
    const v = window.visualViewport;
    if (!this.abierta || !v) return;
    this.nav.style.setProperty('--paleta-teclado', `${Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop))}px`);
    this.nav.style.setProperty('--paleta-corrida', `${Math.max(0, Math.round(v.offsetTop))}px`);
  }

  private grupoDe(e: EntradaPaleta): { id: string; corto: string } {
    if (this.op.enMesa && e.mesa) return { id: e.mesa, corto: GRUPOS_MESA[e.mesa] };
    return { id: e.grupo, corto: GRUPOS_PALETA[e.grupo].corto };
  }

  private buscar(): void {
    const texto = this.campo.value.trim();
    if (this.inquilino) return this.inquilino.buscar(texto);
    this.lista.hidden = texto !== '';
    this.resultados.hidden = texto === '';
    this.campo.setAttribute('aria-expanded', String(texto !== ''));
    if (!texto) {
      this.salen = [];
      this.hallazgos.replaceChildren();
      this.nota.replaceChildren();
      this.filtros.hidden = true;
      this.campo.removeAttribute('aria-activedescendant');
      return this.medirMas();
    }
    const r = resultadosEn(this.indice, texto, this.op.enMesa);
    const grupos = new Map(r.salen.map(({ entrada }) => [this.grupoDe(entrada).id, this.grupoDe(entrada).corto]));
    if (grupos.size < 2 || (this.filtro && !grupos.has(this.filtro))) this.filtro = null;
    this.salen = this.filtro ? r.salen.filter(({ entrada }) => this.grupoDe(entrada).id === this.filtro) : r.salen;
    this.filtros.hidden = grupos.size < 2;
    this.filtros.innerHTML = this.filtros.hidden
      ? ''
      : [['', 'Todo'] as const, ...grupos].map(([id, corto]) => `<button type="button" role="radio" class="bl-paleta-filtro" data-filtro="${id}" aria-checked="${id === (this.filtro ?? '')}" tabindex="${id === (this.filtro ?? '') ? 0 : -1}">${corto}</button>`).join('');
    this.hallazgos.innerHTML = this.salen.map((s, i) => this.htmlResultado(s, i)).join('');
    this.pintarEstrellas();
    this.nota.innerHTML = r.salen.length ? '' : this.htmlNada(texto, r.afuera);
    this.marcar(0);
    this.nav.scrollTop = this.cuerpo.scrollTop = 0;
    this.medirMas();
  }

  private htmlResultado(r: ResultadoPaleta, i: number): string {
    const { id, nombre } = r.entrada;
    return `<div class="bl-paleta-res" role="presentation"><button type="button" role="option" class="bl-paleta-res__pieza" id="${this.prefijo}-${i}" data-tomar="${escapar(id)}" data-prueba="res-${escapar(id)}" aria-selected="false" tabindex="-1"><span class="bl-paleta-res__icono" aria-hidden="true">${this.icono(r.entrada)}</span><span class="bl-paleta-res__texto"><b>${escapar(nombre)}</b><small>${escapar(detalleDeResultado(r, this.op.enMesa))}</small></span></button>${id.startsWith(PREFIJO_MOTOR) ? '' : `<button type="button" class="bl-paleta-estrella" data-estrella="${escapar(id)}" tabindex="-1">${ESTRELLA}</button>`}</div>`;
  }

  private htmlNada(texto: string, afuera: EntradaPaleta | null): string {
    if (afuera) {
      const n = escapar(afuera.nombre);
      return `<div class="bl-paleta-nada" data-paleta="afuera"><b>«${n}» es del vehículo</b><p>En la mesa van las piezas chicas. Tu conjunto queda guardado.</p><button type="button" class="bl-boton bl-boton--primario" data-paleta-accion="volver" data-id="${escapar(afuera.id)}" data-prueba="paleta-volver">Volver y tomar ${escapar(conArticulo(afuera.nombre))}</button></div>`;
    }
    const prueba = this.op.enMesa ? 'Prueba con otra palabra: «biela», «perno».' : 'Prueba con otra palabra: «cámara», «bloque». O dibuja un hueco en un Bloque.';
    return `<div class="bl-paleta-nada" data-paleta="nada"><b>No hay «${escapar(texto)}»</b><p>${prueba}</p><button type="button" class="bl-boton" data-paleta-accion="todas" data-prueba="paleta-todas">Ver todas las piezas</button></div>`;
  }

  private marcar(i: number): void {
    const filas = [...this.hallazgos.querySelectorAll<HTMLElement>('.bl-paleta-res__pieza')];
    this.marcado = Math.max(0, Math.min(i, filas.length - 1));
    filas.forEach((f, k) => f.setAttribute('aria-selected', String(k === this.marcado)));
    const f = filas[this.marcado];
    if (!f) return this.campo.removeAttribute('aria-activedescendant');
    this.campo.setAttribute('aria-activedescendant', f.id);
    if (i !== 0) f.scrollIntoView({ block: 'nearest' });
  }

  private tomar(id: string): void {
    // Primero se suelta el campo: con él en foco, «Colocar» le quitaría el foco y el teclado del iPad volvería a salir.
    this.cerrar();
    this.op.tomar(id);
  }

  private filtrar(id: string, conFoco: boolean): void {
    this.filtro = id || null;
    this.buscar();
    if (conFoco) this.filtros.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  private alTocar(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.tomar) return this.tomar(b.dataset.tomar);
    if (b.dataset.filtro !== undefined) return this.filtrar(b.dataset.filtro, b === document.activeElement);
    if (b.dataset.estrella) return void (this.op.gustos.alternar(b.dataset.estrella) || this.op.aviso(AVISO_LLENAS));
    switch (b.dataset.paletaAccion) {
      case 'borrar':
        return this.cerrar();
      case 'todas':
        this.campo.value = '';
        this.buscar();
        return this.campo.focus();
      case 'volver':
        this.cerrar();
        return this.op.volverYTomar?.(b.dataset.id!);
    }
    // Una pieza de la lista, con el buscador abierto y nada escrito: la toma quien monta la paleta, y el buscador se cierra.
    if (b.dataset.pieza) this.cerrar();
  }

  private alTeclear(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (this.inquilino && !t.matches('.bl-izq-pestana')) {
      if (t === this.campo) e.stopPropagation();
      return e.isComposing ? undefined : this.inquilino.tecla(e);
    }
    const enLista = t.matches('.bl-herramienta');
    // En la lista de siempre las teclas siguen siendo del taller. En lo del buscador, nunca le llegan.
    if (enLista && !this.abierta) return;
    const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const usada = () => (e.preventDefault(), e.stopPropagation());
    if (enLista) {
      if (e.key === 'Escape') return usada(), this.campo.focus();
      if (paso) return usada(), this.recorrerLista(t, paso);
      return;
    }
    e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') return usada(), this.enfocar();
    // Una letra que el teclado aún está componiendo (un acento) no es una orden.
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      usada();
      if (t !== this.campo) return this.campo.focus();
      if (!this.campo.value) return this.cerrar();
      this.campo.value = '';
      return this.buscar();
    }
    if (t.matches('.bl-paleta-filtro')) {
      const lado = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (paso) return usada(), this.campo.focus();
      if (!lado) return;
      usada();
      const todos = [...this.filtros.querySelectorAll<HTMLElement>('.bl-paleta-filtro')];
      return this.filtrar(todos[(todos.indexOf(t) + lado + todos.length) % todos.length]!.dataset.filtro!, true);
    }
    const estrella = () => this.hallazgos.querySelectorAll<HTMLElement>('.bl-paleta-estrella')[this.marcado];
    if (t.matches('.bl-paleta-estrella')) {
      if (e.key === 'ArrowLeft') return usada(), this.campo.focus();
      if (paso) return usada(), this.marcar(this.marcado + paso), estrella()?.focus();
      return;
    }
    if (t !== this.campo) return;
    if (paso) {
      usada();
      return this.salen.length ? this.marcar(this.marcado + paso) : this.recorrerLista(null, paso);
    }
    if (e.key === 'Enter') {
      usada();
      const r = this.salen[this.marcado];
      if (r && !e.repeat) this.tomar(r.entrada.id);
      else if (!r) this.nota.querySelector<HTMLElement>('button')?.focus();
      return;
    }
    if (e.key === 'ArrowRight' && this.salen.length && this.campo.selectionStart === this.campo.value.length) return usada(), estrella()?.focus();
  }

  /** ↑ ↓ con el buscador abierto y nada escrito: de pieza en pieza; hacia arriba de la primera, vuelve al campo. */
  private recorrerLista(desde: HTMLElement | null, paso: number): void {
    if (this.lista.hidden) return;
    const todas = [...this.lista.querySelectorAll<HTMLElement>('.bl-herramienta')];
    const i = desde ? todas.indexOf(desde) + paso : paso > 0 ? 0 : -1;
    (i < 0 ? this.campo : todas[Math.min(i, todas.length - 1)])?.focus();
  }
}
