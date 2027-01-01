// Nodo `dibujo-motor` (F24, D-209): un motor propio puesto en el vehículo. Cuelga de la malla de su pieza (su caja), así que va con ella a donde vaya: su cuerpo, su espejo, sus poses y su vista.
// Las formas son del molde, que comparten las piezas con el mismo motor; los materiales y el ángulo son suyos.
import {
  Bone,
  type Box3,
  type BufferGeometry,
  type Color,
  DetachedBindMode,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import type { MaterialDePieza } from '../escena/materiales';
import type { Cuerpo, Molde } from './molde';

/** Cuántas piezas de un motor roto se salen de su sitio, y cuánto, en partes de su caja. */
const PARTE_SUELTA = 0.55;
const SALTO = 0.35;
/** El humo de un motor roto: bolas que suben y se abren. */
const BOLAS = 14;
const SUBE_M = 2.2;
const HUMO_S = 3.5;
const OPACIDAD_HUMO = 0.28;
/** El color del humo es del dibujo, como el del agua: no sale de la interfaz. */
const COLOR_HUMO = '#4a4f55';

const RAYO_NO = (): void => {};
const [m4, mPose] = [new Matrix4(), new Matrix4()];
const [vA, vB, vC] = [new Vector3(), new Vector3(), new Vector3()];
const DERECHO = new Quaternion();

/** Un número de 0 a 1 que sale siempre igual para la misma pieza. Pura. */
function azar(i: number, k: number): number {
  const x = Math.sin(i * 127.1 + k * 311.7 + 17.3) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Lo que se corre la pieza `i` de un motor roto, sin sacarla de la caja del motor. `caja`: la de la pieza, en su sitio. Una que no cabe girada se queda donde está. Pura.
 */
export function desplazoDeRoto(i: number, caja: Box3, entera: Box3): Matrix4 | null {
  if (azar(i, 0) > PARTE_SUELTA) return null;
  const centro = caja.getCenter(new Vector3());
  const radio = caja.getSize(new Vector3()).length() / 2;
  const medida = entera.getSize(new Vector3());
  const [min, max] = [entera.min, entera.max];
  const a = new Vector3();
  for (const k of ['x', 'y', 'z'] as const) {
    const [lo, hi] = [min[k] + radio, max[k] - radio];
    if (lo > hi) return null;
    const salto = (azar(i, { x: 1, y: 2, z: 3 }[k]) - (k === 'y' ? 0.3 : 0.5)) * 2 * SALTO * medida[k];
    a[k] = Math.min(hi, Math.max(lo, centro[k] + salto));
  }
  const eje = new Vector3(azar(i, 4) - 0.5, azar(i, 5) - 0.5, azar(i, 6) - 0.5).normalize();
  return new Matrix4()
    .makeTranslation(a)
    .multiply(new Matrix4().makeRotationAxis(eje, azar(i, 7) * Math.PI * 2))
    .multiply(new Matrix4().makeTranslation(centro.negate()));
}

/** Los materiales de un motor: uno por manera de dibujarse, para que three no rehaga el programa al pasar de una malla a otra. */
interface Materiales {
  quieto: MaterialDePieza;
  copias: MaterialDePieza;
  huesos: MaterialDePieza;
  bloque: MaterialDePieza;
}

export class DibujoMotorPropio {
  readonly grupo = new Group();
  private readonly materiales: Materiales;
  private readonly copias: InstancedMesh[] = [];
  private readonly bloques: Mesh[] = [];
  private readonly huesos: Bone[] = [];
  private esqueleto: Skeleton | null = null;
  private resortes: InstancedMesh | null = null;
  private humo: InstancedMesh<IcosahedronGeometry, MeshBasicMaterial> | null = null;
  private humoS = 0;
  private elegido: Color | null = null;
  private puesto = { grados: NaN, rpm: 0, roto: false };

  constructor(
    readonly molde: Molde,
    material: () => MaterialDePieza,
  ) {
    const dos = (): MaterialDePieza => {
      const m = material();
      m.forceSinglePass = true;
      return m;
    };
    this.materiales = { quieto: dos(), copias: dos(), huesos: dos(), bloque: dos() };
    // Siempre «transparente», aunque se vea macizo: pasar de una cosa a la otra obliga a compilar y traba el dibujo.
    this.materiales.bloque.transparent = true;
    this.grupo.name = 'bl-motor-propio';
    const poner = <M extends Mesh>(m: M, sombra = false): M => {
      m.castShadow = sombra;
      m.receiveShadow = m.geometry === molde.quieto;
      // `cuidarSombras` no lo cambia: solo el bloque hace sombra, o el motor costaría el doble.
      m.userData.sombraPropia = true;
      m.raycast = RAYO_NO;
      m.matrixAutoUpdate = false;
      this.grupo.add(m);
      return m;
    };
    if (molde.quieto) poner(new Mesh(molde.quieto, this.materiales.quieto), molde.bloques.length === 0);
    for (const c of molde.copias) this.copias.push(poner(this.repetida(c.geometria, c.cuerpos.length)));
    if (molde.resortes) this.resortes = poner(this.repetida(molde.resortes.geometria, molde.resortes.malla.count));
    if (molde.huesos) {
      const s = poner(new SkinnedMesh(molde.huesos.geometria, this.materiales.huesos));
      s.boundingBox = molde.caja.clone();
      s.boundingSphere = molde.esfera.clone();
      // Los huesos no cuelgan de nadie: llevan su matriz en el marco de la malla, puesta a mano.
      s.bindMode = DetachedBindMode;
      for (let i = 0; i < molde.huesos.cuerpos.length; i++) this.huesos.push(new Bone());
      this.esqueleto = new Skeleton(this.huesos, [...molde.huesos.deCero]);
      s.bind(this.esqueleto, new Matrix4());
    }
    for (const b of molde.bloques) this.bloques.push(poner(new Mesh(b.geometria, this.materiales.bloque), true));
    this.poner(0, 0, false);
  }

  private repetida(g: BufferGeometry, n: number): InstancedMesh {
    const m = new InstancedMesh(g, this.materiales.copias, n);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.boundingBox = this.molde.caja.clone();
    m.boundingSphere = this.molde.esfera.clone();
    return m;
  }

  /** Lo pone como va a esos grados del cigüeñal. `roto`: en pedazos, dentro de su caja. Con lo mismo que la última vez no hace nada. */
  poner(grados: number, rpm: number, roto: boolean): void {
    const p = this.puesto;
    if (p.grados === grados && p.rpm === rpm && p.roto === roto) return;
    this.puesto = { grados, rpm, roto };
    const { molde } = this;
    molde.posar(grados, rpm);
    let i = 0;
    const de = (c: Cuerpo): Matrix4 => {
      const d = roto ? desplazoDeRoto(i, c.caja, molde.caja) : null;
      i++;
      return d ? m4.multiplyMatrices(d, c.guia.matrixWorld) : c.guia.matrixWorld;
    };
    molde.copias.forEach((c, k) => {
      const malla = this.copias[k]!;
      c.cuerpos.forEach((x, j) => malla.setMatrixAt(j, de(x)));
      malla.instanceMatrix.needsUpdate = true;
    });
    molde.huesos?.cuerpos.forEach((x, j) => this.huesos[j]!.matrixWorld.copy(de(x)));
    molde.bloques.forEach((b, k) => {
      if (!b.guia) return;
      this.bloques[k]!.matrix.multiplyMatrices(b.guia.matrixWorld, b.deCero);
      this.bloques[k]!.matrixWorldNeedsUpdate = true;
    });
    const r = molde.resortes?.malla;
    if (r && this.resortes) {
      for (let j = 0; j < r.count; j++) {
        r.getMatrixAt(j, mPose);
        mPose.premultiply(r.matrixWorld);
        if (roto && azar(j, 9) < PARTE_SUELTA) {
          // Un resorte es chico: salta a cualquier parte de la caja.
          molde.caja.getSize(vA).multiplyScalar(0.9);
          molde.caja.getCenter(vB);
          mPose.setPosition(vB.x + (azar(j, 10) - 0.5) * vA.x, vB.y + (azar(j, 11) - 0.5) * vA.y, vB.z + (azar(j, 12) - 0.5) * vA.z);
        }
        this.resortes.setMatrixAt(j, mPose);
      }
      this.resortes.instanceMatrix.needsUpdate = true;
    }
  }

  /** Cuánto se ve el bloque: 1, macizo. */
  opacidadDelBloque(x: number): void {
    const m = this.materiales.bloque;
    m.opacity = x;
    m.depthWrite = x >= 1;
  }

  /** Todo el motor casi invisible: la cámara va adentro. */
  transparentar(si: boolean, opacidad: number): void {
    for (const m of [this.materiales.quieto, this.materiales.copias, this.materiales.huesos]) {
      if (m.transparent !== si) m.needsUpdate = true;
      m.transparent = si;
      m.opacity = si ? opacidad : 1;
      m.depthWrite = !si;
    }
  }

  /** Lo tiñe entero; null, sus colores. */
  tenir(color: Color | null, marcar?: (m: MaterialDePieza) => void): void {
    for (const m of Object.values(this.materiales) as MaterialDePieza[]) {
      if (color) m.color.copy(color);
      else m.color.setScalar(1);
    }
    if (!color && this.elegido) this.materiales.bloque.color.copy(this.elegido);
    if (marcar) for (const m of Object.values(this.materiales) as MaterialDePieza[]) marcar(m);
  }

  /** El bloque del color que se le eligió a la pieza; null, el suyo. */
  colorDelBloque(color: Color | null): void {
    const m = this.materiales.bloque;
    this.elegido = color;
    m.vertexColors = !color;
    m.needsUpdate = true;
    if (color) m.color.copy(color);
  }

  /** El humo de un motor roto: sube derecho aunque el vehículo esté de lado. */
  humear(si: boolean, dtS: number, quieto: boolean): void {
    if (!si) {
      if (this.humo) this.quitarHumo();
      return;
    }
    if (!this.humo) {
      const h = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshBasicMaterial({ color: COLOR_HUMO, transparent: true, opacity: OPACIDAD_HUMO, depthWrite: false }), BOLAS);
      h.boundingBox = this.molde.caja.clone();
      h.boundingSphere = this.molde.esfera.clone();
      h.frustumCulled = false;
      h.castShadow = h.receiveShadow = false;
      h.userData.sombraPropia = true;
      h.raycast = RAYO_NO;
      h.matrixAutoUpdate = false;
      h.name = 'bl-humo-motor';
      this.grupo.add(h);
      this.humo = h;
    }
    if (!quieto) this.humoS += dtS;
    this.grupo.updateWorldMatrix(true, false);
    const aLocal = mPose.copy(this.grupo.matrixWorld).invert();
    const desde = vA.copy(this.molde.caja.getCenter(vB)).applyMatrix4(this.grupo.matrixWorld);
    for (let i = 0; i < BOLAS; i++) {
      const t = (this.humoS / HUMO_S + i / BOLAS) % 1;
      // Nace y se va sin aparecer de golpe.
      const r = (0.08 + 0.34 * t) * Math.min(1, t * 8, (1 - t) * 5);
      vB.set(desde.x + (azar(i, 20) - 0.5) * (0.2 + t), desde.y + 0.1 + SUBE_M * t, desde.z + (azar(i, 21) - 0.5) * (0.2 + t));
      this.humo.setMatrixAt(i, m4.compose(vB, DERECHO, vC.setScalar(Math.max(1e-4, r))).premultiply(aLocal));
    }
    this.humo.instanceMatrix.needsUpdate = true;
  }

  get humeando(): boolean {
    return !!this.humo;
  }

  private quitarHumo(): void {
    this.humo!.removeFromParent();
    this.humo!.geometry.dispose();
    this.humo!.material.dispose();
    this.humo!.dispose();
    this.humo = null;
  }

  /** Suelta lo suyo. Las formas son del molde: las suelta quien lo lleva. */
  liberar(): void {
    this.grupo.removeFromParent();
    if (this.humo) this.quitarHumo();
    for (const m of [...this.copias, this.resortes]) m?.dispose();
    this.esqueleto?.dispose();
    for (const m of Object.values(this.materiales) as MaterialDePieza[]) m.dispose();
  }
}
