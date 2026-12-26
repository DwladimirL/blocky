// Nodo `gizmo-transformacion` (D-82, F9 · BL-T9-EDITOR): la lógica del gizmo de transformación unificado. Un solo gizmo mueve (flechas y disco), gira
// (anillos) y estira (cubos) piezas, grupos, puntos y la pieza que se está colocando, con el dedo, el ratón y el teclado, en los pasos de D-49: 0,5 m
// (`CELDA_M`), 15° (pieza y colocar), el paso del grupo (0,01–0,5 m y 1–90°) y el del punto (0,125 m o 0,01 m). Escribe `EstadoGizmo` (el contrato que la
// escena dibuja) y aplica cada arrastre como un solo paso de deshacer; si lo elegido choca, al soltar vuelve todo a donde estaba.
// Sin DOM ni cámara: la escena le da el asa bajo el puntero (`IdAsa`) y cómo se ven los ejes (`EjeEnPantalla`); el cierre lo engancha en `src/main.ts`.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { BotonEntrada } from '../contratos/entrada';
import type { IdVertice, MallaPieza, VerticeMm } from '../contratos/malla';
import { leerIdArista, MM_POR_M, nombreDeCara, redondearMm } from '../contratos/malla';
import type { AsaGizmo, EjeEnPantalla, EjeGizmo, EjesDeTeclado, EstadoGizmo, IdAsa, ModoGizmo, Seleccion, SeleccionSubelemento, SeleccionTaller } from '../contratos/seleccion';
import {
  asaPorId,
  asaVecina,
  BOTONES_TALLER_F9,
  ejesDeTeclado,
  esEstirable,
  gizmoEnReposo,
  MOVIMIENTO_DE_BOTON,
  NOMBRE_SUBELEMENTO,
  PASO_GIRO_GRADOS,
  PASO_GIZMO_M,
  PASO_SUBELEMENTO_M,
  PASO_SUBELEMENTO_TECNICO_M,
  piezasDe,
  type BotonMovimientoGizmo,
} from '../contratos/seleccion';
import { partirCarasTorcidas } from '../catalogo/malla/deformar/caja';
import { moldearPieza } from './malla';
import { conMedida } from '../historial/nombres';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { nombrePieza } from '../contratos/vehiculo';
import { medidasForma, parametrosEfectivos, recortarParametros, sonDeFabrica } from '../catalogo/parametricas/forma';
import type { BuscarDef } from '../vehiculo/geometria';
import { cuaternionDe, v3 } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import { estaSoldada } from '../vehiculo/soldadura';
import { conQueChoca } from './candidata';
import type { ModoVecinas } from './esculpir';
import { esculpidoActual, moverPuntoEnConjunto } from './esculpir';
import { reemplazarYAcomodar } from './forma';
import { girarPieza } from './giro';
import { centroDe, conUnionesRehechas, girarGrupo, grupoDe, moverGrupo } from './grupo';
import type { EditorSeleccion, ResultadoAccion } from './seleccion';
import { fmtMm } from './seleccion';

const redondear = (x: number, d = 1e4) => Math.round(x * d) / d;
const INDICE: Record<EjeGizmo, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const LETRA: Record<EjeGizmo, string> = { x: 'X', y: 'Y', z: 'Z' };
/** Hacia dónde va cada lado de cada eje del vehículo (X a la izquierda, Y arriba, Z adelante: `CLAUDE.md`). */
const DIRECCION: Record<EjeGizmo, [string, string]> = { x: ['Izquierda', 'Derecha'], y: ['Arriba', 'Abajo'], z: ['Adelante', 'Atrás'] };
/** La medida que cambia al estirar por cada eje. */
const MEDIDA: Record<EjeGizmo, string> = { x: 'Ancho', y: 'Alto', z: 'Largo' };
/** Cómo se ven los ejes en la vista de ¾ del taller cuando la escena aún no dio la proyección (`Gizmo.md`: +Z derecha, +Y arriba, +X hacia el fondo). */
export const EJES_TECLADO_POR_DEFECTO: EjesDeTeclado = { derecha: { eje: 'z', signo: 1 }, arriba: { eje: 'y', signo: 1 }, lejos: { eje: 'x', signo: 1 } };
/** La placa E7 con el foco del teclado en el gizmo. */
export const LECTURA_TECLADO = '← → mover 0,5 m · ↑ ↓ subir y bajar · R girar 15° · Esc soltar';
/** F17 (D-148): lo mismo dentro de la mesa. */
export const LECTURA_TECLADO_MESA = '← → mover 25 mm · ↑ ↓ subir y bajar · R girar 15° · Esc soltar';

const num = (x: number) => redondear(x, 1000).toLocaleString('es-ES', { maximumFractionDigits: 3 });
const conSigno = (x: number) => `${x < 0 ? '−' : '+'}${num(Math.abs(x))}`;

/** Lo que pide el gizmo: un movimiento por un eje (o por el suelo, con el disco), un giro alrededor de un eje o un estirón por una cara. */
export type Transformacion =
  | { modo: 'mover'; delta: Vec3 }
  | { modo: 'girar'; eje: EjeGizmo; grados: number }
  /** `cara`: el lado del eje que se mueve (−1 la cara −, la del cubo); `deltaM`: cuánto crece la medida (negativo encoge). */
  | { modo: 'estirar'; eje: EjeGizmo; cara: 1 | -1; deltaM: number };

export interface ResultadoTransformacion {
  ok: boolean;
  grafo: GrafoVehiculo;
  /** Por qué no se puede, en una frase (con el choque: «Choca con «Motor eléctrico»»). */
  motivo?: string;
  /** Las piezas que se movieron (para dibujar su fantasma). */
  piezas: Uid[];
  /** Al estirar: la medida antes y después, en m. */
  medida?: [number, number];
  avisos: string[];
}

/** Con qué pieza de afuera choca alguna de `grupo` en `g` (para la placa E6), o null. */
export function conQuienChoca(g: GrafoVehiculo, def: BuscarDef, grupo: ReadonlySet<Uid>): Uid | null {
  for (const uid of grupo) {
    const p = g.piezas.find((x) => x.uid === uid);
    const otra = p && conQueChoca(g, def, p, grupo);
    if (otra) return otra;
  }
  return null;
}

function motivoChoque(g: GrafoVehiculo, def: BuscarDef, grupo: ReadonlySet<Uid>, porDefecto: string): string {
  const otra = conQuienChoca(g, def, grupo);
  return otra ? `Choca con «${nombrePieza(g, otra, def)}»` : porDefecto.charAt(0).toUpperCase() + porDefecto.slice(1);
}

/** El centro de lo elegido, en m en el marco del vehículo: el de la caja de las piezas (con sus soldadas), el del punto o el del subelemento. null con «nada». */
export function pivoteDe(grafo: GrafoVehiculo, def: BuscarDef, s: SeleccionTaller): Vec3 | null {
  if (s.tipo === 'nada') return null;
  if (s.tipo === 'subelemento') return centroSubelemento(grafo, s);
  if (s.tipo === 'punto') {
    const p = grafo.piezas.find((x) => x.uid === s.pieza);
    const pt = p && esculpidoActual(grafo, def, s.pieza)?.puntos.find((x) => x.id === s.punto);
    if (!p || !pt) return null;
    return v3(new Vector3(...pt.posicion).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion))).map((x) => redondear(x)) as Vec3;
  }
  const uids = piezasDe(s).filter((u) => grafo.piezas.some((p) => p.uid === u));
  if (uids.length === 0) return null;
  const c = centroDe(grafo, def, uids);
  return [redondear(c.x), redondear(c.y), redondear(c.z)];
}

// — F11 (BL-T11-SUBSEL, D-101): vértices, aristas y caras de la malla de una pieza —

/** El paso de girar un subelemento con el modo técnico, en grados (`Gizmo.md` v4: 0,1°; sin él, `PASO_GIRO_GRADOS`). */
export const PASO_GIRO_SUBELEMENTO_TECNICO_GRADOS = 0.1;

/** Los vértices que mueve un subelemento: el vértice, los dos de cada arista o los de cada cara, sin repetir, en orden de id. Pura. */
export function verticesDeSubelemento(malla: Pick<MallaPieza, 'caras'>, s: Pick<SeleccionSubelemento, 'clase' | 'ids'>): IdVertice[] {
  const r = new Set<IdVertice>();
  for (const id of s.ids) {
    if (s.clase === 'vertice') r.add(id as IdVertice);
    else if (s.clase === 'arista') {
      const ab = leerIdArista(String(id));
      if (ab) (r.add(ab[0]), r.add(ab[1]));
    } else for (const v of malla.caras.find((c) => c.id === id)?.v ?? []) r.add(v);
  }
  return [...r].sort((a, b) => a - b);
}

/** La pose de una pieza para pasar entre su marco (mm, X reflejada si está `espejada`) y el del vehículo (m). */
interface PoseMalla {
  q: Quaternion;
  pos: Vector3;
  sx: 1 | -1;
}
const poseDe = (p: PiezaColocada): PoseMalla => ({ q: cuaternionDe(p.rotacion), pos: new Vector3(...p.posicion), sx: p.espejada ? -1 : 1 });
/** Un punto de la malla (mm, marco de la pieza) en el marco del vehículo (m). */
export function vehiculoDeLocalMm(p: Pick<PiezaColocada, 'rotacion' | 'posicion' | 'espejada'>, mm: readonly number[]): Vec3 {
  const o = poseDe(p as PiezaColocada);
  const v = new Vector3((o.sx * mm[0]!) / MM_POR_M, mm[1]! / MM_POR_M, mm[2]! / MM_POR_M).applyQuaternion(o.q).add(o.pos);
  return [v.x, v.y, v.z];
}
/** Una dirección del vehículo (m) en el marco de la malla de la pieza (mm). */
function direccionLocalMm(o: PoseMalla, d: Vec3): Vector3 {
  const v = new Vector3(...d).applyQuaternion(o.q.clone().invert()).multiplyScalar(MM_POR_M);
  v.x *= o.sx;
  return v;
}

/** El centro de un subelemento (el promedio de sus vértices) en m en el marco del vehículo, o null si la pieza no tiene malla o el subelemento no está. */
export function centroSubelemento(grafo: GrafoVehiculo, s: SeleccionSubelemento): Vec3 | null {
  const p = grafo.piezas.find((x) => x.uid === s.pieza);
  if (!p?.malla) return null;
  const pos = new Map(p.malla.vertices.map((v) => [v.id, v.p]));
  const ids = verticesDeSubelemento(p.malla, s).filter((i) => pos.has(i));
  if (ids.length === 0) return null;
  const c = [0, 1, 2].map((k) => ids.reduce((t, i) => t + pos.get(i)![k]!, 0) / ids.length);
  return vehiculoDeLocalMm(p, c).map((x) => redondear(x)) as Vec3;
}

/**
 * Mueve o gira los vértices de un subelemento en la malla de su pieza (D-101). `t.delta` va en m del vehículo; el giro, alrededor del centro del subelemento
 * y de un eje del vehículo. Los vértices quedan al mm; las caras que se tuercen se parten en triángulos (el primero conserva el id de la cara: los ids de
 * vértice no cambian nunca). La malla se valida (`moldearPieza`: tope de `PA-21`, cerrada, sin cruzarse) y pierde sus convexos (se calculan al soltar, fuera
 * del cuadro). Estirar no aplica. No toca el modelo. Pura.
 */
export function transformarSubelemento(grafo: GrafoVehiculo, def: BuscarDef, s: SeleccionSubelemento, t: Transformacion): ResultadoTransformacion {
  const nada = (motivo: string): ResultadoTransformacion => ({ ok: false, grafo, motivo, piezas: [s.pieza], avisos: [] });
  if (t.modo === 'estirar') return nada(`${NOMBRE_SUBELEMENTO[s.clase][0]}: no se estira, se mueve${s.clase === 'vertice' ? '' : ' o se gira'}.`);
  if (t.modo === 'girar' && s.clase === 'vertice' && s.ids.length === 1) return nada('Un vértice solo se mueve.');
  const i = grafo.piezas.findIndex((x) => x.uid === s.pieza);
  const p = grafo.piezas[i];
  if (!p?.malla) return nada('Esa pieza ya no tiene malla.');
  const m = p.malla;
  const ids = new Set(verticesDeSubelemento(m, s));
  if (ids.size === 0) return nada(`Ese ${NOMBRE_SUBELEMENTO[s.clase][0].toLowerCase()} ya no está.`);
  const o = poseDe(p);
  let mover: (v: VerticeMm) => VerticeMm;
  if (t.modo === 'mover') {
    const d = direccionLocalMm(o, t.delta);
    mover = (v) => redondearMm([v[0] + d.x, v[1] + d.y, v[2] + d.z]);
  } else {
    const elegidos = m.vertices.filter((v) => ids.has(v.id));
    const c = new Vector3(...[0, 1, 2].map((k) => elegidos.reduce((x, v) => x + v.p[k]!, 0) / elegidos.length));
    const eje = direccionLocalMm(o, [t.eje === 'x' ? 1 : 0, t.eje === 'y' ? 1 : 0, t.eje === 'z' ? 1 : 0]).normalize();
    // Con la X reflejada, el giro en el marco de la malla va al revés (el determinante es −1).
    const q = new Quaternion().setFromAxisAngle(eje, ((o.sx * t.grados) * Math.PI) / 180);
    mover = (v) => {
      const w = new Vector3(...v).sub(c).applyQuaternion(q).add(c);
      return redondearMm([w.x, w.y, w.z]);
    };
  }
  const movida: MallaPieza = { ...m, vertices: m.vertices.map((v) => (ids.has(v.id) ? { ...v, p: mover(v.p) } : v)) };
  if (movida.vertices.every((v, k) => v.p.every((x, j) => x === m.vertices[k]!.p[j]))) return nada('Es menos de 1 mm: no cambia nada.');
  const partida = partirCarasTorcidas(m, movida);
  const r = moldearPieza(p, def(p.tipo), () => ({ ok: true, malla: partida }));
  if (!r.ok) return nada(`No se puede: ${r.motivo}`);
  const piezas = [...grafo.piezas];
  piezas[i] = r.pieza;
  return { ok: true, grafo: { ...grafo, piezas }, piezas: [s.pieza], avisos: r.avisos };
}

/** El nombre corto de lo elegido para la lectura del gizmo: «Cara de arriba», «Arista», «2 vértices». */
export function nombreCortoSubelemento(malla: Pick<MallaPieza, 'vertices' | 'caras'> | undefined, s: Pick<SeleccionSubelemento, 'clase' | 'ids'>): string {
  if (s.ids.length > 1) return `${s.ids.length} ${NOMBRE_SUBELEMENTO[s.clase][1]}`;
  if (s.clase === 'cara' && malla) return nombreDeCara(malla, s.ids[0] as number);
  return NOMBRE_SUBELEMENTO[s.clase][0];
}

/**
 * BL-VR-19 (pedido de BL-VR-18): el nombre del paso del historial al mover o girar un subelemento con el gizmo, con su medida: «Mover cara 25 mm»,
 * «Mover 3 vértices 10 mm», «Girar arista 15°». La medida es el largo del desplazamiento (mm) o el giro (°), sin signo. Puro.
 */
export function nombrePasoSubelemento(s: Pick<SeleccionSubelemento, 'clase' | 'ids'>, t: Transformacion): string {
  const que = s.ids.length === 1 ? NOMBRE_SUBELEMENTO[s.clase][0].toLowerCase() : `${s.ids.length} ${NOMBRE_SUBELEMENTO[s.clase][1]}`;
  if (t.modo === 'mover') return conMedida(`Mover ${que}`, Math.round(Math.hypot(...t.delta) * MM_POR_M * 10) / 10, 'mm');
  if (t.modo === 'girar') return conMedida(`Girar ${que}`, Math.abs(t.grados), '°').replace(/ °$/, '°');
  return conMedida(`Estirar ${que}`, Math.abs(t.deltaM) * MM_POR_M, 'mm');
}

/** La lectura de un arrastre de subelemento, en mm o en grados: «Cara de arriba · Y +90 mm», «Arista · giro alrededor de X: +15°». */
export function lecturaSubelemento(nombre: string, asa: AsaGizmo, cantidad: number | [number, number]): string {
  const mm = (x: number) => `${x < 0 ? '−' : '+'}${fmtMm(Math.abs(x) * MM_POR_M)}`;
  if (asa.eje === null) {
    const [x, z] = Array.isArray(cantidad) ? cantidad : [0, 0];
    return `${nombre} · X ${mm(x)} · Z ${mm(z)} mm`;
  }
  const c = Array.isArray(cantidad) ? 0 : cantidad;
  if (asa.modo === 'girar') return `${nombre} · giro alrededor de ${LETRA[asa.eje]}: ${c < 0 ? '−' : '+'}${redondear(Math.abs(c), 10).toLocaleString('es-ES')}°`;
  return `${nombre} · ${LETRA[asa.eje]} ${mm(c * asa.signo)} mm`;
}

/** La placa E7 con el foco del teclado en el gizmo de un subelemento (`Malla.md` MV6; Mayús = 125 mm queda `TODO(spec)`). */
export function lecturaTecladoSubelemento(tecnico: boolean): string {
  return `V vértice · A arista · C cara · Tab recorre · flechas mueven ${tecnico ? '1 mm' : '10 mm'} · Esc suelta`;
}

/**
 * Estira una pieza por una cara: la medida a lo largo del eje del vehículo `eje` crece `deltaM` (o encoge, si es negativo) y la cara opuesta a `cara` queda
 * quieta. Cambia la escala de su forma (`parametros.escala`, en el eje propio de la pieza que más se parece al del vehículo) y corre la pieza media diferencia;
 * las piezas que cuelgan de ella se corren con su punto de unión, como en Forma. Solo las que `esEstirable` acepta, sin soldar y sin esculpir.
 */
export function estirarPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, eje: EjeGizmo, cara: 1 | -1, deltaM: number): ResultadoTransformacion {
  const falla = (motivo: string): ResultadoTransformacion => ({ ok: false, grafo, motivo, piezas: [uid], avisos: [] });
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return falla('Esa pieza ya no está en el catálogo.');
  if (!esEstirable(d)) return falla(`${d.nombre} no se estira: solo las piezas de estructura con forma ajustable.`);
  if (estaSoldada(grafo, uid)) return falla('Está soldada: sepárala para cambiar su tamaño.');
  if (p.esculpido) return falla('Está esculpida: mueve sus puntos en Modelar · Puntos.');
  const q = cuaternionDe(p.rotacion);
  const mundo = new Vector3(eje === 'x' ? 1 : 0, eje === 'y' ? 1 : 0, eje === 'z' ? 1 : 0);
  const locales = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => v.applyQuaternion(q));
  const i = [0, 1, 2].reduce((m, k) => (Math.abs(locales[k]!.dot(mundo)) > Math.abs(locales[m]!.dot(mundo)) ? k : m), 0);
  const sentido = Math.sign(locales[i]!.dot(mundo)) || 1;
  const par = parametrosEfectivos(d, p.parametros);
  const medidas = medidasForma(d, par);
  const antes = medidas[i]!;
  const base = antes / par.escala[i]!;
  const escala = [...par.escala] as Vec3;
  escala[i] = (antes + deltaM) / base;
  const r = recortarParametros(d, { escala }, p.parametros);
  if (r.recortes.length) return falla(`${MEDIDA[eje]} en ${LETRA[eje]}: llega a su ${r.recortes[0]!.limite === 'minimo' ? 'mínimo' : 'máximo'} (de ${num(base * (d.masa.modo === 'parametrica' ? d.masa.rangos.escala[0] : 1))} a ${num(base * (d.masa.modo === 'parametrica' ? d.masa.rangos.escala[1] : 1))} m).`);
  const despues = medidasForma(d, r.parametros)[i]!;
  const crecio = despues - antes;
  if (Math.abs(crecio) < 1e-9) return falla(`${d.nombre} no cambia de ${MEDIDA[eje].toLowerCase()} en ${LETRA[eje]}.`);
  const nueva: PiezaColocada = structuredClone(p);
  if (sonDeFabrica(d, r.parametros)) delete nueva.parametros;
  else nueva.parametros = r.parametros;
  // La cara `cara` se aleja (o se acerca) `crecio`; el centro se corre la mitad hacia ese lado, así la otra cara queda quieta.
  const corrimiento = locales[i]!.clone().multiplyScalar((sentido * cara * crecio) / 2);
  nueva.posicion = v3(new Vector3(...p.posicion).add(corrimiento)).map((x) => redondear(x)) as Vec3;
  nueva.enGrilla = false;
  const a = reemplazarYAcomodar(grafo, def, p, nueva);
  const medida: [number, number] = [redondear(antes), redondear(despues)];
  if (!a.ok) return { ok: false, grafo: a.grafo, motivo: motivoChoque(a.grafo, def, new Set([uid, ...a.desplazadas]), a.motivo ?? 'choca con otra pieza'), piezas: [uid], medida, avisos: [] };
  return { ok: true, grafo: a.grafo, piezas: [uid, ...a.desplazadas], medida, avisos: a.estiradas ? [`${a.estiradas} unión(es) quedan separadas.`] : [] };
}

/**
 * Lo que hace el gizmo con lo elegido, sobre una copia del grafo (puro): mover y girar piezas y grupos (con sus soldadas), estirar una pieza, mover un punto
 * de la escultura (con las vecinas según `vecinas`). No toca el modelo; el editor aplica el grafo al soltar.
 */
export function transformar(grafo: GrafoVehiculo, def: BuscarDef, s: Seleccion, t: Transformacion, op: { vecinas?: ModoVecinas } = {}): ResultadoTransformacion {
  const nada = (motivo: string): ResultadoTransformacion => ({ ok: false, grafo, motivo, piezas: [], avisos: [] });
  if (s.tipo === 'nada') return nada('No hay nada elegido.');
  if (s.tipo === 'punto') {
    if (t.modo !== 'mover') return nada('Un punto solo se mueve.');
    const p = grafo.piezas.find((x) => x.uid === s.pieza);
    const pt = p && esculpidoActual(grafo, def, s.pieza)?.puntos.find((x) => x.id === s.punto);
    if (!p || !pt) return nada('Ese punto ya no está.');
    const local = new Vector3(...t.delta).applyQuaternion(cuaternionDe(p.rotacion).invert()).add(new Vector3(...pt.posicion));
    const r = moverPuntoEnConjunto(grafo, def, s.pieza, s.punto, v3(local).map((x) => redondear(x)) as Vec3, { vecinas: op.vecinas ?? 'apoyar' });
    if (!r.ok) return { ok: false, grafo: r.grafo, motivo: r.motivo ? r.motivo.charAt(0).toUpperCase() + r.motivo.slice(1) : 'Esa forma no es válida.', piezas: [s.pieza], avisos: [] };
    return { ok: true, grafo: r.grafo, piezas: [s.pieza, ...r.desplazadas], avisos: r.avisos };
  }
  const uids = piezasDe(s);
  if (t.modo === 'estirar') {
    if (s.tipo !== 'pieza') return nada('Un grupo no se estira: usa «Tamaño ×½ … ×2».');
    return estirarPieza(grafo, def, s.pieza, t.eje, t.cara, t.deltaM);
  }
  const grupo = new Set(grupoDe(grafo, uids));
  if (t.modo === 'mover') {
    const r = moverGrupo(grafo, def, uids, t.delta);
    if (!r.ok) return { ok: false, grafo: r.grafo, motivo: motivoChoque(r.grafo, def, grupo, r.motivo ?? 'choca con otra pieza'), piezas: r.piezas, avisos: [] };
    return { ok: true, grafo: r.grafo, piezas: r.piezas, avisos: r.avisos };
  }
  // Girar: una pieza sola gira sobre su punto de unión (como hoy, en pasos de 15°); un grupo, sobre su centro y con su paso.
  if (s.tipo === 'pieza') {
    const r = girarPieza(grafo, def, s.pieza, t.eje, t.grados);
    if (!r.ok) return nada(r.motivo.charAt(0).toUpperCase() + r.motivo.slice(1) + '.');
    return { ok: true, grafo: conUnionesRehechas(grafo, r.grafo, def, r.piezas), piezas: r.piezas, avisos: [] };
  }
  const r = girarGrupo(grafo, def, uids, t.eje, t.grados);
  if (!r.ok) return { ok: false, grafo: r.grafo, motivo: motivoChoque(r.grafo, def, grupo, r.motivo ?? 'choca con otra pieza'), piezas: r.piezas, avisos: [] };
  return { ok: true, grafo: r.grafo, piezas: r.piezas, avisos: r.avisos };
}

/** La placa de lectura (`.bl-gizmo__lectura`) de un arrastre, con su unidad. */
export function lecturaDe(asa: AsaGizmo, objetivo: EstadoGizmo['objetivo'], cantidad: number | [number, number], extra: { punto?: string; medida?: [number, number]; enMm?: boolean } = {}): string {
  if (asa.eje === null) {
    const [x, z] = Array.isArray(cantidad) ? cantidad : [0, 0];
    if (extra.enMm) return `Sobre la mesa: X ${conSigno(x * 1000)} · Z ${conSigno(z * 1000)} mm`;
    return `${objetivo === 'punto' && extra.punto ? `Punto ${extra.punto} · ` : ''}Sobre el suelo: X ${conSigno(x)} · Z ${conSigno(z)} m`;
  }
  const c = Array.isArray(cantidad) ? 0 : cantidad;
  const E = LETRA[asa.eje];
  if (asa.modo === 'girar') return `Giro alrededor de ${E}: ${conSigno(c)}°`;
  if (asa.modo === 'estirar') {
    const [a, b] = extra.medida ?? [0, 0];
    return extra.medida ? `${MEDIDA[asa.eje]} en ${E}: ${num(a)} → ${num(b)} m` : `${MEDIDA[asa.eje]} en ${E}: ${conSigno(c)} m`;
  }
  if (objetivo === 'punto') return `Punto ${extra.punto ?? ''} · ${E} ${conSigno(c)} m`;
  if (extra.enMm) return `${DIRECCION[asa.eje][c < 0 ? 1 : 0]} (${E}) ${conSigno(c * 1000)} mm`;
  const celdas = Math.abs(c) / PASO_GIZMO_M;
  const enCeldas = Math.abs(celdas - Math.round(celdas)) < 1e-6 && c !== 0 ? ` · ${Math.round(celdas)} ${Math.round(celdas) === 1 ? 'celda' : 'celdas'}` : '';
  return `${DIRECCION[asa.eje][c < 0 ? 1 : 0]} (${E}) ${conSigno(c)} m${enCeldas}`;
}

/** Cuánto pide un arrastre del puntero sobre un asa, desde cómo se ven los ejes: m a lo largo del eje (flecha y cubo), grados (anillo) o [x, z] en m (disco). */
export function cantidadDePuntero(
  asa: AsaGizmo,
  ejes: Record<EjeGizmo, EjeEnPantalla>,
  /** Recorrido del puntero desde que empezó el arrastre, en px (x a la derecha, y hacia abajo, como `clientX/Y`). */
  dx: number,
  dy: number,
  /** Para los anillos: dónde empezó el puntero y dónde está el centro del gizmo, en px de pantalla. */
  anillo?: { desde: [number, number]; pivote: [number, number] },
): number | [number, number] {
  const d: [number, number] = [dx, -dy];
  // BL-T11-ASAS: las asas N y B no mueven lo elegido; su arrastre lo lleva Modelar (`arrastrarAsaF11`), con la dirección que da `EstadoGizmo.direccionAsa`.
  if (asa.id === 'asaN' || asa.id === 'asaB') return 0;
  if (asa.modo === 'girar' && asa.eje) {
    if (!anillo) return 0;
    const [px, py] = anillo.pivote;
    const a0 = Math.atan2(-(anillo.desde[1] - py), anillo.desde[0] - px);
    const a1 = Math.atan2(-(anillo.desde[1] + dy - py), anillo.desde[0] + dx - px);
    let ang = ((a1 - a0) * 180) / Math.PI;
    while (ang > 180) ang -= 360;
    while (ang < -180) ang += 360;
    // Antihorario en pantalla es + alrededor de un eje que mira a la cámara (regla de la mano derecha); si se aleja, al revés.
    return ang * (ejes[asa.eje].profundidad > 0 ? -1 : 1);
  }
  if (asa.eje === null) {
    // Disco: el recorrido en pantalla como combinación de X y Z (sistema de 2 × 2).
    const [ax, ay] = ejes.x.pantalla;
    const [bx, by] = ejes.z.pantalla;
    const det = ax * by - ay * bx;
    if (Math.abs(det) < 1e-6) return [0, 0];
    return [(d[0] * by - d[1] * bx) / det, (ax * d[1] - ay * d[0]) / det];
  }
  const [ex, ey] = ejes[asa.eje].pantalla;
  const l2 = ex * ex + ey * ey;
  if (l2 < 1e-9) return 0;
  return (asa.signo * (d[0] * ex + d[1] * ey)) / l2;
}

/** Lo que el gizmo pide al taller (cámara, candidata, pasos de las hojas). Todo opcional. */
export interface OpcionesGizmo {
  /** Pasos de la hoja: mover y girar un grupo, mover un punto (Grilla o Libre). */
  pasoGrupoM?: () => number;
  pasoGiroGrupoGrados?: () => number;
  pasoPuntoM?: () => number;
  /** F17 (D-148): el paso de mover dentro de la mesa, en m, para una pieza y para varias; undefined con la mesa cerrada. */
  pasoPiezaM?: () => number | undefined;
  vecinas?: () => ModoVecinas;
  /** Con una pieza nueva en la mano (G3): dónde está el fantasma; null si no se está colocando. */
  colocando?: () => { pivote: Vec3 } | null;
  /** G3: girar el fantasma (los anillos y R); el taller sabe girar la candidata. */
  girarColocar?: (eje: EjeGizmo, grados: number) => void;
  /** Durante un arrastre: el grafo como quedaría y si vale, para el fantasma y la vista previa ▲▼; null al terminar. */
  alPrevia?: (p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean } | null) => void;
  /** Cambió el estado del gizmo (asa activa, foco, arrastre). */
  alCambiar?: () => void;
  /**
   * F11 (BL-T11-SUBSEL): aplicar el grafo de un arrastre que cambió la malla de un subelemento (un paso de deshacer). El taller lo engancha para calcular los
   * convexos fuera del cuadro (`mallaConConvexos`); sin él, se aplica enseguida sin convexos (la física los pide al armar).
   */
  aplicarMalla?: (grafo: GrafoVehiculo, piezas: Uid[], nombre?: string) => void;
  /** F11: el modo técnico está encendido (el subelemento se mueve de a 1 mm y gira de a 0,1°). Sin él, se lee del contexto F10 de la selección. */
  modoTecnico?: () => boolean;
}

type Arrastre = { asa: AsaGizmo; base: GrafoVehiculo; seleccion: SeleccionTaller; cantidad: number | [number, number]; resultado: ResultadoTransformacion | null; giradoColocar: number };

/**
 * El gizmo del taller: lee la selección del editor, escribe `EstadoGizmo` y transforma. Un arrastre es: `empezarArrastre(asa)` → `arrastrar(cantidad)` (cada
 * vez que el puntero se mueve; la cantidad se lleva al paso) → `soltar()` (aplica, un paso de deshacer; si choca, nada cambia) o `cancelar()`.
 */
export class EditorGizmo {
  private foco: IdAsa | null = null;
  private arr: Arrastre | null = null;
  /** El eje de R (como hoy: X, Y y Z lo eligen). */
  ejeGiro: EjeGizmo = 'y';

  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly sel: EditorSeleccion,
    private op: OpcionesGizmo = {},
  ) {}

  ponerOpciones(o: OpcionesGizmo): void {
    this.op = { ...this.op, ...o };
  }

  private get grafo(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  private colocando(): { pivote: Vec3 } | null {
    return this.op.colocando?.() ?? null;
  }

  /** ¿Modo técnico encendido? (lo da el taller o el contexto F10 de la selección). */
  private tecnico(): boolean {
    return this.op.modoTecnico?.() ?? !!this.sel.contexto().f10?.modoTecnico;
  }

  /**
   * F11 (`Gizmo.md` v4): el gizmo de un subelemento es el de punto (flechas y disco; objetivo `punto`), con los anillos si es una arista, una cara o varios
   * vértices. Mueve de a 10 mm y gira de a 15° (1 mm y 0,1° con el modo técnico). El asa N de la cara es de Extruir y Hueco (no está aquí).
   */
  private estadoSubelemento(s: SeleccionSubelemento, grafo: GrafoVehiculo): EstadoGizmo | null {
    const posicion = centroSubelemento(grafo, s);
    if (!posicion) return null;
    const gira = s.clase !== 'vertice' || s.ids.length > 1;
    const asas: IdAsa[] = gira ? ['flechaX', 'flechaY', 'flechaZ', 'anilloX', 'anilloY', 'anilloZ', 'disco'] : ['flechaX', 'flechaY', 'flechaZ', 'disco'];
    const tec = this.tecnico();
    const e: EstadoGizmo = {
      objetivo: 'punto',
      asas,
      activa: null,
      modo: null,
      foco: null,
      pivote: { posicion, orientacionGrados: [0, 0, 0] },
      pasoM: tec ? PASO_SUBELEMENTO_TECNICO_M : PASO_SUBELEMENTO_M,
      pasoGrados: tec ? PASO_GIRO_SUBELEMENTO_TECNICO_GRADOS : PASO_GIRO_GRADOS,
      arrastre: null,
      lectura: null,
    };
    return e;
  }

  /** El estado que la escena dibuja (null sin nada elegido ni pieza en la mano). */
  estado(): EstadoGizmo | null {
    const col = this.colocando();
    const s = this.arr?.seleccion ?? this.sel.seleccionTaller;
    if (!col && s.tipo === 'subelemento') {
      const grafo = this.arr?.resultado?.ok ? this.arr.resultado.grafo : this.grafo;
      const e = this.estadoSubelemento(s, grafo);
      if (!e) return null;
      if (this.foco && !e.asas.includes(this.foco)) this.foco = null;
      e.foco = this.foco;
      const nombre = nombreCortoSubelemento(this.grafo.piezas.find((p) => p.uid === s.pieza)?.malla, s);
      if (this.arr) {
        const a = this.arr;
        e.activa = a.asa.id;
        e.modo = a.asa.modo;
        const cantidad = Array.isArray(a.cantidad) ? Math.hypot(...a.cantidad) : a.cantidad;
        e.arrastre = a.resultado && !a.resultado.ok ? { cantidad, choca: true, motivo: a.resultado.motivo ?? 'No se puede.' } : { cantidad, choca: false };
        e.lectura = lecturaSubelemento(nombre, a.asa, a.cantidad);
      } else if (this.foco) e.lectura = lecturaTecladoSubelemento(this.tecnico());
      return e;
    }
    if (s.tipo === 'subelemento') return null;
    const grafo = this.arr?.resultado?.ok ? this.arr.resultado.grafo : this.grafo;
    const pivote = col ? col.pivote : pivoteDe(grafo, this.def, s);
    if (!pivote) return null;
    const fino = this.op.pasoPiezaM?.();
    const e = gizmoEnReposo(s, this.grafo, this.def, { posicion: pivote, orientacionGrados: [0, 0, 0] }, { colocando: !!col, pasoGrupoM: this.op.pasoGrupoM?.(), pasoGiroGrupoGrados: this.op.pasoGiroGrupoGrados?.(), pasoPuntoM: this.op.pasoPuntoM?.(), ...(fino === undefined ? {} : { pasoPiezaM: fino }) });
    if (!e) return null;
    // El paso de un grupo se redondea a centímetros (`acotarPasoMoverM`): el de la mesa va tal cual.
    if (fino !== undefined && e.objetivo === 'grupo') e.pasoM = fino;
    if (this.foco && !e.asas.includes(this.foco)) this.foco = null;
    e.foco = this.foco;
    if (this.arr) {
      const a = this.arr;
      e.activa = a.asa.id;
      e.modo = a.asa.modo;
      const cantidad = Array.isArray(a.cantidad) ? Math.hypot(...a.cantidad) : a.cantidad;
      e.arrastre = a.resultado && !a.resultado.ok ? { cantidad, choca: true, motivo: a.resultado.motivo ?? 'No cabe ahí.' } : { cantidad, choca: false };
      e.lectura = lecturaDe(a.asa, e.objetivo, a.cantidad, { ...(s.tipo === 'punto' ? { punto: s.punto } : {}), ...(a.resultado?.medida ? { medida: a.resultado.medida } : {}), enMm: fino !== undefined });
    } else if (this.foco) e.lectura = fino === undefined ? LECTURA_TECLADO : LECTURA_TECLADO_MESA;
    return e;
  }

  get arrastrando(): boolean {
    return this.arr !== null;
  }

  /** F11: el grafo como quedaría con el arrastre de ahora, si vale (para dibujar la malla movida); null sin arrastre. */
  get grafoPrevia(): GrafoVehiculo | null {
    return this.arr?.resultado?.ok ? this.arr.resultado.grafo : null;
  }

  /** Tab / Mayús + Tab: el foco pasa al asa siguiente o a la anterior. */
  moverFoco(sentido: 1 | -1): IdAsa | null {
    const e = this.estado();
    this.foco = e ? asaVecina(e.asas, this.foco, sentido) : null;
    this.op.alCambiar?.();
    return this.foco;
  }

  soltarFoco(): void {
    this.foco = null;
    this.op.alCambiar?.();
  }

  /** El dedo o el ratón bajaron sobre el asa `id` (la escena dice cuál): empieza el arrastre. false si esa asa no está o ya hay otro arrastre. */
  empezarArrastre(id: IdAsa): boolean {
    if (this.arr) return false;
    const e = this.estado();
    if (!e || !e.asas.includes(id)) return false;
    this.arr = { asa: asaPorId(id), base: this.modelo.grafo, seleccion: this.sel.seleccionTaller, cantidad: id === 'disco' ? [0, 0] : 0, resultado: null, giradoColocar: 0 };
    this.op.alCambiar?.();
    return true;
  }

  private pasos(e: EstadoGizmo, modo: ModoGizmo): number {
    return modo === 'girar' ? e.pasoGrados : e.pasoM;
  }

  /** El puntero se movió: `cantidad` es lo que pide el arrastre desde que empezó (m, grados o [x, z] m; `cantidadDePuntero`). Se lleva al paso y se calcula. */
  arrastrar(cantidad: number | [number, number]): void {
    const a = this.arr;
    const e = this.estado();
    if (!a || !e) return;
    const paso = this.pasos(e, a.asa.modo);
    const ajustar = (x: number) => redondear(Math.round(x / paso) * paso);
    const c = Array.isArray(cantidad) ? ([ajustar(cantidad[0]), ajustar(cantidad[1])] as [number, number]) : ajustar(cantidad);
    if (JSON.stringify(c) === JSON.stringify(a.cantidad)) return;
    a.cantidad = c;
    if (e.objetivo === 'colocar') {
      // G3: el fantasma gira en vivo; la candidata no es del grafo.
      const total = c as number;
      if (a.asa.eje) this.op.girarColocar?.(a.asa.eje, total - a.giradoColocar);
      a.giradoColocar = total;
      this.op.alCambiar?.();
      return;
    }
    const t = this.transformacion(a.asa, c);
    a.resultado = t
      ? a.seleccion.tipo === 'subelemento'
        ? transformarSubelemento(a.base, this.def, a.seleccion, t)
        : transformar(a.base, this.def, a.seleccion, t, { vecinas: this.op.vecinas?.() ?? this.sel.vecinas })
      : null;
    this.op.alPrevia?.(a.resultado ? { grafo: a.resultado.grafo, piezas: a.resultado.piezas, valida: a.resultado.ok } : null);
    this.op.alCambiar?.();
  }

  private transformacion(asa: AsaGizmo, c: number | [number, number]): Transformacion | null {
    if (asa.eje === null) {
      const [x, z] = Array.isArray(c) ? c : [0, 0];
      return x === 0 && z === 0 ? null : { modo: 'mover', delta: [x, 0, z] };
    }
    const n = Array.isArray(c) ? 0 : c;
    if (n === 0) return null;
    if (asa.modo === 'girar') return { modo: 'girar', eje: asa.eje, grados: n };
    if (asa.modo === 'estirar') return { modo: 'estirar', eje: asa.eje, cara: asa.signo, deltaM: n };
    const delta: Vec3 = [0, 0, 0];
    delta[INDICE[asa.eje]] = n * asa.signo;
    return { modo: 'mover', delta };
  }

  /** Soltar: aplica lo arrastrado como un solo paso de deshacer; si choca o no vale, nada cambia y dice por qué. */
  soltar(): ResultadoAccion {
    const a = this.arr;
    if (!a) return { ok: false, motivo: 'No hay nada que soltar.' };
    this.arr = null;
    this.op.alPrevia?.(null);
    const e = this.estado();
    if (e?.objetivo === 'colocar' || this.colocando()) {
      this.op.alCambiar?.();
      return { ok: true };
    }
    const r = a.resultado;
    this.op.alCambiar?.();
    if (!r) return { ok: true };
    if (!r.ok) return { ok: false, motivo: `${(r.motivo ?? 'No cabe ahí').replace(/\.$/, '')}: vuelve a donde estaba.` };
    if (a.seleccion.tipo === 'subelemento') {
      const sub = a.seleccion;
      const t = this.transformacion(a.asa, a.cantidad);
      this.aplicarMallaConNombre(r.grafo, r.piezas, t ? nombrePasoSubelemento(sub, t) : 'Moldear pieza');
      const nombre = nombreCortoSubelemento(r.grafo.piezas.find((p) => p.uid === sub.pieza)?.malla, sub);
      return { ok: true, aviso: [lecturaSubelemento(nombre, a.asa, a.cantidad), ...r.avisos].join('. ') };
    }
    this.modelo.aplicarCambio(r.grafo);
    const lectura = lecturaDe(a.asa, e?.objetivo ?? 'pieza', a.cantidad, { ...(a.seleccion.tipo === 'punto' ? { punto: a.seleccion.punto } : {}), ...(r.medida ? { medida: r.medida } : {}), enMm: this.op.pasoPiezaM?.() !== undefined });
    return { ok: true, aviso: [lectura, ...r.avisos].join('. ') };
  }

  /**
   * F11 (BL-T11-SUBSEL): mover lo elegido (un subelemento) con números: `deltaMm` en mm del vehículo (X izquierda, Y arriba, Z adelante), enteros. Un paso
   * de deshacer; si la malla no vale, nada cambia y dice por qué. Lo usan los campos en mm de la hoja Malla y el modo técnico.
   */
  moverSubelementoMm(deltaMm: Vec3): ResultadoAccion {
    const s = this.sel.seleccionTaller;
    if (s.tipo !== 'subelemento') return { ok: false, motivo: 'Elige un vértice, una arista o una cara.' };
    if (this.arr) this.cancelar();
    const d = deltaMm.map((x) => Math.round(x)) as Vec3;
    if (d.every((x) => x === 0)) return { ok: false, motivo: 'Es menos de 1 mm: no cambia nada.' };
    return this.aplicarSubelemento(s, { modo: 'mover', delta: d.map((x) => x / MM_POR_M) as Vec3 }, `${nombreCortoSubelemento(this.mallaDe(s.pieza), s)} · ${d.map((x, i) => `${'XYZ'[i]} ${x < 0 ? '−' : '+'}${fmtMm(Math.abs(x))}`).filter((_, i) => d[i] !== 0).join(' · ')} mm`);
  }

  /** F11: llevar el centro del subelemento a una posición, en mm del vehículo (enteros). Un paso de deshacer. */
  ponerSubelementoEnMm(posicionMm: Vec3): ResultadoAccion {
    const s = this.sel.seleccionTaller;
    if (s.tipo !== 'subelemento') return { ok: false, motivo: 'Elige un vértice, una arista o una cara.' };
    const c = centroSubelemento(this.grafo, s);
    if (!c) return { ok: false, motivo: 'Ese subelemento ya no está.' };
    return this.moverSubelementoMm(posicionMm.map((x, i) => Math.round(x) - Math.round(c[i]! * MM_POR_M)) as Vec3);
  }

  /** F11: girar el subelemento alrededor de un eje del vehículo, en grados (con una décima), sobre su centro. Un paso de deshacer. */
  girarSubelemento(eje: EjeGizmo, grados: number): ResultadoAccion {
    const s = this.sel.seleccionTaller;
    if (s.tipo !== 'subelemento') return { ok: false, motivo: 'Elige una arista, una cara o varios vértices.' };
    if (this.arr) this.cancelar();
    const g = Math.round(grados * 10) / 10;
    return this.aplicarSubelemento(s, { modo: 'girar', eje, grados: g }, lecturaSubelemento(nombreCortoSubelemento(this.mallaDe(s.pieza), s), asaPorId(eje === 'x' ? 'anilloX' : eje === 'y' ? 'anilloY' : 'anilloZ'), g));
  }

  private mallaDe(uid: Uid): MallaPieza | undefined {
    return this.grafo.piezas.find((p) => p.uid === uid)?.malla;
  }

  private aplicarSubelemento(s: SeleccionSubelemento, t: Transformacion, lectura: string): ResultadoAccion {
    const r = transformarSubelemento(this.modelo.grafo, this.def, s, t);
    if (!r.ok) return { ok: false, motivo: r.motivo ?? 'No se puede.' };
    this.aplicarMallaConNombre(r.grafo, r.piezas, nombrePasoSubelemento(s, t));
    this.op.alCambiar?.();
    return { ok: true, aviso: [lectura, ...r.avisos].join('. ') };
  }

  /**
   * BL-VR-19: aplica el cambio de malla de un subelemento como UN paso con su nombre («Mover cara 25 mm», `aplicarConNombre`). Con `aplicarMalla` del taller
   * (que calcula los convexos fuera del cuadro y hoy aplica con `aplicarCambio`), mientras corre se le pasa el nombre y su `aplicarCambio` deja el paso con él:
   * así el paso no queda «Moldear pieza» aunque el taller aún no lea `nombre`.
   */
  private aplicarMallaConNombre(g: GrafoVehiculo, piezas: Uid[], nombre: string): void {
    const aplicar = this.op.aplicarMalla;
    if (!aplicar) return void this.modelo.aplicarConNombre(g, nombre);
    const m = this.modelo as unknown as { aplicarCambio: (x: GrafoVehiculo) => void };
    const propio = Object.prototype.hasOwnProperty.call(m, 'aplicarCambio');
    const antes = m.aplicarCambio;
    m.aplicarCambio = (x) => void this.modelo.aplicarConNombre(x, nombre);
    try {
      aplicar(g, piezas, nombre);
    } finally {
      if (propio) m.aplicarCambio = antes;
      else delete (m as Partial<typeof m>).aplicarCambio;
    }
  }

  /** El dedo salió del marco, la pestaña perdió el foco o Esc: el arrastre se cancela y todo queda donde estaba. */
  cancelar(): boolean {
    const a = this.arr;
    if (!a) return false;
    this.arr = null;
    if (a.giradoColocar && a.asa.eje) this.op.girarColocar?.(a.asa.eje, -a.giradoColocar);
    this.op.alPrevia?.(null);
    this.op.alCambiar?.();
    return true;
  }

  /** Un paso de teclado (o de un botón): hace la transformación entera de una vez, como un arrastre de un paso que se suelta enseguida. */
  private paso(id: IdAsa, cantidad: number | [number, number]): ResultadoAccion {
    if (this.arr) this.cancelar();
    if (!this.empezarArrastre(id)) {
      const e = this.estado();
      const asa = asaPorId(id);
      if (e && asa.modo === 'estirar') return { ok: false, motivo: this.motivoSinEstirar() ?? 'Lo elegido no se estira.' };
      return { ok: false, motivo: 'Eso no se puede con lo elegido.' };
    }
    const e = this.estado()!;
    this.arrastrar(typeof cantidad === 'number' ? cantidad * this.pasos(e, asaPorId(id).modo) : cantidad);
    return this.soltar();
  }

  private motivoSinEstirar(): string | null {
    const t = this.sel.seleccionTaller;
    if (t.tipo === 'subelemento') return `${NOMBRE_SUBELEMENTO[t.clase][0]}: no se estira, se mueve${t.clase === 'vertice' ? '' : ' o se gira'}.`;
    const s = this.sel.seleccion;
    if (s.tipo === 'grupo' || s.tipo === 'varias') return 'Un grupo no se estira: usa «Tamaño ×½ … ×2».';
    if (s.tipo === 'punto') return 'Un punto solo se mueve.';
    if (s.tipo !== 'pieza') return null;
    const p = this.grafo.piezas.find((x) => x.uid === s.pieza);
    const d = p && this.def(p.tipo);
    if (!d) return 'Su tipo ya no está en el catálogo.';
    if (!esEstirable(d)) return `${d.nombre} no se estira: solo las piezas de estructura con forma ajustable.`;
    if (p?.soldadura) return 'Está soldada: sepárala para cambiar su tamaño.';
    return null;
  }

  /**
   * Los botones de entrada del gizmo (F9) y los de girar: hace lo que toca con lo elegido. `ejes`: cómo se ven los ejes ahora (de la escena); sin ellos, la vista
   * de ¾ del taller. Devuelve null si el botón no es del gizmo o no hay gizmo (las flechas siguen siendo de la cámara sin nada elegido).
   */
  pulsar(boton: BotonEntrada, ejes?: Record<EjeGizmo, EjeEnPantalla>): ResultadoAccion | null {
    const e = this.estado();
    if (!e) return null;
    if (boton === 'subirNivel') return this.cancelar() ? { ok: true } : this.foco ? (this.soltarFoco(), { ok: true }) : null;
    if (boton === 'asaSiguiente' || boton === 'asaAnterior') {
      this.moverFoco(boton === 'asaSiguiente' ? 1 : -1);
      return { ok: true };
    }
    const giro = boton === 'rotarX' ? 'x' : boton === 'rotarY' ? 'y' : boton === 'rotarZ' ? 'z' : null;
    if (giro || boton === 'rotar' || boton === 'rotarInverso') {
      if (giro) this.ejeGiro = giro;
      const id: IdAsa = this.ejeGiro === 'x' ? 'anilloX' : this.ejeGiro === 'y' ? 'anilloY' : 'anilloZ';
      return this.paso(id, boton === 'rotarInverso' ? -1 : 1);
    }
    if (!(BOTONES_TALLER_F9 as readonly string[]).includes(boton) || !(boton in MOVIMIENTO_DE_BOTON)) return null;
    if (e.objetivo === 'colocar') return null;
    const m = MOVIMIENTO_DE_BOTON[boton as BotonMovimientoGizmo];
    const foco = this.foco ? asaPorId(this.foco) : null;
    // Con un asa con foco, las flechas actúan sobre su eje y en su modo (un anillo gira, un cubo estira).
    if (foco && foco.eje && m.modo === 'mover') return this.paso(foco.id, m.signo);
    const t = ejes ? ejesDeTeclado(ejes) : EJES_TECLADO_POR_DEFECTO;
    const dir = t[m.direccion];
    if (m.modo === 'estirar') {
      // Alt + flechas (`Gizmo.md`): → y ↑ estiran, ← y ↓ encogen; se mueve la cara del lado derecho, de arriba o del fondo de la pantalla.
      const id: IdAsa = dir.eje === 'x' ? 'cuboX' : dir.eje === 'y' ? 'cuboY' : 'cuboZ';
      if (!e.asas.includes(id)) return { ok: false, motivo: this.motivoSinEstirar() ?? 'Lo elegido no se estira.' };
      if (this.arr) this.cancelar();
      if (this.sel.seleccionTaller.tipo === 'subelemento') return { ok: false, motivo: this.motivoSinEstirar()! };
      const r = transformar(this.modelo.grafo, this.def, this.sel.seleccion, { modo: 'estirar', eje: dir.eje, cara: dir.signo, deltaM: m.signo * e.pasoM });
      if (!r.ok) return { ok: false, motivo: r.motivo ?? 'No se puede estirar.' };
      this.modelo.aplicarCambio(r.grafo);
      return { ok: true, aviso: lecturaDe(asaPorId(id), e.objetivo, m.signo * e.pasoM, r.medida ? { medida: r.medida } : {}) };
    }
    if (e.objetivo === 'punto' && dir.eje !== 'y' && !e.asas.includes(dir.eje === 'x' ? 'flechaX' : 'flechaZ')) return null;
    const id: IdAsa = dir.eje === 'x' ? 'flechaX' : dir.eje === 'y' ? 'flechaY' : 'flechaZ';
    return this.paso(id, m.signo * dir.signo);
  }
}
