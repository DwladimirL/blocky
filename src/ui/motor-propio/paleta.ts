// F24 (`MotorPropio.md`, M1 a M5) · «Mis motores» en la paleta: los dos últimos guardados, «Todos los motores» con filtros por forma, y los de fábrica. Solo dibuja y avisa: las cifras las trae
// `datos.ts` y poner el motor en la mano es de `enganche.ts`.
import type { EntradaPaleta } from '../../catalogo/paleta';
import { sinAcentos } from '../../catalogo/paleta';
import { escapar } from '../cifras';
import { type PaletaConBuscador, PREFIJO_MOTOR } from '../paleta';
import { iconoDeForma } from './iconos';
import { entero } from './numero';
import type { FamiliaMotor, MotorDeLista } from './datos';

/** Lo que trae `datos.ts` cuando baja. */
export interface Listas {
  mios: readonly MotorDeLista[];
  /** null: aún no se han pedido. */
  fabrica: readonly MotorDeLista[] | null;
  familias: Readonly<Record<FamiliaMotor, string>>;
}
export type EstadoMios = 'lleno' | 'vacio' | 'sin-almacen';

/** Cuántos trae el taller de motores: se dice antes de que baje la lista. Lo comprueba `tests/unit/pieza-f24/`. */
export const CUANTOS_DE_FABRICA = 37;
const A_LA_VISTA = 2;

export const detalleDe = (m: Pick<MotorDeLista, 'hp' | 'kg'>): string => `${m.hp === null ? 'no enciende' : `${entero(m.hp)} hp`} · ${entero(m.kg)} kg`;

const fila = (m: MotorDeLista): string =>
  `<div class="bl-paleta-res bl-mot-res"><button type="button" class="bl-paleta-res__pieza" data-motor="${escapar(m.id)}" data-prueba="motor-${escapar(m.id)}"><span class="bl-paleta-res__icono" aria-hidden="true">${iconoDeForma(m.forma)}</span><span class="bl-paleta-res__texto"><b>${escapar(m.nombre)}</b><small>${detalleDe(m)}</small></span></button></div>`;
const boton = (hace: string, texto: string, mas = '', clase = ''): string =>
  `<button type="button" class="bl-boton ${clase}" data-mot="${hace}" data-prueba="mot-${hace}"><span>${texto}</span>${mas}</button>`;
const grupo = (rotulo: string, clave: string, dentro: string): string =>
  `<div class="bl-paleta-seccion" data-grupo="${clave}" role="group" aria-label="${rotulo}"><span class="bl-paleta-grupo" aria-hidden="true">${rotulo}</span><div class="bl-paleta-piezas">${dentro}</div></div>`;

/** El grupo de la lista de piezas. `mios` null: hay guardados y sus cifras aún no bajan. Pura. */
export function htmlGrupo(estado: EstadoMios, mios: readonly MotorDeLista[] | null, cuantosMios: number): string {
  if (estado === 'lleno')
    return grupo('Mis motores', 'mis-motores', `${(mios ?? []).slice(0, A_LA_VISTA).map(fila).join('')}${boton('todos', 'Todos los motores ›', `<small>${cuantosMios + CUANTOS_DE_FABRICA}</small>`, 'bl-mot-todos')}`);
  const nada =
    estado === 'vacio'
      ? `<p>Aún no has guardado ninguno.</p>${boton('hacer', 'Hacer mi motor', '', 'bl-boton--primario')}`
      : `<p>Este navegador no deja guardar. Pega un motor o usa los de fábrica.</p>${boton('pegar', 'Pegar motor')}`;
  return grupo('Mis motores', 'mis-motores', `<div class="bl-paleta-nada">${nada}${boton('todos', 'Motores de fábrica ›', `<small>${CUANTOS_DE_FABRICA}</small>`, 'bl-mot-todos')}</div>`);
}

/** ¿Están todas las palabras escritas en el nombre o en su familia? Pura. */
export function cuadra(m: MotorDeLista, texto: string, familias: Listas['familias']): boolean {
  const en = sinAcentos(`${m.nombre} ${familias[m.familia]}`);
  return sinAcentos(texto).split(/\s+/).every((t) => en.includes(t));
}

/** «Todos los motores». Pura. */
export function htmlTodos(l: Listas, filtro: FamiliaMotor | null, texto: string): string {
  const fabrica = l.fabrica ?? [];
  const deTexto = (de: readonly MotorDeLista[]) => (texto ? de.filter((m) => cuadra(m, texto, l.familias)) : de);
  const [mios, suyos] = [deTexto(l.mios), deTexto(fabrica)];
  const todos = [...mios, ...suyos];
  const chip = (id: FamiliaMotor | '', nombre: string, n: number) =>
    `<button type="button" role="radio" class="bl-paleta-filtro" data-familia="${id}" aria-checked="${id === (filtro ?? '')}" tabindex="${id === (filtro ?? '') ? 0 : -1}">${nombre} ${n}</button>`;
  const familias = (Object.keys(l.familias) as FamiliaMotor[]).map((f) => chip(f, l.familias[f], todos.filter((m) => m.familia === f).length));
  const de = (lista: readonly MotorDeLista[]) => (filtro ? lista.filter((m) => m.familia === filtro) : lista);
  const pegar = boton('pegar', 'Pegar motor', '<small data-tecla>Ctrl + V</small>', 'bl-mot-todos');
  const nada = texto && !todos.length ? `<div class="bl-paleta-nada"><b>No hay «${escapar(texto)}»</b><p>Prueba con otra palabra: «turbo», «V8», «rotativo».</p></div>` : '';
  return `<div class="bl-mot-cab"><button type="button" class="bl-boton" data-mot="volver" data-prueba="mot-volver" aria-label="Volver a las piezas (Esc)">‹</button><h2>Motores</h2></div>
    <div class="bl-paleta-filtros" role="radiogroup" aria-label="Filtrar por forma">${chip('', 'Todos', todos.length)}${familias.join('')}</div>${nada}
    ${grupo('Mis motores', 'mis-motores', de(mios).map(fila).join('') + pegar)}
    ${l.fabrica ? (de(suyos).length ? grupo(`De fábrica · ${de(suyos).length}`, 'de-fabrica', de(suyos).map(fila).join('')) : '') : '<p class="bl-mot-nota" role="status">Trayendo los de fábrica…</p>'}`;
}

/** El motor guardado como entrada del buscador de piezas. Pura. */
export const entradaDe = (m: MotorDeLista): EntradaPaleta => ({ id: PREFIJO_MOTOR + m.id, nombre: m.nombre, descripcion: '', grupo: 'mis-motores', palabras: ['motor'], icono: iconoDeForma(m.forma), detalle: detalleDe(m) });

export interface AccionesPaletaMotores {
  tomar(id: string): void;
  pegar(texto?: string): void;
  hacer(): void;
  /** Pide los de fábrica; al llegar, quien los trae llama a `mostrar`. */
  pedirFabrica(): void;
  /** Se abrió o se cerró «Todos los motores». */
  alAbrir(abierta: boolean): void;
}

export class PaletaDeMotores {
  private readonly caja = document.createElement('div');
  private readonly vista = document.createElement('div');
  private listas: Listas | null = null;
  private filtro: FamiliaMotor | null = null;
  private texto = '';
  private abierta = false;
  /** Cómo se llamaba el campo del buscador antes de tomarlo. */
  private rotulos: [string, string] = ['', ''];

  constructor(
    private readonly nav: HTMLElement,
    private readonly buscador: PaletaConBuscador,
    private readonly hacer: AccionesPaletaMotores,
  ) {
    this.caja.style.display = 'contents';
    nav.querySelector('.bl-paleta-fichas-caja')!.before(this.caja);
    this.vista.className = 'bl-mot-vista';
    this.vista.hidden = true;
    this.vista.tabIndex = -1;
    nav.querySelector('.bl-paleta-lista')!.after(this.vista);
    for (const e of [this.caja, this.vista]) e.addEventListener('click', (ev) => this.alTocar(ev));
    // M4: Ctrl + V en la lista. En el campo, un texto cualquiera se pega para buscar; un motor se trae.
    nav.addEventListener('paste', (e) => {
      const texto = e.clipboardData?.getData('text/plain') ?? '';
      if (!this.abierta || (e.target instanceof HTMLInputElement && !texto.trimStart().startsWith('{'))) return;
      e.preventDefault();
      this.hacer.pegar(texto);
    });
  }

  get todos(): boolean {
    return this.abierta;
  }

  mostrar(estado: EstadoMios, listas: Listas | null, cuantosMios: number): void {
    this.listas = listas;
    const html = htmlGrupo(estado, listas?.mios ?? null, cuantosMios);
    if (this.caja.innerHTML !== html) this.caja.innerHTML = html;
    this.buscador.fijarMotores((listas?.mios ?? []).map(entradaDe));
    if (this.abierta) this.pintar();
    this.buscador.medir();
  }

  abrir(): void {
    if (this.abierta) return;
    this.abierta = true;
    this.filtro = null;
    this.texto = '';
    this.vista.hidden = false;
    this.rotular('Buscar motor', 'Buscar motor');
    this.buscador.prestar({
      buscar: (t) => {
        this.texto = t;
        this.pintar();
        this.nav.scrollTop = 0;
      },
      tecla: (e) => this.alTeclear(e),
      cerrar: () => this.cerrar(),
    });
    this.pintar();
    this.nav.scrollTop = 0;
    if (document.activeElement?.tagName !== 'INPUT') this.vista.focus({ preventScroll: true });
    this.hacer.pedirFabrica();
    this.hacer.alAbrir(true);
  }

  cerrar(): void {
    if (!this.abierta) return;
    this.abierta = false;
    const conFoco = this.vista.contains(document.activeElement);
    this.vista.hidden = true;
    this.vista.replaceChildren();
    this.buscador.prestar(null);
    this.rotular(...this.rotulos);
    if (conFoco) this.caja.querySelector<HTMLElement>('[data-mot="todos"]')?.focus({ preventScroll: true });
    this.hacer.alAbrir(false);
  }

  private rotular(placeholder: string, ariaLabel: string): void {
    const campo = this.nav.querySelector<HTMLInputElement>('.bl-paleta-campo')!;
    this.rotulos = [campo.placeholder, campo.ariaLabel ?? ''];
    Object.assign(campo, { placeholder, ariaLabel });
  }

  private pintar(): void {
    const foco = this.vista.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null;
    this.vista.innerHTML = this.listas ? htmlTodos(this.listas, this.filtro, this.texto) : '<p class="bl-mot-nota" role="status">Trayendo los motores…</p>';
    if (foco?.familia !== undefined) this.vista.querySelector<HTMLElement>('[data-familia][aria-checked="true"]')?.focus({ preventScroll: true });
    this.buscador.medir();
  }

  private alTocar(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.motor) {
      this.cerrar();
      this.buscador.cerrar();
      return this.hacer.tomar(b.dataset.motor);
    }
    if (b.dataset.familia !== undefined) {
      this.filtro = (b.dataset.familia || null) as FamiliaMotor | null;
      return this.pintar();
    }
    switch (b.dataset.mot) {
      case 'todos':
        return this.abrir();
      case 'volver':
        return this.cerrar();
      case 'pegar':
        return this.hacer.pegar();
      case 'hacer':
        return this.hacer.hacer();
    }
  }

  private alTeclear(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    // El navegador tiene que recibirla para que llegue lo pegado (`paste`); el taller, no: pegaría piezas.
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV') return e.stopPropagation();
    const usada = () => (e.preventDefault(), e.stopPropagation());
    if (e.key === 'Escape') {
      usada();
      const campo = t instanceof HTMLInputElement ? t : null;
      if (!campo?.value) return this.cerrar();
      campo.value = this.texto = '';
      return this.pintar();
    }
    const filas = [...this.vista.querySelectorAll<HTMLElement>('.bl-paleta-res__pieza')];
    if (e.key === 'Enter' && t instanceof HTMLInputElement) return usada(), e.repeat ? undefined : filas[0]?.click();
    const lado = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (lado && t.dataset.familia !== undefined) {
      usada();
      const todos = [...this.vista.querySelectorAll<HTMLElement>('[data-familia]')];
      return todos[(todos.indexOf(t) + lado + todos.length) % todos.length]!.click();
    }
    const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!paso || t.dataset.familia !== undefined) return;
    usada();
    filas[Math.max(0, Math.min(filas.length - 1, filas.indexOf(t) + paso))]?.focus();
  }
}
