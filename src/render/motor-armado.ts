// Nodo `render-escena` (F17, D-150, D-155): los motores armados a mano, dibujados por partes. Cada parte que se mueve (cigüeñal con su volante, cada biela, cada pistón)
// cuelga de un soporte en el cuerpo del vehículo, y el soporte lleva la pose de `src/manejo/motor-armado.ts`. Las piezas de una parte, y las que van quietas en el
// cuerpo del motor, se juntan en una malla y un contorno con la misma forma y el mismo color: un motor de 40 piezas pasa de 80 llamadas a unas 20.
// Una pieza que se ve distinta (pintada por el diagnóstico o una capa, abollada, transparente, suelta, la cámara) sale de la malla junta y se dibuja con la suya; las
// que están juntas siguen en la escena, en la capa `CAPA_JUNTAS`, que las cámaras no ven, para tocarlas y para saber dónde están.
import { BufferAttribute, BufferGeometry, Color, Group, LineBasicMaterial, LineSegments, Matrix3, Matrix4, Mesh, MeshToonMaterial, Quaternion, Vector3, type Object3D } from 'three';
import type { Uid } from '../contratos/comunes';
import { posesDePartes, posesVacias, type CinematicaMotor, type PoseParte } from '../manejo/motor-armado';

/** La capa (`Layers`) de las piezas que ya se ven en una malla junta. */
export const CAPA_JUNTAS = 1;

/** Una pieza de la prueba: su malla y su contorno. */
export interface PiezaDibujada {
  malla: Mesh;
  contorno: LineSegments;
}

/** Los triángulos de una malla y sus vértices, ya en el marco del soporte. */
interface Trozo {
  posiciones: Float32Array;
  normales: Float32Array;
  colores: Float32Array;
  indices: number[];
}

const v = new Vector3();

/** Las mallas de una pieza (la suya y las que cuelgan de ella), o null si alguna no se puede juntar: no es de color liso y opaco. */
function mallasDe(p: PiezaDibujada): Mesh[] | null {
  const mallas: Mesh[] = [];
  let juntable = true;
  p.malla.traverse((o) => {
    if (!juntable || (o as Group).isGroup) return;
    const m = o as Mesh;
    const mat = m.material as MeshToonMaterial;
    if (!m.isMesh || !(mat instanceof MeshToonMaterial) || mat.transparent) juntable = false;
    else mallas.push(m);
  });
  return juntable ? mallas : null;
}

function trozoDe(m: Mesh, aSoporte: Matrix4): Trozo {
  const pos = m.geometry.getAttribute('position');
  const nor = m.geometry.getAttribute('normal');
  const mat = m.material as MeshToonMaterial;
  const col = mat.vertexColors ? m.geometry.getAttribute('color') : null;
  const n = pos.count;
  const t: Trozo = { posiciones: new Float32Array(n * 3), normales: new Float32Array(n * 3), colores: new Float32Array(n * 3), indices: [] };
  const normal = new Matrix3().getNormalMatrix(aSoporte);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(aSoporte).toArray(t.posiciones, i * 3);
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(normal).normalize().toArray(t.normales, i * 3);
    t.colores[i * 3] = mat.color.r * (col ? col.getX(i) : 1);
    t.colores[i * 3 + 1] = mat.color.g * (col ? col.getY(i) : 1);
    t.colores[i * 3 + 2] = mat.color.b * (col ? col.getZ(i) : 1);
  }
  t.indices = m.geometry.index ? Array.from(m.geometry.index.array) : Array.from({ length: n }, (_, i) => i);
  // Una pieza `espejada` lleva escala negativa: se da vuelta el frente de sus caras, como hace three.js al dibujarla sola.
  if (aSoporte.determinant() < 0) for (let i = 0; i + 2 < t.indices.length; i += 3) [t.indices[i + 1], t.indices[i + 2]] = [t.indices[i + 2]!, t.indices[i + 1]!];
  return t;
}

/** Cómo se veía una pieza al juntarla: mientras siga igual, la dibuja la malla junta. */
interface Miembro {
  uid: Uid;
  p: PiezaDibujada;
  objetos: Object3D[];
  material: MeshToonMaterial;
  color: Color;
  geometria: BufferGeometry;
  hijos: number;
  giro: Quaternion;
  /** Su parte de los índices de la malla y del contorno: [desde, cuántos]. */
  tramoMalla: [number, number];
  tramoLineas: [number, number];
  /** Quién la dibuja: la malla junta, la suya, o la vista del motor por dentro (`motor-interior.ts`). */
  estado: 'junta' | 'suya' | 'tapada' | null;
}

/** Las piezas que no se mueven entre sí, en una malla y un contorno. */
class MallaJunta {
  readonly malla: Mesh;
  readonly lineas: LineSegments;
  private readonly miembros: Miembro[] = [];
  private readonly indicesMalla: Uint32Array;
  private readonly indicesLineas: Uint32Array;

  constructor(piezas: { uid: Uid; p: PiezaDibujada; mallas: Mesh[] }[]) {
    const trozos: Trozo[] = [];
    const lineas: Float32Array[] = [];
    let [nIndices, nLineas] = [0, 0];
    for (const { uid, p, mallas } of piezas) {
      const desde = nIndices;
      p.malla.updateMatrix();
      for (const m of mallas) {
        const aSoporte = new Matrix4();
        for (let o: Object3D | null = m; o; o = o === p.malla ? null : o.parent) {
          o.updateMatrix();
          aSoporte.premultiply(o.matrix);
        }
        const t = trozoDe(m, aSoporte);
        nIndices += t.indices.length;
        trozos.push(t);
      }
      p.contorno.updateMatrix();
      const borde = p.contorno.geometry.getAttribute('position');
      const puntos = new Float32Array(borde.count * 3);
      for (let i = 0; i < borde.count; i++) v.fromBufferAttribute(borde, i).applyMatrix4(p.contorno.matrix).toArray(puntos, i * 3);
      lineas.push(puntos);
      const material = p.malla.material as MeshToonMaterial;
      const objetos: Object3D[] = [p.contorno];
      p.malla.traverse((o) => objetos.push(o));
      this.miembros.push({
        uid,
        p,
        objetos,
        material,
        color: material.color.clone(),
        geometria: p.malla.geometry,
        hijos: p.malla.children.length,
        giro: p.malla.quaternion.clone(),
        tramoMalla: [desde, nIndices - desde],
        tramoLineas: [nLineas, borde.count],
        estado: null,
      });
      nLineas += borde.count;
    }
    const juntar = (de: (t: Trozo) => Float32Array) => {
      const r = new Float32Array(trozos.reduce((s, t) => s + de(t).length, 0));
      let o = 0;
      for (const t of trozos) (r.set(de(t), o), (o += de(t).length));
      return new BufferAttribute(r, 3);
    };
    this.indicesMalla = new Uint32Array(nIndices);
    let [o, base] = [0, 0];
    for (const t of trozos) {
      for (const i of t.indices) this.indicesMalla[o++] = base + i;
      base += t.posiciones.length / 3;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', juntar((t) => t.posiciones));
    geo.setAttribute('normal', juntar((t) => t.normales));
    geo.setAttribute('color', juntar((t) => t.colores));
    geo.setIndex(new BufferAttribute(new Uint32Array(nIndices), 1));
    this.malla = new Mesh(geo, new MeshToonMaterial({ vertexColors: true }));
    this.malla.name = 'motor-armado';

    const bordes = new BufferGeometry();
    const puntos = new Float32Array(nLineas * 3);
    let l = 0;
    for (const x of lineas) (puntos.set(x, l), (l += x.length));
    bordes.setAttribute('position', new BufferAttribute(puntos, 3));
    this.indicesLineas = Uint32Array.from({ length: nLineas }, (_, i) => i);
    bordes.setIndex(new BufferAttribute(new Uint32Array(nLineas), 1));
    const deMuestra = piezas[0]!.p.contorno.material as LineBasicMaterial;
    this.lineas = new LineSegments(bordes, new LineBasicMaterial({ color: deMuestra.color, transparent: true, opacity: deMuestra.opacity }));
  }

  lleva(uid: Uid): boolean {
    return this.miembros.some((m) => m.uid === uid);
  }

  /** Pone cada pieza en la malla junta o la deja con la suya, según cómo se ve ahora. `enSuSitio`: sigue colgada del mismo soporte que la malla junta. `tapada`: la dibuja la vista por dentro. */
  alDia(enSuSitio: (uid: Uid) => boolean, tapada: (uid: Uid) => boolean): void {
    let cambio = false;
    for (const m of this.miembros) {
      const { malla, contorno } = m.p;
      const junta =
        malla.material === m.material &&
        !m.material.transparent &&
        m.material.color.equals(m.color) &&
        malla.geometry === m.geometria &&
        malla.children.length === m.hijos &&
        malla.quaternion.equals(m.giro) &&
        malla.visible &&
        contorno.visible &&
        enSuSitio(m.uid);
      const estado = tapada(m.uid) ? 'tapada' : junta ? 'junta' : 'suya';
      if (estado === m.estado) continue;
      const estaba = m.estado === 'junta';
      m.estado = estado;
      for (const o of m.objetos) o.layers.set(estado === 'suya' ? 0 : CAPA_JUNTAS);
      const esta = estado === 'junta';
      if (esta === estaba) continue;
      cambio = true;
      // Fuera de la malla junta, sus triángulos y sus líneas quedan en un solo punto: no se dibujan.
      const poner = (g: BufferGeometry, todos: Uint32Array, [desde, n]: [number, number]) => {
        const destino = g.index!.array as Uint32Array;
        if (esta) destino.set(todos.subarray(desde, desde + n), desde);
        else destino.fill(0, desde, desde + n);
        g.index!.needsUpdate = true;
      };
      poner(this.malla.geometry, this.indicesMalla, m.tramoMalla);
      poner(this.lineas.geometry, this.indicesLineas, m.tramoLineas);
    }
    if (cambio) this.malla.visible = this.lineas.visible = this.miembros.some((m) => m.estado === 'junta');
  }
}

/** Una parte: sus piezas, la malla que las junta y, si se mueve, un soporte por cada cuerpo en el que haya piezas suyas. */
interface Parte {
  piezas: Uid[];
  junta: MallaJunta | null;
  /** El cuerpo del que cuelga la malla junta. */
  cuerpoJunta: number;
  /** Su motor y su lugar en `CinematicaMotor.partes`; null si va quieta en el cuerpo. */
  mueve: { motor: MotorDibujado; indice: number } | null;
  soportes: Map<number, Group>;
  /** El cuerpo de la parte con el vehículo entero. */
  cuerpoInicial: number;
  /** El cilindro con el que se dibuja siempre una biela o un pistón, aunque se suelte (BL-VR-29); null en lo demás. */
  dentroDe: Uid | null;
}

interface MotorDibujado {
  cinematica: CinematicaMotor;
  poses: PoseParte[];
}

/** Dónde está cada pieza de la prueba y el grupo de cada cuerpo, que son de la escena. */
export interface EscenaDelMotor {
  piezas: ReadonlyMap<Uid, PiezaDibujada>;
  cuerpoDe: (uid: Uid) => number | undefined;
  /** En qué cuerpo iba con el vehículo entero. Al abrir la repetición desde el taller no es el de ahora. */
  cuerpoAlEmpezar?: ((uid: Uid) => number | undefined) | undefined;
  grupo: (cuerpo: number) => Group;
}

export class DibujoMotoresArmados {
  private readonly motores = new Map<Uid, MotorDibujado>();
  private readonly partes: Parte[] = [];
  private readonly parteDe = new Map<Uid, Parte>();
  /** El cuerpo con el que se dibuja cada pieza: el suyo, o el de su cilindro si es una biela o un pistón. */
  private readonly cuerpos = new Map<Uid, number>();

  constructor(
    cinematicas: readonly CinematicaMotor[],
    private readonly escena: EscenaDelMotor,
  ) {
    const agregar = (piezas: readonly Uid[], mueve: Parte['mueve']) => {
      const suyas = piezas.filter((uid) => escena.piezas.has(uid) && !this.parteDe.has(uid) && escena.cuerpoDe(uid) !== undefined);
      if (suyas.length === 0) return;
      const c = mueve?.motor.cinematica;
      const dentroDe = c?.bloques[c.partes[mueve!.indice]!.cilindro] ?? null;
      for (const uid of suyas) this.cuerpos.set(uid, (dentroDe === null ? undefined : escena.cuerpoDe(dentroDe)) ?? escena.cuerpoDe(uid)!);
      const parte: Parte = {
        piezas: suyas,
        junta: null,
        cuerpoJunta: NaN,
        mueve,
        soportes: new Map(),
        cuerpoInicial: escena.cuerpoAlEmpezar?.(suyas[0]!) ?? this.cuerpos.get(suyas[0]!)!,
        dentroDe,
      };
      const juntables = suyas.flatMap((uid) => {
        const p = escena.piezas.get(uid)!;
        const mallas = mallasDe(p);
        return mallas ? [{ uid, p, mallas }] : [];
      });
      if (juntables.length > 0) parte.junta = new MallaJunta(juntables);
      this.partes.push(parte);
      for (const uid of suyas) {
        this.parteDe.set(uid, parte);
        this.colgar(uid, parte);
      }
      this.colgarJunta(parte);
    };
    for (const c of cinematicas) {
      const motor: MotorDibujado = { cinematica: c, poses: posesVacias(c) };
      this.motores.set(c.uid, motor);
      c.partes.forEach((p, indice) => agregar(p.piezas, { motor, indice }));
    }
    // Lo que va quieto en el cuerpo de cada motor (bloque, culata, bancada y el resto del chasis), después: dos motores pueden compartirlo.
    for (const c of cinematicas) agregar(c.bancada, null);
    this.alDia();
  }

  private soporte(parte: Parte, cuerpo: number): Group {
    if (!parte.mueve) return this.escena.grupo(cuerpo);
    let s = parte.soportes.get(cuerpo);
    if (!s) {
      s = new Group();
      parte.soportes.set(cuerpo, s);
      this.escena.grupo(cuerpo).add(s);
    }
    return s;
  }

  private colgar(uid: Uid, parte: Parte): void {
    const p = this.escena.piezas.get(uid)!;
    this.soporte(parte, this.cuerpos.get(uid)!).add(p.malla, p.contorno);
  }

  /** La malla junta va donde están más piezas de su parte. */
  private colgarJunta(parte: Parte): void {
    if (!parte.junta) return;
    const cuenta = new Map<number, number>();
    for (const uid of parte.piezas) cuenta.set(this.cuerpos.get(uid)!, (cuenta.get(this.cuerpos.get(uid)!) ?? 0) + 1);
    const cuerpo = [...cuenta].sort((a, b) => b[1] - a[1])[0]![0];
    if (cuerpo === parte.cuerpoJunta) return;
    parte.cuerpoJunta = cuerpo;
    this.soporte(parte, cuerpo).add(parte.junta.malla, parte.junta.lineas);
  }

  private posar(parte: Parte, soporte: Group): void {
    const pose = parte.mueve!.motor.poses[parte.mueve!.indice]!;
    soporte.position.copy(pose.posicion);
    soporte.quaternion.copy(pose.giro);
  }

  /** Pone el motor `uid` con su cigüeñal a `anguloGrados`. Lo que se soltó de él y se fue a otro cuerpo queda como estaba al soltarse. */
  mover(uid: Uid, anguloGrados: number): void {
    const motor = this.motores.get(uid);
    if (!motor || !Number.isFinite(anguloGrados)) return;
    posesDePartes(motor.cinematica, anguloGrados, motor.poses);
    const suCuerpo = this.cuerpos.get(uid);
    for (const parte of this.partes) {
      if (parte.mueve?.motor !== motor) continue;
      for (const [cuerpo, s] of parte.soportes) if (cuerpo === parte.cuerpoInicial || cuerpo === suCuerpo) this.posar(parte, s);
    }
  }

  /**
   * Una pieza pasó a otro cuerpo: se va con la pose que tiene ahora. Una biela o un pistón rotos no: se quedan en su última pose dentro de su cilindro, y van con él
   * si es él quien se suelta (D-150, BL-VR-29). Devuelve false si no es de un motor (la mueve la escena).
   */
  moverPieza(uid: Uid, cuerpo: number): boolean {
    const parte = this.parteDe.get(uid);
    if (!parte) return false;
    if (parte.dentroDe === null) this.llevar(parte, [uid], cuerpo);
    for (const p of this.partes) if (p.dentroDe === uid) this.llevar(p, p.piezas, cuerpo);
    return true;
  }

  private llevar(parte: Parte, piezas: readonly Uid[], cuerpo: number): void {
    for (const uid of piezas) {
      this.cuerpos.set(uid, cuerpo);
      this.colgar(uid, parte);
    }
    if (parte.mueve) this.posar(parte, this.soporte(parte, cuerpo));
    this.colgarJunta(parte);
  }

  /** ¿Va esta pieza en una malla junta (o puede volver a ella)? */
  lleva(uid: Uid): boolean {
    return this.parteDe.get(uid)?.junta?.lleva(uid) ?? false;
  }

  /** Antes de dibujar: cada pieza que se ve distinta sale de su malla junta, y la que volvió a verse como siempre entra. `tapada`: la dibuja la vista por dentro. */
  alDia(tapada: (uid: Uid) => boolean = () => false): void {
    for (const parte of this.partes) parte.junta?.alDia((uid) => this.cuerpos.get(uid) === parte.cuerpoJunta, tapada);
  }
}
