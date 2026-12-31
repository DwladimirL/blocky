// Nodo `relaciones-posicion` (F22, contrato visual `RelacionesPosicion.md` v1.1): lo que se ve de «Relacionar»: la barra de sus tres momentos (`.bl-relacionar`), lo tocado pintado en la
// escena con su disco «1» o «2» (`.bl-marca-toque`), la placa de lo que se movió a mano y el cuerpo de la sección «Relaciones» del panel. Aquí solo se dibuja y se avisa qué se tocó: lo
// decide `src/editor/relacionar.ts` y lo engancha `src/arranque/relacionar.ts`. Los nombres de las piezas los escribe quien juega: van siempre con `textContent`.
import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { EstadoRelacion, TipoRelacion } from '../contratos/relaciones';
import type { ReferenciaPuesta } from '../relaciones/referencia';
import './relacionar.css';

const nuevo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string, texto?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta);
  e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};
function boton(texto: string, prueba: string, alTocar: () => void, clase = 'bl-boton'): HTMLButtonElement {
  const b = nuevo('button', clase, texto);
  b.type = 'button';
  b.dataset.prueba = prueba;
  b.addEventListener('click', alTocar);
  return b;
}
const svg = (d: string): string => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** El dibujo de cada tipo. */
export const ICONO_RELACION: Record<TipoRelacion, string> = {
  concentrica: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>'),
  coincidente: svg('<path d="M4 4h16v7H4zM4 13h16v7H4z"/>'),
  distancia: svg('<path d="M4 3v18M20 3v18M7 12h10M9.5 9.5 7 12l2.5 2.5M14.5 9.5 17 12l-2.5 2.5"/>'),
  paralela: svg('<path d="M9 3 4 21M20 3l-5 18"/>'),
  angulo: svg('<path d="M4 20h16M4 20 16 5M12 20a8 8 0 0 0-3-6.3"/>'),
};

// — La barra —

export interface VistaRelacionar {
  paso: 1 | 2 | 'ver';
  /** Lo tocado, en palabras; null: todavía no. */
  primera: string | null;
  segunda: string | null;
  /** Con «Tocar otra» de una relación perdida: qué se está arreglando. */
  arregla: string | null;
  tipos: { tipo: TipoRelacion; nombre: string }[];
  tipo: TipoRelacion | null;
  medida: { valor: number; unidad: 'mm' | '°'; paso: number; max: number } | null;
  /** Lo que queda libre, o en qué se mete. */
  nota: { texto: string; mal: boolean } | null;
  motivo: { cual: 'choca' | 'quietas' | 'unidas'; texto: string; apagar: boolean } | null;
  hayAtras: boolean;
  puedeGuardar: boolean;
}

export interface AccionesRelacionar {
  tipo(t: TipoRelacion): void;
  medida(valor: number): void;
  voltear(): void;
  atras(): void;
  apagarOtra(): void;
  cancelar(): void;
  guardar(): void;
  listo(): void;
}

export class BarraRelacionar {
  readonly el = nuevo('div', 'bl-relacionar');
  private readonly pasos: HTMLElement[];
  private readonly motivo = nuevo('p', 'bl-relacionar__motivo');
  private readonly tipos = nuevo('div', 'bl-relacionar__tipos');
  private readonly valor = nuevo('div', 'bl-relacionar__valor');
  private readonly campo = nuevo('input', 'bl-relacionar__campo');
  private readonly unidad = nuevo('span', 'bl-relacionar__unidad');
  private readonly nota = nuevo('p', 'bl-relacionar__nota');
  private readonly voltear: HTMLButtonElement;
  private readonly apagar: HTMLButtonElement;
  private readonly atras: HTMLButtonElement;
  private readonly cancelar: HTMLButtonElement;
  private readonly listo: HTMLButtonElement;
  private readonly guardar: HTMLButtonElement;
  private medida: VistaRelacionar['medida'] = null;
  private firmaTipos = '';

  constructor(raiz: HTMLElement, private readonly acciones: AccionesRelacionar) {
    this.el.hidden = true;
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', 'Relacionar');
    this.pasos = [1, 2].map((n) => {
      const p = nuevo('div', 'bl-relacionar__paso');
      const textos = nuevo('span', 'bl-relacionar__texto');
      p.append(nuevo('b', 'bl-relacionar__n', String(n)), textos);
      p.dataset.n = String(n);
      return p;
    });
    const fila1 = nuevo('div', 'bl-relacionar__pasos');
    fila1.setAttribute('aria-live', 'polite');
    fila1.append(...this.pasos);
    this.motivo.setAttribute('role', 'alert');
    this.tipos.setAttribute('role', 'radiogroup');
    this.tipos.setAttribute('aria-label', 'Cómo se relacionan');
    this.nota.setAttribute('role', 'status');
    this.valor.setAttribute('role', 'group');
    this.valor.append(this.mover('−', -1), this.campo, this.unidad, this.mover('＋', 1));
    this.campo.type = 'text';
    this.campo.inputMode = 'decimal';
    this.campo.enterKeyHint = 'done';
    this.campo.autocomplete = 'off';
    this.campo.dataset.prueba = 'relacionar-campo';
    this.campo.addEventListener('change', () => this.leerCampo());
    this.voltear = boton('Voltear', 'relacionar-voltear', () => acciones.voltear());
    this.apagar = boton('Apagar la otra', 'relacionar-apagar', () => acciones.apagarOtra());
    this.atras = boton('Lo de atrás', 'relacionar-atras', () => acciones.atras());
    this.cancelar = boton('Cancelar', 'relacionar-cancelar', () => acciones.cancelar());
    this.cancelar.title = 'Cancelar (Esc)';
    this.listo = boton('Listo', 'relacionar-listo', () => acciones.listo());
    this.listo.title = 'Cerrar «Relacionar» (Esc)';
    this.guardar = boton('Guardar relación', 'relacionar-guardar', () => acciones.guardar(), 'bl-boton bl-boton--primario bl-relacionar__guardar');
    this.guardar.title = 'Guardar (Intro)';
    const mandos = nuevo('div', 'bl-relacionar__fila');
    mandos.append(this.voltear, this.apagar, this.atras, this.cancelar, this.listo, this.guardar);
    const tipoYMedida = nuevo('div', 'bl-relacionar__fila');
    tipoYMedida.append(this.tipos, this.valor);
    this.el.append(fila1, this.motivo, tipoYMedida, this.nota, mandos);
    raiz.append(this.el);
  }

  private mover(texto: string, signo: 1 | -1): HTMLButtonElement {
    const b = boton(texto, signo > 0 ? 'relacionar-mas' : 'relacionar-menos', () => {
      const m = this.medida;
      if (!m) return;
      // Al siguiente paso redondo, venga de donde venga.
      const n = m.valor / m.paso;
      this.acciones.medida(limitar((signo > 0 ? Math.floor(n + 1e-6) + 1 : Math.ceil(n - 1e-6) - 1) * m.paso, m.max));
    });
    b.setAttribute('aria-label', signo > 0 ? 'Más' : 'Menos');
    return b;
  }

  private leerCampo(): void {
    const n = Number(this.campo.value.trim().replace(',', '.'));
    if (this.medida && this.campo.value.trim() !== '' && Number.isFinite(n)) this.acciones.medida(limitar(n, this.medida.max));
    this.escribirCampo();
  }
  private escribirCampo(): void {
    if (this.medida) this.campo.value = String(Math.round(this.medida.valor * 10) / 10).replace('.', ',');
  }

  mostrar(v: VistaRelacionar | null): void {
    const estaba = !this.el.hidden;
    this.el.hidden = !v;
    if (!v) return;
    this.el.dataset.paso = String(v.paso);
    if (v.motivo) this.el.dataset.motivo = v.motivo.cual;
    else delete this.el.dataset.motivo;
    const textos = [v.primera ?? 'Toca la pieza que se mueve', v.segunda ?? (v.arregla ? `Toca otra cosa para «${v.arregla}»` : 'Toca a dónde va')];
    this.pasos.forEach((p, i) => {
      p.dataset.estado = [v.primera, v.segunda][i] ? 'hecho' : v.paso === i + 1 ? 'ahora' : 'falta';
      const t = p.querySelector('.bl-relacionar__texto')!;
      if (t.textContent !== textos[i]) t.textContent = textos[i]!;
    });
    poner(this.motivo, v.motivo?.texto);
    const firma = v.tipos.map((t) => t.nombre).join('|');
    if (firma !== this.firmaTipos) {
      this.firmaTipos = firma;
      this.tipos.replaceChildren(
        ...v.tipos.map(({ tipo, nombre }) => {
          const b = boton('', `relacionar-tipo-${tipo}`, () => this.acciones.tipo(tipo), 'bl-relacionar__tipo');
          b.setAttribute('role', 'radio');
          b.dataset.tipo = tipo;
          b.innerHTML = ICONO_RELACION[tipo];
          b.append(nuevo('span', '', nombre));
          return b;
        }),
      );
    }
    this.tipos.hidden = v.paso !== 'ver';
    for (const b of this.tipos.querySelectorAll<HTMLElement>('[role=radio]')) {
      const si = b.dataset.tipo === v.tipo;
      b.setAttribute('aria-checked', String(si));
      b.tabIndex = si ? 0 : -1;
    }
    this.medida = v.medida;
    this.valor.hidden = !v.medida;
    if (v.medida) {
      this.valor.setAttribute('aria-label', v.medida.unidad === 'mm' ? 'Distancia, en mm' : 'Ángulo, en grados');
      this.campo.setAttribute('aria-label', v.medida.unidad === 'mm' ? 'Distancia, en mm' : 'Ángulo, en grados');
      this.unidad.textContent = v.medida.unidad;
      this.escribirCampo();
    }
    poner(this.nota, v.nota?.texto);
    this.nota.toggleAttribute('data-mal', !!v.nota?.mal);
    this.voltear.hidden = !v.puedeGuardar;
    this.apagar.hidden = !v.motivo?.apagar;
    this.atras.hidden = !v.hayAtras;
    this.cancelar.hidden = !v.primera;
    this.listo.hidden = !!v.primera;
    this.guardar.hidden = !v.puedeGuardar;
    if (!estaba) this.el.scrollTop = 0;
  }

  /** El tipo elegido toma el foco: las flechas cambian de tipo y Tab sigue a los demás mandos. */
  enfocarTipo(): void {
    this.tipos.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }
  /** El tipo que sigue al que tiene el foco; null si el foco no está en los tipos. */
  tipoVecino(hacia: 1 | -1): TipoRelacion | null {
    const l = [...this.tipos.querySelectorAll<HTMLElement>('[role=radio]')];
    const i = l.indexOf(document.activeElement as HTMLElement);
    return i < 0 ? null : (l[(i + hacia + l.length) % l.length]!.dataset.tipo as TipoRelacion);
  }
}
const limitar = (x: number, max: number): number => Math.min(max, Math.max(0, x));
function poner(e: HTMLElement, texto: string | undefined): void {
  e.hidden = !texto;
  if (e.textContent !== (texto ?? '')) e.textContent = texto ?? '';
}

// — Lo tocado, en la escena —

const token = (nombre: string, porDefecto: string): Color => new Color(getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || porDefecto);
/** De quién es cada marca. */
const COLOR_DE: Record<1 | 2, [string, string]> = { 1: ['--accent', '#f2b705'], 2: ['--forma-herramienta', '#2f8fb0'] };
/** Dos discos más juntos que esto se separan, en px. */
const DISCO_PX = 30;

interface Marca {
  grupo: Group;
  disco: HTMLElement;
  /** Dónde va el disco, donde se tocó. */
  punto: Vector3;
}

export class MarcasToque {
  private readonly marcas = new Map<1 | 2, Marca>();
  private readonly capa = nuevo('div', 'bl-marcas-toque');

  constructor(private readonly escena: Scene, raiz: HTMLElement) {
    this.capa.setAttribute('aria-hidden', 'true');
    raiz.append(this.capa);
  }

  /** Pinta entera la cara o el costado redondo, con su eje a rayas. `tentativa`: todavía no se eligió (Tab). null la quita. */
  poner(n: 1 | 2, t: ReferenciaPuesta | null, tentativa = false): void {
    const antes = this.marcas.get(n);
    if (antes) {
      antes.grupo.removeFromParent();
      antes.grupo.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        (o.material as MeshBasicMaterial | LineMaterial).dispose();
      });
      antes.disco.remove();
      this.marcas.delete(n);
    }
    if (!t) return;
    const grupo = new Group();
    grupo.name = `bl-marca-${n}`;
    const color = token(...COLOR_DE[n]);
    // Se ve también a través de lo que la tapa: lo tocado puede estar adentro.
    const relleno = new MeshBasicMaterial({ color, transparent: true, opacity: tentativa ? 0.35 : 0.6, side: DoubleSide, depthTest: false, depthWrite: false });
    if (t.clase === 'cara' && t.tris) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(t.tris.flatMap((x) => [x.a, x.b, x.c].flatMap((v) => v.toArray())), 3));
      grupo.add(new Mesh(geo, relleno));
    } else if (t.direccion && t.radioM) {
      const largo = t.largoM ?? t.radioM;
      const costado = new Mesh(new CylinderGeometry(t.radioM, t.radioM, largo, 32, 1, true), relleno);
      costado.position.copy(t.punto);
      costado.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), t.direccion);
      const alcance = largo / 2 + Math.max(t.radioM * 1.5, 0.02);
      const [a, b] = [-alcance, alcance].map((s) => t.punto.clone().addScaledVector(t.direccion!, s)) as [Vector3, Vector3];
      const linea = new LineSegmentsGeometry().setPositions([...a.toArray(), ...b.toArray()]);
      const raya = alcance / 8;
      const eje = new LineSegments2(linea, new LineMaterial({ color, linewidth: 2.5, dashed: true, dashSize: raya, gapSize: raya * 0.6, depthTest: false, transparent: true }));
      eje.computeLineDistances();
      grupo.add(costado, eje);
    }
    grupo.traverse((o) => (o.renderOrder = 38 + n));
    this.escena.add(grupo);
    const disco = nuevo('div', 'bl-marca-toque', String(n));
    disco.dataset.n = String(n);
    disco.toggleAttribute('data-tentativa', tentativa);
    this.capa.append(disco);
    this.marcas.set(n, { grupo, disco, punto: (t.toque ?? t.punto).clone() });
  }

  /** La marca va con su pieza: `giro` y `corre` llevan el vehículo de antes al de ahora. */
  mover(n: 1 | 2, giro: Quaternion, corre: Vector3): void {
    const m = this.marcas.get(n);
    if (!m) return;
    m.grupo.quaternion.copy(giro);
    m.grupo.position.copy(corre);
  }

  /** Los discos siguen a la cámara. */
  cuadro(aPantalla: (p: Vector3) => { x: number; y: number }): void {
    let antes: { x: number; y: number } | null = null;
    for (const [, m] of [...this.marcas].sort(([a], [b]) => a - b)) {
      const p = aPantalla(m.punto.clone().applyQuaternion(m.grupo.quaternion).add(m.grupo.position));
      // Acomodadas, las dos caen en el mismo sitio: la segunda se corre a un lado.
      if (antes && Math.hypot(p.x - antes.x, p.y - antes.y) < DISCO_PX) p.x = antes.x + DISCO_PX;
      m.disco.style.transform = `translate(-50%, -50%) translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      antes = p;
    }
  }
}

// — La placa de lo que se movió a mano —

export class PlacaMovida {
  private readonly el = nuevo('div', 'bl-relacionar-movida');
  private readonly texto = nuevo('span', 'bl-relacionar-movida__texto');

  constructor(raiz: HTMLElement, acciones: { volver(): void; apagar(): void; dejar(): void }) {
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    const cerrar = boton('✕', 'movida-dejar', acciones.dejar);
    cerrar.setAttribute('aria-label', 'Dejarla así por ahora');
    this.el.append(this.texto, boton('Volver a su sitio', 'movida-volver', acciones.volver, 'bl-boton bl-boton--primario'), boton('Apagar la relación', 'movida-apagar', acciones.apagar), cerrar);
    raiz.append(this.el);
  }
  mostrar(texto: string | null, varias = false): void {
    this.el.hidden = !texto;
    if (!texto) return;
    this.texto.textContent = texto;
    this.el.querySelector<HTMLElement>('[data-prueba="movida-apagar"]')!.textContent = varias ? 'Apagar las relaciones' : 'Apagar la relación';
  }
}

// — La sección «Relaciones» —

export interface FilaRelacion {
  id: string;
  tipo: TipoRelacion;
  estado: EstadoRelacion;
  /** «Mismo eje», «A distancia · 40 mm». */
  nombre: string;
  /** Las dos cosas tocadas. */
  tocadas: string;
}
export interface VistaSeccion {
  libertad: { nivel: 'bien' | 'falta'; texto: string } | null;
  filas: FilaRelacion[];
  /** Por qué no se puede relacionar ahora; null: sí. */
  impedida: string | null;
  unir: boolean;
}
export interface AccionesSeccion {
  relacionar(): void;
  encender(id: string, si: boolean): void;
  quitar(id: string): void;
  tocarOtra(id: string): void;
  volver(id: string): void;
  unirAqui(): void;
}

export function pintarSeccionRelaciones(cuerpo: HTMLElement, v: VistaSeccion, acciones: AccionesSeccion): void {
  const partes: HTMLElement[] = [];
  if (v.libertad) {
    const p = nuevo('p', 'bl-libertad', v.libertad.texto);
    p.dataset.nivel = v.libertad.nivel;
    partes.push(p);
  }
  if (v.filas.length) {
    const lista = nuevo('ul', 'bl-relaciones');
    lista.append(...v.filas.map((f) => fila(f, acciones)));
    partes.push(lista);
  }
  const relacionar = boton('Relacionar', 'seccion-relacionar', acciones.relacionar, 'bl-boton bl-relaciones__abrir');
  relacionar.title = 'Relacionar (Mayús + X)';
  relacionar.disabled = v.impedida !== null;
  partes.push(relacionar);
  if (v.impedida) partes.push(nuevo('p', 'bl-relaciones__nota', v.impedida));
  if (v.unir) {
    const probar = nuevo('div', 'bl-al-probar');
    probar.dataset.prueba = 'al-probar';
    probar.append(nuevo('h3', 'bl-al-probar__titulo', 'Al probar'), nuevo('p', 'bl-relaciones__nota', 'La relación solo la acomoda. Sin unirla, se suelta al probar.'), boton('Unir aquí', 'unir-aqui', acciones.unirAqui, 'bl-boton bl-boton--primario'));
    partes.push(probar);
  }
  cuerpo.replaceChildren(...partes);
}

function fila(f: FilaRelacion, acciones: AccionesSeccion): HTMLElement {
  const li = nuevo('li', 'bl-relacion');
  li.dataset.estado = f.estado;
  li.dataset.id = f.id;
  const icono = nuevo('span', 'bl-relacion__icono');
  icono.innerHTML = ICONO_RELACION[f.tipo];
  const textos = nuevo('span', 'bl-relacion__textos');
  const nombre = nuevo('b', 'bl-relacion__nombre', f.nombre);
  textos.append(nombre, nuevo('small', 'bl-relacion__tocadas', f.tocadas));
  const estado = { cumple: '', apagada: 'apagada', perdida: 'perdida', choca: 'movida' }[f.estado];
  if (estado) nombre.after(nuevo('span', 'bl-relacion__estado', estado));
  const encendida = f.estado !== 'apagada';
  const interruptor = boton('', 'relacion-interruptor', () => acciones.encender(f.id, !encendida), 'bl-relacion__interruptor');
  interruptor.setAttribute('role', 'switch');
  interruptor.setAttribute('aria-checked', String(encendida));
  interruptor.setAttribute('aria-label', `${f.nombre}: ${encendida ? 'apagarla' : 'encenderla'}`);
  interruptor.append(nuevo('i', ''));
  const quitar = boton('✕', 'relacion-quitar', () => acciones.quitar(f.id), 'bl-boton bl-relacion__quitar');
  quitar.setAttribute('aria-label', `Quitar ${f.nombre}`);
  li.append(icono, textos, interruptor, quitar);
  if (f.estado === 'perdida' || f.estado === 'choca') {
    const arreglo = nuevo('div', 'bl-relacion__arreglo');
    if (f.estado === 'perdida') arreglo.append(nuevo('span', '', 'Ya no está la cara que usaba'), boton('Tocar otra', 'relacion-tocar-otra', () => acciones.tocarOtra(f.id)));
    else arreglo.append(nuevo('span', '', 'La pieza ya no está donde pide'), boton('Volver a su sitio', 'relacion-volver', () => acciones.volver(f.id)));
    li.append(arreglo);
  }
  return li;
}
