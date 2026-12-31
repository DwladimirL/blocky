// Nodo `render-escena` (F8, BL-T8-EDITOR-VIA): el dibujo de la vía (balasto, durmientes y rieles), el tramo fantasma, los extremos libres
// y el tramo marcado para quitar. La geometría sale de un armado puro (`armarGeometriaVia`, se prueba en Node): una malla por capa para toda la vía,
// así 200 tramos son cuatro mallas y no miles (criterio 15 de F8). Colores de `src/estilo/tokens.css` (`--riel`, `--durmiente`, `--balasto`, `--via-no-guia`).
import { Box3, BufferGeometry, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, RingGeometry, Vector3, type Material, type Scene } from 'three';
import type { Vec3 } from '../contratos/comunes';
import { ANCHO_VIA_M, largoTramoM, muestrearTramo, type ExtremoTramo, type TramoVia, type Via } from '../contratos/rieles';

/** Medidas del dibujo, en m. No son física: la guía es de `src/rieles/guia.ts` (BL-T8-VIA). */
export const DIBUJO_VIA = {
  /** Paso de muestreo a lo largo de un tramo. */
  pasoM: 0.25,
  anchoBalastoM: ANCHO_VIA_M + 0.7,
  altoBalastoM: 0.02,
  /** Durmientes (traviesas): cada tanto, de este largo (a lo ancho) y este espesor (a lo largo). */
  pasoDurmienteM: 0.6,
  largoDurmienteM: ANCHO_VIA_M + 0.45,
  espesorDurmienteM: 0.18,
  altoDurmienteM: 0.06,
  anchoRielM: 0.08,
  altoRielM: 0.13,
  /** Rieles discontinuos de un tramo que no guía: raya y hueco (la lámina usa 6 y 3,5). */
  rayaM: 0.6,
  huecoM: 0.35,
} as const;

/** Las capas de la vía como listas de triángulos (x, y, z por vértice, sin índices). */
export interface GeometriaVia {
  balasto: number[];
  durmientes: number[];
  rieles: number[];
  /** Los rieles de los tramos que no guían, discontinuos. */
  noGuia: number[];
}

const mas = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Un cuadrilátero (dos triángulos) a, b, c, d en orden. */
function quad(out: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
  out.push(...a, ...b, ...c, ...a, ...c, ...d);
}

/** Muestras de un tramo cada `pasoM` (al menos dos). */
function muestras(t: TramoVia, paso: number = DIBUJO_VIA.pasoM): { s: number; p: Vec3; izq: Vec3; tan: Vec3 }[] {
  const L = largoTramoM(t);
  const n = Math.max(1, Math.ceil(L / paso));
  const r = [];
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    const m = muestrearTramo(t, s);
    r.push({ s, p: m.posicion, izq: m.izquierda, tan: m.tangente });
  }
  return r;
}

/** Un trozo de cinta entre las muestras `a` y `b` (ver `cinta`). */
function trozo(out: number[], a: ReturnType<typeof muestras>[number], b: ReturnType<typeof muestras>[number], lado: number, ancho: number, alto: number, costados: boolean): void {
  const up: Vec3 = [0, 1, 0];
  const aI = mas(mas(a.p, a.izq, lado + ancho / 2), up, alto);
  const aD = mas(mas(a.p, a.izq, lado - ancho / 2), up, alto);
  const bI = mas(mas(b.p, b.izq, lado + ancho / 2), up, alto);
  const bD = mas(mas(b.p, b.izq, lado - ancho / 2), up, alto);
  quad(out, aD, bD, bI, aI);
  if (costados) {
    quad(out, mas(aI, up, -alto), aI, bI, mas(bI, up, -alto));
    quad(out, mas(bD, up, -alto), bD, aD, mas(aD, up, -alto));
  }
}

/** ¿El trozo con punto medio en `medioM` cae en el hueco de una raya? */
const enHuecoDeRaya = (medioM: number, raya: { on: number; off: number }) => medioM % (raya.on + raya.off) > raya.on;

/** Una cinta a `lado` m del eje (positivo a la izquierda), de `ancho` m, a `alto` m sobre la vía, con costados si `costados`. */
function cinta(out: number[], ms: ReturnType<typeof muestras>, lado: number, ancho: number, alto: number, costados: boolean): void {
  for (let i = 0; i + 1 < ms.length; i++) trozo(out, ms[i]!, ms[i + 1]!, lado, ancho, alto, costados);
}

/** ¿La distancia `s` (m desde el inicio del tramo) cae dentro de alguno de los rangos que guían? */
function dentroDeRangos(rangos: readonly (readonly [number, number])[], s: number): boolean {
  for (const [a, b] of rangos) if (s >= a && s <= b) return true;
  return false;
}

/** En un tramo que no guía entero, a qué capa va cada trozo de riel: continuo si cae en un rango que guía, discontinuo si no, y null en el hueco de una raya. */
function destinosDe(ms: ReturnType<typeof muestras>, g: GeometriaVia, rangos?: readonly (readonly [number, number])[]): (number[] | null)[] {
  const raya = { on: DIBUJO_VIA.rayaM, off: DIBUJO_VIA.huecoM };
  const r: (number[] | null)[] = [];
  for (let i = 0; i + 1 < ms.length; i++) {
    const medio = (ms[i]!.s + ms[i + 1]!.s) / 2;
    r.push(rangos && dentroDeRangos(rangos, medio) ? g.rieles : enHuecoDeRaya(medio, raya) ? null : g.noGuia);
  }
  return r;
}

/**
 * Arma la geometría de la vía: balasto, durmientes y rieles; los tramos de `noGuian` llevan los rieles discontinuos en su capa aparte.
 * F10 (BL-T10-VIA, aditivo): con `rangosGuia` (el de `prepararVia`), un tramo de `noGuian` que guía en parte lleva rieles continuos dentro de sus rangos y
 * discontinuos solo en el hueco (cada muestra se clasifica por su punto medio, así el borde queda a ± una muestra de `pasoM`).
 */
export function armarGeometriaVia(tramos: readonly TramoVia[], noGuian: ReadonlySet<string> = new Set(), rangosGuia?: ReadonlyMap<string, readonly (readonly [number, number])[]>): GeometriaVia {
  const g: GeometriaVia = { balasto: [], durmientes: [], rieles: [], noGuia: [] };
  const d = DIBUJO_VIA;
  for (const t of tramos) {
    const ms = muestras(t);
    cinta(g.balasto, ms, 0, d.anchoBalastoM, d.altoBalastoM, false);
    const L = largoTramoM(t);
    for (let s = d.pasoDurmienteM / 2; s < L; s += d.pasoDurmienteM) {
      const m = muestrearTramo(t, s);
      const base = mas(m.posicion, [0, 1, 0], d.altoDurmienteM);
      const a = mas(mas(base, m.izquierda, d.largoDurmienteM / 2), m.tangente, -d.espesorDurmienteM / 2);
      const b = mas(mas(base, m.izquierda, -d.largoDurmienteM / 2), m.tangente, -d.espesorDurmienteM / 2);
      const c = mas(b, m.tangente, d.espesorDurmienteM);
      const e = mas(a, m.tangente, d.espesorDurmienteM);
      quad(g.durmientes, b, c, e, a);
    }
    const noGuia = noGuian.has(t.id);
    const rangos = noGuia ? rangosGuia?.get(t.id) : undefined;
    // El destino de cada trozo se decide una sola vez por tramo, no por riel; todos los tramos se arman en el mismo bucle, guíen o no.
    const destinos = noGuia ? destinosDe(ms, g, rangos) : null;
    for (const lado of [ANCHO_VIA_M / 2, -ANCHO_VIA_M / 2]) {
      for (let i = 0; i + 1 < ms.length; i++) {
        const out = destinos ? destinos[i] : g.rieles;
        if (out) trozo(out, ms[i]!, ms[i + 1]!, lado, d.anchoRielM, d.altoRielM, true);
      }
    }
  }
  return g;
}

/** Dónde poner el chip de un tramo (su punto medio, un poco arriba), en m. */
export function puntoChip(t: TramoVia): Vec3 {
  return mas(muestrearTramo(t, largoTramoM(t) / 2).posicion, [0, 1, 0], 0.4);
}

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

function geometria(pos: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** La vía en la escena: la vía puesta, el fantasma, los extremos libres y el tramo a quitar. Se cuelga de `escena.scene`; no toca nada más de la escena. */
export class DibujoVia {
  readonly grupo = new Group();
  private via = new Group();
  private fantasma = new Group();
  private extremos = new Group();
  private quitar = new Group();
  /** F8 tanda 4: los segmentos de un trazo libre que no guían, con una franja `--via-no-guia` bajo la vía. */
  private segmentos = new Group();
  private mat: Record<'balasto' | 'durmientes' | 'rieles' | 'noGuia' | 'fantasma' | 'quitar' | 'extremo' | 'borde' | 'segmento', Material>;
  private caja = new Box3();
  /** Cuántos triángulos tiene la vía dibujada (las pruebas y el medidor lo leen). */
  triangulos = 0;

  constructor(scene: Scene) {
    const lambert = (c: string, extra: Partial<{ transparent: boolean; opacity: number }> = {}) => new MeshLambertMaterial({ color: new Color(c), side: DoubleSide, ...extra });
    this.mat = {
      balasto: lambert(token('--balasto', '#b3aa9b')),
      durmientes: lambert(token('--durmiente', '#9a6a42')),
      rieles: lambert(token('--riel', '#9aa3ab')),
      noGuia: lambert(token('--via-no-guia', '#f08a24')),
      fantasma: lambert(token('--ghost-valid', '#1fa187'), { transparent: true, opacity: 0.55 }),
      quitar: new MeshBasicMaterial({ color: new Color(token('--worse', '#b3261e')), side: DoubleSide }),
      extremo: new MeshBasicMaterial({ color: new Color(token('--joint-free', '#f2b705')), side: DoubleSide }),
      borde: new MeshBasicMaterial({ color: new Color(token('--world-outline', '#1a2026')), side: DoubleSide }),
      segmento: new MeshBasicMaterial({ color: new Color(token('--via-no-guia', '#f08a24')), side: DoubleSide, transparent: true, opacity: 0.75 }),
    };
    // El fantasma va encima de todo: siempre se ve aunque cruce otro tramo.
    this.fantasma.renderOrder = 2;
    this.grupo.add(this.via, this.quitar, this.segmentos, this.fantasma, this.extremos);
    this.grupo.name = 'via';
    scene.add(this.grupo);
  }

  private vaciar(g: Group): void {
    for (const h of [...g.children]) {
      g.remove(h);
      if (h instanceof Mesh) h.geometry.dispose();
    }
  }

  /** Redibuja la vía entera (al cambiarla, no en cada cuadro). Con `rangosGuia` (de `prepararVia`), solo el hueco sin guía sale discontinuo (F10). */
  dibujar(via: Via, noGuian: ReadonlySet<string>, rangosGuia?: ReadonlyMap<string, readonly (readonly [number, number])[]>): void {
    this.vaciar(this.via);
    const geo = armarGeometriaVia(via.tramos, noGuian, rangosGuia);
    this.triangulos = 0;
    for (const capa of ['balasto', 'durmientes', 'rieles', 'noGuia'] as const) {
      if (geo[capa].length === 0) continue;
      this.triangulos += geo[capa].length / 9;
      const malla = new Mesh(geometria(geo[capa]), this.mat[capa]);
      // F10: cada capa con su nombre (`via-rieles`, `via-noGuia`…) para que las pruebas lean qué parte sale discontinua.
      malla.name = `via-${capa}`;
      this.via.add(malla);
    }
    this.caja.makeEmpty();
    for (const m of this.via.children) if (m instanceof Mesh) this.caja.union(new Box3().setFromObject(m));
  }

  /** La caja de la vía dibujada (para encuadrarla con la cámara). Vacía sin tramos. */
  get cajaVia(): Box3 {
    return this.caja.clone();
  }

  mostrarFantasma(t: TramoVia | null): void {
    this.vaciar(this.fantasma);
    if (!t) return;
    const geo = armarGeometriaVia([t]);
    const todo = [...geo.balasto, ...geo.durmientes, ...geo.rieles];
    const m = new Mesh(geometria(todo), this.mat.fantasma);
    m.position.y = 0.01;
    m.renderOrder = 2;
    this.fantasma.add(m);
  }

  /** Los extremos libres: un disco `--joint-free` con su contorno, como el punto de unión libre del taller. */
  mostrarExtremos(es: readonly ExtremoTramo[]): void {
    this.vaciar(this.extremos);
    for (const e of es) {
      const disco = new Mesh(new CircleGeometry(0.28, 24), this.mat.extremo);
      const borde = new Mesh(new RingGeometry(0.28, 0.34, 24), this.mat.borde);
      for (const m of [borde, disco]) {
        m.rotation.x = -Math.PI / 2;
        m.position.set(e.posicion[0], e.posicion[1] + 0.2 + (m === disco ? 0.005 : 0), e.posicion[2]);
        this.extremos.add(m);
      }
    }
  }

  /** El tramo a quitar, con su contorno `--worse` (un balasto más ancho, debajo). */
  marcarQuitar(t: TramoVia | null): void {
    this.vaciar(this.quitar);
    if (!t) return;
    const pos: number[] = [];
    cinta(pos, muestras(t), 0, DIBUJO_VIA.anchoBalastoM + 0.35, DIBUJO_VIA.altoBalastoM + 0.15, true);
    this.quitar.add(new Mesh(geometria(pos), this.mat.quitar));
  }

  /** Los segmentos de un trazo que no guían (`ModoVia.md` V5): una franja `--via-no-guia` más ancha que el balasto, de `desdeM` a `hastaM` sobre el tramo. */
  marcarSegmentos(rangos: readonly { tramo: TramoVia; desdeM: number; hastaM: number }[]): void {
    this.vaciar(this.segmentos);
    const pos: number[] = [];
    for (const r of rangos) cinta(pos, muestras(r.tramo).filter((m) => m.s >= r.desdeM - DIBUJO_VIA.pasoM && m.s <= r.hastaM + DIBUJO_VIA.pasoM), 0, DIBUJO_VIA.anchoBalastoM + 0.5, DIBUJO_VIA.altoBalastoM + 0.01, false);
    if (pos.length) this.segmentos.add(new Mesh(geometria(pos), this.mat.segmento));
  }

  /** Lo del editor (fantasma, extremos, marca) solo se ve en el modo «Vía»; la vía, siempre que haya. */
  mostrarEditor(si: boolean): void {
    this.segmentos.visible = si;
    this.fantasma.visible = si;
    this.extremos.visible = si;
    this.quitar.visible = si;
  }

  centro(): Vector3 {
    return this.caja.isEmpty() ? new Vector3() : this.caja.getCenter(new Vector3());
  }
}
