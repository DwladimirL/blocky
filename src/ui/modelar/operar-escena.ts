// Nodo `operaciones-cad` (F23 · BL-T23-OPERAR, `GirarRepetirVaciar.md`): lo que Girar, Repetir y Vaciar ponen en pantalla: la barra de abajo, el panel, las asas, las
// copias numeradas, los ejes y las líneas. Las asas y los números son botones: con el foco puesto, el teclado los usa. No sabe de operaciones: dibuja lo que le da
// `operar.ts` y le avisa. Corre por cuadro solo mientras hay algo abierto. Los colores salen de los tokens.
import { Color, DoubleSide, EdgesGeometry, Float32BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshToonMaterial, type LineSegments, type Object3D } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { MallaPieza } from '../../contratos/malla';
import type { PestanaModelarF16 } from '../../contratos/seleccion';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { DibujoModelar } from '../../render/caja-control';
import type { Escena } from '../../render/escena';
import { EVENTO_PESTANA_HOJA, aplicarMas, instalarHoja, type DetallePestanaHoja } from '../barra-contextual';
import { htmlBarraOperar, htmlPanelOperar, type CampoOperar, type EstadoPanelOperar } from './operar-panel';
import { pedirOperar } from './puente-operar';
import '../forma.css';
import './modelar.css';
import './operar.css';

export interface AccionPanel {
  id: 'listo' | 'cancelar' | 'menos' | 'mas' | 'vuelta' | 'queda' | 'eje' | 'direccion' | 'tipo' | 'cara' | 'maciza';
  dato?: string;
  campo?: CampoOperar;
}
export interface AsaOperar {
  id: string;
  enM: Vec3;
  /** Hacia dónde se jala: el dibujo del asa se inclina con ella. */
  hacia?: Vec3;
  nombre: string;
  /** Lo que se lee encima mientras se jala. */
  etiqueta: string;
  clase: 'principal' | 'punto';
  icono: 'giro' | 'ancho' | 'punto';
  activa: boolean;
}
export type EstadoCopia = 'original' | 'puesta' | 'saltada' | 'choca';
export interface CopiaOperar {
  i: number;
  enM: Vec3;
  estado: EstadoCopia;
}
export interface LineaOperar {
  color: 'accent' | 'herramienta' | 'linea';
  ancho: number;
  /** Pares de puntos, en m del vehículo. */
  segM: number[];
  rayas?: boolean;
  /** Triángulos de un velo del mismo color. */
  rellenoM?: number[];
}
export interface EjeOperar {
  id: string;
  nombre: string;
  aM: Vec3;
  bM: Vec3;
  elegido: boolean;
}
export interface EscenaOperar {
  asas: AsaOperar[];
  copias: CopiaOperar[];
  lineas: LineaOperar[];
  ejes: EjeOperar[];
  /** Las piezas enteras que se repiten, para verlas en cada copia antes de ponerlas. */
  fantasmas: { uids: Uid[]; copias: { giro: readonly number[]; moverM: Vec3; estado: EstadoCopia }[] } | null;
  previa: PiezaColocada | null;
}
export interface AccionesVistaOperar {
  accion(a: AccionPanel): void;
  campo(id: CampoOperar, v: number): void;
  asa(tipo: 'bajar' | 'mover' | 'subir' | 'cancelar', id: string, x: number, y: number): void;
  tecla(id: string, dx: number, dy: number): void;
  saltar(i: number): void;
  dejar(): void;
  cuadro(): void;
}

const ICONO: Record<AsaOperar['icono'], string> = {
  giro: '<path d="M18.5 9A7.5 7.5 0 1 0 19 14M19 4v5h-5"/>',
  ancho: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  punto: '<circle cx="12" cy="12" r="4.5" class="bl-operar-asa__punto"/>',
};
/** A cuántos px de un eje cuenta el toque: la mitad de una zona de toque. */
const TOQUE_EJE_PX = 22;
/** Desde cuántos grados entre dos caras se dibuja su canto. */
const GRADOS_CANTO = 30;

const token = (nombre: string) => new Color(getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || 'gray');

/** Después de que el navegador pinte lo que se acaba de poner; sin navegador, ya mismo. */
export function trasPintar(f: () => void): void {
  if (typeof requestAnimationFrame === 'undefined') return f();
  requestAnimationFrame(() => setTimeout(f, 0));
}

export class VistaOperar {
  private readonly panel: HTMLElement;
  private readonly barra: HTMLElement;
  private readonly capa: HTMLElement;
  private readonly etiqueta: HTMLElement;
  private readonly nombreEje: HTMLElement;
  private readonly raiz: HTMLElement;
  private readonly grupo = new Group();
  private readonly dibujo: DibujoModelar;
  private readonly asas = new Map<string, HTMLButtonElement>();
  private readonly copias: HTMLButtonElement[] = [];
  private escena3: EscenaOperar | null = null;
  private malla: MallaPieza | null = null;
  private readonly bordes: Object3D[] = [];
  private firmaPanel = '';
  private firmaBarra = '';
  private firmaLineas = '';
  private reloj = 0;
  private visible = true;
  private arrastre: { puntero: number; asa: string; x: number; y: number; movida: boolean } | null = null;
  private ultimoPuntero: { id: number; tipo: string } = { id: 1, tipo: 'mouse' };

  constructor(
    private readonly escena: Escena,
    private readonly a: AccionesVistaOperar,
  ) {
    this.raiz = escena.lienzo.parentElement ?? document.body;
    this.dibujo = new DibujoModelar(escena);
    this.grupo.name = 'bl-operar';
    escena.scene.add(this.grupo);
    const crear = (tag: string, clase: string, donde: Element) => {
      const x = document.createElement(tag);
      x.className = clase;
      x.hidden = true;
      donde.appendChild(x);
      return x;
    };
    this.panel = crear('aside', 'bl-forma bl-modelar bl-operar', this.raiz.querySelector('.bl-hojas') ?? this.raiz);
    this.panel.dataset.prueba = 'panel-operar';
    this.capa = crear('div', 'bl-operar-capa', this.raiz);
    this.barra = crear('div', 'bl-operar-barra', this.raiz);
    this.barra.dataset.prueba = 'barra-operar';
    this.barra.setAttribute('role', 'toolbar');
    this.etiqueta = crear('div', 'bl-operar-etiqueta', this.capa);
    this.etiqueta.dataset.prueba = 'operar-etiqueta';
    this.nombreEje = crear('div', 'bl-operar-eje', this.capa);
    this.nombreEje.dataset.prueba = 'operar-nombre-eje';
    // La ✕ de la cabecera cancela, como Esc; va antes que la hoja, que cerraría la herramienta.
    this.panel.addEventListener('click', (ev) => {
      if (!(ev.target as HTMLElement).closest('[data-hoja="cerrar"]')) return;
      ev.stopImmediatePropagation();
      this.a.accion({ id: 'cancelar' });
    });
    instalarHoja(this.panel, () => (this.escena3 ? 'modelar' : null));
    for (const caja of [this.panel, this.barra]) {
      caja.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      caja.addEventListener('click', (ev) => this.alClic(ev));
    }
    this.barra.addEventListener('change', (ev) => this.escribir(ev.target as HTMLInputElement));
    this.barra.addEventListener('focusin', (ev) => ev.target instanceof HTMLInputElement && ev.target.select());
    this.barra.addEventListener('keydown', (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLInputElement) || (ev.key !== 'Enter' && ev.key !== 'Escape')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Enter') this.escribir(t);
      this.firmaBarra = '';
      this.enfocar();
    });
    window.addEventListener('pointerdown', (ev) => ev.isPrimary && (this.ultimoPuntero = { id: ev.pointerId, tipo: ev.pointerType }), true);
    window.addEventListener('blur', () => this.soltarAsa());
    // «Probar» prueba lo que se ve: se aplica antes de que arranque.
    this.raiz.addEventListener('click', (ev) => (ev.target as HTMLElement).closest('[data-accion="probar"]') && this.a.dejar(), true);
  }

  // — El botón Vaciar de Modelar · Forma —

  private static vigia: MutationObserver | null = null;
  private static conEntrada = false;
  /** Lo pone (o lo quita) en la hoja de Forma, que se repinta entera a su manera: por eso se vigila. */
  static ponerEntrada(si: boolean): void {
    VistaOperar.conEntrada = si;
    const hoja = document.querySelector<HTMLElement>('[data-prueba="panel-forma"]');
    if (!hoja) return;
    const poner = () => {
      const esta = hoja.querySelector('[data-operar="vaciar"]');
      const va = VistaOperar.conEntrada && !hoja.hidden && hoja.querySelector('[data-prueba="hoja-pestana-forma"][aria-selected="true"]');
      if (!va) return void esta?.closest('.bl-operar-entrada')?.remove();
      if (esta) return;
      const caja = document.createElement('div');
      caja.className = 'bl-operar-entrada';
      caja.innerHTML = '<button type="button" class="bl-boton" data-operar="vaciar" data-prueba="forma-vaciar" title="Deja la pieza hueca, con las caras que elijas abiertas: baja el peso">Vaciar</button><p class="bl-esc__ayuda bl-mod__teclas">Tab pasa por las asas y sigue en esta hoja</p>';
      caja.firstElementChild!.addEventListener('click', () => pedirOperar({ op: 'vaciar' }));
      const mas = hoja.querySelector('.bl-hoja__mas');
      if (mas) mas.before(caja);
      else hoja.appendChild(caja);
    };
    if (!VistaOperar.vigia && typeof MutationObserver !== 'undefined') {
      VistaOperar.vigia = new MutationObserver(poner);
      VistaOperar.vigia.observe(hoja, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    }
    poner();
  }

  static irAPestana(pestana: PestanaModelarF16): void {
    document.dispatchEvent(new CustomEvent<DetallePestanaHoja>(EVENTO_PESTANA_HOJA, { detail: { herramienta: 'modelar', pestana } }));
  }

  // — Panel y barra —

  private alClic(ev: Event): void {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-operar]');
    if (!t || t.getAttribute('aria-disabled') === 'true') return;
    const { operar, dato, campo } = t.dataset;
    this.a.accion({ id: operar as AccionPanel['id'], ...(dato ? { dato } : {}), ...(campo ? { campo: campo as CampoOperar } : {}) });
  }

  private escribir(c: HTMLInputElement): void {
    const id = c.dataset.operarCampo as CampoOperar | undefined;
    if (!id) return;
    const v = Number(c.value.replace(',', '.'));
    // Lo escrito puede volver igual (no cupo): el campo se repinta siempre.
    this.firmaBarra = '';
    this.a.campo(id, c.value.trim() === '' ? NaN : v);
  }

  /** El foco, al asa principal: con el teclado se sigue desde ahí. */
  enfocar(): void {
    const b = this.asas.get('vuelta') ?? this.asas.get('pared') ?? this.asas.get('paso') ?? this.copias[1];
    b?.focus({ preventScroll: true });
  }

  pintar(e: EstadoPanelOperar, s: EscenaOperar): void {
    const abre = !this.escena3;
    this.escena3 = s;
    if (abre) {
      this.raiz.dataset.operando = e.clase;
      this.visible = true;
      for (const x of [this.panel, this.barra, this.capa]) x.hidden = false;
      if (!this.reloj) this.reloj = requestAnimationFrame(this.cuadro);
    }
    this.panel.className = `bl-forma bl-modelar bl-operar bl-${e.clase} bl-hoja--herr`;
    this.panel.setAttribute('aria-label', `Modelar: ${e.clase}`);
    const d = this.panel.dataset;
    const poner = (k: string, v: string | null) => (v === null ? delete d[k] : (d[k] = v));
    poner('estado', e.calculando ? 'calculando' : 'listo');
    poner('motivo', e.motivo?.id ?? null);
    poner('vuelta', e.girar ? String(e.girar.grados) : null);
    poner('tipo', e.repetir?.tipo ?? null);
    poner('salta', e.repetir?.saltadas ? String(e.repetir.saltadas) : null);
    this.firmaPanel = this.repintar(this.panel, htmlPanelOperar(e), this.firmaPanel, () => aplicarMas(this.panel, 'modelar'));
    this.firmaBarra = this.repintar(this.barra, htmlBarraOperar(e), this.firmaBarra);
    this.pintarBotones(s);
    this.mostrarPrevia(s.previa);
    this.pintarLineas(s);
    this.colocar();
  }

  private repintar(caja: HTMLElement, html: string, antes: string, despues?: () => void): string {
    if (html === antes) return html;
    const con = document.activeElement as HTMLElement | null;
    const enfocado = con && caja.contains(con) ? con.dataset.prueba : undefined;
    caja.innerHTML = html;
    despues?.();
    if (enfocado) caja.querySelector<HTMLElement>(`[data-prueba="${enfocado}"]`)?.focus({ preventScroll: true });
    return html;
  }

  // — Asas y números —

  private pintarBotones(s: EscenaOperar): void {
    const quedan = new Set(s.asas.map((x) => x.id));
    for (const [id, b] of this.asas) if (!quedan.has(id)) (b.remove(), this.asas.delete(id));
    for (const x of s.asas) {
      let b = this.asas.get(x.id);
      if (!b) {
        b = this.crearAsa(x);
        this.asas.set(x.id, b);
      }
      b.setAttribute('aria-label', x.nombre);
      b.title = x.nombre;
      b.toggleAttribute('data-activa', x.activa);
    }
    this.capa.toggleAttribute('data-jalando', s.asas.some((x) => x.activa));
    while (this.copias.length > s.copias.length) this.copias.pop()!.remove();
    s.copias.forEach((c, i) => {
      let b = this.copias[i];
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'bl-copia-num';
        b.dataset.copia = String(i);
        b.dataset.prueba = `copia-${i + 1}`;
        b.addEventListener('click', () => this.a.saltar(i));
        this.capa.appendChild(b);
        this.copias.push(b);
      }
      if (b.dataset.estado === c.estado) return;
      b.dataset.estado = c.estado;
      b.innerHTML = `<span>${c.estado === 'saltada' ? '✕' : i + 1}</span>`;
      const que = { original: 'el original', puesta: 'tócala para saltarla', saltada: 'saltada: tócala para devolverla', choca: 'no se pone: chocaría con otra pieza' }[c.estado];
      b.setAttribute('aria-label', `Copia ${i + 1}, ${que}`);
      if (c.estado !== 'original') b.setAttribute('aria-pressed', String(c.estado === 'saltada'));
    });
  }

  private crearAsa(x: AsaOperar): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `bl-operar-asa bl-operar-asa--${x.clase}`;
    b.dataset.asa = x.id;
    b.dataset.prueba = `operar-asa-${x.id}`;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONO[x.icono]}</svg>`;
    this.capa.appendChild(b);
    b.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || ev.button > 0) return this.soltarAsa();
      ev.stopPropagation();
      b.setPointerCapture(ev.pointerId);
      this.arrastre = { puntero: ev.pointerId, asa: x.id, x: ev.clientX, y: ev.clientY, movida: false };
      this.a.asa('bajar', x.id, ev.clientX, ev.clientY);
    });
    b.addEventListener('pointermove', (ev) => {
      const t = this.arrastre;
      if (!t || t.puntero !== ev.pointerId) return;
      if (!t.movida && Math.hypot(ev.clientX - t.x, ev.clientY - t.y) < 3) return;
      t.movida = true;
      this.a.asa('mover', x.id, ev.clientX, ev.clientY);
    });
    b.addEventListener('pointerup', (ev) => {
      const t = this.arrastre;
      if (!t || t.puntero !== ev.pointerId) return;
      this.arrastre = null;
      this.a.asa(t.movida ? 'subir' : 'cancelar', x.id, ev.clientX, ev.clientY);
    });
    b.addEventListener('pointercancel', () => this.soltarAsa());
    b.addEventListener('lostpointercapture', () => this.soltarAsa());
    b.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const f = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
      if (f) (ev.preventDefault(), ev.stopPropagation(), this.a.tecla(x.id, f[0]!, f[1]!));
      else if (ev.key === 'Enter') (ev.preventDefault(), ev.stopPropagation(), this.a.accion({ id: 'listo' }));
    });
    return b;
  }

  /** El dedo salió del área, o Esc: lo que se jalaba vuelve a como estaba. */
  soltarAsa(): void {
    const t = this.arrastre;
    if (!t) return;
    this.arrastre = null;
    this.a.asa('cancelar', t.asa, 0, 0);
  }

  // — En la escena —

  /** La escena rehízo sus piezas: la vista previa se vuelve a poner. */
  olvidarPrevia(): void {
    this.malla = null;
    this.firmaLineas = '';
  }

  mostrarPrevia(p: PiezaColocada | null): void {
    const malla = this.visible ? (p?.malla ?? null) : null;
    if (malla === this.malla) return;
    this.malla = malla;
    this.dibujo.mostrarPrevia(p && malla ? [{ pieza: p, malla }] : null);
    for (const l of this.bordes.splice(0)) l.visible = true;
    if (p && malla) (this.ocultarBordes(p.uid), this.soloCantos(p.uid));
  }

  /** De la vista previa, solo los cantos, como se verá aplicada: las aristas de una cara plana no dicen nada. */
  private soloCantos(uid: Uid): void {
    this.escena.scene.traverse((o) => {
      if (o.userData.previa !== uid) return;
      for (const l of o.parent?.children ?? []) {
        if (l.type !== 'LineSegments') continue;
        const lineas = l as LineSegments;
        lineas.geometry.dispose();
        lineas.geometry = new EdgesGeometry((o as Mesh).geometry, GRADOS_CANTO);
      }
    });
  }

  /** Los bordes de la forma de antes van sueltos, al lado de su pieza: se esconden con ella. */
  private ocultarBordes(uid: Uid): void {
    // Y los vértices y aristas para moldear, que serían los de antes.
    const sub = this.escena.scene.getObjectByName('subelementos');
    if (sub?.visible) ((sub.visible = false), this.bordes.push(sub));
    this.escena.scene.traverse((o) => {
      if ((o.userData as { uid?: Uid }).uid !== uid || !(o as Mesh).isMesh) return;
      for (const l of o.parent?.children ?? []) {
        if (l.type !== 'LineSegments' || !l.visible || !l.position.equals(o.position) || !l.quaternion.equals(o.quaternion)) continue;
        l.visible = false;
        this.bordes.push(l);
      }
    });
  }

  private vaciarGrupo(): void {
    for (const x of [...this.grupo.children]) {
      this.grupo.remove(x);
      x.traverse((o) => {
        const m = o as Mesh;
        // La geometría de un fantasma es la de su pieza, que sigue en la escena.
        if (!o.userData.prestada) m.geometry?.dispose();
        (m.material as { dispose?: () => void } | undefined)?.dispose?.();
      });
    }
  }

  private pintarLineas(s: EscenaOperar): void {
    const firma = this.visible ? JSON.stringify([s.lineas, s.ejes, s.fantasmas]) : '';
    if (firma === this.firmaLineas) return;
    this.firmaLineas = firma;
    this.vaciarGrupo();
    if (!this.visible) return;
    const color = { accent: token('--accent'), herramienta: token('--forma-herramienta'), linea: token('--line-strong') };
    const contorno = token('--world-outline');
    const poner = (o: Object3D, orden: number) => ((o.renderOrder = orden), this.grupo.add(o));
    const linea = (seg: number[], c: Color, ancho: number, rayas = 0) => {
      if (seg.length < 6) return;
      const una = (col: Color, w: number, orden: number) => {
        const l = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), new LineMaterial({ color: col.getHex(), linewidth: w, worldUnits: false, depthTest: false, depthWrite: false, transparent: true, ...(rayas ? { dashed: true, dashSize: rayas, gapSize: rayas } : {}) }));
        if (rayas) l.computeLineDistances();
        poner(l, orden);
      };
      if (!rayas) una(contorno, ancho + 2.5, 39);
      una(c, ancho, 40);
    };
    for (const l of s.lineas) {
      linea(l.segM, color[l.color], l.ancho, l.rayas ? 0.02 : 0);
      if (l.rellenoM?.length) {
        const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(l.rellenoM, 3));
        poner(new Mesh(g, new MeshBasicMaterial({ color: color[l.color], transparent: true, opacity: 0.22, side: DoubleSide, depthWrite: false })), 38);
      }
    }
    for (const x of s.ejes) linea([...x.aM, ...x.bM], x.elegido ? color.accent : color.linea, x.elegido ? 3 : 2, 0.02);
    if (s.fantasmas) this.pintarFantasmas(s.fantasmas, color);
  }

  private pintarFantasmas(f: NonNullable<EscenaOperar['fantasmas']>, color: Record<LineaOperar['color'], Color>): void {
    const mallas: Mesh[] = [];
    this.escena.scene.traverse((o) => {
      if (f.uids.includes((o.userData as { uid?: Uid }).uid ?? '') && (o as Mesh).isMesh) mallas.push(o as Mesh);
    });
    const malo = token('--ghost-invalid');
    for (const c of f.copias) {
      if (c.estado === 'original') continue;
      const g = new Group();
      const [a, b, d, e, h, i, j, k, l] = c.giro as [number, number, number, number, number, number, number, number, number];
      g.applyMatrix4(new Matrix4().set(a, b, d, c.moverM[0], e, h, i, c.moverM[1], j, k, l, c.moverM[2], 0, 0, 0, 1));
      for (const m of mallas) {
        const suyo = (m.userData.colorBase as Color | undefined) ?? color.herramienta;
        const mat =
          c.estado === 'puesta'
            ? new MeshToonMaterial({ color: suyo, transparent: true, opacity: 0.85, side: DoubleSide })
            : new MeshBasicMaterial({ color: c.estado === 'choca' ? malo : color.linea, wireframe: c.estado === 'saltada', transparent: true, opacity: c.estado === 'choca' ? 0.4 : 0.35, depthWrite: false, side: DoubleSide });
        const x = new Mesh(m.geometry, mat);
        x.userData.prestada = true;
        x.position.copy(m.position);
        x.quaternion.copy(m.quaternion);
        x.scale.copy(m.scale);
        g.add(x);
      }
      this.grupo.add(g);
    }
  }

  /** El eje que se puede elegir bajo ese punto de la pantalla, o null. */
  ejeEn(x: number, y: number): string | null {
    let mejor: { id: string; d: number } | null = null;
    for (const e of this.escena3?.ejes ?? []) {
      const [a, b] = [this.escena.aPantalla(e.aM), this.escena.aPantalla(e.bM)];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
      if (d <= TOQUE_EJE_PX && (!mejor || d < mejor.d)) mejor = { id: e.id, d };
    }
    return mejor && !this.escena3!.ejes.find((e) => e.id === mejor!.id)!.elegido ? mejor.id : null;
  }

  /** El toque que se acaba de usar no elige nada ni deja la cámara tomada. */
  quitarToque(): void {
    const { id, tipo } = this.ultimoPuntero;
    this.escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, pointerType: tipo, isPrimary: true, bubbles: true, cancelable: true }));
  }

  // — Por cuadro —

  private readonly cuadro = (): void => {
    this.reloj = this.escena3 ? requestAnimationFrame(this.cuadro) : 0;
    if (!this.escena3) return;
    const visible = this.raiz.dataset.modo !== 'manejo';
    if (visible !== this.visible) {
      this.visible = visible;
      this.olvidarPrevia();
      if (!visible) this.soltarAsa();
      this.mostrarPrevia(this.escena3.previa);
      if (!visible) (this.dibujo.mostrarPrevia(null), this.escena.ocultarBotonesDe([]));
      this.pintarLineas(this.escena3);
    }
    if (!visible) return;
    this.a.cuadro();
    if (!this.escena3) return;
    // Los botones de encajar de la pieza taparían lo que se está haciendo («Dibujar» los devuelve al cerrarse, un cuadro después).
    const { previa } = this.escena3;
    this.escena.ocultarBotonesDe(previa ? [previa.uid] : []);
    this.colocar();
  };

  private colocar(): void {
    const s = this.escena3!;
    const llevar = (b: HTMLElement, q: { x: number; y: number }) => (b.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -50%)`);
    // Dentro de lo que se ve: un asa que se fue con la cámara no queda bajo el borde.
    const caja = this.raiz.getBoundingClientRect();
    const enCaja = (q: { x: number; y: number }) => ({ x: q.x - caja.left, y: q.y - caja.top });
    let activa: { texto: string; x: number; y: number } | null = null;
    for (const x of s.asas) {
      const b = this.asas.get(x.id);
      if (!b) continue;
      const q = enCaja(this.escena.aPantalla(x.enM));
      if (x.hacia) {
        const h = enCaja(this.escena.aPantalla(x.hacia));
        const g = Math.atan2(h.y - q.y, h.x - q.x);
        if (x.icono === 'ancho') (b.firstElementChild as SVGElement).style.transform = `rotate(${((g * 180) / Math.PI).toFixed(0)}deg)`;
        // Corrida hacia donde se jala, para no tapar lo que mide ni el número de la copia.
        q.x += Math.cos(g) * 40;
        q.y += Math.sin(g) * 40;
      }
      llevar(b, q);
      if (x.activa) activa = { texto: x.etiqueta, ...q };
    }
    s.copias.forEach((c, i) => llevar(this.copias[i]!, enCaja(this.escena.aPantalla(c.enM))));
    this.etiqueta.hidden = !activa;
    if (activa) {
      this.etiqueta.textContent = activa.texto;
      llevar(this.etiqueta, { x: activa.x, y: activa.y - 48 });
    }
    // El nombre del eje elegido, en su punta de arriba.
    const eje = s.ejes.find((e) => e.elegido);
    this.nombreEje.hidden = !eje;
    if (eje) {
      const [a, b] = [eje.aM, eje.bM].map((q) => enCaja(this.escena.aPantalla(q))) as [{ x: number; y: number }, { x: number; y: number }];
      this.nombreEje.textContent = `Eje: ${eje.nombre.toLowerCase()}`;
      const arriba = a.y < b.y ? a : b;
      llevar(this.nombreEje, { x: arriba.x, y: arriba.y - 14 });
    }
    this.ponerBarra();
  }

  /** La barra va al centro de lo que dejan libre la paleta y el panel, y encima de la paleta si está abajo. */
  private ponerBarra(): void {
    const [w, h] = [window.innerWidth, window.innerHeight];
    const c = (x: Element | null) => {
      const r = x?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? r : null;
    };
    const paleta = c(this.raiz.querySelector('.bl-paleta'));
    const panel = c(this.panel);
    const deLado = !!panel && panel.width < w * 0.7;
    const izq = paleta && paleta.width < w * 0.5 ? paleta.right : 0;
    const abajo = Math.max(0, paleta && paleta.width >= w * 0.5 ? h - paleta.top : 0, panel && !deLado ? h - panel.top : 0);
    const texto = `--op-izq:${Math.round(izq)}px;--op-der:${Math.round(deLado ? w - panel!.left : 0)}px;--op-abajo:${Math.round(abajo)}px`;
    if (this.barra.style.cssText.replace(/\s/g, '') !== `${texto};`) this.barra.style.cssText = texto;
  }

  cerrar(): void {
    this.escena3 = null;
    this.arrastre = null;
    this.malla = null;
    this.firmaPanel = this.firmaBarra = this.firmaLineas = '';
    delete this.raiz.dataset.operando;
    const con = document.activeElement;
    if (con && [this.panel, this.barra, this.capa].some((x) => x.contains(con))) document.getElementById('bl-lienzo')?.focus({ preventScroll: true });
    for (const x of [this.panel, this.barra, this.capa]) x.hidden = true;
    for (const b of this.asas.values()) b.remove();
    this.asas.clear();
    for (const b of this.copias.splice(0)) b.remove();
    this.dibujo.limpiar();
    for (const l of this.bordes.splice(0)) l.visible = true;
    this.escena.ocultarBotonesDe([]);
    this.vaciarGrupo();
  }
}
