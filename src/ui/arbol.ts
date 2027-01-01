// Nodo `arbol-piezas` (F20, D-188, contrato visual `ArbolPiezas.md`): el árbol en la columna izquierda. Dibuja las filas de `src/editor/arbol.ts`, solo las que se ven, y avisa de cada
// toque; lo elegido, lo oculto y el vehículo son de quien lo monta (`src/arranque/arbol.ts`). Va dentro de `.bl-paleta`, que comparte con «Piezas».
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { modoComun, type ModoVista, NOMBRE_MODO_VISTA, type VerEnJuego } from '../contratos/vista-piezas';
import { alTocarFila, arbolDe, caminoHasta, CLAVE_RAIZ, type FilaArbol, filasDe, marcaDe, type NodoArbol, nodoDe } from '../editor/arbol';
import type { BuscarDef } from '../vehiculo/geometria';
import { escapar } from './cifras';
import { LUPA } from './paleta';
import './arbol.css';

export interface AccionesArbol {
  /** Lo que queda elegido tras tocar una fila. */
  elegir(uids: Uid[]): void;
  /** «Elegir más» está encendido: cada toque suma o quita. */
  eligiendoMas(): boolean;
  /** Quien oculta y muestra. null: todavía no hay, y el ojo no sale. */
  ver(): VerEnJuego | null;
  /** Vuelve a «Piezas», al campo de buscar. */
  irAPiezas(): void;
  icono(tipo: string): string;
}

const trazo = (dentro: string) => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dentro}</svg>`;
const FLECHA = trazo('<path d="m7.5 4.5 5.5 5.5-5.5 5.5"/>');
const CARPETA = trazo('<path d="M2.5 5.5v9.5h15V6.5h-8l-1.5-2h-5.5z"/>');
const CADENA = trazo('<path d="m8.5 11.5 3-3M9.5 6.5l2-2a2.8 2.8 0 0 1 4 4l-2 2M10.5 13.5l-2 2a2.8 2.8 0 0 1-4-4l2-2"/>');
const OJO: Record<ModoVista, string> = {
  normal: trazo('<path d="M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.5"/>'),
  transparente: trazo('<path d="M3 3h9v9H3z"/><path d="M8 8h9v9H8z"/>'),
  lineas: trazo('<path d="M4 7.5 10 4l6 3.5v6L10 17l-6-3.5zM4 7.5l6 3.5 6-3.5M10 11v6" stroke-dasharray="2.5 2"/>'),
  oculta: trazo('<path d="M2 8s3 4.5 8 4.5S18 8 18 8M4.5 11l-1.5 2.5M10 12.5v3M15.5 11l1.5 2.5"/>'),
};

/** Las filas de más que se dibujan arriba y abajo de lo que se ve: al deslizar no se alcanza a ver el hueco. */
const DE_SOBRA = 6;

export class ArbolEnPantalla {
  readonly caja: HTMLElement;
  private readonly campo: HTMLInputElement;
  private readonly borrar: HTMLButtonElement;
  private readonly lista: HTMLElement;
  private readonly alto: HTMLElement;
  private readonly nota: HTMLElement;
  private readonly abiertas = new Set<string>([CLAVE_RAIZ]);
  private grafo: Readonly<GrafoVehiculo> | null = null;
  private arbol: NodoArbol[] = [];
  private filas: FilaArbol[] = [];
  private elegidas: readonly Uid[] = [];
  /** La fila del teclado. */
  private activa = CLAVE_RAIZ;
  private altoFila = 44;
  private firma = '';

  constructor(
    nav: HTMLElement,
    private readonly def: BuscarDef,
    private readonly hacer: AccionesArbol,
  ) {
    this.caja = document.createElement('div');
    this.caja.className = 'bl-izq-arbol';
    this.caja.hidden = true;
    this.caja.innerHTML = `<div class="bl-izq-cab">
        <button type="button" class="bl-boton bl-izq-pestana" data-izq="piezas" data-prueba="izq-piezas" title="Las piezas para poner (9)">Piezas</button>
        <div class="bl-izq-busca">${LUPA}<input type="text" class="bl-arbol-campo" role="searchbox" aria-label="Buscar en el árbol (Ctrl + F busca una pieza nueva)" aria-controls="bl-arbol" placeholder="Árbol" title="Busca en lo que ya está armado" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" data-prueba="arbol-buscar"/></div>
        <button type="button" class="bl-boton bl-arbol-borrar" data-prueba="arbol-borrar" aria-label="Borrar lo buscado" title="Borrar lo buscado (Esc)" hidden>✕</button>
      </div>
      <div class="bl-arbol" id="bl-arbol" role="tree" aria-label="Árbol del vehículo" aria-multiselectable="true" tabindex="0" data-prueba="arbol"><div class="bl-arbol-alto" role="presentation"></div></div>
      <p class="bl-arbol-nada" role="status" data-prueba="arbol-nada" hidden></p>`;
    nav.append(this.caja);
    const el = <T extends HTMLElement>(s: string) => this.caja.querySelector<T>(s)!;
    this.campo = el('.bl-arbol-campo');
    this.borrar = el('.bl-arbol-borrar');
    this.lista = el('.bl-arbol');
    this.alto = el('.bl-arbol-alto');
    this.nota = el('.bl-arbol-nada');

    el('[data-izq="piezas"]').addEventListener('click', () => hacer.irAPiezas());
    this.borrar.addEventListener('click', () => (this.limpiar(), this.campo.focus()));
    this.campo.addEventListener('input', () => {
      this.lista.scrollTop = 0;
      this.rehacerFilas();
    });
    this.campo.addEventListener('keydown', (e) => this.alTeclearEnCampo(e));
    this.lista.addEventListener('scroll', () => this.pintar(), { passive: true });
    this.lista.addEventListener('click', (e) => this.alTocar(e));
    this.lista.addEventListener('keydown', (e) => this.alTeclear(e));
    // Al ir a la escena, las flechas vuelven a ser suyas.
    document.addEventListener('pointerdown', (e) => {
      if (document.activeElement === this.lista && !this.caja.contains(e.target as Node)) this.lista.blur();
    }, true);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.pintar()).observe(this.lista);
  }

  get visible(): boolean {
    return !this.caja.hidden;
  }

  mostrar(si: boolean): void {
    if (this.caja.hidden !== si) return;
    this.caja.hidden = !si;
    if (!si) return this.limpiar();
    this.altoFila = parseFloat(getComputedStyle(this.lista).getPropertyValue('--touch-min')) || this.altoFila;
    this.firma = '';
    this.rehacerFilas();
    this.irA(this.elegidas);
  }

  /** El teclado pasa a la lista. */
  enfocar(): void {
    this.lista.focus({ preventScroll: true });
  }

  /** El vehículo y lo elegido de ahora. Si cambió lo elegido, se abre lo que haga falta y la lista baja hasta su fila. */
  poner(grafo: Readonly<GrafoVehiculo>, elegidas: readonly Uid[]): void {
    const cambio = elegidas.length !== this.elegidas.length || elegidas.some((u, i) => u !== this.elegidas[i]);
    this.elegidas = elegidas;
    const otro = grafo !== this.grafo;
    this.grafo = grafo;
    if (otro) this.arbol = arbolDe(grafo, this.def);
    if (!this.visible) return;
    if (otro) this.rehacerFilas();
    if (cambio) this.irA(elegidas);
    this.pintar();
  }

  /** Cambió cómo se ve alguna pieza. */
  repintar(): void {
    this.pintar();
  }

  private limpiar(): void {
    if (!this.campo.value) return;
    this.campo.value = '';
    this.rehacerFilas();
    this.irA(this.elegidas);
  }

  private irA(elegidas: readonly Uid[]): void {
    const n = nodoDe(this.arbol, elegidas);
    if (!n) return;
    if (!this.campo.value) {
      const faltan = caminoHasta(n).filter((c) => !this.abiertas.has(c));
      faltan.forEach((c) => this.abiertas.add(c));
      if (faltan.length) this.rehacerFilas();
    }
    if (this.filas.some((f) => f.nodo.clave === n.clave)) this.activar(n.clave);
  }

  private activar(clave: string): void {
    this.activa = clave;
    const i = this.filas.findIndex((f) => f.nodo.clave === clave);
    const [arriba, ve] = [i * this.altoFila, this.lista.clientHeight];
    if (i >= 0 && ve) {
      if (arriba < this.lista.scrollTop) this.lista.scrollTop = arriba;
      else if (arriba + this.altoFila > this.lista.scrollTop + ve) this.lista.scrollTop = arriba + this.altoFila - ve;
    }
    this.pintar();
  }

  private rehacerFilas(): void {
    const texto = this.campo.value.trim();
    this.filas = filasDe(this.arbol, this.abiertas, texto);
    this.borrar.hidden = !this.campo.value;
    this.alto.style.height = `${this.filas.length * this.altoFila}px`;
    this.nota.hidden = this.filas.length > 0;
    this.lista.hidden = !this.filas.length;
    this.nota.textContent = this.filas.length ? '' : this.arbol.length ? `Ninguna pieza se llama «${texto}».` : 'Aún no hay piezas. Ponlas desde «Piezas».';
    if (this.filas.length && !this.filas.some((f) => f.nodo.clave === this.activa)) this.activa = this.filas[0]!.nodo.clave;
    this.pintar();
  }

  private pintar(): void {
    if (!this.visible) return;
    const desde = Math.max(0, Math.floor(this.lista.scrollTop / this.altoFila) - DE_SOBRA);
    const hasta = Math.min(this.filas.length, Math.ceil((this.lista.scrollTop + this.lista.clientHeight) / this.altoFila) + DE_SOBRA);
    const elegidas = new Set(this.elegidas);
    const ver = this.hacer.ver();
    let html = '';
    for (let i = desde; i < hasta; i++) html += this.htmlFila(this.filas[i]!, i, elegidas, ver);
    if (html === this.firma) return;
    this.firma = html;
    this.alto.innerHTML = html;
    const activa = this.alto.querySelector('[data-activa]');
    if (activa) this.lista.setAttribute('aria-activedescendant', activa.id);
    else this.lista.removeAttribute('aria-activedescendant');
  }

  private htmlFila({ nodo: n, nivel, abierta }: FilaArbol, i: number, elegidas: ReadonlySet<Uid>, ver: VerEnJuego | null): string {
    const marca = marcaDe(n, elegidas);
    const conHijos = n.hijos.length > 0;
    const modo = ver && n.uids.length ? modoComun(ver.vista, n.uids) : 'normal';
    const comoSeVe = modo ? NOMBRE_MODO_VISTA[modo] : 'Mezcla';
    const cuenta = n.clase === 'pieza' || n.clase === 'relacion' ? '' : n.clase === 'relaciones' ? (n.cuantas ? String(n.cuantas) : 'ninguna') : `${n.clase === 'iguales' ? '×' : ''}${n.cuantas}`;
    const icono = n.clase === 'relaciones' || n.clase === 'relacion' ? CADENA : n.tipo ? this.hacer.icono(n.tipo) : CARPETA;
    const chico = cuenta || (n.nota ?? '');
    const conOjo = ver && n.uids.length > 0 && n.clase !== 'relacion';
    const hermanas = n.padre?.hijos ?? this.arbol;
    const que = modo === 'oculta' ? 'Mostrar' : 'Ocultar';
    const nombre = escapar(n.nombre);
    return `<div class="bl-arbol-fila" role="treeitem" id="bl-arbol-${i}" data-i="${i}" data-clase-fila="${n.clase}" aria-level="${nivel + 1}" aria-setsize="${hermanas.length}" aria-posinset="${hermanas.indexOf(n) + 1}" aria-selected="${marca === 'todo'}"${conHijos ? ` aria-expanded="${abierta}"` : ''} aria-label="${nombre}${chico ? `, ${chico}` : ''}${conOjo && modo !== 'normal' ? `, ${comoSeVe}` : ''}"${marca === 'parte' ? ' data-parte' : ''}${conOjo ? ` data-modo="${modo ?? 'mezcla'}"` : ''}${n.clave === this.activa ? ' data-activa' : ''} title="${nombre}" style="top:${i * this.altoFila}px;--nivel:${nivel}"><span class="bl-arbol-abre"${conHijos ? ` data-abre` : ''}>${conHijos ? FLECHA : ''}</span><span class="bl-arbol-icono" aria-hidden="true">${icono}</span><span class="bl-arbol-nombre">${nombre}</span>${chico ? `<small>${chico}</small>` : ''}${conOjo ? `<button type="button" class="bl-arbol-ojo" tabindex="-1" data-ojo aria-label="${que} ${nombre}" title="${que} (Espacio) · ${comoSeVe}">${OJO[modo ?? 'normal']}</button>` : ''}</div>`;
  }

  private alTocar(e: MouseEvent): void {
    const t = e.target as Element;
    const f = this.filas[Number(t.closest<HTMLElement>('.bl-arbol-fila')?.dataset.i ?? -1)];
    if (!f) return;
    this.activa = f.nodo.clave;
    if (t.closest('[data-abre]')) return this.abrir(f, !f.abierta);
    if (t.closest('[data-ojo]')) return this.ojo(f.nodo);
    this.elegir(f.nodo, e.shiftKey || e.ctrlKey || e.metaKey);
  }

  private elegir(n: NodoArbol, sumar: boolean): void {
    if (n.uids.length) this.hacer.elegir(alTocarFila(n, this.elegidas, sumar || this.hacer.eligiendoMas()));
    this.pintar();
  }

  private ojo(n: NodoArbol): void {
    const ver = this.hacer.ver();
    if (ver && n.uids.length && n.clase !== 'relacion') ver.fijarModo(n.uids, modoComun(ver.vista, n.uids) === 'oculta' ? 'normal' : 'oculta');
    this.pintar();
  }

  private abrir(f: FilaArbol, si: boolean): void {
    if (si) this.abiertas.add(f.nodo.clave);
    else this.abiertas.delete(f.nodo.clave);
    this.rehacerFilas();
    this.activar(f.nodo.clave);
  }

  private alTeclear(e: KeyboardEvent): void {
    const i = this.filas.findIndex((f) => f.nodo.clave === this.activa);
    const f = this.filas[i];
    // Con Ctrl o Alt es del taller (deshacer, copiar, estirar), menos Ctrl + Intro, que suma.
    if (!f || e.altKey || ((e.ctrlKey || e.metaKey) && e.key !== 'Enter')) return;
    const ir = (k: number) => this.activar(this.filas[Math.max(0, Math.min(k, this.filas.length - 1))]!.nodo.clave);
    switch (e.key) {
      case 'ArrowDown':
        ir(i + 1);
        break;
      case 'ArrowUp':
        if (i === 0) this.campo.focus();
        else ir(i - 1);
        break;
      case 'ArrowRight':
        if (f.nodo.hijos.length) f.abierta ? ir(i + 1) : this.abrir(f, true);
        break;
      case 'ArrowLeft':
        if (f.abierta) this.abrir(f, false);
        else if (f.nodo.padre) this.activar(f.nodo.padre.clave);
        break;
      case 'Home':
        ir(0);
        break;
      case 'End':
        ir(this.filas.length - 1);
        break;
      case 'Enter':
        if (!e.repeat) this.elegir(f.nodo, e.shiftKey || e.ctrlKey || e.metaKey);
        break;
      case ' ':
        if (!e.repeat) this.ojo(f.nodo);
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  private alTeclearEnCampo(e: KeyboardEvent): void {
    // Lo que se escribe no son atajos del taller; Ctrl + F sigue yendo a buscar una pieza nueva.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') return void (e.preventDefault(), e.stopPropagation(), this.hacer.irAPiezas());
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      if (this.campo.value) this.limpiar();
      else this.campo.blur();
    } else if (e.key === 'ArrowDown') {
      if (this.filas.length) this.enfocar();
    } else if (e.key === 'Enter') {
      // La primera pieza que cuadra, no la carpeta que la trae.
      const primera = this.campo.value && this.filas.find((f) => !f.abierta);
      if (primera) (this.activar(primera.nodo.clave), this.elegir(primera.nodo, false), this.enfocar());
    } else return;
    e.preventDefault();
  }
}
