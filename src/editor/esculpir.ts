// Nodo `editor-construccion`: esculpir una pieza de estructura ya colocada (`esculpido-piezas`, D-29): mover y sumar puntos de control
// y restarle huecos de caja o cilindro. Puro: calcula el grafo nuevo y lo que cambia; no toca el modelo. El taller lo usa para la
// vista previa mientras se arrastra y para aplicar (un solo paso de deshacer por gesto).
// Las uniones siguen: los puntos de unión van en su cara, las piezas que cuelgan se corren con ellos, y un cambio que se come la cara
// de una unión se rechaza con el motivo (nunca rompe el vehículo).
import type { PiezaEsculpida } from '../catalogo/parametricas/esculpido';
import { conPuntoMovido, conPuntoSumado, construirEsculpido, esculpidoInicial, huecoPorDefecto, idNuevo, LIMITES_HUECO, parametrosHorneados, sinPunto, topologiaDe } from '../catalogo/parametricas/esculpido';
import { esParametrica, parametrosPorDefecto, sonDeFabrica } from '../catalogo/parametricas/forma';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { Esculpido, GrafoVehiculo, Hueco, PiezaColocada } from '../contratos/vehiculo';
import { MAX_HUECOS, MAX_PUNTOS_CONTROL } from '../contratos/vehiculo';
import { esculpidaDe, type BuscarDef } from '../vehiculo/geometria';
import { estaSoldada } from '../vehiculo/soldadura';
import { reemplazarYAcomodar, type SeguirUnion } from './forma';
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
  if (estaSoldada(grafo, uid)) return 'está soldada: esculpe antes de soldar, o sepárala';
  return null;
}

/**
 * Cambia la forma esculpida de una pieza. `cambio` recibe la forma de ahora y devuelve la nueva (o un error).
 * Se rechaza una cara invertida, un hueco que parte o se come la pieza, la cara de una unión que se pierde, y un choque con otra pieza.
 */
export function cambiarEsculpido(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, cambio: CambioEsculpido): ResultadoEsculpir {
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
  const a = reemplazarYAcomodar(grafo, def, original, nueva, { seguir: seguirPorContacto(nueva, r.esculpido) });
  const avisos = [...(r.avisos ?? [])];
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
function seguirPorContacto(nueva: PiezaColocada, esculpido: Esculpido): SeguirUnion {
  const q = cuaternionDe(nueva.rotacion);
  const origen = new Vector3(...nueva.posicion);
  const pos = new Map(esculpido.puntos.map((p) => [p.id, p.posicion]));
  const caras = new Map(topologiaDe(esculpido).caras.map((c) => [c.id, c.ids]));
  return (id, ancla, antes, despues, vecina) => {
    const entero = despues.posicion.clone().sub(antes.posicion);
    const ids = caras.get(id);
    if (!ids) return entero;
    const borde = ids.map((x) => pos.get(x)).filter((x): x is Vec3 => !!x).map((x) => new Vector3(...x).applyQuaternion(q).add(origen));
    if (borde.length < 3) return entero;
    const centro = borde.reduce((s, x) => s.add(x), new Vector3()).divideScalar(borde.length);
    if (despues.posicion.distanceTo(centro) > 1e-3) return entero; // un hueco corrió el punto de unión
    const eje = ancla.normal.clone().negate();
    const den = eje.dot(despues.normal);
    if (den < 0.5) return entero;
    // Dónde corta el eje de la vecina a la cara nueva: tiene que caer dentro de la cara.
    const s0 = centro.clone().sub(ancla.posicion).dot(despues.normal) / den;
    const apoyo = ancla.posicion.clone().addScaledVector(eje, s0);
    let dentro = false;
    for (let i = 0; i < borde.length && !dentro; i++) dentro = dentroDeTriangulo(apoyo, centro, borde[i]!, borde[(i + 1) % borde.length]!);
    if (!dentro) return entero;
    // Una cara que ya no es plana (una esquina subida) se apoya en su punto más alto bajo la vecina: la vecina sube hasta ahí y no se mete.
    let alto = s0;
    if (vecina) {
      for (const v of [centro, ...borde]) {
        const rel = v.clone().sub(vecina.centro);
        const debajo = vecina.ejes.every((e, i) => Math.abs(e.dot(eje)) > 0.99 || Math.abs(rel.dot(e)) <= vecina.mitad[i]! + MARGEN_CARA_M);
        if (debajo) alto = Math.max(alto, v.clone().sub(ancla.posicion).dot(eje));
      }
    }
    return eje.multiplyScalar(Math.abs(alto) < 1e-6 ? 0 : alto);
  };
}

/** Mueve un punto de control a una posición del marco local de la pieza (m). Más allá del límite se recorta y se avisa. */
export function moverPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string, posicion: Vec3): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e) => {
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

/** Suma un punto de control en el medio de una arista (par de ids de `topologiaDe(...).aristas`). */
export function sumarPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, arista: [string, string]): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e) => {
    if (e.puntos.length >= MAX_PUNTOS_CONTROL) return { error: `ya tiene ${MAX_PUNTOS_CONTROL} puntos de control, el máximo (cuesta en el teléfono)` };
    const r = conPuntoSumado(e, arista);
    return r ? { esculpido: r.esculpido, id: r.id } : { error: 'esa arista no existe' };
  });
}

/** Quita un punto sumado (las esquinas no se quitan). */
export function quitarPunto(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idPunto: string): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e) => {
    const r = sinPunto(e, idPunto);
    return r ? { esculpido: r } : { error: /^v[0-7]$/.test(idPunto) ? 'las ocho esquinas no se quitan' : `no existe el punto ${idPunto}` };
  });
}

/** Un hueco nuevo, de caja o de cilindro, en el centro de la pieza y atravesándola (medidas y posición se ajustan después). */
export function ponerHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, tipo: 'caja' | 'cilindro', eje: 'x' | 'y' | 'z' = 'z'): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e, pieza) => {
    if (e.huecos.length >= MAX_HUECOS) return { error: `ya tiene ${MAX_HUECOS} huecos, el máximo (cuesta en el teléfono)` };
    const id = idNuevo(e.huecos.map((h) => h.id), 'h');
    return { esculpido: { ...e, huecos: [...e.huecos, huecoPorDefecto(tipo, id, pieza.envolvente, eje)] }, id };
  });
}

export type CambioHueco = { posicion?: Vec3; medidas?: Vec3; radio?: number; largo?: number; eje?: 'x' | 'y' | 'z' };

/** Cambia la posición o las medidas de un hueco; fuera de rango se recorta al límite y se avisa. */
export function cambiarHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idHueco: string, c: CambioHueco): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e) => {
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
    if (h.tipo === 'caja') {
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

export function quitarHueco(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, idHueco: string): ResultadoEsculpir {
  return cambiarEsculpido(grafo, def, uid, (e) => (e.huecos.some((h) => h.id === idHueco) ? { esculpido: { ...e, huecos: e.huecos.filter((h) => h.id !== idHueco) } } : { error: `no existe el hueco ${idHueco}` }));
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
