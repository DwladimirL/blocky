// Nodo `editor-construccion`: esculpir una pieza de estructura ya colocada (`esculpido-piezas`, D-29): mover y sumar puntos de control
// y restarle huecos de caja o cilindro. Puro: calcula el grafo nuevo y lo que cambia; no toca el modelo. El taller lo usa para la
// vista previa mientras se arrastra y para aplicar (un solo paso de deshacer por gesto).
// Las uniones siguen: los puntos de unión van en su cara, las piezas que cuelgan se corren con ellos, y un cambio que se come la cara
// de una unión se rechaza con el motivo (nunca rompe el vehículo).
import type { PiezaEsculpida } from '../catalogo/parametricas/esculpido';
import { conPuntoEnCara, conPuntoMovido, conPuntoSumado, construirEsculpido, cortarCara, rayoTriangulo, esculpidoInicial, huecoPorDefecto, idNuevo, LIMITES_HUECO, parametrosHorneados, sinPunto, topologiaDe } from '../catalogo/parametricas/esculpido';
import { esParametrica, parametrosPorDefecto, sonDeFabrica } from '../catalogo/parametricas/forma';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { Esculpido, GrafoVehiculo, Hueco, PiezaColocada } from '../contratos/vehiculo';
import { MAX_CORTES, MAX_HUECOS, MAX_PUNTOS_CONTROL } from '../contratos/vehiculo';
import { cajasOrientadasSolapan, esculpidaDe, type BuscarDef } from '../vehiculo/geometria';
import { miembrosDe } from '../vehiculo/soldadura';
import { reemplazarYAcomodar, type SeguirUnion } from './forma';
import { cajaParaChoque } from './candidata';
import { Vector3 } from 'three';
import { cuaternionDe } from '../vehiculo/geometria';

/** Hasta dónde se puede llevar un punto de control desde el centro de la pieza, en m. */
export const LIMITE_PUNTO_M = 2.5;

export interface ResultadoEsculpir {
  /** false si el cambio no se puede aplicar (`motivo`); el grafo vuelve igual (o con la pieza donde chocaría) para dibujar el fantasma en rojo. */
  ok: boolean;
  grafo: GrafoVehiculo;
  /** La forma esculpida que quedaría (null si la pieza no es esculpible). */
  esculpido: Esculpido | null;
  /** Malla, volumen y puntos de unión de la forma que quedaría (null si no es válida). */
  pieza: PiezaEsculpida | null;
  motivo?: string;
  /** Avisos que no impiden aplicar (un valor recortado, piezas que se corren…). */
  avisos: string[];
  /** Id del punto o hueco que se sumó, si el cambio sumó uno. */
  id?: string;
  desplazadas: Uid[];
  estiradas: number;
}

/**
 * BL-MOD: qué hacen las piezas unidas mientras se esculpe. `apoyar` (de siempre): cada vecina se queda en su lugar y solo sube o baja por su
 * eje de unión para seguir apoyada. `quietas`: nadie se mueve; la pieza puede quedar encimada con las de su mismo cuerpo rígido (unidas
 * fijas o soldadas), que en la física son un solo cuerpo y no chocan entre sí; con las demás sigue sin poder chocar.
 */
export type ModoVecinas = 'apoyar' | 'quietas';

export interface OpcionesEsculpir {
  vecinas?: ModoVecinas;
  /** BL-MOD parte 2 (interno): piezas que no siguen a la que cambia (las de su grupo soldado, que se esculpen en conjunto). */
  quietasSiempre?: ReadonlySet<Uid>;
}

/** Las piezas del mismo cuerpo rígido que `uid`: unidas por uniones fijas (en cadena) o soldadas con ella. Sin `uid`. */
export function mismoCuerpo(grafo: GrafoVehiculo, uid: Uid): Set<Uid> {
  const visto = new Set<Uid>([uid]);
  const cola = [uid];
  while (cola.length) {
    const x = cola.pop()!;
    const px = grafo.piezas.find((p) => p.uid === x);
    for (const u of grafo.uniones) {
      if (u.tipo !== 'fija') continue;
      const otro = u.a.pieza === x ? u.b.pieza : u.b.pieza === x ? u.a.pieza : null;
      if (otro && !visto.has(otro)) (visto.add(otro), cola.push(otro));
    }
    if (px?.soldadura) for (const p of grafo.piezas) if (p.soldadura === px.soldadura && !visto.has(p.uid)) (visto.add(p.uid), cola.push(p.uid));
  }
  visto.delete(uid);
  return visto;
}

export type CambioEsculpido = (actual: Esculpido, pieza: PiezaEsculpida) => { esculpido: Esculpido; avisos?: string[]; id?: string } | { error: string };

const redondear = (v: number, d = 1e4) => Math.round(v * d) / d;
const limitar = (v: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, v));

/** La forma esculpida actual de una pieza, o la de partida (sus esquinas, con la escala y el ahusado horneados) si todavía no está esculpida. */
export function esculpidoActual(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Esculpido | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d || !esParametrica(d) || d.collider.tipo !== 'caja') return null;
  return p.esculpido && esculpidaDe(d, p) ? structuredClone(p.esculpido) : esculpidoInicial(d, p.parametros);
}

/** ¿Se puede esculpir esta pieza? Si no, el motivo. */
export function motivoNoEsculpible(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): string | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return 'esa pieza ya no existe';
  if (!esParametrica(d) || d.collider.tipo !== 'caja') return `${d.nombre} no se puede esculpir: solo los bloques de estructura`;
  return null;
}

/**
 * Cambia la forma esculpida de una pieza. `cambio` recibe la forma de ahora y devuelve la nueva (o un error).
 * Se rechaza una cara invertida, un hueco que parte o se come la pieza, la cara de una unión que se pierde, y un choque con otra pieza.
 */
export function cambiarEsculpido(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, op: OpcionesEsculpir, cambio: CambioEsculpido): ResultadoEsculpir {
  const falla = (motivo: string, esculpido: Esculpido | null = null, pieza: PiezaEsculpida | null = null): ResultadoEsculpir => ({ ok: false, grafo, esculpido, pieza, motivo, avisos: [], desplazadas: [], estiradas: 0 });
  const no = motivoNoEsculpible(grafo, def, uid);
  if (no) return falla(no);
  const original = grafo.piezas.find((x) => x.uid === uid)!;
  const d = def(original.tipo)!;
  const actual = esculpidoActual(grafo, def, uid)!;
  const antes = construirEsculpido(d, actual);
  if (!antes.valido) return falla(antes.motivo ?? 'la forma esculpida no es válida', actual);
  const r = cambio(actual, antes);
  if ('error' in r) return falla(r.error, actual, antes);
  const pieza = construirEsculpido(d, r.esculpido);
  if (!pieza.valido) return falla(pieza.motivo ?? 'esa forma no es válida', r.esculpido);

  // Una unión que ya existe necesita su punto en su cara.
  const tengo = new Set(pieza.puntosUnion.map((p) => p.id));
  for (const u of grafo.uniones) {
    const mio = u.a.pieza === uid ? u.a : u.b.pieza === uid ? u.b : null;
    if (mio && !tengo.has(mio.punto)) {
      const otro = (mio === u.a ? u.b : u.a).pieza;
      const nombre = def(grafo.piezas.find((x) => x.uid === otro)?.tipo ?? '')?.nombre ?? 'otra pieza';
      return falla(`el hueco se come la cara «${mio.punto}», que está unida a ${nombre}: muévelo o quita esa unión`, r.esculpido, pieza);
    }
  }

  const nueva: PiezaColocada = structuredClone(original);
  nueva.esculpido = r.esculpido;
  const par = parametrosHorneados(d, original.parametros);
  if (sonDeFabrica(d, par)) delete nueva.parametros;
  else nueva.parametros = par;
  const quietas = op.vecinas === 'quietas';
  const cuerpo = quietas ? mismoCuerpo(grafo, uid) : new Set<Uid>();
  // Una pieza soldada puede quedar encimada con su grupo mientras se esculpe en conjunto: son un solo cuerpo.
  const grupo = new Set(miembrosDe(grafo, uid).filter((x) => x !== uid));
  const fijas = op.quietasSiempre ?? new Set<Uid>();
  const contacto = seguirPorContacto(nueva, r.esculpido, pieza);
  const a = reemplazarYAcomodar(
    grafo,
    def,
    original,
    nueva,
    quietas
      ? { seguir: () => new Vector3(), ignorarChoque: cuerpo }
      : { seguir: (...x) => (fijas.has(x[5]) ? new Vector3() : contacto(...x)), ignorarChoque: grupo },
  );
  const avisos = [...(r.avisos ?? [])];
  if (quietas && a.ok) {
    const caja = cajaParaChoque(d, nueva);
    const encimadas = [...cuerpo].filter((x) => {
      const o = grafo.piezas.find((p) => p.uid === x);
      const od = o && def(o.tipo);
      return !!o && !!od && cajasOrientadasSolapan(caja, cajaParaChoque(od, o));
    }).length;
    if (encimadas) avisos.push(`Queda encimada con ${encimadas} pieza(s) de su mismo cuerpo: se ve una dentro de la otra, pero no chocan (son un solo cuerpo en la física).`);
  }
  if (!a.ok && !quietas && a.motivo) a.motivo += '; prueba con «Vecinas quietas»';
  if (a.desplazadas.length) avisos.push(`${a.desplazadas.length} pieza(s) se corren para seguir pegadas.`);
  if (a.estiradas) avisos.push(`${a.estiradas} unión(es) quedan estiradas: hay un anillo de uniones que no se puede acomodar entero.`);
  for (const id of pieza.perdidos) avisos.push(`La cara «${id}» se perdió por un hueco: ya no ofrece su punto de unión.`);
  const salida: ResultadoEsculpir = { ok: a.ok, grafo: a.grafo, esculpido: r.esculpido, pieza, avisos, desplazadas: a.desplazadas, estiradas: a.estiradas };
  if (a.motivo) salida.motivo = a.motivo;
  if (r.id) salida.id = r.id;
  return salida;
}

/** Margen para decir que un punto cae dentro de una cara, en m. */
const MARGEN_CARA_M = 0.005;

function dentroDeTriangulo(p: Vector3, a: Vector3, b: Vector3, c: Vector3): boolean {
  const n = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
  const area2 = n.length();
  if (area2 < 1e-12) return false;
  n.divideScalar(area2);
  // Cada borde deja el punto de su lado (o a menos del margen afuera).
  for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
    const borde = v.clone().sub(u);
    const lado = new Vector3().crossVectors(borde, p.clone().sub(u)).dot(n) / (borde.length() || 1);
    if (lado < -MARGEN_CARA_M) return false;
  }
  return true;
}

/**
 * Regla de las piezas vecinas al esculpir (pivote fijo): la vecina no sigue al centro de la cara, que se corre con cada punto que se
 * mueve. Se queda donde está y solo avanza o retrocede por su propio eje de unión (el contrario de la normal de su punto) lo justo
 * para quedar apoyada sobre el punto más alto de la cara nueva que tiene debajo (surface snapping). Si la cara ya no queda debajo
 * de la vecina, si se dio vuelta o si un hueco corrió el punto de unión, la vecina sigue al punto como antes.
 */
function seguirPorContacto(nueva: PiezaColocada, esculpido: Esculpido, pieza: PiezaEsculpida): SeguirUnion {
  const q = cuaternionDe(nueva.rotacion);
  const origen = new Vector3(...nueva.posicion);
  const aMundo = (x: Vec3) => new Vector3(...x).applyQuaternion(q).add(origen);
  const caras = new Map(pieza.topologia.caras.map((c) => [c.id, c.ids]));
  const pos = new Map(esculpido.puntos.map((p) => [p.id, p.posicion]));
  return (id, ancla, antes, despues, vecina) => {
    const entero = despues.posicion.clone().sub(antes.posicion);
    const tris = pieza.trisCara[id];
    if (!caras.has(id) || !tris?.length) return entero;
    const mundo = tris.map((t) => t.map(aMundo) as [Vector3, Vector3, Vector3]);
    const vertices = mundo.flat();
    const centro = vertices.reduce((s, x) => s.add(x), new Vector3()).divideScalar(vertices.length);
    // ¿Sigue el punto de unión donde corta la normal de la cara? Si un hueco lo corrió, la vecina sigue al punto como antes.
    const local = mundo.map((t) => t.map((v) => [v.x, v.y, v.z]) as [Vec3, Vec3, Vec3]);
    const n: Vec3 = [despues.normal.x, despues.normal.y, despues.normal.z];
    const borde = caras.get(id)!.map((x) => pos.get(x)).filter((x): x is Vec3 => !!x).map(aMundo);
    if (borde.length < 3) return entero;
    const cb = borde.reduce((s, x) => s.add(x), new Vector3()).divideScalar(borde.length);
    const corte = cortarCara([cb.x, cb.y, cb.z], n, local);
    if (!corte || despues.posicion.distanceTo(new Vector3(...corte)) > 1e-3) return entero;
    const eje = ancla.normal.clone().negate();
    const den = eje.dot(despues.normal);
    if (den < 0.5) return entero;
    // Dónde corta el eje de la vecina a la cara nueva: tiene que caer dentro de la cara.
    const o: Vec3 = [ancla.posicion.x, ancla.posicion.y, ancla.posicion.z];
    const dir: Vec3 = [eje.x, eje.y, eje.z];
    let s0: number | null = null;
    for (const t of local) {
      const s = rayoTriangulo(o, dir, t, true);
      if (s !== null && (s0 === null || Math.abs(s) < Math.abs(s0))) s0 = s;
    }
    if (s0 === null) return entero;
    // Una cara que ya no es plana (una esquina subida, un punto libre sacado) se apoya en su punto más alto bajo la vecina.
    let alto = s0;
    if (vecina) {
      for (const v of [centro, ...vertices]) {
        const rel = v.clone().sub(vecina.centro);
        const debajo = vecina.ejes.every((e, i) => Math.abs(e.dot(eje)) > 0.99 || Math.abs(rel.dot(e)) <= vecina.mitad[i]! + MARGEN_CARA_M);
        if (debajo) alto = Math.max(alto, v.clone().sub(ancla.posicion).dot(eje));
      }
    }
    return eje.multiplyScalar(Math.abs(alto) < 1e-6 ? 0 : alto);
  };
}

/** Mueve un punto de control a una posición del marco local de la pieza (m). Más allá del límite se recorta y se avisa. */
export function moverPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string, posicion: Vec3, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => {
    if (!e.puntos.some((p) => p.id === idPunto)) return { error: `no existe el punto ${idPunto}` };
    const avisos: string[] = [];
    const p = posicion.map((v) => {
      const l = limitar(Number.isFinite(v) ? v : 0, [-LIMITE_PUNTO_M, LIMITE_PUNTO_M]);
      if (l !== v) avisos[0] = `Un punto no puede ir más lejos de ${String(LIMITE_PUNTO_M).replace('.', ',')} m del centro de la pieza: se recortó.`;
      return redondear(l);
    }) as Vec3;
    return { esculpido: conPuntoMovido(e, idPunto, p), avisos };
  });
}

/** BL-MOD parte 2: margen para decir que dos puntos de control de piezas soldadas son el mismo, en m. */
export const MISMO_PUNTO_M = 0.002;

/**
 * Los puntos de control que se mueven juntos con `idPunto` al esculpir en conjunto: el mismo punto en las demás piezas soldadas con esta
 * (las esquinas que comparten una cara pegada, por ejemplo). Incluye el propio. Sin soldadura, solo el propio.
 */
export function puntosEnConjunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string): { uid: Uid; id: string }[] {
  const propio = { uid, id: idPunto };
  const p = grafo.piezas.find((x) => x.uid === uid);
  const e = esculpidoActual(grafo, def, uid);
  const pt = e?.puntos.find((x) => x.id === idPunto);
  if (!p || !pt) return [propio];
  const w = aMundo(p, pt.posicion);
  const r = [propio];
  for (const m of miembrosDe(grafo, uid)) {
    if (m === uid || motivoNoEsculpible(grafo, def, m)) continue;
    const pm = grafo.piezas.find((x) => x.uid === m)!;
    for (const q of esculpidoActual(grafo, def, m)?.puntos ?? []) if (aMundo(pm, q.posicion).distanceTo(w) <= MISMO_PUNTO_M) r.push({ uid: m, id: q.id });
  }
  return r;
}

const aMundo = (p: PiezaColocada, l: Vec3) => new Vector3(...l).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
const aLocal = (p: PiezaColocada, w: Vector3): Vec3 => {
  const v = w.clone().sub(new Vector3(...p.posicion)).applyQuaternion(cuaternionDe(p.rotacion).invert());
  return [v.x, v.y, v.z];
};

/**
 * BL-MOD parte 2: mueve un punto de control y, si la pieza está soldada, el mismo punto en las demás piezas del grupo, para que el grupo
 * se esculpa como una sola forma (sin grietas entre las piezas). Dentro del grupo nadie sigue a nadie; las vecinas de afuera siguen la regla de `op`.
 */
export function moverPuntoEnConjunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string, posicion: Vec3, op: OpcionesEsculpir = {}): ResultadoEsculpir & { movidos: number } {
  const juntos = puntosEnConjunto(grafo, def, uid, idPunto);
  const opGrupo: OpcionesEsculpir = { ...op, quietasSiempre: new Set(miembrosDe(grafo, uid)) };
  const p = grafo.piezas.find((x) => x.uid === uid);
  const primero = moverPunto(grafo, def, uid, idPunto, posicion, juntos.length > 1 ? opGrupo : op);
  if (!primero.ok || juntos.length < 2 || !p) return { ...primero, movidos: primero.ok ? 1 : 0 };
  const w = aMundo(p, (primero.esculpido?.puntos.find((x) => x.id === idPunto)?.posicion ?? posicion) as Vec3);
  let r = primero;
  const avisos = new Set(primero.avisos);
  const desplazadas = new Set(primero.desplazadas);
  for (const j of juntos.slice(1)) {
    const pj = r.grafo.piezas.find((x) => x.uid === j.uid)!;
    const s = moverPunto(r.grafo, def, j.uid, j.id, aLocal(pj, w), opGrupo);
    if (!s.ok) return { ...s, grafo: r.grafo, motivo: `en la pieza soldada de al lado: ${s.motivo ?? 'esa forma no es válida'}`, movidos: 0 };
    s.avisos.forEach((x) => avisos.add(x));
    s.desplazadas.forEach((x) => desplazadas.add(x));
    r = s;
  }
  return { ...primero, grafo: r.grafo, avisos: [...avisos, `Se movió junto con ${juntos.length - 1} punto(s) de las piezas soldadas: el grupo se esculpe como una sola forma.`], desplazadas: [...desplazadas], estiradas: primero.estiradas + r.estiradas, movidos: juntos.length };
}

/** Suma un punto de control en el medio de una arista (par de ids de `topologiaDe(...).aristas`). */
export function sumarPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, arista: [string, string], op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => {
    if (e.puntos.length >= MAX_PUNTOS_CONTROL) return { error: `ya tiene ${MAX_PUNTOS_CONTROL} puntos de control, el máximo (cuesta en el teléfono)` };
    const r = conPuntoSumado(e, arista);
    return r ? { esculpido: r.esculpido, id: r.id } : { error: 'esa arista no existe' };
  });
}

/** Lo que hay donde se toca la pieza (marco local): un punto de control cerca, una arista cerca, o un lugar dentro de una cara. */
export type LugarEnPieza =
  | { tipo: 'punto'; id: string; posicion: Vec3 }
  | { tipo: 'arista'; arista: [string, string]; posicion: Vec3 }
  | { tipo: 'cara'; cara: string; posicion: Vec3 };

/** Cerca de un punto o de una arista: hasta esto, en m (o el 12 % del largo de la arista, si es menos). */
export const IMAN_PUNTO_M = 0.04;

/**
 * BL-MOD: qué hay donde un rayo (marco local de la pieza) toca la forma: el corte más cercano con las caras (sin los huecos). Si cae cerca de un
 * punto de control, ese punto; si cae cerca de una arista del borde de la cara, ese lugar sobre la arista; si no, el lugar dentro de la cara.
 */
export function lugarEnPieza(pieza: PiezaEsculpida, esculpido: Esculpido, origen: Vec3, dir: Vec3): LugarEnPieza | null {
  let mejor: { s: number; cara: string } | null = null;
  for (const [cara, tris] of Object.entries(pieza.trisCara)) {
    for (const t of tris) {
      const s = rayoTriangulo(origen, dir, t);
      if (s !== null && (!mejor || s < mejor.s)) mejor = { s, cara };
    }
  }
  if (!mejor) return null;
  const p: Vec3 = [origen[0] + dir[0] * mejor.s, origen[1] + dir[1] * mejor.s, origen[2] + dir[2] * mejor.s];
  const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const pos = new Map(esculpido.puntos.map((x) => [x.id, x.posicion]));
  const cerca = esculpido.puntos.filter((x) => dist(x.posicion, p) <= IMAN_PUNTO_M).sort((a, b) => dist(a.posicion, p) - dist(b.posicion, p))[0];
  if (cerca) return { tipo: 'punto', id: cerca.id, posicion: cerca.posicion };
  const ids = pieza.topologia.caras.find((c) => c.id === mejor!.cara)?.ids ?? [];
  let arista: { par: [string, string]; d: number; q: Vec3 } | null = null;
  for (let i = 0; i < ids.length; i++) {
    const ia = ids[i]!;
    const ib = ids[(i + 1) % ids.length]!;
    const a = pos.get(ia);
    const b = pos.get(ib);
    if (!a || !b) continue;
    const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
    if (l2 < 1e-10) continue;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
    if (t <= 0.05 || t >= 0.95) continue;
    const q: Vec3 = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
    const d = dist(p, q);
    if (d <= Math.min(IMAN_PUNTO_M, 0.12 * Math.sqrt(l2)) && (!arista || d < arista.d)) arista = { par: [ia, ib], d, q };
  }
  if (arista) return { tipo: 'arista', arista: arista.par, posicion: arista.q };
  return { tipo: 'cara', cara: mejor.cara, posicion: p };
}

/**
 * BL-MOD: suma un punto propio donde se tocó la pieza: sobre la arista (en el lugar tocado, no en el medio) o libre dentro de la cara.
 * `lugar` sale de `lugarEnPieza`; un `punto` no suma nada (ya existe).
 */
export function sumarPuntoEn(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, lugar: LugarEnPieza, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => {
    if (lugar.tipo === 'punto') return { error: `ahí ya está el punto ${lugar.id}` };
    if (e.puntos.length >= MAX_PUNTOS_CONTROL) return { error: `ya tiene ${MAX_PUNTOS_CONTROL} puntos de control, el máximo (cuesta en el teléfono)` };
    const posicion = lugar.posicion.map((x) => redondear(x)) as Vec3;
    const r = lugar.tipo === 'arista' ? conPuntoSumado(e, lugar.arista, posicion) : conPuntoEnCara(e, lugar.cara, posicion);
    return r ? { esculpido: r.esculpido, id: r.id } : { error: lugar.tipo === 'arista' ? 'esa arista no existe' : 'esa cara no existe' };
  });
}

/** Quita un punto sumado (las esquinas no se quitan). */
export function quitarPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => {
    const r = sinPunto(e, idPunto);
    return r ? { esculpido: r } : { error: /^v[0-7]$/.test(idPunto) ? 'las ocho esquinas no se quitan' : `no existe el punto ${idPunto}` };
  });
}

/**
 * Un hueco nuevo, de caja o de cilindro, en el centro de la pieza y atravesándola (medidas y posición se ajustan después). BL-MOD: `corte`,
 * un corte plano que quita la cuarta parte de arriba (después se inclina, se gira y se corre).
 */
export function ponerHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, tipo: 'caja' | 'cilindro' | 'corte', eje: 'x' | 'y' | 'z' = 'z', op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e, pieza) => {
    if (tipo === 'corte' && e.huecos.filter((h) => h.tipo === 'corte').length >= MAX_CORTES) return { error: `ya tiene ${MAX_CORTES} cortes, el máximo` };
    if (tipo !== 'corte' && e.huecos.filter((h) => h.tipo !== 'corte').length >= MAX_HUECOS) return { error: `ya tiene ${MAX_HUECOS} huecos, el máximo (cuesta en el teléfono)` };
    const id = idNuevo(e.huecos.map((h) => h.id), tipo === 'corte' ? 'c' : 'h');
    let hueco = huecoPorDefecto(tipo, id, pieza.envolvente, eje);
    if (hueco.tipo === 'corte') {
      // El corte nuevo va en la primera cara sin unión (arriba, costados, frente y atrás, abajo): no se come una unión al nacer.
      const unidas = new Set(grafo.uniones.flatMap((u) => [u.a, u.b]).filter((x) => x.pieza === uid).map((x) => x.punto));
      const caras: [string, Vec3, number][] = [['y+', [0, 1, 0], 1], ['x+', [1, 0, 0], 0], ['x-', [-1, 0, 0], 0], ['z+', [0, 0, 1], 2], ['z-', [0, 0, -1], 2], ['y-', [0, -1, 0], 1]];
      const libre = caras.find(([c]) => !unidas.has(c)) ?? caras[0]!;
      const k = redondear(pieza.envolvente[libre[2]]! / 4, 1000);
      hueco = { ...hueco, normal: libre[1], posicion: libre[1].map((x) => x * k) as Vec3 };
    }
    return { esculpido: { ...e, huecos: [...e.huecos, hueco] }, id };
  });
}

export type CambioHueco = { posicion?: Vec3; medidas?: Vec3; radio?: number; largo?: number; eje?: 'x' | 'y' | 'z'; normal?: Vec3 };

/** Cambia la posición o las medidas de un hueco; fuera de rango se recorta al límite y se avisa. */
export function cambiarHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idHueco: string, c: CambioHueco, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => {
    const h = e.huecos.find((x) => x.id === idHueco);
    if (!h) return { error: `no existe el hueco ${idHueco}` };
    const avisos: string[] = [];
    const ajustar = (v: number, rango: [number, number], nombre: string) => {
      const l = limitar(Number.isFinite(v) ? v : rango[0], rango);
      if (l !== v) avisos.push(`${nombre} recortado a ${String(redondear(l, 100)).replace('.', ',')} m (límite del hueco).`);
      return redondear(l, 1000);
    };
    const posicion = c.posicion ? (c.posicion.map((v) => ajustar(v, LIMITES_HUECO.posicion, 'La posición')) as Vec3) : h.posicion;
    let nuevo: Hueco;
    if (h.tipo === 'corte') {
      const n = c.normal ?? h.normal;
      const l = Math.hypot(...n);
      if (!(l > 1e-9)) return { error: 'el corte necesita una dirección' };
      nuevo = { ...h, posicion, normal: n.map((x) => redondear(x / l, 1e6)) as Vec3 };
    } else if (h.tipo === 'caja') {
      nuevo = { ...h, posicion, medidas: c.medidas ? (c.medidas.map((v) => ajustar(v, LIMITES_HUECO.medida, 'La medida')) as Vec3) : h.medidas };
    } else {
      nuevo = {
        ...h,
        posicion,
        radio: c.radio !== undefined ? ajustar(c.radio, LIMITES_HUECO.radio, 'El radio') : h.radio,
        largo: c.largo !== undefined ? ajustar(c.largo, LIMITES_HUECO.medida, 'El largo') : h.largo,
        eje: c.eje ?? h.eje,
      };
    }
    return { esculpido: { ...e, huecos: e.huecos.map((x) => (x.id === idHueco ? nuevo : x)) }, avisos };
  });
}

/**
 * BL-MOD parte 3: un corte plano trazado con una línea en una vista exacta. `a` y `b` son los extremos de la línea y `vista` la dirección en
 * que mira la cámara, todo en el marco del vehículo. El plano contiene la línea y la dirección de la vista (corta «de lado a lado» de lo que
 * se ve). Se quita el lado más chico; `invertir` quita el otro.
 */
export function cortarConLinea(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, a: Vec3, b: Vec3, vista: Vec3, invertir = false, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const fallo = (motivo: string): ResultadoEsculpir => ({ ok: false, grafo, esculpido: null, pieza: null, motivo, avisos: [], desplazadas: [], estiradas: 0 });
  if (!p) return fallo('esa pieza ya no existe');
  const qi = cuaternionDe(p.rotacion).invert();
  const la = new Vector3(...a).sub(new Vector3(...p.posicion)).applyQuaternion(qi);
  const lb = new Vector3(...b).sub(new Vector3(...p.posicion)).applyQuaternion(qi);
  const lv = new Vector3(...vista).applyQuaternion(qi).normalize();
  const linea = lb.clone().sub(la);
  // Solo cuenta lo que la línea avanza de través a la vista.
  linea.addScaledVector(lv, -linea.dot(lv));
  if (linea.length() < 0.02) return fallo('traza una línea más larga (al menos 2 cm) sobre la pieza');
  const n = linea.clone().cross(lv).normalize();
  const probar = (signo: 1 | -1) => {
    const normal = n.clone().multiplyScalar(signo);
    return cambiarEsculpido(grafo, def, uid, op, (e) => {
      if (e.huecos.filter((h) => h.tipo === 'corte').length >= MAX_CORTES) return { error: `ya tiene ${MAX_CORTES} cortes, el máximo` };
      const id = idNuevo(e.huecos.map((h) => h.id), 'c');
      const corte: Hueco = { id, tipo: 'corte', posicion: [redondear(la.x), redondear(la.y), redondear(la.z)], normal: [redondear(normal.x, 1e6), redondear(normal.y, 1e6), redondear(normal.z, 1e6)] };
      return { esculpido: { ...e, huecos: [...e.huecos, corte] }, id };
    });
  };
  const r1 = probar(1);
  const r2 = probar(-1);
  const vol = (r: ResultadoEsculpir) => (r.ok && r.pieza ? r.pieza.volumenM3 : -1);
  // Se queda el lado más grande (se quita el más chico), salvo que se pida el otro.
  const mayor = vol(r1) >= vol(r2) ? r1 : r2;
  const menor = mayor === r1 ? r2 : r1;
  return invertir ? menor : mayor;
}

export function quitarHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idHueco: string, op: OpcionesEsculpir = {}): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, op, (e) => (e.huecos.some((h) => h.id === idHueco) ? { esculpido: { ...e, huecos: e.huecos.filter((h) => h.id !== idHueco) } } : { error: `no existe el hueco ${idHueco}` }));
}

/** Vuelve a la forma de fábrica: sin puntos movidos ni huecos, con la escala y el ahusado de fábrica. Las uniones siguen en su cara. */
export function restablecerEsculpido(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): ResultadoEsculpir {
  const falla = (motivo: string): ResultadoEsculpir => ({ ok: false, grafo, esculpido: null, pieza: null, motivo, avisos: [], desplazadas: [], estiradas: 0 });
  const no = motivoNoEsculpible(grafo, def, uid);
  if (no) return falla(no);
  const original = grafo.piezas.find((x) => x.uid === uid)!;
  const d = def(original.tipo)!;
  if (!original.esculpido) return falla('esa pieza no está esculpida');
  const nueva: PiezaColocada = structuredClone(original);
  delete nueva.esculpido;
  const fabrica = parametrosPorDefecto(d);
  const densidad = original.parametros?.densidadKgM3 ?? fabrica.densidadKgM3;
  if (densidad === fabrica.densidadKgM3) delete nueva.parametros;
  else nueva.parametros = { ...fabrica, densidadKgM3: densidad };
  const a = reemplazarYAcomodar(grafo, def, original, nueva);
  const salida: ResultadoEsculpir = { ok: a.ok, grafo: a.grafo, esculpido: null, pieza: null, avisos: a.desplazadas.length ? [`${a.desplazadas.length} pieza(s) se corren para seguir pegadas.`] : [], desplazadas: a.desplazadas, estiradas: a.estiradas };
  if (a.motivo) salida.motivo = a.motivo;
  return salida;
}

/** Aristas de la forma de ahora, con el centro de cada una en el marco local (para mostrar dónde se puede sumar un punto). */
export function aristasConCentro(e: Esculpido): { arista: [string, string]; centro: Vec3 }[] {
  const pos = new Map(e.puntos.map((p) => [p.id, p.posicion]));
  return topologiaDe(e).aristas.flatMap((arista) => {
    const a = pos.get(arista[0]);
    const b = pos.get(arista[1]);
    return a && b ? [{ arista, centro: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as Vec3 }] : [];
  });
}

/** Segmentos de alambre de un hueco en el marco local de la pieza, [x1, y1, z1, x2, y2, z2, …], para dibujarlo. */
export function segmentosHueco(h: Hueco): number[] {
  const r: number[] = [];
  const seg = (a: Vec3, b: Vec3) => r.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const c = h.posicion;
  if (h.tipo === 'caja') {
    const m = h.medidas;
    const v = (sx: number, sy: number, sz: number): Vec3 => [c[0] + (sx * m[0]) / 2, c[1] + (sy * m[1]) / 2, c[2] + (sz * m[2]) / 2];
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      seg(v(-1, a, b), v(1, a, b));
      seg(v(a, -1, b), v(a, 1, b));
      seg(v(a, b, -1), v(a, b, 1));
    }
    return r;
  }
  if (h.tipo === 'corte') {
    // El plano del corte (un cuadrado de 1,2 m) y una flecha hacia el lado que se quita.
    const n = h.normal;
    const ayuda: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = new Vector3(...ayuda).cross(new Vector3(...n)).normalize();
    const v = new Vector3(...n).cross(u);
    const en = (a: number, b: number, k = 0): Vec3 => [c[0] + u.x * a + v.x * b + n[0] * k, c[1] + u.y * a + v.y * b + n[1] * k, c[2] + u.z * a + v.z * b + n[2] * k];
    const L = 0.6;
    const esq = [en(-L, -L), en(L, -L), en(L, L), en(-L, L)];
    for (let k = 0; k < 4; k++) seg(esq[k]!, esq[(k + 1) % 4]!);
    seg(en(-L, 0), en(L, 0));
    seg(en(0, -L), en(0, L));
    seg(en(0, 0), en(0, 0, 0.25));
    seg(en(0, 0, 0.25), en(0.06, 0, 0.18));
    seg(en(0, 0, 0.25), en(-0.06, 0, 0.18));
    return r;
  }
  const i = h.eje === 'x' ? 0 : h.eje === 'y' ? 1 : 2;
  const punto = (ang: number, t: number): Vec3 => {
    const p: Vec3 = [c[0], c[1], c[2]];
    p[i] = p[i]! + t * (h.largo / 2);
    p[(i + 1) % 3] = p[(i + 1) % 3]! + h.radio * Math.cos(ang);
    p[(i + 2) % 3] = p[(i + 2) % 3]! + h.radio * Math.sin(ang);
    return p;
  };
  const n = 24;
  for (let k = 0; k < n; k++) {
    for (const t of [-1, 1]) seg(punto((2 * Math.PI * k) / n, t), punto((2 * Math.PI * (k + 1)) / n, t));
    if (k % 6 === 0) seg(punto((2 * Math.PI * k) / n, -1), punto((2 * Math.PI * k) / n, 1));
  }
  return r;
}
