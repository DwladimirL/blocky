// Nodo `kit-etapas` (F18, D-167): la silueta de lo que falta de un kit. `Escena.silueta` la tiene en la escena, sobre el vehículo y en su mismo marco. Lo de la etapa de ahora va
// relleno y con línea entera, que se ve también a través de lo ya puesto; lo de las que vienen, solo con puntos. Todo fundido: tres llamadas de dibujo, dentro de `TOPE_SILUETA`
// (`src/contratos/kit.ts`). Las líneas son cintas de dos triángulos por tramo con el filo claro dentro: así tienen el grosor del contrato y no cuestan otra llamada. Los colores
// salen de los tokens.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { esParametrica, geometriaForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { TOPE_SILUETA } from '../contratos/kit';
import type { PiezaColocada } from '../contratos/vehiculo';
import { cajaOrientada, colliderEscalado, cuaternionDe, esculpidaDe, type CajaOrientada } from '../vehiculo/geometria';
import { geometriaDeMalla } from './caja-control';
import { geometriaDeCajaArmada } from './transmision';
import { detalleDePieza } from './motor-interior';
import { medidaDeRuedaDibujada } from './rueda-dibujo';

/** Una pieza que falta: donde va en lo armado, y su definición. */
export interface PiezaSilueta {
  /** Su uid en la referencia. */
  uid: Uid;
  pieza: PiezaColocada;
  def: DefinicionPieza;
}

/** Grosores en px CSS y opacidades de `KitEtapas.md`. */
const LINEA_PX = 2.1;
const FILO_PX = 3.4;
const PUNTOS_PX = 1.2;
const FILO_PUNTOS_PX = 2.4;
/** Cada cuánto sale un punto, en px. */
const PASO_PUNTOS_PX = 6;
const OPACIDAD_RELLENO = 0.34;
/** Lado mínimo de lo que se toca, en px (`--touch-min`). */
export const TOQUE_SILUETA_PX = 44;

/** Una forma en su marco: triángulos sueltos y tramos de línea (inicio, fin y cuánto se lleva recorrido, para que los puntos no se corten en cada tramo). */
interface FormaSilueta {
  caras: Float32Array;
  tramos: Float32Array;
}
const POR_TRAMO = 7;

/** Encadena las aristas que se tocan y apunta la distancia recorrida: un círculo de 24 tramos lleva los puntos seguidos. */
function encadenar(p: ArrayLike<number>): Float32Array {
  const n = p.length / 6;
  const clave = (i: number) => `${Math.round(p[i]! * 1e5)},${Math.round(p[i + 1]! * 1e5)},${Math.round(p[i + 2]! * 1e5)}`;
  const enPunta = new Map<string, number[]>();
  const puntas: [string, string][] = [];
  for (let i = 0; i < n; i++) {
    const par: [string, string] = [clave(i * 6), clave(i * 6 + 3)];
    puntas.push(par);
    for (const k of par) {
      const l = enPunta.get(k);
      if (l) l.push(i);
      else enPunta.set(k, [i]);
    }
  }
  const usada = new Uint8Array(n);
  const out = new Float32Array(n * POR_TRAMO);
  let o = 0;
  for (let inicio = 0; inicio < n; inicio++) {
    let i: number | undefined = usada[inicio] ? undefined : inicio;
    let desde = puntas[inicio]![0];
    let largo = 0;
    while (i !== undefined) {
      usada[i] = 1;
      const alReves = puntas[i]![0] !== desde;
      const [a, b] = alReves ? [i * 6 + 3, i * 6] : [i * 6, i * 6 + 3];
      for (let k = 0; k < 3; k++) {
        out[o + k] = p[a + k]!;
        out[o + 3 + k] = p[b + k]!;
      }
      out[o + 6] = largo;
      o += POR_TRAMO;
      largo += Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
      desde = puntas[i]![alReves ? 0 : 1];
      i = enPunta.get(desde)!.find((x) => !usada[x]);
    }
  }
  return out;
}

const cilindro = (radio: number, alto: number, eje: 'x' | 'y' | 'z'): BufferGeometry => {
  const g = new CylinderGeometry(radio, radio, alto, 24);
  return eje === 'x' ? g.rotateZ(Math.PI / 2) : eje === 'z' ? g.rotateX(Math.PI / 2) : g;
};

/** Las geometrías de una pieza en su marco, las mismas que dibuja el taller. */
function geometriasDe(def: DefinicionPieza, p: PiezaColocada): { caras: BufferGeometry[]; bordes: BufferGeometry[] } {
  const detalle = detalleDePieza(def, p);
  if (detalle) return { caras: [detalle.geometria, ...(detalle.munequilla ? [detalle.munequilla] : [])], bordes: [detalle.bordes] };
  const con = (...g: BufferGeometry[]) => ({ caras: g, bordes: g.map((x) => new EdgesGeometry(x, 30)) });
  const rueda = medidaDeRuedaDibujada(def, p);
  if (rueda) {
    const r = (rueda.radioM * rueda.llantaPct) / 100;
    return con(cilindro(rueda.radioM, rueda.anchoM, rueda.eje), ...(r > 0 ? [cilindro(r, rueda.anchoM * 1.08, rueda.eje)] : []));
  }
  const deCaja = geometriaDeCajaArmada(def.id);
  if (deCaja) return con(deCaja);
  if (p.malla?.vertices.length) return con(geometriaDeMalla(p.malla));
  const esculpida = esculpidaDe(def, p);
  if (esculpida) return con(esculpida.malla());
  if (esParametrica(def)) return con(geometriaForma(def, parametrosEfectivos(def, p.parametros)));
  const c = colliderEscalado(def, p);
  return con(c.tipo === 'caja' ? new BoxGeometry(...c.medidas) : c.tipo === 'esfera' ? new SphereGeometry(c.radio, 20, 14) : cilindro(c.radio, c.alto, c.eje));
}

function juntar(listas: ArrayLike<number>[]): Float32Array {
  const r = new Float32Array(listas.reduce((n, l) => n + l.length, 0));
  let o = 0;
  for (const l of listas) {
    r.set(l, o);
    o += l.length;
  }
  return r;
}

function formaDe({ caras, bordes }: { caras: BufferGeometry[]; bordes: BufferGeometry[] }): FormaSilueta {
  return {
    caras: juntar(caras.map((g) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array)),
    tramos: juntar(bordes.map((g) => encadenar(g.getAttribute('position').array))),
  };
}

/** La caja que la envuelve: para la pieza que sola se llevaría casi todo el tope. */
function cajaDe(f: FormaSilueta): FormaSilueta {
  const [min, max] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  const v = new Vector3();
  for (let i = 0; i < f.caras.length; i += 3) {
    v.fromArray(f.caras, i);
    min.min(v);
    max.max(v);
  }
  const m = max.clone().sub(min);
  const g = new BoxGeometry(m.x, m.y, m.z).translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  return formaDe({ caras: [g], bordes: [new EdgesGeometry(g, 30)] });
}

interface EnDibujo {
  s: PiezaSilueta;
  forma: FormaSilueta;
  conRelleno: boolean;
  /** De la etapa de ahora: línea entera. Las de después, con puntos. */
  deAhora: boolean;
}
const triangulosDe = ({ forma, conRelleno }: Pick<EnDibujo, 'forma' | 'conRelleno'>): number => (conRelleno ? forma.caras.length / 9 : 0) + (2 * forma.tramos.length) / POR_TRAMO;

/**
 * Lo que se dibuja sin pasar de `tope` triángulos: las piezas que más cuestan pasan a su caja, y si ni así alcanza se quedan afuera las últimas, que son las de las etapas más
 * lejanas. Pura.
 */
export function dentroDelTope<T>(piezas: readonly T[], costo: (x: T) => number, enCaja: (x: T) => T, tope: number): T[] {
  const r = [...piezas];
  let suma = r.reduce((n, x) => n + costo(x), 0);
  if (suma > tope) {
    for (const i of r.map((_, i) => i).sort((a, b) => costo(piezas[b]!) - costo(piezas[a]!))) {
      if (suma <= tope) break;
      const caja = enCaja(r[i]!);
      const gana = costo(r[i]!) - costo(caja);
      if (gana <= 0) continue;
      r[i] = caja;
      suma -= gana;
    }
    while (suma > tope && r.length) suma -= costo(r.pop()!);
  }
  return r;
}

const token = (nombre: string, respaldo: string): Color => new Color((typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()) || respaldo);

const VERTICE = /* glsl */ `
attribute vec3 inicio;
attribute vec3 fin;
attribute float recorrido;
uniform vec2 vista;
uniform float ancho;
varying float vLado;
varying float vPx;
void main() {
  vec4 a = modelViewMatrix * vec4(inicio, 1.0);
  vec4 b = modelViewMatrix * vec4(fin, 1.0);
  float largo = distance(inicio, fin);
  float corte = 0.0;
  // En perspectiva, lo que queda detrás de la cámara se corta en el plano cercano.
  if (projectionMatrix[2][3] == -1.0) {
    float cerca = -0.01;
    if (a.z > cerca && b.z > cerca) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    if (a.z > cerca) { corte = (a.z - cerca) / (a.z - b.z); a = mix(a, b, corte); }
    else if (b.z > cerca) b = mix(b, a, (b.z - cerca) / (b.z - a.z));
  }
  vec4 pa = projectionMatrix * a;
  vec4 pb = projectionMatrix * b;
  vec2 dir = (pb.xy / pb.w - pa.xy / pa.w) * vista;
  dir = length(dir) < 0.0001 ? vec2(1.0, 0.0) : normalize(dir);
  vec4 p = position.x < 0.5 ? pa : pb;
  // Media línea de más en cada punta: las esquinas cierran.
  vec2 corrido = vec2(-dir.y, dir.x) * position.y + dir * (position.x * 2.0 - 1.0) * 0.5;
  p.xy += corrido * ancho / vista * p.w;
  vLado = position.y * ancho * 0.5;
  // Cuántos px mide un metro ahí: los puntos salen parejos de cerca y de lejos, y siguen de un tramo al otro.
  vPx = (recorrido + largo * mix(corte, 1.0, position.x)) * projectionMatrix[1][1] * vista.y * 0.5 / p.w;
  gl_Position = p;
}`;

const FRAGMENTO = /* glsl */ `
uniform vec3 linea;
uniform vec3 filo;
uniform float medio;
uniform float paso;
varying float vLado;
varying float vPx;
void main() {
  if (paso > 0.0 && mod(vPx, paso) > paso * 0.5) discard;
  gl_FragColor = vec4(abs(vLado) <= medio ? linea : filo, 1.0);
  #include <colorspace_fragment>
}`;

const TIRA = new BufferAttribute(Float32Array.from([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3);
const tamano = new Vector4();

/** Las líneas de un grupo: una sola malla, con el grosor en px CSS. */
class Cintas {
  readonly malla: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(grupo: Group, private readonly px: { linea: number; filo: number; paso: number }, aTraves: boolean) {
    const material = new ShaderMaterial({
      vertexShader: VERTICE,
      fragmentShader: FRAGMENTO,
      uniforms: { vista: { value: new Vector2(1, 1) }, ancho: { value: px.filo }, medio: { value: px.linea / 2 }, paso: { value: px.paso }, linea: { value: new Color() }, filo: { value: new Color() } },
      depthTest: !aTraves,
      depthWrite: false,
      side: DoubleSide,
      transparent: true,
    });
    this.malla = new Mesh(new InstancedBufferGeometry(), material);
    this.malla.frustumCulled = false;
    this.malla.visible = false;
    this.malla.renderOrder = 6;
    this.malla.onBeforeRender = (r: WebGLRenderer) => {
      r.getCurrentViewport(tamano);
      const dpr = r.getPixelRatio();
      const u = material.uniforms;
      (u.vista!.value as Vector2).set(tamano.z, tamano.w);
      u.ancho!.value = this.px.filo * dpr;
      u.medio!.value = (this.px.linea * dpr) / 2;
      u.paso!.value = this.px.paso * dpr;
      material.uniformsNeedUpdate = true;
    };
    grupo.add(this.malla);
  }

  poner(tramos: Float32Array): void {
    this.malla.geometry.dispose();
    this.malla.visible = tramos.length > 0;
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', TIRA);
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const datos = new InstancedInterleavedBuffer(tramos, POR_TRAMO, 1);
    g.setAttribute('inicio', new InterleavedBufferAttribute(datos, 3, 0));
    g.setAttribute('fin', new InterleavedBufferAttribute(datos, 3, 3));
    g.setAttribute('recorrido', new InterleavedBufferAttribute(datos, 1, 6));
    g.instanceCount = tramos.length / POR_TRAMO;
    this.malla.geometry = g;
  }
}

const UNO = new Vector3(1, 1, 1);
const ESPEJADA = new Vector3(-1, 1, 1);
function matrizDe(p: PiezaColocada): Matrix4 {
  return new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), p.espejada ? ESPEJADA : UNO);
}

/** Pasa puntos (x, y, z) por la matriz y los deja en `a` desde `o`; `paso`: cada cuántos números empieza el siguiente. */
function llevar(m: Matrix4, de: Float32Array, a: Float32Array, o: number, paso: number, corrido: number): void {
  const e = m.elements;
  for (let i = corrido; i < de.length; i += paso) {
    const [x, y, z] = [de[i]!, de[i + 1]!, de[i + 2]!];
    a[o + i] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    a[o + i + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    a[o + i + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
  }
}

export class Silueta {
  /** Lo que está en la escena. No se toca con el rayo de las piezas (`raycastPiezas`), que solo mira el vehículo. */
  readonly grupo = new Group();
  /** Lo que falta de la etapa de ahora. */
  readonly etapa = new Group();
  /** Lo de las etapas que vienen, más tenue. */
  readonly resto = new Group();
  private readonly relleno: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly lineas: Cintas;
  private readonly puntos: Cintas;
  /** Las formas de este kit, por uid: solo cambia dónde van. */
  private readonly formas = new Map<Uid, FormaSilueta>();
  private tocables: { uid: Uid; caja: CajaOrientada }[] = [];

  constructor() {
    this.grupo.name = 'bl-silueta';
    this.grupo.add(this.etapa, this.resto);
    this.relleno = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ transparent: true, opacity: OPACIDAD_RELLENO, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    this.relleno.frustumCulled = false;
    this.relleno.visible = false;
    this.relleno.renderOrder = 5;
    this.etapa.add(this.relleno);
    this.lineas = new Cintas(this.etapa, { linea: LINEA_PX, filo: FILO_PX, paso: 0 }, true);
    this.puntos = new Cintas(this.resto, { linea: PUNTOS_PX, filo: FILO_PUNTOS_PX, paso: PASO_PUNTOS_PX }, false);
    this.repintar();
  }

  /** Los colores, otra vez de los tokens: al cambiar de tema. */
  repintar(): void {
    this.relleno.material.color.copy(token('--ghost-valid', '#1fa187'));
    for (const c of [this.lineas, this.puntos]) {
      (c.malla.material.uniforms.linea!.value as Color).copy(token('--world-outline', '#1a2026'));
      (c.malla.material.uniforms.filo!.value as Color).copy(token('--hud-ink', '#f4f6f7'));
    }
  }

  /** Dibuja lo que falta de la etapa y lo que viene después. Se llama solo cuando cambia algo de eso. `sigue`: la única que va rellena (F19, `CajaArmada.md`); sin decirla, todas las de la etapa. */
  dibujar(etapa: readonly PiezaSilueta[], resto: readonly PiezaSilueta[], sigue?: Uid | null): void {
    const enDibujo = (deAhora: boolean) => (s: PiezaSilueta): EnDibujo => ({ s, deAhora, conRelleno: deAhora && (sigue === undefined || s.uid === sigue), forma: this.formaDe(s) });
    const van = dentroDelTope([...etapa.map(enDibujo(true)), ...resto.map(enDibujo(false))], triangulosDe, (x) => ({ ...x, forma: cajaDe(x.forma) }), TOPE_SILUETA.triangulos);
    const suyas = van.filter((x) => x.conRelleno);
    const caras = new Float32Array(suyas.reduce((n, x) => n + x.forma.caras.length, 0));
    let o = 0;
    for (const { s, forma } of suyas) {
      llevar(matrizDe(s.pieza), forma.caras, caras, o, 3, 0);
      o += forma.caras.length;
    }
    this.relleno.geometry.dispose();
    this.relleno.geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(caras, 3));
    this.relleno.visible = caras.length > 0;
    this.lineas.poner(this.tramosDe(van.filter((x) => x.deAhora)));
    this.puntos.poner(this.tramosDe(van.filter((x) => !x.deAhora)));
    this.tocables = etapa.map((s) => ({ uid: s.uid, caja: cajaOrientada(s.def, s.pieza) }));
  }

  /** No queda nada: el kit se cerró o se terminó. */
  quitar(): void {
    this.dibujar([], []);
    this.formas.clear();
  }

  /** Cuánto suma al cuadro (D-167). */
  get costo(): { llamadas: number; triangulos: number } {
    const cintas = [this.lineas, this.puntos].filter((c) => c.malla.visible);
    return {
      llamadas: (this.relleno.visible ? 1 : 0) + cintas.length,
      triangulos: (this.relleno.visible ? this.relleno.geometry.getAttribute('position').count / 3 : 0) + cintas.reduce((n, c) => n + 2 * c.malla.geometry.instanceCount, 0),
    };
  }

  /** Qué silueta de la etapa hay bajo ese punto de la pantalla (`siluetaTocada`). */
  tocar(x: number, y: number, rayo: { origen: Vec3; dir: Vec3 }, aPantalla: (p: Vector3) => { x: number; y: number }, sigue: Uid | null): { uid: Uid; distanciaM: number; directa: boolean } | null {
    return this.grupo.visible ? siluetaTocada(this.tocables, { x, y }, rayo, aPantalla, sigue) : null;
  }

  private formaDe({ uid, pieza, def }: PiezaSilueta): FormaSilueta {
    let f = this.formas.get(uid);
    if (!f) this.formas.set(uid, (f = formaDe(geometriasDe(def, pieza))));
    return f;
  }

  private tramosDe(piezas: readonly EnDibujo[]): Float32Array {
    const r = new Float32Array(piezas.reduce((n, x) => n + x.forma.tramos.length, 0));
    let o = 0;
    for (const { s, forma } of piezas) {
      const m = matrizDe(s.pieza);
      llevar(m, forma.tramos, r, o, POR_TRAMO, 0);
      llevar(m, forma.tramos, r, o, POR_TRAMO, 3);
      for (let i = 6; i < forma.tramos.length; i += POR_TRAMO) r[o + i] = forma.tramos[i]!;
      o += forma.tramos.length;
    }
    return r;
  }
}

/** A qué distancia entra el rayo en la caja, en m, o null. Pura. */
export function entraEn(c: CajaOrientada, origen: Vector3, dir: Vector3): number | null {
  const d = c.centro.clone().sub(origen);
  let [desde, hasta] = [0, Infinity];
  for (let i = 0; i < 3; i++) {
    const e = d.dot(c.ejes[i]!);
    const f = dir.dot(c.ejes[i]!);
    const m = c.mitad[i]!;
    if (Math.abs(f) < 1e-9) {
      if (Math.abs(e) > m) return null;
      continue;
    }
    const [a, b] = [(e - m) / f, (e + m) / f];
    desde = Math.max(desde, Math.min(a, b));
    hasta = Math.min(hasta, Math.max(a, b));
    if (desde > hasta) return null;
  }
  return desde;
}

/**
 * La silueta tocada: se prueba el rayo contra la caja de cada pieza, no contra la malla, y las que en pantalla miden menos de 44 px se tocan en 44. Si dos se pisan, gana la que
 * sigue y después la más cercana a la cámara. `directa`: el rayo entra en su caja. Pura.
 */
export function siluetaTocada(cajas: readonly { uid: Uid; caja: CajaOrientada }[], punto: { x: number; y: number }, rayo: { origen: Vec3; dir: Vec3 }, aPantalla: (p: Vector3) => { x: number; y: number }, sigue: Uid | null): { uid: Uid; distanciaM: number; directa: boolean } | null {
  const origen = new Vector3(...rayo.origen);
  const dir = new Vector3(...rayo.dir).normalize();
  let mejor: { uid: Uid; distanciaM: number; directa: boolean } | null = null;
  for (const { uid, caja } of cajas) {
    let distanciaM = entraEn(caja, origen, dir);
    const directa = distanciaM !== null;
    if (distanciaM === null) {
      const delante = caja.centro.clone().sub(origen).dot(dir);
      if (delante <= 0) continue;
      const esquinas = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => aPantalla(caja.centro.clone().addScaledVector(caja.ejes[0], i * caja.mitad[0]).addScaledVector(caja.ejes[1], j * caja.mitad[1]).addScaledVector(caja.ejes[2], k * caja.mitad[2])))));
      const cabe = (v: number, vs: number[]): { cerca: boolean; chica: boolean } => {
        const [a, b] = [Math.min(...vs), Math.max(...vs)];
        return { cerca: Math.abs(v - (a + b) / 2) <= Math.max(b - a, TOQUE_SILUETA_PX) / 2, chica: b - a < TOQUE_SILUETA_PX };
      };
      const [h, v] = [cabe(punto.x, esquinas.map((e) => e.x)), cabe(punto.y, esquinas.map((e) => e.y))];
      if (!h.cerca || !v.cerca || (!h.chica && !v.chica)) continue;
      distanciaM = delante;
    }
    const gana = !mejor || (uid === sigue) !== (mejor.uid === sigue) ? !mejor || uid === sigue : distanciaM < mejor.distanciaM;
    if (gana) mejor = { uid, distanciaM, directa };
  }
  return mejor;
}
