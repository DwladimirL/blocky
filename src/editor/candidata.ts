// Nodo `editor-construccion`: la pieza candidata, con grid snapping y attachment points. Puro: se prueba en Node.
import { Quaternion, Vector3 } from 'three';
import type { TipoUnion } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { AsignacionControl, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { CELDA_M } from '../contratos/vehiculo';
import { controlesPorDefecto } from '../manejo/ordenes';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import { cajaPieza, cuaternionDe, gradosDe, medidasLocales, colliderEscalado, puntosEnVehiculo, seSolapan, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';

export interface Candidata {
  pieza: PiezaColocada;
  uniones: Union[];
  controles: AsignacionControl[];
  valida: boolean;
  motivo?: string;
  /** El punto de unión del vehículo al que se engancha (null si va al suelo). */
  objetivo: { pieza: Uid; punto: string } | null;
}

const redondear = (x: number) => Math.round(x * 10000) / 10000;

/** Puntos de unión que no usa ninguna unión. */
export function puntosLibres(grafo: GrafoVehiculo, def: BuscarDef): PuntoEnVehiculo[] {
  const usados = new Set<string>();
  for (const u of grafo.uniones) {
    usados.add(`${u.a.pieza}/${u.a.punto}`);
    usados.add(`${u.b.pieza}/${u.b.punto}`);
  }
  const r: PuntoEnVehiculo[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    for (const pt of puntosEnVehiculo(d, p)) if (!usados.has(`${p.uid}/${pt.id}`)) r.push(pt);
  }
  return r;
}

/** Tipo de unión que hace falta para enganchar una pieza de esta categoría. */
function tipoUnionPara(categoria: string): TipoUnion {
  return categoria === 'rueda' || categoria === 'rueda-tren' ? 'bisagra' : 'fija';
}

function validar(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada): { valida: boolean; motivo?: string } {
  const d = def(pieza.tipo)!;
  const caja = cajaPieza(d, pieza);
  for (const otra of grafo.piezas) {
    const od = def(otra.tipo);
    if (od && seSolapan(caja, cajaPieza(od, otra))) return { valida: false, motivo: 'choca con otra pieza' };
  }
  if (caja.min.y < -0.001 && grafo.piezas.length === 0) return { valida: false, motivo: 'queda bajo el suelo' };
  return { valida: true };
}

function controlesDe(pieza: PiezaColocada, categoria: string): AsignacionControl[] {
  return controlesPorDefecto(categoria).map((accion) => ({ pieza: pieza.uid, accion, invertir: false }));
}

/** Uniones extra con puntos de otras piezas que quedan en el mismo sitio y de frente. */
function unionesVecinas(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, yaUsado: string | null, objetivo: string | null): Union[] {
  const d = def(pieza.tipo)!;
  const libres = puntosLibres(grafo, def);
  const tipo = tipoUnionPara(d.categoria);
  const r: Union[] = [];
  const g = structuredClone(grafo);
  for (const mio of puntosEnVehiculo(d, pieza)) {
    if (mio.id === yaUsado || !mio.tipos.includes(tipo)) continue;
    for (const otro of libres) {
      if (`${otro.pieza}/${otro.id}` === objetivo) continue;
      if (otro.posicion.distanceTo(mio.posicion) < 0.01 && otro.normal.dot(mio.normal) < -0.99 && otro.tipos.includes(tipo)) {
        const u: Union = { uid: nuevoUid(g, 'u'), tipo, a: { pieza: otro.pieza, punto: otro.id }, b: { pieza: pieza.uid, punto: mio.id } };
        g.uniones.push(u);
        r.push(u);
        break;
      }
    }
  }
  return r;
}

/**
 * Candidata enganchada a un punto de unión del vehículo. La pieza nueva gira para que su punto mire al punto
 * objetivo (normales opuestas) y se desplaza para que los dos coincidan. `giroExtra` (grados) la gira sobre esa normal.
 */
export function candidataEnPunto(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, objetivo: PuntoEnVehiculo, giroExtra = 0): Candidata | null {
  const d = def(tipo);
  if (!d) return null;
  const tipoUnion = tipoUnionPara(d.categoria);
  const uid = nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1));
  const base: Omit<Candidata, 'valida' | 'pieza'> = { uniones: [], controles: [], objetivo: { pieza: objetivo.pieza, punto: objetivo.id } };
  // De los puntos compatibles, el que pide menos giro (su normal ya mira hacia el punto objetivo).
  const haciaObjetivo = objetivo.normal.clone().negate();
  const compatibles = d.puntosUnion.filter((p) => p.tipos.includes(tipoUnion));
  const mio = compatibles.sort((a, b) => new Vector3(...b.normal).dot(haciaObjetivo) - new Vector3(...a.normal).dot(haciaObjetivo))[0];
  if (!mio) return null;

  const q = new Quaternion().setFromUnitVectors(new Vector3(...mio.normal).normalize(), haciaObjetivo);
  if (giroExtra) q.premultiply(new Quaternion().setFromAxisAngle(objetivo.normal, (giroExtra * Math.PI) / 180));
  const rot = gradosDe(q);
  const qs = cuaternionDe(rot);
  const desplaz = new Vector3(...mio.posicion).applyQuaternion(qs);
  const pos = objetivo.posicion.clone().sub(desplaz);
  const pieza: PiezaColocada = { uid, tipo, posicion: v3(pos).map(redondear) as Vec3, rotacion: rot, enGrilla: true };

  if (!objetivo.tipos.includes(tipoUnion)) {
    return { ...base, pieza, valida: false, motivo: tipoUnion === 'bisagra' ? 'ese punto no admite bisagra' : 'ese punto solo admite bisagra (rueda)' };
  }
  const v = validar(grafo, def, pieza);
  const principal: Union = { uid: nuevoUid(grafo, 'u'), tipo: tipoUnion, a: { pieza: objetivo.pieza, punto: objetivo.id }, b: { pieza: uid, punto: mio.id } };
  const g2 = structuredClone(grafo);
  g2.uniones.push(principal);
  const extra = unionesVecinas(g2, def, pieza, mio.id, `${objetivo.pieza}/${objetivo.id}`);
  const c: Candidata = { ...base, pieza, uniones: [principal, ...extra], controles: controlesDe(pieza, d.categoria), valida: v.valida };
  if (v.motivo) c.motivo = v.motivo;
  return c;
}

/** La primera pieza va al suelo, en la grilla. Con el vehículo ya empezado, el suelo no vale: hay que unirla. */
export function candidataEnSuelo(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, punto: Vector3): Candidata | null {
  const d = def(tipo);
  if (!d) return null;
  const m = medidasLocales(colliderEscalado(d, { uid: '', tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true }));
  const ajustar = (x: number, medida: number) => {
    const n = Math.max(1, Math.round(medida / CELDA_M));
    const off = n % 2 === 1 ? CELDA_M / 2 : 0;
    return redondear(Math.round((x - off) / CELDA_M) * CELDA_M + off);
  };
  const pieza: PiezaColocada = {
    uid: nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1)),
    tipo,
    posicion: [ajustar(punto.x, m[0]), redondear(m[1] / 2), ajustar(punto.z, m[2])],
    rotacion: [0, 0, 0],
    enGrilla: true,
  };
  if (grafo.piezas.length > 0) {
    return { pieza, uniones: [], controles: [], valida: false, motivo: 'únela a un punto de unión del vehículo', objetivo: null };
  }
  return { pieza, uniones: [], controles: controlesDe(pieza, d.categoria), valida: true, objetivo: null };
}

/** El punto libre de una pieza más cercano al punto tocado, en la cara tocada. */
export function puntoBajo(grafo: GrafoVehiculo, def: BuscarDef, pieza: Uid, punto: Vector3, normal: Vector3): PuntoEnVehiculo | null {
  const libres = puntosLibres(grafo, def).filter((p) => p.pieza === pieza);
  let mejor: PuntoEnVehiculo | null = null;
  let dist = Infinity;
  for (const p of libres) {
    if (p.normal.dot(normal) < 0.7) continue;
    const dd = p.posicion.distanceTo(punto);
    if (dd < dist) {
      dist = dd;
      mejor = p;
    }
  }
  return mejor;
}

/** Aplica la candidata a una copia del grafo (para la vista previa). */
export function grafoCon(grafo: GrafoVehiculo, c: Candidata): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.piezas.push(structuredClone(c.pieza));
  g.uniones.push(...structuredClone(c.uniones));
  g.controles.push(...structuredClone(c.controles));
  return g;
}

export function grafoSin(grafo: GrafoVehiculo, uid: Uid): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.piezas = g.piezas.filter((p) => p.uid !== uid);
  g.uniones = g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid);
  g.cables = g.cables.filter((c) => c.desde !== uid && c.hasta !== uid);
  g.controles = g.controles.filter((c) => c.pieza !== uid);
  return g;
}

export function grafoConCable(grafo: GrafoVehiculo, desde: Uid, hasta: Uid): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.cables.push({ uid: nuevoUid(g, 'c'), desde, hasta });
  return g;
}
