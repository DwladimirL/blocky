// Nodo `vista-piezas` (F20, D-190): la tapa rayada del corte (*stencil cap*). Un rayo que entra en una pieza cortada y no sale encontró el hueco del corte: se cuentan las caras de atrás y se
// descuentan las de delante en el búfer de plantilla, y donde queda algo se pinta el plano. Las piezas del mismo color comparten tapa, juntas en una sola malla: tres llamadas de dibujo por color.
import {
  AlwaysStencilFunc,
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DecrementWrapStencilOp,
  DoubleSide,
  FrontSide,
  Group,
  IncrementWrapStencilOp,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  OrthographicCamera,
  type Camera,
  Plane,
  PlaneGeometry,
  RepeatWrapping,
  ReplaceStencilOp,
  type Scene,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { PlanoCorte } from '../../contratos/vista-piezas';
import type { PiezaDibujada } from '../escena';
import { cerrada, triangulosDe } from './malla-cerrada';

/** D-190: colores con tapa propia; las piezas de los demás comparten una neutra. */
export const TAPAS_POR_COLOR = 6;
/** Con más triángulos que estos entre todas las piezas cortadas, el corte va sin tapa. */
export const TOPE_TRIANGULOS = 200_000;
/** La tapa se dibuja después de las piezas opacas, que van en el orden 0. */
const ORDEN = 10;
/** Cuánto entra el plano en lo que queda a la vista: en su sitio justo, la cara de un bloque puesto en la cuadrícula coincide con él y parpadea. */
const HOLGURA_M = 0.0004;

/** El plano de three: se ve lo que queda del lado de su normal. Cambia `out`. */
export function planoDe({ eje, sitioM, lado }: Pick<PlanoCorte, 'eje' | 'sitioM' | 'lado'>, out = new Plane()): Plane {
  out.normal.set(0, 0, 0)[eje] = lado;
  out.constant = -lado * sitioM - HOLGURA_M;
  return out;
}

/** Los grupos de tapa: los colores con más piezas, cada uno la suya, y los que sobran juntos con color null. Pura. */
export function repartirPorColor<T extends { color: number }>(piezas: readonly T[], tope = TAPAS_POR_COLOR): { color: number | null; piezas: T[] }[] {
  const porColor = new Map<number, T[]>();
  for (const p of piezas) porColor.set(p.color, [...(porColor.get(p.color) ?? []), p]);
  const orden = [...porColor].sort((a, b) => b[1].length - a[1].length).map(([color, suyas]) => ({ color: color as number | null, piezas: suyas }));
  const sobran = orden.splice(tope).flatMap((g) => g.piezas);
  if (sobran.length) orden.push({ color: null, piezas: sobran });
  return orden;
}

/** La caja de una malla, en el marco del vehículo. */
export function cajaDe(malla: Mesh): Box3 {
  if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
  return malla.geometry.boundingBox!.clone().applyMatrix4(malla.matrixWorld);
}

/** Rayas a 45° que se repiten sin costura: el color de la tapa y el mismo, más oscuro. */
function rayado(): DataTexture {
  const n = 64;
  const datos = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const t = ((x + y) % n) / n;
      // El borde de la raya, suavizado en dos puntos.
      const raya = Math.min(1, Math.max(0, Math.min(t, 0.34 - t) * n * 0.5 + 0.5));
      datos.fill(Math.round(255 - 125 * raya), (y * n + x) * 4, (y * n + x) * 4 + 3);
      datos[(y * n + x) * 4 + 3] = 255;
    }
  const r = new DataTexture(datos, n, n);
  r.colorSpace = SRGBColorSpace;
  r.wrapS = r.wrapT = RepeatWrapping;
  r.magFilter = LinearFilter;
  r.minFilter = LinearMipmapLinearFilter;
  r.generateMipmaps = true;
  r.anisotropy = 4;
  r.needsUpdate = true;
  return r;
}

interface Cuerpo {
  tri: Float32Array;
  matriz: Matrix4;
  color: number;
}

/** Los cuerpos de un grupo en una sola malla, en el marco del vehículo. Uno reflejado se recorre al revés para que sus caras sigan mirando afuera. */
function juntar(cuerpos: readonly Cuerpo[]): BufferGeometry {
  const pos = new Float32Array(cuerpos.reduce((n, c) => n + c.tri.length, 0));
  let o = 0;
  for (const { tri, matriz } of cuerpos) {
    const m = matriz.elements;
    const alReves = matriz.determinant() < 0;
    for (let i = 0; i < tri.length; i += 3) {
      const v = (i / 3) % 3;
      const a = o + i + (alReves && v ? (v === 1 ? 3 : -3) : 0);
      const [x, y, z] = [tri[i]!, tri[i + 1]!, tri[i + 2]!];
      pos[a] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
      pos[a + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
      pos[a + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
    }
    o += tri.length;
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(pos, 3));
}

/** La escena marca cada tanto qué mallas hacen sombra; estas no son cosas, y el plano taparía el sol entero. */
function sinSombra(m: Mesh): Mesh {
  for (const k of ['castShadow', 'receiveShadow'] as const) Object.defineProperty(m, k, { get: () => false, set: () => {} });
  m.raycast = () => {};
  return m;
}

export class TapaCorte {
  readonly grupo = new Group();
  private readonly textura = rayado();
  private readonly cuadro = new PlaneGeometry(1, 1);
  private tapas: { cuenta: BufferGeometry; tapa: Mesh; materiales: MeshBasicMaterial[] }[] = [];
  /** Los materiales de pieza que se cambiaron para ver por dentro, y cómo eran. */
  private readonly tocados = new Map<Material, Material['side']>();
  private firma = '';
  private lado = 1;
  private readonly centro = new Vector3();
  readonly caja = new Box3();
  /** Piezas macizas que se cortan sin tapa: su malla está abierta, o no cupo en el presupuesto. Para las pruebas. */
  sinTapa: string[] = [];

  constructor(
    private readonly escena: Scene,
    /** El plano de la escena: es el mismo objeto siempre, y deslizar solo le cambia los números. */
    private readonly plano: Plane,
    private readonly neutro: Color,
  ) {
    this.grupo.name = 'bl-tapa-corte';
    this.grupo.visible = false;
  }

  get cuantas(): number {
    return this.tapas.length;
  }

  /** Mide lo que se ve, como si no hubiera corte. Con todo oculto, mide todo. */
  medir(piezas: readonly PiezaDibujada[]): void {
    this.caja.makeEmpty();
    const vistas = piezas.filter((p) => p.modo !== 'oculta');
    for (const { malla } of vistas.length ? vistas : piezas) this.caja.union(cajaDe(malla));
  }

  /** Tras aplicar la vista: qué piezas llevan tapa. Con las mismas piezas en el mismo sitio y del mismo color, no rehace nada. */
  poner(piezas: readonly PiezaDibujada[], conTapa: boolean): void {
    this.devolver();
    const macizas = piezas.filter((p) => p.cortada && p.modo === 'normal' && !p.malla.userData.hueco);
    const cuerpos: Cuerpo[] = [];
    this.sinTapa = [];
    let total = 0;
    // La sombra se corta con la pieza.
    for (const p of piezas) if (p.cortada) p.malla.traverse((o) => ((o as Mesh).material as Material | undefined) && ((o as Mesh).material as Material).clippingPlanes && (((o as Mesh).material as Material).clipShadows = true));
    for (const { uid, malla } of macizas) {
      const suyos = conTapa ? this.cuerposDe(malla) : null;
      if (suyos) {
        cuerpos.push(...suyos);
        for (const c of suyos) total += c.tri.length / 9;
      } else {
        this.sinTapa.push(uid);
        this.verPorDentro(malla);
      }
    }
    if (total > TOPE_TRIANGULOS) {
      cuerpos.length = 0;
      this.sinTapa = macizas.map((p) => p.uid);
      for (const { malla } of macizas) this.verPorDentro(malla);
    }
    if (!cuerpos.length) return this.quitarTapas();
    // El lado de la tapa: lo que mide el vehículo de esquina a esquina.
    this.lado = this.caja.getSize(new Vector3()).length() * 1.1;
    this.caja.getCenter(this.centro);
    const firma = cuerpos.map((c) => `${c.color}:${c.tri.length}:${c.tri[0]}:${c.tri[c.tri.length - 1]}:${c.matriz.elements.join()}`).join('|');
    if (firma !== this.firma) {
      this.quitarTapas();
      this.firma = firma;
      repartirPorColor(cuerpos).forEach((g, i) => this.armar(g, ORDEN + i * 3));
      this.grupo.visible = true;
      this.escena.add(this.grupo);
    }
    this.mover();
  }

  /** El plano cambió de sitio, de eje o de lado. */
  mover(): void {
    if (!this.tapas.length) return;
    const p = this.plano.projectPoint(this.centro, new Vector3());
    const mira = new Matrix4().lookAt(this.plano.normal, new Vector3(), Math.abs(this.plano.normal.y) > 0.5 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0));
    for (const { tapa } of this.tapas) {
      tapa.position.copy(p);
      tapa.quaternion.setFromRotationMatrix(mira);
      tapa.scale.setScalar(this.lado);
    }
  }

  /** Sin corte: la escena queda como estaba. */
  quitar(): void {
    this.devolver();
    this.quitarTapas();
    this.sinTapa = [];
  }

  /** La malla de la pieza y lo que lleva puesto encima, si cada cuerpo se cierra. null: la pieza está abierta. Un adorno abierto (el aro de un agujero) no cuenta. */
  private cuerposDe(malla: Mesh): Cuerpo[] | null {
    // Un motor propio se corta sin tapa: su malla es la caja que lo rodea, que no se ve, y adentro hay cien piezas.
    if (malla.userData.conMotorPropio) return null;
    const r: Cuerpo[] = [];
    malla.updateMatrixWorld(true);
    let abierta = false;
    malla.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || abierta || !m.visible) return;
      // Un vidrio se corta sin tapa.
      if ((m.material as Material).transparent) return void (abierta ||= m === malla);
      const tri = triangulosDe(m.geometry);
      const vale = cerrada(tri);
      if (!vale && m === malla) abierta = true;
      const color = (m.material as Partial<MeshBasicMaterial>).color ?? this.neutro;
      if (vale) r.push({ tri, matriz: m.matrixWorld.clone(), color: color.getHex() });
    });
    return abierta ? null : r;
  }

  private armar({ color, piezas }: { color: number | null; piezas: Cuerpo[] }, orden: number): void {
    const cuenta = juntar(piezas);
    const contar = (side: Material['side'], op: Material['stencilZPass']): Mesh => {
      const m = sinSombra(
        new Mesh(
          cuenta,
          new MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [this.plano] }),
        ),
      );
      m.renderOrder = orden;
      return m;
    };
    const tinta = (color === null ? this.neutro.clone() : new Color(color)).lerp(new Color('#ffffff'), 0.25);
    // Pinta donde quedó algo y deja la plantilla en cero para el color que sigue.
    const material = new MeshBasicMaterial({ color: tinta, map: this.textura, side: DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc, stencilFail: ReplaceStencilOp, stencilZFail: ReplaceStencilOp, stencilZPass: ReplaceStencilOp });
    const tapa = sinSombra(new Mesh(this.cuadro, material));
    tapa.renderOrder = orden + 1;
    tapa.frustumCulled = false;
    tapa.name = 'bl-tapa';
    tapa.onBeforeRender = (_r, _s, camara) => this.ajustarRayas(camara);
    const [atras, delante] = [contar(BackSide, IncrementWrapStencilOp), contar(FrontSide, DecrementWrapStencilOp)];
    this.grupo.add(atras, delante, tapa);
    this.tapas.push({ cuenta, tapa, materiales: [atras.material, delante.material, material] as MeshBasicMaterial[] });
  }

  /** Las rayas miden casi lo mismo en la pantalla de cerca y de lejos: su paso cambia de a dobles, para que no naden al acercarse. */
  private ajustarRayas(camara: Camera): void {
    const altoM = camara instanceof OrthographicCamera ? (camara.top - camara.bottom) / camara.zoom : camara.position.distanceTo(this.centro);
    const paso = 2 ** Math.round(Math.log2(Math.max(0.01, altoM) / 60));
    this.textura.repeat.setScalar(this.lado / paso);
  }

  /** Una pieza sin tapa se ve hueca: con sus caras de adentro, no con un agujero hasta el fondo. */
  private verPorDentro(malla: Mesh): void {
    const m = malla.material as Material;
    if (Array.isArray(m) || m.side === DoubleSide) return;
    this.tocados.set(m, m.side);
    m.side = DoubleSide;
    m.needsUpdate = true;
  }

  private devolver(): void {
    for (const [m, side] of this.tocados) {
      m.side = side;
      m.needsUpdate = true;
    }
    this.tocados.clear();
  }

  private quitarTapas(): void {
    for (const t of this.tapas.splice(0)) {
      t.cuenta.dispose();
      for (const m of t.materiales) m.dispose();
    }
    this.grupo.clear();
    this.grupo.visible = false;
    this.grupo.removeFromParent();
    this.firma = '';
  }
}
