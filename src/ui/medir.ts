// Nodo `medir-revisar` (F22, D-197, `MedirYChoques.md` MD1–MD3): la barra «Medir», sus etiquetas sobre la escena y lo tocado pintado encima. Las cuentas son de `src/medir/medir.ts`;
// aquí solo se dicen y se dibujan. Lo engancha `src/arranque/medir.ts`.
import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { SeccionInspector } from '../contratos/inspector';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { conArticulo, nombreCortoDe, nombreDeCara, nombreDeConector } from '../editor/conectores/nombres';
import { conectoresPuestos } from '../editor/conectores/puestos';
import type { TrianguloVehiculo } from '../editor/encaje-superficie';
import { masaDeGrupo } from '../medir/masa';
import { cifrasDeMedida, cifrasDeReferencia, type Medida } from '../medir/medir';
import type { ReferenciaPuesta } from '../relaciones/referencia';
import { conMasaDeTransmision } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { vehiculoUnido } from '../vehiculo/unido';
import { escapar, formatear } from './cifras';
import { htmlFila } from './inspector/filas';
import './medir.css';

// — Los textos (puros) —

const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** «150,9 mm», «90°», «Ø 20 mm»: sin decimales de más (20,0 se lee 20). */
export function textoCifra(c: Cifra): string {
  const [entero, decimal] = formatear(c.valor === null ? null : Math.abs(c.valor) < 0.05 ? 0 : c.valor, c.decimales).split(',');
  const n = decimal && /[^0]/.test(decimal) ? `${entero},${decimal}` : entero!;
  return `${c.nombre === 'Diámetro' ? 'Ø ' : ''}${n}${c.unidad === '°' ? '' : ' '}${c.unidad}`;
}

/** Cómo se llama lo tocado: «Cara de arriba del Bloque», «Agujero 4 de la Viga chica», «Eje de la Rueda», «Borde de la Cuña». */
export function nombreDeReferencia(grafo: GrafoVehiculo, def: BuscarDef, r: ReferenciaPuesta): string {
  const p = grafo.piezas.find((x) => x.uid === r.ref.pieza);
  const d = p && def(p.tipo);
  if (!p || !d) return 'Una pieza que ya no está';
  const de = conArticulo(nombreCortoDe(grafo, def, p.uid), true);
  if (r.clase === 'cara') return mayuscula(nombreDeCara(grafo, def, { pieza: p.uid, normal: r.direccion! } as Parameters<typeof nombreDeCara>[2]).replace(/^cara de (izquierda|derecha)/, 'cara $1'));
  if (r.clase !== 'eje') return `${r.clase === 'arista' ? 'Borde' : 'Esquina'} ${de}`;
  const suyo = r.ref.conector !== undefined && conectoresPuestos(d, p).pasantes.find((c) => c.id === r.ref.conector);
  if (!suyo) return `${r.hueco ? 'Agujero' : 'Redondo'} ${de}`;
  // El de una pieza que es toda ella un eje: «Eje chico», no «eje del Eje chico».
  if ((suyo.clase === 'eje' || suyo.clase === 'pasador') && nombreCortoDe(grafo, def, p.uid).toLowerCase().startsWith(suyo.clase)) return nombreCortoDe(grafo, def, p.uid);
  return mayuscula(nombreDeConector(grafo, def, suyo));
}

export interface LoQueDice {
  /** La medida grande: «Ø 20 mm», «150,9 mm · 90°». Vacía en una esquina. */
  grande: string;
  /** Lo de abajo: cómo se midió y las partes, o el largo de lo tocado. */
  detalle: string;
  /** Qué sube o baja esa medida, para el lector de pantalla y el ratón. */
  queLaMueve: string;
}

/** De una sola cosa: el diámetro de un redondo, el largo de un borde, el tamaño de una cara. */
export function dichoDeUna(r: ReferenciaPuesta): LoQueDice {
  const [primera, ...otras] = cifrasDeReferencia(r);
  if (!primera) return { grande: '', detalle: 'Una esquina no mide nada sola. Toca otra cosa.', queLaMueve: '' };
  const nombre = primera.nombre === 'Diámetro' ? '' : `${primera.nombre}. `;
  return { grande: textoCifra(primera), detalle: `${r.aproximada ? 'Aproximado. ' : ''}${nombre}${otras.map((c) => `${c.nombre} ${textoCifra(c)}. `).join('')}Toca otra cosa para medir entre las dos.`, queLaMueve: primera.queLaMueve };
}

/** Entre dos: la distancia con su ángulo y, abajo, cómo se midió y sus tres partes. */
export function dichoDeDos(m: Medida): LoQueDice {
  const [distancia, angulo, ...partes] = cifrasDeMedida(m) as [Cifra, Cifra, ...Cifra[]];
  const [ancho, alto, fondo] = partes.map((c) => textoCifra({ ...c, unidad: '' }).trim());
  const sinAngulo = angulo.valor === null ? ` Sin ángulo: ${angulo.motivo}.` : '';
  return {
    grande: angulo.valor === null ? textoCifra(distancia) : `${textoCifra(distancia)} · ${textoCifra(angulo)}`,
    detalle: `${m.aproximada ? 'Aproximado. ' : ''}${distancia.nombre}. Ancho ${ancho}, alto ${alto}, fondo ${fondo} mm.${sinAngulo}`,
    queLaMueve: distancia.queLaMueve,
  };
}

// — La barra —

export const nuevo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string, texto?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta);
  e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};
export function boton(texto: string, prueba: string, alTocar: () => void, primario = false): HTMLButtonElement {
  const b = nuevo('button', `bl-boton${primario ? ' bl-boton--primario' : ''}`, texto);
  b.type = 'button';
  b.dataset.prueba = prueba;
  b.addEventListener('click', alTocar);
  return b;
}

export interface VistaMedir {
  /** Lo tocado, con su nombre: ninguno, uno o dos. */
  tocadas: readonly string[];
  dice: LoQueDice | null;
  /** Lo que se eligió se dibuja con una forma parecida, no con la suya. */
  aproximado: boolean;
  /** Con el teclado: lo que Intro elegiría. */
  candidata: string | null;
}

export class BarraMedir {
  readonly caja = nuevo('section', 'bl-medir');
  private readonly fichas = [1, 2].map((n) => {
    const caja = nuevo('span', 'bl-medir__ficha');
    const nombre = nuevo('span', 'bl-medir__nombre');
    caja.append(nuevo('span', 'bl-medir__n', String(n)), nombre);
    caja.dataset.n = String(n);
    return { caja, nombre };
  });
  private readonly grande = nuevo('b', 'bl-medir__grande');
  private readonly detalle = nuevo('p', 'bl-medir__detalle');
  private readonly tecla = nuevo('p', 'bl-medir__detalle bl-medir__tecla');
  private readonly otra: HTMLButtonElement;

  constructor(raiz: HTMLElement, acciones: { otra(): void; listo(): void }) {
    this.caja.setAttribute('aria-label', 'Medir');
    this.caja.dataset.prueba = 'medir';
    const fila = nuevo('div', 'bl-medir__fichas');
    fila.append(...this.fichas.map((f) => f.caja));
    const dice = nuevo('div', 'bl-medir__dice');
    dice.setAttribute('role', 'status');
    dice.append(fila, this.grande, this.detalle, this.tecla);
    this.otra = boton('Medir otra', 'medir-otra', acciones.otra);
    const botones = nuevo('div', 'bl-medir__botones');
    botones.append(this.otra, boton('Listo', 'medir-listo', acciones.listo, true));
    this.caja.append(dice, botones);
    this.caja.hidden = true;
    raiz.append(this.caja);
  }

  /** null la quita. */
  mostrar(v: VistaMedir | null): void {
    this.caja.hidden = !v;
    if (!v) return void delete this.caja.dataset.paso;
    const n = v.tocadas.length;
    this.caja.dataset.paso = n === 2 ? 'lista' : String(n + 1);
    const pide = ['Toca una cara o un eje', 'Toca otra'];
    this.fichas.forEach(({ caja, nombre }, i) => {
      caja.hidden = i > n;
      caja.dataset.puesta = i < n ? 'si' : 'no';
      nombre.textContent = v.tocadas[i] ?? pide[i]!;
    });
    this.grande.textContent = v.dice?.grande ?? '';
    this.grande.hidden = !v.dice?.grande;
    this.grande.title = v.dice?.queLaMueve ?? '';
    this.detalle.textContent = `${v.aproximado ? 'Aproximado. ' : ''}${v.dice?.detalle ?? ''}`;
    this.detalle.hidden = !this.detalle.textContent;
    this.tecla.textContent = v.candidata ? `Intro elige: ${v.candidata}. Tab pasa a la siguiente.` : '';
    this.tecla.hidden = !v.candidata;
    this.otra.hidden = n === 0;
  }
}

// — Sobre la escena —

const SVG = 'http://www.w3.org/2000/svg';
type EnPantalla = (p: Vector3) => { x: number; y: number } | null;

export interface TrazoMedir {
  a: Vector3;
  b: Vector3;
  clase: 'raya' | 'uno' | 'dos' | 'candidata';
}
export interface EtiquetaEnEscena {
  punto: Vector3;
  texto: string;
  clase: 'medida' | 'uno' | 'dos' | 'choque';
}

/** Las rayas y las etiquetas: HTML y SVG por encima del lienzo, llevados a su punto en cada cuadro. */
export class CapaMedidas {
  private readonly svg = document.createElementNS(SVG, 'svg');
  private lineas: { t: TrazoMedir; borde: SVGLineElement; linea: SVGLineElement }[] = [];
  private etiquetas: { punto: Vector3; el: HTMLElement }[] = [];

  constructor(private readonly raiz: HTMLElement) {
    this.svg.setAttribute('class', 'bl-medida-rayas');
    this.svg.setAttribute('aria-hidden', 'true');
    raiz.append(this.svg);
  }

  poner(trazos: readonly TrazoMedir[], etiquetas: readonly EtiquetaEnEscena[]): void {
    this.svg.replaceChildren();
    this.lineas = trazos.map((t) => {
      const [borde, linea] = ['borde', t.clase].map((c) => {
        const l = document.createElementNS(SVG, 'line');
        l.setAttribute('class', c);
        return l;
      }) as [SVGLineElement, SVGLineElement];
      this.svg.append(borde, linea);
      return { t, borde, linea };
    });
    this.etiquetas.forEach((e) => e.el.remove());
    this.etiquetas = etiquetas.map(({ punto, texto, clase }) => {
      const el = nuevo('div', clase === 'uno' || clase === 'dos' ? 'bl-medida-punto' : 'bl-medida', texto);
      el.dataset.clase = clase;
      // Lo mismo se lee en la barra.
      el.setAttribute('aria-hidden', 'true');
      this.raiz.append(el);
      return { punto, el };
    });
  }

  seguir(aPantalla: EnPantalla): void {
    for (const { t, borde, linea } of this.lineas) {
      const [a, b] = [aPantalla(t.a), aPantalla(t.b)];
      for (const l of [borde, linea]) {
        l.style.display = a && b ? '' : 'none';
        if (a && b) for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) l.setAttribute(k, v.toFixed(1));
      }
    }
    for (const { punto, el } of this.etiquetas) {
      const p = aPantalla(punto);
      el.hidden = !p;
      if (p) el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    }
  }
}

/** Un color de `tokens.css` para la escena. */
export const colorDe = (token: string): Color => new Color(getComputedStyle(document.documentElement).getPropertyValue(token).trim());

/** Pinta encima de las piezas: las caras y los redondos tocados, y la pieza que choca. Se ve a través de todo. */
export class ManchasEnEscena {
  private readonly grupo = new Group();

  constructor(escena: Scene) {
    this.grupo.renderOrder = 900;
    escena.add(this.grupo);
  }

  vaciar(): void {
    for (const m of [...this.grupo.children] as Mesh[]) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
      this.grupo.remove(m);
    }
  }

  private malla(g: BufferGeometry, token: string, opacidad: number): Mesh {
    const m = new Mesh(g, new MeshBasicMaterial({ color: colorDe(token), transparent: true, opacity: opacidad, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false }));
    m.renderOrder = 900;
    m.raycast = () => {};
    this.grupo.add(m);
    return m;
  }

  triangulos(tris: readonly TrianguloVehiculo[], token: string, opacidad = 0.55): void {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(tris.flatMap((t) => [t.a, t.b, t.c].flatMap((v) => v.toArray())), 3));
    this.malla(g, token, opacidad);
  }

  referencia(r: ReferenciaPuesta, token: string, opacidad = 0.55): void {
    if (r.clase === 'cara') return this.triangulos(r.tris!, token, opacidad);
    if (r.clase !== 'eje') return;
    const m = this.malla(new CylinderGeometry(r.radioM!, r.radioM!, r.largoM!, 32), token, opacidad);
    m.position.copy(r.punto);
    m.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), r.direccion!));
  }
}

/** Lo que se dibuja de una línea: el eje de un redondo, un poco más largo que él, o el borde. null en una cara y en una esquina. */
export function trazoDe(r: ReferenciaPuesta, clase: TrazoMedir['clase']): TrazoMedir | null {
  if (r.clase !== 'eje' && r.clase !== 'arista') return null;
  const medio = r.direccion!.clone().multiplyScalar((r.largoM! / 2) * (r.clase === 'eje' ? 1.3 : 1));
  return { a: r.punto.clone().sub(medio), b: r.punto.clone().add(medio), clase };
}

export const vector = (v: Vec3): Vector3 => new Vector3(...v);

// — El centro de masa, en la sección «Pieza» del panel —

/** «30 cm atrás · 5 cm arriba»: hacia dónde queda, de lo que más se aparta a lo que menos. */
function haciaDonde(d: Vec3): string {
  const lados = [['a la izquierda', 'a la derecha'], ['arriba', 'abajo'], ['adelante', 'atrás']] as const;
  return d
    .map((x, i) => ({ cm: Math.round(Math.abs(x) * 100), donde: lados[i]![x > 0 ? 0 : 1] }))
    .filter((x) => x.cm > 0)
    .sort((a, b) => b.cm - a.cm)
    .map((x) => `${formatear(x.cm, 0)} cm ${x.donde}`)
    .join(' · ');
}

/** Dónde está el centro de masa de lo elegido respecto del centro del vehículo (o de todo, si lo elegido está suelto). La masa ya la dice la fila de arriba, con la misma cuenta. */
export function centroDeMasaDe(grafo: Readonly<GrafoVehiculo>, deCatalogo: BuscarDef, elegidas: readonly Uid[], delVehiculo: string): { cifra: Cifra; texto?: string } {
  const { grafo: g, def } = conMasaDeTransmision(grafo as GrafoVehiculo, deCatalogo);
  const suyo = masaDeGrupo(g, def, elegidas);
  const todo = masaDeGrupo(g, def, vehiculoUnido(grafo as GrafoVehiculo, deCatalogo).piezas.map((p) => p.uid));
  const base = { nombre: 'Centro de masa', unidad: '', estimada: false, decimales: 0 };
  if (!suyo.centro || !todo.centro) return { cifra: { ...base, valor: null, motivo: 'eso no pesa nada', queLaMueve: 'Es el punto donde se equilibra.' } };
  const texto = haciaDonde(suyo.centro.map((x, i) => x - todo.centro![i]!) as Vec3);
  return {
    cifra: { ...base, valor: suyo.masaKg, queLaMueve: `Es el punto donde se equilibra, visto desde el centro de masa ${delVehiculo}. Se corre hacia donde pones peso y se aleja de donde lo quitas.` },
    texto: texto || `Justo en el ${delVehiculo}`,
  };
}

/** La sección «Pieza» de siempre, con el centro de masa debajo de lo suyo. */
export const conCentroDeMasa = (pieza: SeccionInspector, def: BuscarDef, delVehiculo: () => string): SeccionInspector => ({
  ...pieza,
  pintar(cuerpo, q) {
    const soltar = pieza.pintar(cuerpo, q);
    const { cifra, texto } = centroDeMasaDe(q.grafo, def, q.elegidas, delVehiculo());
    cuerpo.insertAdjacentHTML('beforeend', htmlFila(cifra, texto && escapar(texto)));
    return soltar;
  },
});
