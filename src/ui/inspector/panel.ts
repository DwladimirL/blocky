// Nodo `inspector-contexto` (F20, D-192, contrato visual `Inspector.md`): el marco del panel derecho. Sin nada elegido muestra las cifras del vehículo; con algo elegido, las secciones que
// cada nodo dio de alta en `ctx.secciones`. Vive en el `.bl-stats` de siempre: en su cuerpo (`.bl-stats__cuerpo`) escriben también las sueltas, el choque y la pieza en la mano.
import type { Uid } from '../../contratos/comunes';
import type { QueSeMira, Registro, SeccionInspector } from '../../contratos/inspector';
import type { Cifra, HojaStats } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { LARGO_MAX_NOMBRE_PIEZA } from '../../contratos/nombres';
import { arbolDe, dondeEsta, nodoDe } from '../../editor/arbol';
import type { BuscarDef } from '../../vehiculo/geometria';
import { htmlEnElAgua } from '../clima';
import { escapar } from '../cifras';
import { cuantasCifras, htmlCabezaSeccion, htmlFila, htmlSeccion } from './filas';
import { DEL_TIPO, gruposDeCifras, type TipoVehiculo } from './resumen';
import './inspector.css';

/** Lo que el panel pide a quien tiene el vehículo y el editor. */
export interface FuenteInspector {
  grafo(): Readonly<GrafoVehiculo>;
  def: BuscarDef;
  secciones: Registro<SeccionInspector>;
  /** Por qué ese nombre no se puede poner a la pieza o al conjunto elegido; null si se puede. */
  comprobarNombre(texto: string): string | null;
  /** Guarda el nombre de la pieza elegida; vacío, vuelve al de fábrica. */
  renombrar(texto: string): void;
  soltar(): void;
}

export interface ExtraHoja {
  piezas: number;
  sinEnergia: number;
  conPropulsor?: boolean;
  conMotor?: boolean;
}

/** El HTML que va en `.bl-insp-cab`: quién es, plegar y soltar. */
export const HTML_CABECERA = `<div class="bl-insp-cab">
            <div class="bl-insp-quien"><div class="bl-insp-nombre" data-prueba="panel-nombre"></div><div class="bl-insp-donde" data-prueba="panel-donde"></div></div>
            <button type="button" class="bl-stats__titulo" aria-expanded="true" aria-label="Datos: plegar o abrir" title="Plegar o abrir"><span class="bl-stats__nombre">Vehículo</span><span class="bl-stats__corto">Vehículo</span> <span class="bl-stats__resumen" data-prueba="resumen-stats"></span> <span class="bl-stats__flecha">▾</span></button>
            <button type="button" class="bl-boton bl-insp-soltar" data-prueba="panel-soltar" aria-label="Soltar lo elegido" title="Soltar lo elegido (Esc)" hidden>✕</button>
          </div>`;

/** Lo de mientras se lee un plano (E4) y antes de la primera hoja. */
export const HTML_CARGA = `<div class="bl-insp-carga" data-prueba="panel-carga" role="status">Calculando las cifras…${'<i aria-hidden="true"></i>'.repeat(5)}</div>`;

/** Las secciones de una parte de un conjunto cerrado. */
const SOLO_MIRAR: readonly string[] = ['pieza', 'ver', 'aspecto'];

/** Dos cifras pueden llamarse igual (la autonomía de la batería y la del tanque): las distingue lo que las mueve. */
const claveDeFila = (f: HTMLElement): string => `${f.dataset.nombre}|${f.dataset.mueve}`;

export class Inspector {
  /** Lo que se abre o se pliega se recuerda en la sesión. */
  private readonly abiertas = new Map<string, boolean>();
  private readonly cuerpo: HTMLElement;
  private readonly cosas: HTMLElement;
  private readonly nombre: HTMLElement;
  private readonly donde: HTMLElement;
  private readonly soltar: HTMLElement;
  private fuente: FuenteInspector | null = null;
  private elegidas: readonly Uid[] = [];
  private respaldo = '';
  private sueltas: (() => void)[] = [];
  private pintado: { grafo: unknown; elegidas: string } | null = null;
  /** La cifra con su explicación abierta: una a la vez. */
  private explicada: string | null = null;
  /** Lo elegido cuando se abrió el campo del nombre, o null. */
  private renombrando: string | null = null;
  /** H13: el nombre de la cabecera es el de un conjunto. */
  private esConjunto = false;
  /** H1: lo elegido es parte de un conjunto cerrado. Se mira y se pinta; las secciones que lo cambian de otra manera no salen. */
  soloMirar = false;
  private htmlCuerpo = '';
  tipo: TipoVehiculo = 'carro';

  constructor(readonly panel: HTMLElement) {
    const el = (s: string) => panel.querySelector<HTMLElement>(s)!;
    this.cuerpo = el('.bl-stats__cuerpo');
    this.nombre = el('.bl-insp-nombre');
    this.donde = el('.bl-insp-donde');
    this.soltar = el('.bl-insp-soltar');
    this.cosas = document.createElement('div');
    this.cosas.className = 'bl-insp-cosas';
    panel.append(this.cosas);
    panel.dataset.mira = 'vehiculo';
    this.soltar.addEventListener('click', () => this.fuente?.soltar());
    this.nombre.addEventListener('click', (e) => (e.target as Element).closest('button') && this.renombrar());
    for (const caja of [this.cuerpo, this.cosas]) caja.addEventListener('click', (e) => this.alTocar(e));
  }

  usar(fuente: FuenteInspector): void {
    this.fuente = fuente;
    fuente.secciones.alCambiar(() => {
      this.pintado = null;
      this.pintarSecciones();
    });
    this.pintarCabecera();
  }

  get delVehiculo(): string {
    return DEL_TIPO[this.tipo];
  }

  // — Qué se mira —

  /** Lo elegido de ahora (vacío: el vehículo). `nombre`: el que da la barra, para lo que no tiene fila propia en el árbol («8 piezas»). */
  mirar(elegidas: readonly Uid[], nombre = ''): void {
    if (this.renombrando && elegidas.join() !== this.renombrando) this.renombrando = null;
    this.elegidas = elegidas;
    this.respaldo = nombre;
    this.panel.dataset.mira = elegidas.length ? 'pieza' : 'vehiculo';
    this.pintarCabecera();
    this.pintarSecciones();
  }

  private pintarCabecera(): void {
    const g = this.fuente?.grafo();
    if (!g || this.renombrando) return;
    const n = this.elegidas.length;
    this.soltar.hidden = !n;
    this.esConjunto = false;
    const poner = (nombre: string, donde: string, tocable = false) => {
      this.donde.textContent = donde;
      if (this.nombre.textContent === nombre && !!this.nombre.querySelector('button') === tocable) return;
      const t = document.createElement(tocable ? 'button' : 'h2');
      if (tocable) Object.assign(t, { type: 'button', title: 'Cambiar el nombre (F2)' });
      t.textContent = nombre;
      this.nombre.replaceChildren(t);
    };
    if (!n) return poner(g.nombre.trim() || 'Vehículo', `${g.piezas.length} ${g.piezas.length === 1 ? 'pieza' : 'piezas'} · nada elegido`);
    const arbol = arbolDe(g, this.fuente!.def);
    const nodo = nodoDe(arbol, this.elegidas);
    const suyo = nodo?.uids.length === n ? (nodo.clase === 'raiz' ? 'Todo el vehículo' : nodo.nombre) : this.respaldo || `${n} piezas`;
    // En la mesa el conjunto se renombra en su cabecera: aquí `comprobarNombre` dice que no.
    this.esConjunto = nodo?.clase === 'conjunto' && nodo.uids.length === n && this.fuente!.comprobarNombre(nodo.nombre) === null;
    const en = dondeEsta(arbol, this.elegidas);
    poner(suyo, [en ? `En ${en}` : '', n > 1 || !en ? `${n} ${n === 1 ? 'pieza' : 'piezas'}` : ''].filter(Boolean).join(' · '), n === 1 || this.esConjunto);
  }

  // — Las secciones de lo elegido —

  private pintarSecciones(): void {
    const f = this.fuente;
    if (!f) return;
    const q: QueSeMira = { grafo: f.grafo(), elegidas: this.elegidas };
    const elegidas = `${this.soloMirar}|${this.elegidas.join()}`;
    if (this.pintado?.grafo === q.grafo && this.pintado.elegidas === elegidas) return;
    this.pintado = { grafo: q.grafo, elegidas };
    const foco = this.dondeEstaElFoco();
    this.soltarSecciones();
    if (!q.elegidas.length) return this.cosas.replaceChildren();
    const alto = this.panel.scrollTop;
    this.cosas.replaceChildren(...f.secciones.lista.filter((s) => s.id !== 'resumen' && (!this.soloMirar || SOLO_MIRAR.includes(s.id))).flatMap((s) => this.seccion(s, q) ?? []));
    this.explicar();
    this.panel.scrollTop = alto;
    foco?.();
  }

  private soltarSecciones(): void {
    for (const s of this.sueltas.splice(0)) {
      try {
        s();
      } catch (e) {
        console.warn('[panel] una sección no se soltó bien:', e);
      }
    }
  }

  /** Una sección que falla dice que falló y se puede reintentar; las demás siguen. */
  private seccion(s: SeccionInspector, q: QueSeMira): HTMLElement | null {
    const caja = document.createElement('section');
    caja.className = 'bl-insp-sec';
    caja.dataset.sec = s.id;
    caja.setAttribute('aria-label', s.titulo);
    const armar = (resumen: string, abierta: boolean, llenar: (cuerpo: HTMLElement) => void) => {
      caja.innerHTML = `${htmlCabezaSeccion(s.id, s.titulo, resumen, abierta)}<div class="bl-insp-sec__cuerpo" id="bl-insp-${s.id}"${abierta ? '' : ' hidden'}></div>`;
      if (abierta) llenar(caja.lastElementChild as HTMLElement);
    };
    const fallo = (e: unknown) => {
      console.warn(`[panel] falló la sección «${s.titulo}»:`, e);
      armar('', true, (c) => {
        c.innerHTML = `<div class="bl-insp-fallo" role="alert"><b>No se pudo mostrar «${escapar(s.titulo)}».</b><button type="button" class="bl-boton" data-reintentar>Reintentar</button></div>`;
        c.querySelector('button')!.addEventListener('click', () => this.repintar());
      });
    };
    try {
      const e = s.estado(q);
      if (e.tipo === 'no-va') return null;
      const abierta = this.abiertas.get(s.id) ?? (e.tipo === 'lista' && s.abierta);
      armar(e.tipo === 'lista' ? e.resumen : 'vacía', abierta, (c) => {
        if (e.tipo === 'vacia') {
          const p = document.createElement('p');
          p.className = 'bl-insp-nota';
          p.textContent = e.motivo;
          return c.append(p);
        }
        const soltar = s.pintar(c, q);
        if (soltar) this.sueltas.push(soltar);
      });
    } catch (e) {
      fallo(e);
    }
    return caja;
  }

  private repintar(): void {
    this.pintado = null;
    this.pintarSecciones();
  }

  /** Quien va con el teclado sigue en el mismo control aunque la sección se dibuje otra vez. */
  private dondeEstaElFoco(): (() => void) | null {
    const f = document.activeElement;
    const id = f && this.cosas.contains(f) ? f.closest<HTMLElement>('[data-sec]')?.dataset.sec : null;
    if (!id) return null;
    const suyos = () => [...this.cosas.querySelectorAll<HTMLElement>(`[data-sec="${id}"] :is(button, input, select, [tabindex])`)];
    const i = suyos().indexOf(f as HTMLElement);
    return () => suyos()[i]?.focus({ preventScroll: true });
  }

  // — Las cifras del vehículo —

  private ultima: { hoja: HojaStats; extra: ExtraHoja } | null = null;

  mostrarHoja(hoja: HojaStats, extra: ExtraHoja): void {
    this.ultima = { hoja, extra };
    this.cargando(false);
    this.poner(this.htmlHoja(hoja, extra));
    this.pintarCabecera();
  }

  private htmlHoja(hoja: HojaStats, extra: ExtraHoja): string {
    if (!extra.piezas) return `<div class="bl-insp-nota" data-prueba="panel-vacio"><b>Sin piezas todavía</b><p>Pon la primera desde «Piezas»: aquí saldrán su masa, su potencia y hasta dónde llega.</p></div><div class="bl-insp-vacio">${this.htmlGrupos(hoja, extra)}</div>`;
    return this.htmlGrupos(hoja, extra);
  }

  private htmlGrupos(hoja: HojaStats, extra: ExtraHoja): string {
    try {
      const f = this.fuente!;
      const g = gruposDeCifras({ hoja, grafo: f.grafo(), def: f.def, conPropulsor: extra.conPropulsor ?? false, conMotor: extra.conMotor ?? false });
      this.tipo = g.tipo;
      const grupo = (id: string, titulo: string, abierta: boolean, cifras: readonly Cifra[]) =>
        cifras.length ? htmlSeccion(id, titulo, cuantasCifras(cifras.length), this.abiertas.get(id) ?? abierta, cifras.map((c) => htmlFila(c)).join('')) : '';
      return (
        (extra.sinEnergia > 0 ? `<p class="bl-aviso-linea bl-aviso-linea--mal">${extra.sinEnergia} pieza(s) sin energía: cablea una batería.</p>` : '') +
        grupo('principal', 'Lo principal', true, g.principal) +
        grupo('mas', g.tituloMas, false, g.mas) +
        grupo('no-aplican', 'No aplican todavía', false, g.noAplican)
      );
    } catch (e) {
      return this.htmlFallo(e instanceof Error ? e.message : String(e));
    }
  }

  private htmlFallo(motivo: string): string {
    return `<div class="bl-insp-fallo" role="alert" data-prueba="panel-fallo"><b>No se pudieron calcular las cifras.</b><p>${escapar(motivo)}</p><button type="button" class="bl-boton" data-reintentar>Reintentar</button></div>`;
  }

  private poner(html: string): void {
    // Lo que otros nodos sumaron (sueltas, choque, «En el agua») se va con el cuerpo viejo: cada uno vuelve a ponerlo.
    if (html === this.htmlCuerpo) return;
    this.htmlCuerpo = html;
    const foco = this.cuerpo.contains(document.activeElement) ? (document.activeElement as HTMLElement).closest<HTMLElement>('[data-nombre], [data-seccion]') : null;
    const [cifra, seccion] = [foco?.dataset.nombre, foco?.dataset.seccion];
    this.cuerpo.innerHTML = html;
    this.explicar();
    const otra = [...this.cuerpo.querySelectorAll<HTMLElement>('[data-nombre], [data-seccion]')].find((e) => (cifra ? e.dataset.nombre === cifra : !!seccion && e.dataset.seccion === seccion));
    (otra?.querySelector<HTMLElement>('[data-info]') ?? otra)?.focus({ preventScroll: true });
  }

  /** «En el agua» es la última sección, plegada; su resumen dice si flota. */
  mostrarEnElAgua(a: { flota: boolean | null; cifras: readonly Cifra[]; motivo?: string } | null): void {
    this.cuerpo.querySelector('[data-sec="agua"]')?.remove();
    if (a && this.ultima?.extra.piezas) this.cuerpo.insertAdjacentHTML('beforeend', htmlSeccion('agua', 'En el agua', a.flota === null ? '—' : a.flota ? 'Flota' : 'Se hunde', this.abiertas.get('agua') ?? false, htmlEnElAgua(a.flota, a.cifras, a.motivo)));
  }

  cargando(si: boolean): void {
    if (si) this.panel.setAttribute('aria-busy', 'true');
    else this.panel.removeAttribute('aria-busy');
  }

  // — Toques —

  private alTocar(e: Event): void {
    const t = e.target as Element;
    if (t.closest('[data-reintentar]') && this.cuerpo.contains(t)) {
      e.stopPropagation();
      if (this.ultima) (this.htmlCuerpo = ''), this.mostrarHoja(this.ultima.hoja, this.ultima.extra);
      return;
    }
    const cab = t.closest<HTMLElement>('[data-seccion]');
    if (cab) {
      e.stopPropagation();
      return this.alternarSeccion(cab);
    }
    // La fila entera abre su explicación; otro botón de dentro (el de un aviso) sigue siendo suyo.
    const fila = t.closest<HTMLElement>('.bl-insp-cifra');
    const boton = t.closest<HTMLElement>('button');
    if (!fila || (boton && boton.dataset.info === undefined)) return;
    e.stopPropagation();
    const cual = claveDeFila(fila);
    this.explicada = this.explicada === cual ? null : cual;
    this.explicar();
  }

  private alternarSeccion(cab: HTMLElement): void {
    const id = cab.dataset.seccion!;
    const abrir = cab.getAttribute('aria-expanded') !== 'true';
    this.abiertas.set(id, abrir);
    if (this.cosas.contains(cab)) return this.repintar();
    cab.setAttribute('aria-expanded', String(abrir));
    (cab.nextElementSibling as HTMLElement).hidden = !abrir;
    // El próximo cambio del vehículo lo dibuja igual: el HTML guardado ya no es el que se ve.
    this.htmlCuerpo = '';
  }

  private explicar(): void {
    for (const f of this.panel.querySelectorAll<HTMLElement>('.bl-insp-cifra')) {
      const si = claveDeFila(f) === this.explicada;
      f.classList.toggle('bl-cifra--abierta', si);
      f.querySelector('[data-info]')?.setAttribute('aria-expanded', String(si));
    }
  }

  // — Renombrar —

  get puedeRenombrar(): boolean {
    return !!this.fuente && (this.elegidas.length === 1 || this.esConjunto) && this.nombre.offsetParent !== null;
  }

  /** El nombre de la pieza o del conjunto elegido pasa a ser un campo con todo marcado. Intro o tocar fuera guarda; Esc lo deja como estaba. */
  renombrar(): void {
    const f = this.fuente;
    if (!f || !this.puedeRenombrar || this.renombrando) return;
    this.renombrando = this.elegidas.join();
    const { esConjunto } = this;
    const de = this.renombrando;
    const campo = document.createElement('input');
    Object.assign(campo, { type: 'text', className: 'bl-insp-campo', maxLength: LARGO_MAX_NOMBRE_PIEZA, value: this.nombre.textContent ?? '', autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
    campo.setAttribute('aria-label', esConjunto ? 'Nombre del conjunto' : 'Nombre de la pieza');
    campo.setAttribute('aria-describedby', 'bl-insp-motivo');
    campo.dataset.prueba = 'panel-renombrar';
    const motivo = document.createElement('p');
    motivo.className = 'bl-insp-motivo';
    motivo.id = 'bl-insp-motivo';
    motivo.setAttribute('role', 'alert');
    const antes = campo.value;
    const terminar = (guardar: boolean, conFoco: boolean): void => {
      if (this.renombrando !== de || !campo.isConnected) return;
      const texto = campo.value.trim();
      if (guardar && texto !== antes) {
        // Una pieza sin nombre vuelve al de fábrica; un conjunto no tiene otro.
        const no = texto || esConjunto ? f.comprobarNombre(texto) : null;
        motivo.textContent = no ?? '';
        campo.setAttribute('aria-invalid', String(!!no));
        if (no) return;
      }
      this.renombrando = null;
      if (guardar && texto !== antes) f.renombrar(texto);
      this.nombre.replaceChildren();
      this.pintarCabecera();
      if (conFoco) this.nombre.querySelector('button')?.focus({ preventScroll: true });
    };
    campo.addEventListener('keydown', (e) => {
      // Lo que se escribe no son atajos del taller.
      e.stopPropagation();
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault();
      terminar(e.key === 'Enter', true);
    });
    campo.addEventListener('blur', () => terminar(true, false));
    this.nombre.replaceChildren(campo, motivo);
    campo.focus({ preventScroll: true });
    campo.select();
  }
}
