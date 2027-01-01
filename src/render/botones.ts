// Nodo `render-escena` (F16, D-141, D-147): los botones cuadrados de las caras planas libres, en una sola malla repetida (`InstancedMesh`), y los que agarra la
// pieza en la mano, en otra chica. Solo dibujo y solo en el taller: no pesan, no chocan y no frenan el aire.
import { BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshToonMaterial, Quaternion, Vector3 } from 'three';
import { ALTO_BOTON_M, CANTO_BOTON_M, escalaDeBoton, MEDIO_LADO_BOTON_M } from '../catalogo/conectores';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { lugaresLibres, tapasDe } from '../editor/conectores/cuadricula';
import { botonPuesto, conectoresPuestos } from '../editor/conectores/puestos';
import type { BuscarDef } from '../vehiculo/geometria';

/** Tope de botones dibujados: con 10 triángulos cada uno quedan dentro de los 40 000 de D-141. Si hay más, van los más cercanos a lo que se mira. */
export const MAX_BOTONES = 4000;
/** Con ritmo bajo, solo los que están a esta distancia del dedo, en m. */
export const CERCA_RITMO_BAJO_M = 2;
/** Cuánto tiene que moverse el dedo para volver a elegir cuáles, en m. */
const MOVER_FOCO_M = 0.25;
const MAX_AGARRADOS = 256;

/** Un botón a la vista: su centro sobre la cara, su giro y el color de su pieza. */
export interface BotonVisible {
  pieza: Uid;
  posicion: Vector3;
  giro: Quaternion;
  /** 1, o 0,2 en los botones de 25 mm de una pieza chica (F17): la misma malla, achicada. */
  escala: number;
}

/** El giro de un botón sobre una cara: su Y por la normal y su X por `u`. El tercer eje se calcula: la cara de una pieza reflejada no viene de mano derecha. */
function giroEnCara(c: { u: Vector3; normal: Vector3 }): Quaternion {
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(c.u, c.normal, new Vector3().crossVectors(c.u, c.normal)));
}

/** Los botones a la vista de un vehículo: los de las caras planas que ninguna otra pieza tapa. Una pieza abollada no lleva (su cara ya no es plana). Pura. */
export function botonesVisibles(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef): BotonVisible[] {
  const r: BotonVisible[] = [];
  const tapas = tapasDe(grafo, def);
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    // Un motor propio (F24) no es una caja lisa: sus botones quedarían en el aire, alrededor del motor.
    if (!d || p.dano || p.motorPropio) continue;
    for (const c of conectoresPuestos(d, p).caras) {
      const libres = lugaresLibres(grafo, def, c, tapas);
      if (!libres.length) continue;
      const giro = giroEnCara(c);
      for (const i of libres) r.push({ pieza: p.uid, posicion: botonPuesto(c, i), giro, escala: escalaDeBoton(c.cara.pasoM) });
    }
  }
  return r;
}

/** El cuadrado bajo, apoyado en y = 0: cuatro costados inclinados por el canto y la cara de arriba. Sin fondo: no se ve. 10 triángulos. */
export function geometriaBoton(extra = 0): BufferGeometry {
  const [b, t, h] = [MEDIO_LADO_BOTON_M + extra, MEDIO_LADO_BOTON_M - CANTO_BOTON_M + extra, ALTO_BOTON_M + extra];
  const abajo = [[-b, 0, -b], [b, 0, -b], [b, 0, b], [-b, 0, b]];
  const arriba = [[-t, h, -t], [t, h, -t], [t, h, t], [-t, h, t]];
  const pos: number[] = [];
  const cara = (p: number[], q: number[], r: number[], s: number[]) => pos.push(...p, ...q, ...r, ...p, ...r, ...s);
  cara(arriba[3]!, arriba[2]!, arriba[1]!, arriba[0]!);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    cara(abajo[j]!, abajo[i]!, arriba[i]!, arriba[j]!);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export class BotonesTaller {
  readonly grupo = new Group();
  private readonly malla: InstancedMesh;
  private readonly marca: InstancedMesh;
  private todos: { pieza: Uid; matriz: Matrix4; posicion: Vector3; color: Color }[] = [];
  private foco: Vector3 | null = null;
  private bajo = false;
  private ocultas: readonly Uid[] = [];

  constructor(acento: Color) {
    this.grupo.name = 'bl-botones';
    this.malla = new InstancedMesh(geometriaBoton(), new MeshToonMaterial({ color: 0xffffff }), MAX_BOTONES);
    this.malla.name = 'bl-boton-cuadrado';
    this.malla.setColorAt(0, new Color(1, 1, 1));
    this.marca = new InstancedMesh(geometriaBoton(0.002), new MeshBasicMaterial({ color: acento, depthTest: false, transparent: true, opacity: 0.9 }), MAX_AGARRADOS);
    this.marca.name = 'bl-boton-agarrado';
    this.marca.renderOrder = 4;
    for (const m of [this.malla, this.marca]) {
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
    }
    this.grupo.add(this.malla, this.marca);
  }

  /** Cuántos se dibujan ahora. */
  get cuantos(): number {
    return this.malla.count;
  }

  get ritmoBajo(): boolean {
    return this.bajo;
  }

  /** Los botones de este vehículo. `colorDe`: el de la pieza como se ve ahora; `poseDe`: dónde deja su mecanismo a la pieza, si no es donde se armó. */
  poner(botones: readonly BotonVisible[], colorDe: (uid: Uid) => Color | null, poseDe: (uid: Uid) => Matrix4 | null): void {
    this.todos = [];
    for (const b of botones) {
      const color = colorDe(b.pieza);
      if (!color) continue;
      const matriz = new Matrix4().compose(b.posicion, b.giro, new Vector3().setScalar(b.escala));
      const pose = poseDe(b.pieza);
      if (pose) matriz.premultiply(pose);
      this.todos.push({ pieza: b.pieza, matriz, posicion: new Vector3().setFromMatrixPosition(matriz), color });
    }
    this.escribir();
  }

  /** N17: con ritmo bajo, solo los que están cerca de `foco` (donde está el dedo). */
  fijarRitmo(bajo: boolean, foco: Vector3): void {
    const seMovio = !this.foco || this.foco.distanceTo(foco) > MOVER_FOCO_M;
    if (bajo === this.bajo && (!seMovio || (!bajo && this.todos.length <= MAX_BOTONES))) return;
    this.bajo = bajo;
    this.foco = foco.clone();
    this.escribir();
  }

  /** Las piezas que no enseñan sus botones ahora: en la que se dibuja, taparían el contorno (`DibujarEnCara.md`). Vacía los devuelve. */
  ocultar(piezas: readonly Uid[]): void {
    if (piezas.join() === this.ocultas.join()) return;
    this.ocultas = [...piezas];
    this.escribir();
  }

  private escribir(): void {
    let lista = this.ocultas.length ? this.todos.filter((b) => !this.ocultas.includes(b.pieza)) : this.todos;
    const f = this.foco;
    if (this.bajo && f) lista = lista.filter((b) => b.posicion.distanceTo(f) <= CERCA_RITMO_BAJO_M);
    if (lista.length > MAX_BOTONES) {
      const c = f ?? new Vector3();
      lista = [...lista].sort((a, b) => a.posicion.distanceToSquared(c) - b.posicion.distanceToSquared(c)).slice(0, MAX_BOTONES);
    }
    lista.forEach((b, i) => {
      this.malla.setMatrixAt(i, b.matriz);
      this.malla.setColorAt(i, b.color);
    });
    this.malla.count = lista.length;
    this.malla.visible = lista.length > 0;
    this.malla.instanceMatrix.needsUpdate = true;
    if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
  }

  /** Los botones que agarra la pieza en la mano, en `accent` (N5). `pasoM`: el de su cuadrícula; ausente, el de siempre. */
  agarrar(centros: readonly Vector3[], cara: { u: Vector3; normal: Vector3; pasoM?: number } | null): void {
    const n = cara ? Math.min(centros.length, MAX_AGARRADOS) : 0;
    const giro = cara ? giroEnCara(cara) : new Quaternion();
    const tamano = new Vector3().setScalar(cara?.pasoM ? escalaDeBoton(cara.pasoM) : 1);
    for (let i = 0; i < n; i++) this.marca.setMatrixAt(i, new Matrix4().compose(centros[i]!, giro, tamano));
    this.marca.count = n;
    this.marca.visible = n > 0;
    this.marca.instanceMatrix.needsUpdate = true;
  }
}
