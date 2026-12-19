// Nodo `render-escena` (F11 · BL-T11-HOJAS): lo que Modelar dibuja encima de la escena del taller.
// - `geometriaDeMalla`: la geometría de una malla de pieza (mm enteros → m, caras planas, frente hacia afuera). La usa la escena para dibujar una pieza que ya
//   es malla (`geometriaPieza` de `escena.ts`) y este archivo para las vistas previas.
// - `DibujoModelar`: la caja de control (`CajaControl.md` 2: puntos `surface-raised` con contorno `world-outline`, líneas discontinuas, el elegido en `accent`),
//   la vista previa de una operación o de la caja (la pieza nueva encima, la de antes oculta) y el raycast sobre esa vista previa (el pincel sigue la
//   superficie del trazo, no la de antes).
// Los colores salen de los tokens de `src/estilo/tokens.css` (variables CSS), no se escriben aquí.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Raycaster,
  Vector3,
} from 'three';
import { triangularMalla } from '../catalogo/malla/nucleo/triangular';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { CajaControl, MallaPieza } from '../contratos/malla';
import { MM_POR_M } from '../contratos/malla';
import type { PiezaColocada } from '../contratos/vehiculo';
import { cuaternionDe } from '../vehiculo/geometria';

/**
 * La geometría de una malla de pieza, en m y en su marco local: cada cara triangulada (`triangularMalla`), sin índices para que cada cara tenga su normal
 * (aristas vivas, como las piezas de fábrica). La marca `espejada` la pone quien dibuja (escala −1 en X). Pura salvo three.
 */
export function geometriaDeMalla(malla: Pick<MallaPieza, 'vertices' | 'caras'>, posicionesMm?: ArrayLike<number>): BufferGeometry {
  const t = triangularMalla(malla, { enMetros: true });
  const pos = posicionesMm ? Float32Array.from(posicionesMm, (x) => x / MM_POR_M) : t.posiciones;
  const out = new Float32Array(t.indices.length * 3);
  for (let i = 0; i < t.indices.length; i++) {
    const j = t.indices[i]! * 3;
    out[i * 3] = pos[j]!;
    out[i * 3 + 1] = pos[j + 1]!;
    out[i * 3 + 2] = pos[j + 2]!;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * BL-T11-ARREGLOS (BL-F11-VIVO 15): las aristas de las caras de una malla (no las diagonales de los triángulos), en m, para que la vista previa de un bisel,
 * un bucle o un subdividir se vea (sin ellas, la pieza nueva tiene el mismo relleno que la de antes). `posicionesMm` en el orden de `malla.vertices`. Pura.
 */
export function segmentosDeAristas(malla: Pick<MallaPieza, 'vertices' | 'caras'>, posicionesMm?: ArrayLike<number> | null): Float32Array {
  const indice = new Map(malla.vertices.map((v, i) => [v.id, i]));
  const p = (id: number, k: number): number => {
    const i = indice.get(id)!;
    return (posicionesMm ? posicionesMm[i * 3 + k]! : malla.vertices[i]!.p[k]!) / MM_POR_M;
  };
  const vistas = new Set<string>();
  const out: number[] = [];
  for (const c of malla.caras)
    for (let i = 0; i < c.v.length; i++) {
      const a = c.v[i]!;
      const b = c.v[(i + 1) % c.v.length]!;
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (vistas.has(k) || !indice.has(a) || !indice.has(b)) continue;
      vistas.add(k);
      out.push(p(a, 0), p(a, 1), p(a, 2), p(b, 0), p(b, 1), p(b, 2));
    }
  return Float32Array.from(out);
}

/** Un token de color de `tokens.css` (variable CSS), con un valor de respaldo si no hay documento (pruebas en Node). */
function token(nombre: string, respaldo: string): Color {
  try {
    const v = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() : '';
    return new Color(v || respaldo);
  } catch {
    return new Color(respaldo);
  }
}

/** Los vecinos de la rejilla de la caja (índices), para dibujar sus líneas: cada punto con el siguiente en X, en Y y en Z. Pura. */
export function lineasDeCaja(n: readonly [number, number, number]): [number, number][] {
  const r: [number, number][] = [];
  const idx = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        if (i + 1 < n[0]) r.push([idx(i, j, k), idx(i + 1, j, k)]);
        if (j + 1 < n[1]) r.push([idx(i, j, k), idx(i, j + 1, k)]);
        if (k + 1 < n[2]) r.push([idx(i, j, k), idx(i, j, k + 1)]);
      }
  return r;
}

/** Lo que la escena le da al dibujo: su escena three, el rayo de un punto de la pantalla y el paso de un punto 3D a la pantalla. */
export interface EscenaParaDibujo {
  readonly scene: { add(o: Object3D): unknown; traverse(f: (o: Object3D) => void): void };
  rayoPantalla(x: number, y: number): { origen: Vec3; dir: Vec3 };
  aPantalla(p: Vec3): { x: number; y: number };
}

/** Una pieza de la vista previa: su pose y su malla (o sus vértices movidos por la caja, en mm, en el orden de `malla.vertices`). */
export interface PreviaDibujo {
  pieza: Pick<PiezaColocada, 'uid' | 'posicion' | 'rotacion' | 'espejada'>;
  malla: Pick<MallaPieza, 'vertices' | 'caras'>;
  verticesMm?: ArrayLike<number> | null;
}

/** Lado del cubito de un punto de la caja, en m (`CajaControl.md` 2: 6,4 px en la lámina; en pantalla la zona de toque es de 44 px). */
export const LADO_PUNTO_CAJA_M = 0.03;
/** Radio de la zona de toque de un punto de la caja, en px (la mitad de `--touch-min`, 44 px). */
export const RADIO_TOQUE_PUNTO_PX = 22;

export class DibujoModelar {
  private readonly grupo = new Group();
  private readonly grupoCaja = new Group();
  private readonly grupoPrevia = new Group();
  private ocultas: Object3D[] = [];
  private puntos: Vec3[] = [];

  constructor(private readonly escena: EscenaParaDibujo) {
    this.grupo.name = 'bl-modelar';
    this.grupo.add(this.grupoCaja, this.grupoPrevia);
    escena.scene.add(this.grupo);
  }

  private static vaciar(g: Group): void {
    for (const h of [...g.children]) {
      g.remove(h);
      h.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as { dispose?: () => void } | undefined;
        mat?.dispose?.();
      });
    }
  }

  /** Vuelve a mostrar las piezas que la vista previa tapaba. */
  private mostrarOcultas(): void {
    for (const o of this.ocultas) o.visible = true;
    this.ocultas = [];
  }

  /** Oculta el dibujo de las piezas `uids` (la vista previa va en su lugar). La escena las vuelve a crear al cambiar el grafo. */
  private ocultar(uids: ReadonlySet<Uid>): void {
    this.escena.scene.traverse((o) => {
      const uid = (o.userData as { uid?: Uid }).uid;
      if (uid && uids.has(uid) && o !== this.grupo && o.visible && (o as Mesh).isMesh) {
        o.visible = false;
        this.ocultas.push(o);
      }
    });
  }

  /**
   * La vista previa de una operación, de la caja o del trazo: la pieza nueva en su pose (relleno de la pieza en tono `accent` si vale, `ghost-invalid` si
   * no) y la de antes oculta. null la quita.
   */
  mostrarPrevia(previas: readonly PreviaDibujo[] | null, valida = true, herramientas: readonly PreviaDibujo[] = []): void {
    DibujoModelar.vaciar(this.grupoPrevia);
    this.mostrarOcultas();
    if ((!previas || previas.length === 0) && herramientas.length === 0) return;
    const color = valida ? token('--piece-structure', '#c9a26b').lerp(token('--accent', '#1f6feb'), 0.25) : token('--ghost-invalid', '#d04040');
    const colorAristas = valida ? token('--accent', '#1f6feb') : token('--ghost-invalid', '#d04040');
    const poner = (o: Object3D, p: PreviaDibujo) => {
      o.position.set(...p.pieza.posicion);
      o.quaternion.copy(cuaternionDe(p.pieza.rotacion));
      if (p.pieza.espejada) o.scale.set(-1, 1, 1);
    };
    for (const p of previas ?? []) {
      const geo = geometriaDeMalla(p.malla, p.verticesMm ?? undefined);
      const m = new Mesh(geo, new MeshToonMaterial({ color, transparent: !valida, opacity: valida ? 1 : 0.55, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      poner(m, p);
      m.userData.previa = p.pieza.uid;
      this.grupoPrevia.add(m);
      // Las aristas de la pieza nueva, en `accent`: el chaflán del bisel, el corte del bucle y lo subdividido se ven antes de aplicar.
      const geoL = new BufferGeometry();
      geoL.setAttribute('position', new Float32BufferAttribute(segmentosDeAristas(p.malla, p.verticesMm), 3));
      const l = new LineSegments(geoL, new LineBasicMaterial({ color: colorAristas, transparent: true, opacity: 0.9 }));
      poner(l, p);
      l.renderOrder = 5;
      this.grupoPrevia.add(l);
    }
    // BL-T11-ARREGLOS (BL-F11-VIVO 12): la herramienta de Combinar, en `ghost-valid` traslúcido (o `ghost-invalid` si no se puede): deja ver la resta.
    const colorHerr = valida ? token('--ghost-valid', '#1fa187') : token('--ghost-invalid', '#d04040');
    for (const p of herramientas) {
      const m = new Mesh(geometriaDeMalla(p.malla, p.verticesMm ?? undefined), new MeshBasicMaterial({ color: colorHerr, transparent: true, opacity: 0.22, depthWrite: false, side: DoubleSide }));
      poner(m, p);
      m.userData.herramientaPrevia = p.pieza.uid;
      m.renderOrder = 6;
      this.grupoPrevia.add(m);
      const geoL = new BufferGeometry();
      geoL.setAttribute('position', new Float32BufferAttribute(segmentosDeAristas(p.malla, p.verticesMm), 3));
      const l = new LineSegments(geoL, new LineBasicMaterial({ color: colorHerr, transparent: true, opacity: 0.9, depthTest: false }));
      poner(l, p);
      l.renderOrder = 7;
      this.grupoPrevia.add(l);
    }
    this.ocultar(new Set([...(previas ?? []), ...herramientas].map((p) => p.pieza.uid)));
  }

  /** ¿Hay vista previa en la escena? */
  get hayPrevia(): boolean {
    return this.grupoPrevia.children.some((o) => o.userData.previa);
  }

  /**
   * El punto de la vista previa bajo la pantalla (x, y), en el marco del vehículo (m), con su normal y la pieza; null si no toca ninguna. Así el pincel
   * sigue la superficie del trazo (la huella), no la de antes.
   */
  raycastPrevia(x: number, y: number): { pieza: Uid; punto: Vec3; normal: Vec3 } | null {
    if (!this.hayPrevia) return null;
    const r = this.escena.rayoPantalla(x, y);
    const rc = new Raycaster(new Vector3(...r.origen), new Vector3(...r.dir).normalize());
    const h = rc.intersectObjects(this.grupoPrevia.children.filter((o) => (o as Mesh).isMesh && o.userData.previa), false)[0];
    if (!h || !h.face) return null;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    // Con la cara de atrás (DoubleSide) la normal mira lejos del rayo: se da vuelta hacia afuera.
    if (n.dot(rc.ray.direction) > 0) n.negate();
    return { pieza: h.object.userData.previa as Uid, punto: [h.point.x, h.point.y, h.point.z], normal: [n.x, n.y, n.z] };
  }

  /**
   * La caja de control (`CajaControl.md` 2): un cubito por punto (`surface-raised`, el elegido `accent`), líneas `world-outline` discontinuas entre vecinos y,
   * si la caja se plegó (CC4), en `ghost-invalid`. null la quita.
   */
  mostrarCaja(caja: CajaControl | null, elegido: number | null = null, plegada = false): void {
    DibujoModelar.vaciar(this.grupoCaja);
    this.puntos = caja ? caja.puntos.map((p) => [...p] as Vec3) : [];
    if (!caja) return;
    const borde = plegada ? token('--ghost-invalid', '#d04040') : token('--world-outline', '#1b1b1b');
    const seg: number[] = [];
    for (const [a, b] of lineasDeCaja(caja.puntosPorEje)) seg.push(...caja.puntos[a]!, ...caja.puntos[b]!);
    const geoL = new BufferGeometry();
    geoL.setAttribute('position', new Float32BufferAttribute(seg, 3));
    const lineas = new LineSegments(geoL, new LineDashedMaterial({ color: borde, dashSize: 0.04, gapSize: 0.03, depthTest: false, transparent: true }));
    lineas.computeLineDistances();
    lineas.renderOrder = 10;
    this.grupoCaja.add(lineas);
    const geoP = new BoxGeometry(LADO_PUNTO_CAJA_M, LADO_PUNTO_CAJA_M, LADO_PUNTO_CAJA_M);
    const normal = new MeshBasicMaterial({ color: token('--surface-raised', '#ffffff'), depthTest: false, transparent: true });
    const elegidoMat = new MeshBasicMaterial({ color: token('--accent', '#1f6feb'), depthTest: false, transparent: true });
    caja.puntos.forEach((p, i) => {
      const m = new Mesh(geoP, i === elegido ? elegidoMat : normal);
      m.position.set(...p);
      m.renderOrder = 11;
      m.userData.puntoCaja = i;
      if (i === elegido) m.scale.setScalar(1.4);
      this.grupoCaja.add(m);
    });
  }

  /** El punto de la caja bajo la pantalla (x, y), a menos de `RADIO_TOQUE_PUNTO_PX` (el más cercano), o null. */
  puntoCajaBajo(x: number, y: number): number | null {
    let mejor: number | null = null;
    let d = RADIO_TOQUE_PUNTO_PX;
    this.puntos.forEach((p, i) => {
      const q = this.escena.aPantalla(p);
      const dd = Math.hypot(q.x - x, q.y - y);
      if (dd <= d) (d = dd, (mejor = i));
    });
    return mejor;
  }

  /** Cuántos puntos de la caja se dibujan (0 sin caja). */
  get puntosDibujados(): number {
    return this.puntos.length;
  }

  /** Quita todo lo de Modelar de la escena. */
  limpiar(): void {
    this.mostrarCaja(null);
    this.mostrarPrevia(null);
  }
}
