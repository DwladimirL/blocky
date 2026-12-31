// Nodo `render-escena` · F16 (BL-T16-DIBUJAR, `DibujarEnCara.md`): lo que «Dibujar» pone en la escena: la cara con sus líneas cada 125 mm, el dibujo con su
// contorno `accent`, el prisma mientras se jala el hondo, los contornos que esperan su hondo y la pieza como quedaría. Con gemela, lo mismo del otro lado: sus mm
// son los de la pieza y la refleja su `espejada`. Los colores salen de los tokens. Lo puro (cuadrícula recortada, segmentos) se prueba en Node.
import { BufferGeometry, Color, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineSegments, Mesh, MeshBasicMaterial, ShapeUtils, Vector2, type Object3D, type Scene } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Uid, Vec3 } from '../contratos/comunes';
import { MM_POR_M, type IdCara, type MallaPieza } from '../contratos/malla';
import type { ContornoPendiente, PlanoCara, PuntoCara } from '../contratos/rasgos';
import type { PiezaColocada } from '../contratos/vehiculo';
import { areaDeContorno, contornosDeRasgo, correDelMolde, puntoDeCara, type CaraDePieza } from '../catalogo/malla/rasgos';
import { cuaternionDe } from '../vehiculo/geometria';
import type { PreviaDibujo } from '../editor/dibujo/controlador';
import { geometriaDeMalla } from './caja-control';
import { BORDE_GRADOS, baseDelPiso, calcoDe, geometriasDe, type CalcoMolde } from './malla-dibujada';

export { calcoDe } from './malla-dibujada';

/** Las líneas de guía de la cara, cada tantos mm desde su centro (la cuadrícula de encajar, D-140). */
export const GUIA_CARA_MM = 125;
/** Cuánto se separan las líneas de la cara para que no parpadeen con ella (mm). */
const SEPARA_MM = 2;

type Vueltas = readonly (readonly PuntoCara[])[];

/** Los tramos de la recta `eje = valor` que caen dentro de unas vueltas (con sus agujeros). Pura. */
export function tramosDentro(vueltas: Vueltas, eje: 0 | 1, valor: number): [PuntoCara, PuntoCara][] {
  const otro = (1 - eje) as 0 | 1;
  const cortes: number[] = [];
  for (const v of vueltas)
    for (let i = 0; i < v.length; i++) {
      const [a, b] = [v[i]!, v[(i + 1) % v.length]!];
      if (a[eje] > valor === b[eje] > valor) continue;
      cortes.push(a[otro] + ((b[otro] - a[otro]) * (valor - a[eje])) / (b[eje] - a[eje]));
    }
  cortes.sort((a, b) => a - b);
  const p = (x: number): PuntoCara => (eje === 0 ? [valor, x] : [x, valor]);
  const r: [PuntoCara, PuntoCara][] = [];
  for (let i = 0; i + 1 < cortes.length; i += 2) if (cortes[i + 1]! - cortes[i]! > 0.5) r.push([p(cortes[i]!), p(cortes[i + 1]!)]);
  return r;
}

/** La cuadrícula de una cara: las guías cada `paso` mm desde su centro, y aparte los dos ejes. Pura. */
export function guiasDeCara(vueltas: Vueltas, paso = GUIA_CARA_MM): { guias: [PuntoCara, PuntoCara][]; ejes: [PuntoCara, PuntoCara][] } {
  const r = { guias: [] as [PuntoCara, PuntoCara][], ejes: [] as [PuntoCara, PuntoCara][] };
  for (const eje of [0, 1] as const) {
    const xs = (vueltas[0] ?? []).map((p) => p[eje]);
    if (!xs.length) continue;
    // En una cara muy grande, guías más separadas: que no se vuelvan una mancha.
    let de: number = paso;
    while ((Math.max(...xs) - Math.min(...xs)) / de > 40) de *= 2;
    for (let k = Math.ceil(Math.min(...xs) / de); k * de <= Math.max(...xs); k++) (k === 0 ? r.ejes : r.guias).push(...tramosDentro(vueltas, eje, k * de || 0));
  }
  return r;
}

/** Los lados de unas vueltas a una altura de la cara, como pares de puntos en m (marco de la pieza). Con `discontinua`, a rayas de esos mm. Pura. */
export function ladosEnM(plano: PlanoCara, vueltas: Vueltas, alturaMm: number, discontinua = 0): number[] {
  const out: number[] = [];
  const pasar = (a: PuntoCara, b: PuntoCara) => out.push(...enM(plano, a, alturaMm), ...enM(plano, b, alturaMm));
  for (const v of vueltas) {
    let lleva = 0;
    for (let i = 0; i < v.length; i++) {
      const [a, b] = [v[i]!, v[(i + 1) % v.length]!];
      if (!discontinua) {
        pasar(a, b);
        continue;
      }
      // La raya sigue a la vuelta de la esquina: un círculo de muchos lados cortos también se ve a rayas.
      const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const en = (t: number): PuntoCara => [a[0] + ((b[0] - a[0]) * t) / largo, a[1] + ((b[1] - a[1]) * t) / largo];
      let t = 0;
      while (t < largo - 1e-6) {
        const fase = lleva % (2 * discontinua);
        const pinta = fase < discontinua;
        const avanza = Math.min(largo - t, (pinta ? discontinua : 2 * discontinua) - fase);
        if (pinta) pasar(en(t), en(t + avanza));
        t += avanza;
        lleva += avanza;
      }
    }
  }
  return out;
}

const enM = (plano: PlanoCara, p: PuntoCara, alturaMm: number): Vec3 => puntoDeCara(plano, p, alturaMm).map((x) => x / MM_POR_M) as Vec3;

/** Los triángulos que llenan unas vueltas (las de afuera con sus agujeros) a una altura, en m. Pura. */
export function rellenoEnM(plano: PlanoCara, vueltas: Vueltas, alturaMm: number): number[] {
  const out: number[] = [];
  const fuera = vueltas.filter((v) => v.length > 2 && areaDeContorno(v) > 0);
  const dentro = vueltas.filter((v) => v.length > 2 && areaDeContorno(v) < 0);
  const contiene = (v: readonly PuntoCara[], p: PuntoCara) => tramosDentro([v], 0, p[0] + 1e-4).some(([a, b]) => p[1] >= a[1] && p[1] <= b[1]);
  for (const v of fuera) {
    const suyos = dentro.filter((h) => contiene(v, h[0]!));
    const todos = [...v, ...suyos.flat()];
    const caras = ShapeUtils.triangulateShape(v.map((p) => new Vector2(...p)), suyos.map((h) => h.map((p) => new Vector2(...p))));
    for (const t of caras) for (const i of t) out.push(...enM(plano, todos[i!]!, alturaMm));
  }
  return out;
}

/** Lo que se dibuja; lo arma `Dibujar.escenaDibujo()`. */
export interface DibujoEnEscena {
  pieza: PiezaColocada | null;
  gemela: PiezaColocada | null;
  cara: Pick<CaraDePieza, 'plano' | 'contornoMm'> | null;
  carasPlanas: Pick<CaraDePieza, 'plano' | 'contornoMm'>[];
  vivo: (ContornoPendiente & { hondoMm: number; atravesar?: true }) | null;
  antes: ContornoPendiente | null;
  jalando: string | null;
  /** El dibujo sale como pieza nueva: en `ghost-valid`. */
  nueva: boolean;
  trazo: { plano: PlanoCara; puntos: PuntoCara[] } | null;
  trazoMalo: boolean;
  /** Hasta dónde llega si atraviesa (mm). */
  fondoMm: number | null;
  contornos: { pieza: PiezaColocada; contornos: ContornoPendiente[] }[];
}

function token(nombre: string, porDefecto: string): Color {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return new Color(v || porDefecto);
}

/** Lleva el piso de esas geometrías a otro hondo. Las paredes siguen verticales: las normales no cambian. */
export function correrPiso(c: CalcoMolde, hondoMm: number): void {
  const corre = correDelMolde(c.molde, hondoMm) / MM_POR_M;
  for (const { geo, lugares, base } of c.partes) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < lugares.length; i++) pos.array[lugares[i]!] = base + corre;
    pos.needsUpdate = true;
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
}

export class DibujoCara {
  readonly grupo = new Group();
  private cambiada: { malla: Mesh; geo: BufferGeometry; borde: LineSegments | null; geoBorde: BufferGeometry | null } | null = null;
  /** De qué molde es la geometría puesta, y qué números suyos se corren con el hondo. */
  private calco: CalcoMolde | null = null;

  constructor(private readonly scene: Scene) {
    this.grupo.name = 'bl-dibujo-cara';
    scene.add(this.grupo);
  }

  mostrar(d: DibujoEnEscena | null): void {
    this.limpiar();
    if (!d) return;
    const c = {
      accent: token('--accent', '#f2b705'),
      contorno: token('--world-outline', '#1a2026'),
      quita: token('--forma-herramienta', '#2f8fb0'),
      suma: token('--ghost-valid', '#1fa187'),
      mal: token('--ghost-invalid', '#e0412f'),
    };
    for (const [p, principal] of [[d.pieza, true], [d.gemela, false]] as const) {
      if (!p) continue;
      const g = this.enPieza(p);
      if (principal) for (const k of d.carasPlanas) this.linea(g, ladosEnM(k.plano, k.contornoMm, SEPARA_MM, 30), c.accent, 3, c.contorno);
      if (d.cara && principal) {
        const { guias, ejes } = guiasDeCara(d.cara.contornoMm);
        const plano = d.cara.plano;
        const tramos = (t: [PuntoCara, PuntoCara][]) => t.flatMap(([a, b]) => [...enM(plano, a, SEPARA_MM), ...enM(plano, b, SEPARA_MM)]);
        this.linea(g, tramos(guias), c.contorno, 1, null, 0.35);
        this.linea(g, tramos(ejes), c.contorno, 1.5, null, 0.7);
        this.linea(g, ladosEnM(plano, d.cara.contornoMm, SEPARA_MM), c.accent, 3, c.contorno);
      }
      if (d.antes && d.jalando) this.linea(g, ladosEnM(d.antes.plano, contornosDeRasgo(d.antes), SEPARA_MM, 12), c.contorno, 1.5, null);
      if (d.trazo) {
        const pts = d.trazo.puntos;
        const seg = pts.slice(1).flatMap((q, i) => [...enM(d.trazo!.plano, pts[i]!, SEPARA_MM), ...enM(d.trazo!.plano, q, SEPARA_MM)]);
        this.linea(g, seg, d.trazoMalo ? c.mal : c.accent, 3.5, c.contorno);
      }
      if (d.vivo) this.vivo(g, d, d.vivo, c);
    }
    for (const x of d.contornos) {
      if (!x.contornos.length) continue;
      const g = this.enPieza(x.pieza);
      for (const k of x.contornos) this.linea(g, ladosEnM(k.plano, contornosDeRasgo(k), SEPARA_MM), c.accent, 2.5, c.contorno);
    }
  }

  private vivo(g: Group, d: DibujoEnEscena, v: NonNullable<DibujoEnEscena['vivo']>, c: Record<'accent' | 'contorno' | 'quita' | 'suma', Color>): void {
    const vueltas = contornosDeRasgo(v);
    const levanta = v.hondoMm < 0 || d.nueva;
    const altura = -v.hondoMm;
    const jalaHondo = d.jalando === 'hondo' && v.hondoMm !== 0;
    this.linea(g, ladosEnM(v.plano, vueltas, SEPARA_MM), c.accent, 3.5, c.contorno);
    // El relleno, donde quedará el piso o la tapa; con el dibujo ya hecho y quieto se ve la pieza.
    if (v.hondoMm === 0 || d.jalando) {
      const tri = rellenoEnM(v.plano, vueltas, v.hondoMm === 0 ? SEPARA_MM : altura + (levanta ? SEPARA_MM : 0));
      if (tri.length) {
        const geo = new BufferGeometry();
        geo.setAttribute('position', new Float32BufferAttribute(tri, 3));
        const m = new Mesh(geo, new MeshBasicMaterial({ color: levanta ? c.suma : c.quita, transparent: true, opacity: 0.5, side: DoubleSide, depthWrite: false, depthTest: v.hondoMm <= 0 }));
        m.renderOrder = 38;
        g.add(m);
      }
    }
    if (jalaHondo) {
      this.linea(g, ladosEnM(v.plano, vueltas, altura), levanta ? c.suma : c.accent, 2.5, c.contorno, 1, false);
      const postes = vueltas.flatMap((w) => [0, 1, 2, 3].map((k) => w[Math.floor((k * w.length) / 4)]!)).slice(0, 16);
      this.linea(g, postes.flatMap((p) => [...enM(v.plano, p, 0), ...enM(v.plano, p, altura)]), c.accent, 1.5, null, 0.9, false);
    }
    if (v.atravesar && d.fondoMm) this.linea(g, ladosEnM(v.plano, vueltas, -d.fondoMm - SEPARA_MM, 12), c.accent, 2.5, null, 1, false);
  }

  private enPieza(p: PiezaColocada): Group {
    const g = new Group();
    g.position.set(...p.posicion);
    g.quaternion.copy(cuaternionDe(p.rotacion));
    if (p.espejada) g.scale.x = -1;
    this.grupo.add(g);
    return g;
  }

  /** Una línea de `ancho` px, con otra más gruesa debajo para que se vea sobre cualquier color. */
  private linea(g: Group, puntos: number[], color: Color, ancho: number, debajo: Color | null, opacidad = 1, conFondo = true): void {
    if (puntos.length < 6) return;
    const una = (col: Color, w: number, orden: number) => {
      const geo = new LineSegmentsGeometry();
      geo.setPositions(puntos);
      const l = new LineSegments2(geo, new LineMaterial({ color: col.getHex(), linewidth: w, worldUnits: false, depthTest: conFondo, depthWrite: false, transparent: true, opacity: opacidad }));
      l.renderOrder = orden;
      g.add(l);
    };
    if (debajo) una(debajo, ancho + 2.5, 39);
    una(color, ancho, 40);
  }

  /**
   * Cambia la malla dibujada de la pieza por la de la vista previa; null la devuelve. La escena no se reconstruye: solo cambia una geometría, y si sale del mismo
   * molde que la que está puesta, solo se corren los vértices del piso (H4). Si el worker ya la trajo dibujada, aquí no se arma nada.
   */
  ponerPrevia(v: Pick<PreviaDibujo, 'pieza' | 'molde' | 'hondoMm' | 'dibujada'> | null): void {
    const p = v?.pieza;
    if (!v || !p?.malla) return this.quitarPrevia();
    // Si el taller se reconstruyó a medio jalar, la malla que se cambió ya no está en la escena.
    if (this.cambiada && !this.estaPuesta(this.cambiada.malla)) this.quitarPrevia();
    if (this.cambiada && v.molde && this.calco?.molde === v.molde) return correrPiso(this.calco, v.hondoMm);
    const malla = this.cambiada?.malla ?? this.mallaDe(p.uid);
    if (!malla) return;
    if (!this.cambiada) {
      const hermanos = malla.parent?.children ?? [];
      const borde = hermanos[hermanos.indexOf(malla) + 1];
      const b = borde instanceof LineSegments ? borde : null;
      this.cambiada = { malla, geo: malla.geometry, borde: b, geoBorde: b?.geometry ?? null };
    } else {
      malla.geometry.dispose();
      if (this.cambiada.borde) this.cambiada.borde.geometry.dispose();
    }
    const { borde } = this.cambiada;
    this.calco = null;
    if (v.dibujada) {
      const { pieza, bordes } = geometriasDe(v.dibujada);
      malla.geometry = pieza;
      if (borde) borde.geometry = bordes;
      const { piso } = v.dibujada;
      if (!v.molde || !piso) return;
      const base = baseDelPiso(v.molde);
      this.calco = { molde: v.molde, partes: [{ geo: pieza, lugares: piso.puntos, base }, ...(borde ? [{ geo: bordes, lugares: piso.bordes, base }] : [])] };
    } else {
      malla.geometry = geometriaDeMalla(v.molde?.malla ?? p.malla);
      if (borde) borde.geometry = new EdgesGeometry(malla.geometry, BORDE_GRADOS);
      if (!v.molde) return;
      this.calco = calcoDe(v.molde, borde ? [malla.geometry, borde.geometry] : [malla.geometry]);
    }
    correrPiso(this.calco, v.hondoMm);
  }

  private quitarPrevia(): void {
    const c = this.cambiada;
    if (!c) return;
    this.cambiada = null;
    this.calco = null;
    // Si el taller ya se reconstruyó, esa malla no está: lo suyo ya se soltó.
    c.malla.geometry.dispose();
    c.malla.geometry = c.geo;
    if (c.borde && c.geoBorde) (c.borde.geometry.dispose(), (c.borde.geometry = c.geoBorde));
  }

  private estaPuesta(o: Object3D): boolean {
    let x: Object3D | null = o;
    while (x && x !== this.scene) x = x.parent;
    return x === this.scene;
  }

  private mallaDe(uid: Uid): Mesh | null {
    let r: Mesh | null = null;
    this.scene.traverse((o: Object3D) => {
      if (!r && o instanceof Mesh && o.userData.uid === uid) r = o;
    });
    return r;
  }

  private limpiar(): void {
    for (const g of [...this.grupo.children]) {
      for (const o of g.children) {
        const x = o as unknown as { geometry: { dispose(): void }; material: { dispose(): void } };
        x.geometry.dispose();
        x.material.dispose();
      }
      this.grupo.remove(g);
    }
  }
}

/** Los lados que separan unas caras de las demás, como pares de puntos en m (marco de la pieza). Pura. */
export function bordeDeCarasEnM(m: Pick<MallaPieza, 'vertices' | 'caras'>, caras: ReadonlySet<IdCara>): number[] {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  const lados = new Map<string, [number, number]>();
  for (const c of m.caras) {
    if (!caras.has(c.id)) continue;
    c.v.forEach((a, i) => {
      const b = c.v[(i + 1) % c.v.length]!;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!lados.delete(k)) lados.set(k, [a, b]);
    });
  }
  return [...lados.values()].flatMap(([a, b]) => [...pos.get(a)!, ...pos.get(b)!].map((x) => x / MM_POR_M));
}

/** F23 (`PasosPieza.md`): lo que hizo un paso, teñido y con su borde, sobre la pieza y su gemela. */
export class MarcaDePaso {
  readonly grupo = new Group();
  constructor(scene: Scene) {
    this.grupo.name = 'bl-marca-paso';
    scene.add(this.grupo);
  }

  mostrar(piezas: readonly PiezaColocada[], caras: ReadonlySet<IdCara>): void {
    this.limpiar();
    const accent = token('--accent', '#f2b705');
    const contorno = token('--world-outline', '#1a2026');
    for (const p of caras.size ? piezas : []) {
      if (!p.malla) continue;
      const g = new Group();
      g.position.set(...p.posicion);
      g.quaternion.copy(cuaternionDe(p.rotacion));
      if (p.espejada) g.scale.x = -1;
      const m = new Mesh(
        geometriaDeMalla({ vertices: p.malla.vertices, caras: p.malla.caras.filter((c) => caras.has(c.id)) }),
        new MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.45, side: DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      );
      m.renderOrder = 38;
      g.add(m);
      const puntos = bordeDeCarasEnM(p.malla, caras);
      for (const [color, ancho, orden] of puntos.length ? ([[contorno, 5.5, 39], [accent, 3, 40]] as const) : []) {
        const geo = new LineSegmentsGeometry();
        geo.setPositions(puntos);
        // Se ve también por detrás: un agujero del otro lado sigue señalado.
        const l = new LineSegments2(geo, new LineMaterial({ color: color.getHex(), linewidth: ancho, worldUnits: false, depthTest: false, depthWrite: false, transparent: true }));
        l.renderOrder = orden;
        g.add(l);
      }
      this.grupo.add(g);
    }
  }

  private limpiar(): void {
    for (const g of [...this.grupo.children]) {
      for (const o of g.children) {
        const x = o as unknown as { geometry: { dispose(): void }; material: { dispose(): void } };
        x.geometry.dispose();
        x.material.dispose();
      }
      this.grupo.remove(g);
    }
  }
}
