// Nodo `render-escena` (F17, PA-29, `MotorChico.md` «El bloque cerrado y cómo se ve por dentro»): el motor armado a mano por dentro. El bloque se ve de tres maneras: cerrado
// (macizo, como en el taller), transparente (las paredes al 22 % con su contorno) y en corte (sin la mitad que mira a la cámara, con rayado donde se cortó). Culata y
// volante quedan enteros. Aquí van las mallas de esas vistas, el dibujo con detalle del cigüeñal, la biela y el pistón (su forma en la física es un cilindro o una caja
// que taparía la biela) y las reglas puras de qué vista y qué mitad tocan. No cambia el catálogo ni el grafo: solo lo que se dibuja.
// Todo se crea una vez, al armar la escena: cambiar de vista o de mitad solo enciende y apaga mallas.
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix3,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Path,
  Shape,
  Vector3,
  Vector4,
  type Camera,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAJO_EJE_M, INICIO_CILINDRO_M } from '../catalogo/motor-chico';
import type { DefinicionPieza } from '../contratos/catalogo';
import { medidaDe } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import { papelDeTipo } from '../contratos/motor-chico';
import type { PiezaColocada } from '../contratos/vehiculo';
import { ajusteDeCilindro } from '../catalogo/motor/armado';

// — Qué vista y qué mitad tocan (puro) —

export type VistaMotor = 'cerrado' | 'transparente' | 'corte';

/** Lo que mide el motor en pantalla, en partes del alto de la escena: se vuelve transparente al pasar de `ABRE` y se cierra al bajar de `CIERRA`. */
export const FRACCION_ABRE = 0.2;
export const FRACCION_CIERRA = 0.16;
/** Cuánto tarda el cambio de vista, en s (de golpe con `prefers-reduced-motion`). */
export const CAMBIO_VISTA_S = 0.2;
/** Opacidad de las paredes en la vista transparente. */
export const OPACIDAD_PAREDES = 0.22;
/** Cuánto pasa la cámara del plano del corte, en grados, antes de que cambie la mitad que se quita. */
export const ANGULO_CAMBIO_MITAD_GRADOS = 12;
const SENO_CAMBIO = Math.sin((ANGULO_CAMBIO_MITAD_GRADOS * Math.PI) / 180);

/** La vista que toca. `fraccion`: el alto del motor en pantalla sobre el de la escena. `enCorte`: «Ver por dentro», el banco o la mesa. Pura. */
export function vistaQueToca(previa: VistaMotor, fraccion: number, enCorte: boolean): VistaMotor {
  if (enCorte) return 'corte';
  // Al apagar el corte decide el tamaño, sin memoria de antes: entre los dos límites, cerrado.
  return fraccion > (previa === 'transparente' ? FRACCION_CIERRA : FRACCION_ABRE) ? 'transparente' : 'cerrado';
}

/**
 * Qué mitad se quita: 1, la del lado de la normal del corte; −1, la otra. `seno`: el de la altura de la cámara sobre el plano del corte, con signo. `previa` 0: se acaba
 * de abrir o de cambiar de cámara, y vale el lado en que está; si no, solo cambia al pasar `ANGULO_CAMBIO_MITAD_GRADOS` del plano. Pura.
 */
export function mitadQueSeQuita(previa: 1 | -1 | 0, seno: number): 1 | -1 {
  const lado = seno >= 0 ? 1 : -1;
  return previa === 0 || (lado !== previa && Math.abs(seno) > SENO_CAMBIO) ? lado : previa;
}

// — Las formas, en el marco de la pieza —

/** Un bloque del motor: el de las piezas chicas, o el cilindro de combustión de siempre. Medidas en m. */
export type FormaBloque =
  | { tipo: 'bloque'; tramo: number; alto: number; diametro: number }
  | { tipo: 'cilindro'; radio: number; alto: number; diametro: number };

/** La forma del bloque para verlo por dentro, o null si la pieza no es un cilindro o está moldeada. Pura. */
export function formaDeBloque(def: DefinicionPieza | undefined, p: PiezaColocada): FormaBloque | null {
  if (!def?.cilindro || p.malla) return null;
  const m = (id: string) => medidaDe(def.medidas!.find((x) => x.id === id)!, p) / 1000;
  if (papelDeTipo(def.id) === 'bloque') return { tipo: 'bloque', tramo: m('tramo'), alto: m('alto'), diametro: m('diametro') };
  const c = def.collider;
  if (c.tipo !== 'cilindro' || c.eje !== 'y') return null;
  return { tipo: 'cilindro', radio: c.radio, alto: c.alto, diametro: Math.min(ajusteDeCilindro(def, p).diametroMm / 1000, 2 * (c.radio - 0.005)) };
}

const PARED_M = 0.015;
/** Pared del cárter en las puntas, en el fondo y atrás. */
const PARED_CARTER_M = 0.008;
const FONDO_M = 0.004;
const SEGMENTOS_ARCO = 12;
/** Separación de las rayas del corte. */
const PASO_RAYADO_M = 0.008;
/** Las líneas del corte van un pelo por delante de la cara cortada. */
const DELANTE_M = 0.0004;
/** Cuánto más oscuro va lo de adentro del bloque que su cara de afuera. */
const SOMBRA_INTERIOR = 0.62;

type P3 = [number, number, number];

/** Junta caras planas (con su normal) y líneas. */
class Caras {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly tono: number[] = [];
  readonly lineas: number[] = [];
  /** Un cuadrilátero (o un triángulo, sin `d`) que mira hacia `normal`. */
  cara(normal: P3, tono: number, a: P3, b: P3, c: P3, d?: P3): void {
    const n = new Vector3(...b).sub(new Vector3(...a)).cross(new Vector3(...c).sub(new Vector3(...a)));
    const alReves = n.dot(new Vector3(...normal)) < 0;
    for (const t of d ? [[a, b, c], [a, c, d]] : [[a, b, c]]) {
      for (const p of alReves ? [t[0]!, t[2]!, t[1]!] : t) {
        this.pos.push(...p);
        this.nor.push(...normal);
        this.tono.push(tono);
      }
    }
  }
  linea(...ps: P3[]): void {
    for (let i = 0; i + 1 < ps.length; i++) this.lineas.push(...ps[i]!, ...ps[i + 1]!);
  }
  /** Un rectángulo de la cara cortada (en z = 0, mira a −Z), con sus rayas a 45°. */
  cortada([x0, x1]: [number, number], [y0, y1]: [number, number]): void {
    if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5) return;
    this.cara([0, 0, -1], 1, [x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]);
    // Las rayas x + y = k · paso, recortadas al rectángulo: siguen de un rectángulo a otro.
    for (let k = Math.ceil((x0 + y0) / PASO_RAYADO_M); k * PASO_RAYADO_M < x1 + y1; k++) {
      const s = k * PASO_RAYADO_M;
      const [xa, xb] = [Math.max(x0, s - y1), Math.min(x1, s - y0)];
      if (xb - xa > 1e-5) this.linea([xa, s - xa, -DELANTE_M], [xb, s - xb, -DELANTE_M]);
    }
  }
}

/** Una corona plana a la altura `y`, entre el medio agujero de semiejes (rx, rz) y el borde `afuera` (un punto por ángulo). */
function corona(c: Caras, y: number, haciaArriba: boolean, tono: number, rx: number, rz: number, afuera: (cos: number, sen: number) => [number, number]): void {
  for (let i = 0; i < SEGMENTOS_ARCO; i++) {
    const [a, b] = [(i * Math.PI) / SEGMENTOS_ARCO, ((i + 1) * Math.PI) / SEGMENTOS_ARCO];
    const [oa, ob] = [afuera(Math.cos(a), Math.sin(a)), afuera(Math.cos(b), Math.sin(b))];
    c.cara([0, haciaArriba ? 1 : -1, 0], tono, [rx * Math.cos(a), y, rz * Math.sin(a)], [oa[0], y, oa[1]], [ob[0], y, ob[1]], [rx * Math.cos(b), y, rz * Math.sin(b)]);
  }
}

/** Medio tubo (z ≥ 0) de semiejes (rx, rz) entre dos alturas; `adentro`: se ve su cara de adentro. */
function medioTubo(c: Caras, rx: number, rz: number, y0: number, y1: number, adentro: boolean, tono: number): void {
  for (let i = 0; i < SEGMENTOS_ARCO; i++) {
    const [a, b] = [(i * Math.PI) / SEGMENTOS_ARCO, ((i + 1) * Math.PI) / SEGMENTOS_ARCO];
    const [pa, pb] = [[rx * Math.cos(a), rz * Math.sin(a)], [rx * Math.cos(b), rz * Math.sin(b)]] as [[number, number], [number, number]];
    const m = (a + b) / 2;
    const s = adentro ? -1 : 1;
    c.cara([s * Math.cos(m), 0, s * Math.sin(m)], tono, [pa[0], y0, pa[1]], [pb[0], y0, pb[1]], [pb[0], y1, pb[1]], [pa[0], y1, pa[1]]);
  }
}

const arco = (rx: number, rz: number, y: number): P3[] => Array.from({ length: SEGMENTOS_ARCO + 1 }, (_, i) => [rx * Math.cos((i * Math.PI) / SEGMENTOS_ARCO), y, rz * Math.sin((i * Math.PI) / SEGMENTOS_ARCO)]);

/** La mitad que queda (z ≥ 0) de un bloque en corte: sus caras de afuera, el hueco del cárter y el del cilindro, y la cara cortada con su rayado. */
function mediaBloque(f: Extract<FormaBloque, { tipo: 'bloque' }>): Caras {
  const c = new Caras();
  const T = f.tramo / 2;
  const Z = f.diametro / 2 + PARED_M;
  const arriba = (f.alto + BAJO_EJE_M) / 2;
  const abajo = -arriba;
  const inicio = abajo + BAJO_EJE_M + INICIO_CILINDRO_M;
  const [rx, rz] = [Math.min(f.diametro / 2, T - 0.003), f.diametro / 2];
  const [C, Zc, piso] = [T - PARED_CARTER_M, Z - PARED_CARTER_M, abajo + FONDO_M];
  const I = SOMBRA_INTERIOR;
  // Afuera: atrás, las puntas, el fondo y la cara de arriba con su medio agujero.
  c.cara([0, 0, 1], 1, [-T, abajo, Z], [T, abajo, Z], [T, arriba, Z], [-T, arriba, Z]);
  for (const s of [-1, 1]) c.cara([s, 0, 0], 1, [s * T, abajo, 0], [s * T, abajo, Z], [s * T, arriba, Z], [s * T, arriba, 0]);
  c.cara([0, -1, 0], 1, [-T, abajo, 0], [T, abajo, 0], [T, abajo, Z], [-T, abajo, Z]);
  const alBorde = (bx: number, bz: number) => (cos: number, sen: number): [number, number] => {
    const k = Math.min(Math.abs(cos) > 1e-6 ? bx / Math.abs(cos) : Infinity, sen > 1e-6 ? bz / sen : Infinity);
    return [k * cos, k * sen];
  };
  corona(c, arriba, true, 1, rx, rz, alBorde(T, Z));
  // Adentro: el cilindro y el cárter.
  medioTubo(c, rx, rz, inicio, arriba, true, I);
  corona(c, inicio, false, I, Math.min(rx, C), Math.min(rz, Zc), alBorde(C, Zc));
  c.cara([0, 0, -1], I, [-C, piso, Zc], [C, piso, Zc], [C, inicio, Zc], [-C, inicio, Zc]);
  for (const s of [-1, 1]) c.cara([-s, 0, 0], I, [s * C, piso, 0], [s * C, piso, Zc], [s * C, inicio, Zc], [s * C, inicio, 0]);
  c.cara([0, 1, 0], I, [-C, piso, 0], [C, piso, 0], [C, piso, Zc], [-C, piso, Zc]);
  // La cara cortada: el fondo, las paredes del cárter y las del cilindro.
  c.cortada([-T, T], [abajo, piso]);
  for (const [x0, x1] of [[-T, -C], [C, T]] as [number, number][]) c.cortada([x0, x1], [piso, inicio]);
  for (const [x0, x1] of [[-T, -rx], [rx, T]] as [number, number][]) c.cortada([x0, x1], [inicio, arriba]);
  // Los bordes: los de afuera, el perfil del hueco y la boca del cilindro.
  const d = -DELANTE_M;
  c.linea([-T, abajo, d], [T, abajo, d], [T, arriba, d], [-T, arriba, d], [-T, abajo, d]);
  c.linea([-T, abajo, Z], [T, abajo, Z], [T, arriba, Z], [-T, arriba, Z], [-T, abajo, Z]);
  for (const s of [-1, 1]) {
    c.linea([s * T, abajo, 0], [s * T, abajo, Z]);
    c.linea([s * T, arriba, 0], [s * T, arriba, Z]);
    c.linea([0, piso, d], [s * C, piso, d], [s * C, inicio, d], [s * rx, inicio, d], [s * rx, arriba, d]);
  }
  c.linea(...arco(rx, rz, arriba));
  c.linea(...arco(rx, rz, inicio));
  return c;
}

/** La mitad que queda de un cilindro de combustión en corte: tapado por abajo (−Y) y abierto por la boca, donde entra el pistón. */
function medioCilindro(f: Extract<FormaBloque, { tipo: 'cilindro' }>): Caras {
  const c = new Caras();
  const [R, r, arriba] = [f.radio, f.diametro / 2, f.alto / 2];
  const tapa = -arriba + 0.015;
  const I = SOMBRA_INTERIOR;
  const borde = (cos: number, sen: number): [number, number] => [R * cos, R * sen];
  medioTubo(c, R, R, -arriba, arriba, false, 1);
  medioTubo(c, r, r, tapa, arriba, true, I);
  corona(c, arriba, true, 1, r, r, borde);
  corona(c, -arriba, false, 1, 0, 0, borde);
  corona(c, tapa, true, I, 0, 0, (cos, sen) => [r * cos, r * sen]);
  c.cortada([-R, R], [-arriba, tapa]);
  c.cortada([-R, -r], [tapa, arriba]);
  c.cortada([r, R], [tapa, arriba]);
  const d = -DELANTE_M;
  c.linea([-R, arriba, d], [-R, -arriba, d], [R, -arriba, d], [R, arriba, d], [r, arriba, d], [r, tapa, d], [-r, tapa, d], [-r, arriba, d], [-R, arriba, d]);
  for (const [k, y] of [[R, arriba], [R, -arriba], [r, arriba]] as const) c.linea(...arco(k, k, y));
  return c;
}

/** El bloque entero por fuera, para las paredes transparentes. */
function porFuera(f: FormaBloque): BufferGeometry {
  if (f.tipo === 'bloque') return new BoxGeometry(f.tramo, f.alto + BAJO_EJE_M, f.diametro + 2 * PARED_M);
  return new CylinderGeometry(f.radio, f.radio, f.alto, 24);
}

// — El cigüeñal, la biela y el pistón con detalle —

/** Cómo se dibuja una pieza de adentro: su malla, sus bordes y, en el cigüeñal, la muñequilla aparte (lleva otro color). */
export interface DetallePieza {
  geometria: BufferGeometry;
  bordes: BufferGeometry;
  munequilla: BufferGeometry | null;
}

const RADIO_EJE_M = 0.01;
const LARGO_MUNEQUILLA_M = 0.03;
const GRUESO_BRAZO_M = 0.012;

const alEjeX = (g: BufferGeometry) => g.rotateZ(Math.PI / 2);
/** Una silueta del plano (z, y) extruida a lo largo de X y centrada en `x`. */
function placa(forma: Shape, grueso: number, x: number): BufferGeometry {
  // La silueta se dibuja en XY y se extruye en Z: girada −90° sobre Y, su X va a Z y su Z a −X.
  return new ExtrudeGeometry(forma, { depth: grueso, bevelEnabled: false, curveSegments: 8 }).rotateY(-Math.PI / 2).translate(x + grueso / 2, 0, 0);
}
function unirGeometrias(gs: BufferGeometry[]): BufferGeometry {
  const sueltas = gs.map((g) => {
    const s = g.index ? g.toNonIndexed() : g;
    s.deleteAttribute('uv');
    return s;
  });
  const r = mergeGeometries(sueltas)!;
  for (const g of new Set([...gs, ...sueltas])) g.dispose();
  return r;
}

function detalleCiguenal(carrera: number, tramo: number, anguloRad: number): DetallePieza {
  const r = carrera / 2;
  // El brazo: del pasador al eje, y por debajo del eje el contrapeso, media luna del radio del cigüeñal.
  const f = new Shape();
  const [ancho, peso] = [0.015, r + 0.015];
  f.moveTo(ancho, r);
  f.absarc(0, r, ancho, 0, Math.PI, false);
  f.lineTo(-ancho, 0);
  f.lineTo(-peso, 0);
  f.absarc(0, 0, peso, Math.PI, 2 * Math.PI, false);
  f.lineTo(ancho, 0);
  f.closePath();
  const xBrazo = (LARGO_MUNEQUILLA_M + GRUESO_BRAZO_M) / 2;
  const largo = tramo / 2 - LARGO_MUNEQUILLA_M / 2;
  const partes = [-1, 1].flatMap((s) => [placa(f, GRUESO_BRAZO_M, s * xBrazo), alEjeX(new CylinderGeometry(RADIO_EJE_M, RADIO_EJE_M, largo, 12)).translate((s * (tramo / 2 + LARGO_MUNEQUILLA_M / 2)) / 2, 0, 0)]);
  const geometria = unirGeometrias(partes).rotateX(anguloRad);
  const munequilla = alEjeX(new CylinderGeometry(RADIO_EJE_M, RADIO_EJE_M, LARGO_MUNEQUILLA_M, 12)).translate(0, r, 0).rotateX(anguloRad);
  return { geometria, bordes: new EdgesGeometry(geometria, 40), munequilla };
}

function detalleBiela(largo: number): DetallePieza {
  const anillo = (y: number) => {
    const f = new Shape().absarc(0, y, 0.015, 0, 2 * Math.PI, false) as Shape;
    f.holes.push(new Path().absarc(0, y, RADIO_EJE_M, 0, 2 * Math.PI, true) as Path);
    return placa(f, 0.02, 0);
  };
  const geometria = unirGeometrias([anillo(-largo / 2), anillo(largo / 2), new BoxGeometry(0.014, largo - 0.026, 0.014)]);
  return { geometria, bordes: new EdgesGeometry(geometria, 40), munequilla: null };
}

function detallePiston(radio: number, alto: number): DetallePieza {
  const geometria = new CylinderGeometry(radio, radio, alto, 24);
  // Los aros del pistón, como líneas: no suman triángulos.
  const e = new EdgesGeometry(geometria, 30);
  const puntos = [...e.getAttribute('position').array];
  e.dispose();
  for (const y of [alto * 0.3, alto * 0.12]) {
    for (let i = 0; i < 24; i++) for (const a of [i, i + 1]) puntos.push(radio * 1.004 * Math.sin((a * Math.PI) / 12), y, radio * 1.004 * Math.cos((a * Math.PI) / 12));
  }
  const bordes = new BufferGeometry();
  bordes.setAttribute('position', new BufferAttribute(new Float32Array(puntos), 3));
  return { geometria, bordes, munequilla: null };
}

/** El dibujo con detalle del cigüeñal, la biela o el pistón del motor chico; null en cualquier otra pieza, o si está moldeada. */
export function detalleDePieza(def: DefinicionPieza | undefined, p: PiezaColocada): DetallePieza | null {
  if (!def || p.malla) return null;
  const m = (id: string) => medidaDe(def.medidas!.find((x) => x.id === id)!, p);
  switch (papelDeTipo(def.id)) {
    case 'ciguenal':
      return detalleCiguenal(m('carrera') / 1000, m('tramo') / 1000, (m('angulo') * Math.PI) / 180);
    case 'biela':
      return detalleBiela(m('largo') / 1000);
    case 'piston':
      return detallePiston(m('diametro') / 2000, 0.04);
    default:
      return null;
  }
}

// — Las mallas de las vistas —

/** Una pieza que hace de bloque: su malla de siempre (dice dónde va, su color y a qué cuerpo pertenece) y su forma. */
export interface BloqueDibujado {
  uid: Uid;
  malla: Mesh;
  forma: FormaBloque;
  /** El eje del cigüeñal en el marco del vehículo; sin él, el X de la pieza. */
  eje?: Vector3;
  /** El grupo del que cuelga ahora: el de su cuerpo. Todos los grupos comparten el marco del vehículo. */
  grupo: () => Object3D;
}

interface TramoDeBloque {
  b: BloqueDibujado;
  color: Color;
  /** Está en la vista (sigue en el mismo cuerpo que los demás). */
  dentro: boolean;
}

/** Las caras y las líneas de varios bloques en una malla y un contorno, con el tramo de cada bloque para pintarlo o quitarlo. */
class MallaDeBloques {
  readonly malla: Mesh;
  readonly lineas: LineSegments;
  private readonly desde: number[] = [0];
  private readonly desdeLineas: number[] = [0];
  private readonly tono: Float32Array;

  constructor(partes: { pos: ArrayLike<number>; nor: ArrayLike<number>; tono: ArrayLike<number> | null; lineas: ArrayLike<number>; m: Matrix4 }[], material: MeshToonMaterial, materialLineas: LineBasicMaterial) {
    const [pos, nor, tono, lin]: number[][] = [[], [], [], []];
    const v = new Vector3();
    for (const p of partes) {
      const normal = new Matrix3().getNormalMatrix(p.m);
      const espejo = p.m.determinant() < 0;
      for (let i = 0; i < p.pos.length / 3; i++) {
        // En una pieza reflejada se da vuelta cada triángulo, para que mire hacia afuera.
        const k = espejo && i % 3 !== 0 ? (i % 3 === 1 ? i + 1 : i - 1) : i;
        pos!.push(...v.fromArray(p.pos, k * 3).applyMatrix4(p.m).toArray());
        nor!.push(...v.fromArray(p.nor, k * 3).applyMatrix3(normal).normalize().toArray());
        tono!.push(p.tono ? p.tono[k]! : 1);
      }
      for (let i = 0; i < p.lineas.length / 3; i++) lin!.push(...v.fromArray(p.lineas, i * 3).applyMatrix4(p.m).toArray());
      this.desde.push(pos!.length / 3);
      this.desdeLineas.push(lin!.length / 3);
    }
    this.tono = Float32Array.from(tono!);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(pos!), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor!), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(pos!.length), 3));
    g.setIndex(new BufferAttribute(Uint32Array.from({ length: pos!.length / 3 }, (_, i) => i), 1));
    const l = new BufferGeometry();
    l.setAttribute('position', new BufferAttribute(Float32Array.from(lin!), 3));
    l.setIndex(new BufferAttribute(Uint32Array.from({ length: lin!.length / 3 }, (_, i) => i), 1));
    this.malla = new Mesh(g, material);
    this.lineas = new LineSegments(l, materialLineas);
    this.malla.name = this.lineas.name = 'motor-por-dentro';
    this.ver(false);
  }

  ver(si: boolean): void {
    this.malla.visible = this.lineas.visible = si;
  }

  pintar(i: number, c: Color): void {
    const a = this.malla.geometry.getAttribute('color') as BufferAttribute;
    for (let k = this.desde[i]!; k < this.desde[i + 1]!; k++) a.setXYZ(k, c.r * this.tono[k]!, c.g * this.tono[k]!, c.b * this.tono[k]!);
    a.needsUpdate = true;
  }

  /** Pone o quita el bloque `i`: quitado, sus triángulos y sus líneas quedan en un punto. */
  poner(i: number, si: boolean): void {
    for (const [g, d] of [[this.malla.geometry, this.desde], [this.lineas.geometry, this.desdeLineas]] as const) {
      const indices = g.index!.array as Uint32Array;
      for (let k = d[i]!; k < d[i + 1]!; k++) indices[k] = si ? k : d[i]!;
      g.index!.needsUpdate = true;
    }
  }

  /** De qué bloque es una cara. */
  bloqueDe(cara: number): number {
    return this.desde.findIndex((_, i) => cara * 3 < (this.desde[i + 1] ?? Infinity));
  }
}

/** Los bloques con el mismo plano de corte: las paredes de todos y las dos mitades. */
interface Bancada {
  normal: Vector3;
  centro: Vector3;
  tramos: TramoDeBloque[];
  grupo: Group;
  paredes: MallaDeBloques;
  /** [0]: con la mitad +normal quitada; [1]: con la −normal quitada. */
  mitades: [MallaDeBloques, MallaDeBloques];
  quitada: 1 | -1 | 0;
}

const [vA, vB] = [new Vector3(), new Vector3()];
const v4 = new Vector4();
const mA = new Matrix4();

/** Los bloques de un motor armado (o los de la mesa) y sus tres vistas. */
export class MotorPorDentro {
  vista: VistaMotor = 'cerrado';
  /** Lo último que midió en pantalla, en partes del alto de la escena. */
  fraccion = 0;
  private opacidad = 1;
  private readonly bancadas: Bancada[] = [];
  private readonly materialParedes = new MeshToonMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false });
  private readonly materialCorte = new MeshToonMaterial({ vertexColors: true });
  private readonly materialLineas: LineBasicMaterial;
  private readonly tapados = new Set<Uid>();

  /** `caja`: la del motor entero en el marco del vehículo (con su culata), para medirlo en pantalla. */
  constructor(
    readonly uid: Uid,
    bloques: readonly BloqueDibujado[],
    readonly caja: Box3,
    colorContorno: Color,
  ) {
    this.materialLineas = new LineBasicMaterial({ color: colorContorno, transparent: true, opacity: 0.55 });
    const porPlano: { normal: Vector3; lista: { b: BloqueDibujado; m: Matrix4 }[] }[] = [];
    for (const b of bloques) {
      b.malla.updateMatrix();
      const m = b.malla.matrix.clone();
      if (b.eje) {
        // Un cilindro redondo se corta por el plano del cigüeñal: se gira sobre su eje hasta que su X vaya con él.
        const local = b.eje.clone().transformDirection(mA.copy(m).invert());
        m.multiply(mA.makeRotationY(Math.atan2(-local.z, local.x)));
      }
      const normal = new Vector3().setFromMatrixColumn(m, 2).normalize();
      const plano = porPlano.find((x) => Math.abs(x.normal.dot(normal)) > 0.999);
      // Dos piezas giradas media vuelta una de la otra se cortan por el mismo plano: su mitad de adelante es la misma.
      if (plano && plano.normal.dot(normal) < 0) m.multiply(mA.makeRotationY(Math.PI));
      if (plano) plano.lista.push({ b, m });
      else porPlano.push({ normal, lista: [{ b, m }] });
    }
    const alOtroLado = new Matrix4().makeScale(1, 1, -1);
    for (const { normal, lista } of porPlano) {
      const medias = lista.map(({ b }) => (b.forma.tipo === 'bloque' ? mediaBloque(b.forma) : medioCilindro(b.forma)));
      const mitad = (quitada: 1 | -1) =>
        new MallaDeBloques(
          lista.map(({ m }, i) => ({ ...datosDe(medias[i]!), m: quitada === 1 ? m.clone().multiply(alOtroLado) : m })),
          this.materialCorte,
          this.materialLineas,
        );
      const enteras = lista.map(({ b, m }) => {
        const g = porFuera(b.forma);
        const [s, e] = [g.toNonIndexed(), new EdgesGeometry(g, 30)];
        const r = { pos: s.getAttribute('position').array, nor: s.getAttribute('normal').array, tono: null, lineas: e.getAttribute('position').array, m };
        for (const x of [g, s, e]) x.dispose();
        return r;
      });
      const centro = new Vector3();
      for (const { m } of lista) centro.addScaledVector(vA.setFromMatrixPosition(m), 1 / lista.length);
      const banco: Bancada = { normal, centro, tramos: lista.map(({ b }) => ({ b, color: new Color(NaN, NaN, NaN), dentro: true })), grupo: new Group(), paredes: new MallaDeBloques(enteras, this.materialParedes, this.materialLineas), mitades: [mitad(1), mitad(-1)], quitada: 0 };
      banco.paredes.malla.renderOrder = 1;
      for (const x of [banco.paredes, ...banco.mitades]) banco.grupo.add(x.malla, x.lineas);
      this.bancadas.push(banco);
    }
    this.colgar();
  }

  /** ¿Tapa esta vista la malla de siempre de ese bloque? */
  tapa(uid: Uid): boolean {
    return this.tapados.has(uid);
  }

  get bloques(): BloqueDibujado[] {
    return this.bancadas.flatMap((b) => b.tramos.map((t) => t.b));
  }

  /** Qué mitad está quitada en cada plano de corte (pruebas). */
  get mitadesQuitadas(): (1 | -1 | 0)[] {
    return this.bancadas.map((b) => b.quitada);
  }

  /** El grupo del que cuelga (el cuerpo de sus bloques). */
  get cuerpo(): Object3D | null {
    return this.bancadas[0]?.grupo.parent ?? null;
  }

  /** La normal del primer plano de corte, en el marco del vehículo. */
  get normal(): Vector3 {
    return this.bancadas[0]!.normal;
  }

  /** La cámara cambió de golpe: la mitad que se quita se elige otra vez. */
  soltarMitad(): void {
    for (const b of this.bancadas) b.quitada = 0;
  }

  /** Las mallas que se pueden tocar en lugar de los bloques que tapa la vista en corte. */
  mallasTocables(): Mesh[] {
    return this.vista === 'corte' ? this.bancadas.flatMap((b) => b.mitades.map((m) => m.malla).filter((m) => m.visible)) : [];
  }

  /** El bloque de la cara `cara` de una de sus mallas, o null si la malla no es suya. */
  bloqueDe(malla: Object3D, cara: number): Uid | null {
    for (const b of this.bancadas) for (const m of b.mitades) if (m.malla === malla) return b.tramos[m.bloqueDe(cara)]?.b.uid ?? null;
    return null;
  }

  /** Cada plano cuelga del cuerpo donde están más de sus bloques; un bloque que se fue a otro cuerpo sale de la vista y se dibuja con su malla. */
  private colgar(): void {
    for (const b of this.bancadas) {
      let [padre, cuantos] = [null as Object3D | null, 0];
      for (const t of b.tramos) {
        const g = t.b.grupo();
        let n = 0;
        for (const x of b.tramos) if (x.b.grupo() === g) n++;
        if (n > cuantos) [padre, cuantos] = [g, n];
      }
      if (padre && b.grupo.parent !== padre) padre.add(b.grupo);
      b.tramos.forEach((t, i) => {
        const dentro = t.b.grupo() === padre;
        const color = (t.b.malla.material as MeshToonMaterial).color;
        if (dentro !== t.dentro) {
          t.dentro = dentro;
          for (const m of [b.paredes, ...b.mitades]) m.poner(i, dentro);
        }
        // Un color distinto (elegida, marcada por el diagnóstico) se ve también en la vista. Un material sin color (el rayado de una capa) deja el que había.
        if (color && !color.equals(t.color)) {
          t.color.copy(color);
          for (const m of [b.paredes, ...b.mitades]) m.pintar(i, color);
        }
      });
    }
  }

  /** El alto del motor en pantalla, en partes del alto de la escena: 0 si está detrás de la cámara. */
  private medir(camara: Camera): number {
    const cuerpo = this.cuerpo;
    if (!cuerpo) return 0;
    mA.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse).multiply(cuerpo.matrixWorld);
    let [abajo, arriba, detras] = [Infinity, -Infinity, 0];
    const { min, max } = this.caja;
    for (let i = 0; i < 8; i++) {
      v4.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(mA);
      if (v4.w <= 0) {
        detras++;
        continue;
      }
      abajo = Math.min(abajo, v4.y / v4.w);
      arriba = Math.max(arriba, v4.y / v4.w);
    }
    // Con la cámara metida entre sus esquinas, el motor llena la pantalla.
    return detras === 8 ? 0 : detras > 0 ? 1 : (arriba - abajo) / 2;
  }

  /** Antes de dibujar. `dtS`: lo que pasó desde el cuadro anterior; con `deGolpe`, sin transición. */
  actualizar(camara: Camera, enCorte: boolean, dtS: number, deGolpe: boolean): void {
    this.colgar();
    const cuerpo = this.cuerpo;
    if (!cuerpo) return;
    cuerpo.updateWorldMatrix(true, false);
    camara.updateMatrixWorld();
    this.fraccion = this.medir(camara);
    this.vista = vistaQueToca(this.vista, this.fraccion, enCorte);
    const destino = this.vista === 'cerrado' ? 1 : this.vista === 'transparente' ? OPACIDAD_PAREDES : 0;
    const paso = deGolpe ? 1 : dtS / CAMBIO_VISTA_S;
    this.opacidad += Math.max(-paso, Math.min(paso, destino - this.opacidad));
    const cerrado = this.vista === 'cerrado' && this.opacidad >= 1;
    this.materialParedes.opacity = this.opacidad;
    for (const b of this.bancadas) {
      const corte = this.vista === 'corte';
      if (corte) {
        vA.setFromMatrixPosition(camara.matrixWorld).sub(vB.copy(b.centro).applyMatrix4(cuerpo.matrixWorld)).normalize();
        b.quitada = mitadQueSeQuita(b.quitada, vA.dot(vB.copy(b.normal).transformDirection(cuerpo.matrixWorld)));
      } else b.quitada = 0;
      b.paredes.malla.visible = !cerrado && this.opacidad > 0;
      // En corte las paredes solo están mientras se van: su contorno, no.
      b.paredes.lineas.visible = !cerrado && !corte;
      b.mitades[0].ver(b.quitada === 1);
      b.mitades[1].ver(b.quitada === -1);
    }
    this.tapados.clear();
    if (!cerrado) for (const b of this.bancadas) for (const t of b.tramos) if (t.dentro) this.tapados.add(t.b.uid);
  }

  /** Suelta sus geometrías y materiales (la escena los suelta al vaciar el grupo del que cuelgan; esto es para quitar solo la vista). */
  quitar(): void {
    for (const b of this.bancadas) {
      b.grupo.removeFromParent();
      for (const m of [b.paredes, ...b.mitades]) for (const o of [m.malla, m.lineas]) o.geometry.dispose();
    }
    for (const m of [this.materialParedes, this.materialCorte, this.materialLineas]) m.dispose();
    this.tapados.clear();
  }
}

const datosDe = (c: Caras) => ({ pos: c.pos, nor: c.nor, tono: c.tono, lineas: c.lineas });
