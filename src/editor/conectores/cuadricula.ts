// Nodo `encaje-conectores` (F16, D-139): la cuadrícula de botones. Dónde cae una pieza sobre la cara de otra para que sus botones coincidan, qué botones agarra
// y cuáles tapa otra pieza. Las dos cuadrículas van centradas en su cara, así que un lado par sobre uno impar se corre medio paso. Puro.
import { Quaternion, Vector3 } from 'three';
import { ALTO_BOTON_M, idDeBoton, type CaraPlana } from '../../catalogo/conectores';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { PASO_CUADRICULA_M } from '../../contratos/conectores';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { cajaParaChoque } from '../candidata';
import type { BuscarDef, CajaOrientada } from '../../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, gradosDe, normalizarGrados } from '../../vehiculo/geometria';
import { botonPuesto, conectoresPuestos, type CaraPuesta } from './puestos';

const P = PASO_CUADRICULA_M;
/** El dedo tiene que pasar de esta parte del paso para que la pieza salte al lugar de al lado (medio paso justo parpadearía en el borde). */
const SALTO_CELDA = 0.6;

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
export const vecR4 = (v: Vector3): Vec3 => [r4(v.x), r4(v.y), r4(v.z)];

/** Los grados X, Y, Z de un giro: en pasos de 15° si así sale exacto (D-21); si no, con tres decimales, como en la superficie. */
export function gradosDelGiro(q: Quaternion): Vec3 {
  const enPasos = gradosDe(q);
  if (Math.abs(cuaternionDe(enPasos).dot(q)) > 1 - 1e-9) return enPasos;
  return gradosDe(q, 0.001).map((x) => normalizarGrados(Math.round(x * 1000) / 1000)) as Vec3;
}

/** Gira `q` sobre `eje` lo justo para que `propio` (ya girado) caiga en el cuarto de vuelta más cercano a `guia`, y suma `giroGrados`. */
export function alinearSobreEje(q: Quaternion, eje: Vector3, propio: Vector3, guia: Vector3, giroGrados: number): Quaternion {
  const plano = (v: Vector3) => v.clone().addScaledVector(eje, -v.dot(eje)).normalize();
  const [a, b] = [plano(propio), plano(guia)];
  const angulo = Math.atan2(a.clone().cross(b).dot(eje), a.dot(b));
  const cuarto = Math.PI / 2;
  const giro = angulo - Math.round(angulo / cuarto) * cuarto + (giroGrados * Math.PI) / 180;
  return new Quaternion().setFromAxisAngle(eje, giro).multiply(q);
}

/** El giro de la pieza en la mano para que su cara mire de frente a la de la pieza puesta, con las dos cuadrículas alineadas. `base`: cómo la lleva el jugador. */
export function giroSobreCara(mia: CaraPlana, cara: CaraPuesta, base: Quaternion, giroGrados: number): Quaternion {
  const n = new Vector3(...mia.normal).applyQuaternion(base);
  const q = new Quaternion().setFromUnitVectors(n, cara.normal.clone().negate()).multiply(base);
  return alinearSobreEje(q, cara.normal, new Vector3(...mia.u).applyQuaternion(q), cara.u, giroGrados);
}

/** Cuántos botones de la pieza en la mano van a lo largo de `u` y de `v` de la cara puesta. */
function cuantosAlineados(mia: CaraPlana, q: Quaternion, cara: CaraPuesta): [number, number] {
  const u = new Vector3(...mia.u).applyQuaternion(q);
  return Math.abs(u.dot(cara.u)) > 0.7 ? mia.cuantos : [mia.cuantos[1], mia.cuantos[0]];
}

/** El lugar sobre la cara (centro de la cara de la mano, en m desde el centro de la cara puesta, a lo largo de `u` y `v`). */
export type Celda = [number, number];

/**
 * El lugar de la cuadrícula más cercano al punto tocado. `previa`: el de antes; se queda ahí hasta que el dedo pase de `SALTO_CELDA` del paso, para que la pieza
 * no parpadee entre dos lugares. Siempre comparte al menos una fila de botones con la cara.
 */
export function celdaEnCara(mia: CaraPlana, q: Quaternion, cara: CaraPuesta, punto: Vector3, previa: Celda | null = null): Celda {
  const cuantos = cuantosAlineados(mia, q, cara);
  const dif = punto.clone().sub(cara.centro);
  return [cara.u, cara.v].map((e, k) => {
    const suyos = cara.cara.cuantos[k]!;
    const desfase = (cuantos[k]! - suyos) % 2 === 0 ? 0 : P / 2;
    const x = dif.dot(e);
    if (previa && Math.abs(x - previa[k]!) < SALTO_CELDA * P && Math.abs((previa[k]! - desfase) / P - Math.round((previa[k]! - desfase) / P)) < 1e-6) return previa[k]!;
    const tope = ((cuantos[k]! + suyos) / 2 - 1) * P;
    return Math.min(tope, Math.max(-tope, desfase + Math.round((x - desfase) / P) * P));
  }) as Celda;
}

/** Dónde queda el origen de la pieza en la mano con su cara en esa celda. */
export function posicionEnCelda(mia: CaraPlana, q: Quaternion, cara: CaraPuesta, celda: Celda): Vector3 {
  return cara.centro.clone().addScaledVector(cara.u, celda[0]).addScaledVector(cara.v, celda[1]).sub(new Vector3(...mia.centro).applyQuaternion(q));
}

/** Los botones que se agarran entre dos caras de frente: id de cada lado y su centro. Vacío si no coincide ninguno. */
export function botonesQueAgarran(a: CaraPuesta, b: CaraPuesta): { a: string; b: string; centro: Vector3 }[] {
  if (a.normal.dot(b.normal) > -0.9999) return [];
  if (Math.abs(b.centro.clone().sub(a.centro).dot(a.normal)) > 2e-3) return [];
  const lejos = Math.hypot(...a.cara.largoM) / 2 + Math.hypot(...b.cara.largoM) / 2;
  if (a.centro.distanceTo(b.centro) > lejos) return [];
  // Los botones de `a` están a medios pasos de su centro, y un décimo de paso los pone lejos del medio donde redondear dudaría.
  const clave = (p: Vector3) => {
    const d = p.clone().sub(a.centro);
    return `${Math.round(d.dot(a.u) / (P / 10))},${Math.round(d.dot(a.v) / (P / 10))}`;
  };
  const deB = new Map(b.cara.lugares.map((i) => [clave(botonPuesto(b, i)), i]));
  const r: { a: string; b: string; centro: Vector3 }[] = [];
  for (const i of a.cara.lugares) {
    const centro = botonPuesto(a, i);
    const j = deB.get(clave(centro));
    if (j !== undefined) r.push({ a: idDeBoton(a.cara, i), b: idDeBoton(b.cara, j), centro });
  }
  return r;
}

/** Lo que hace falta de una pieza para saber si tapa un punto: su caja y, si es un cilindro entero, su eje y su radio. */
interface Tapa {
  uid: Uid;
  caja: CajaOrientada;
  alcance: number;
  redondo: { eje: Vector3; radio: number } | null;
}
const TAPAS = new WeakMap<PiezaColocada, { clave: string; malla: unknown; esculpido: unknown; tapa: Tapa }>();

function tapaDe(def: BuscarDef, p: PiezaColocada): Tapa | null {
  const d = def(p.tipo);
  if (!d) return null;
  const clave = JSON.stringify([p.uid, p.tipo, p.posicion, p.rotacion, p.parametros ?? null, p.espejada ?? false, p.medidas ?? null]);
  const previa = TAPAS.get(p);
  if (previa && previa.clave === clave && previa.malla === p.malla && previa.esculpido === p.esculpido) return previa.tapa;
  const caja = cajaParaChoque(d, p);
  const c = colliderEscalado(d, p);
  const redondo = c.tipo === 'cilindro' && !p.malla ? { eje: caja.ejes[c.eje === 'x' ? 0 : c.eje === 'y' ? 1 : 2], radio: c.radio } : null;
  const tapa: Tapa = { uid: p.uid, caja, alcance: Math.hypot(...caja.mitad), redondo };
  TAPAS.set(p, { clave, malla: p.malla, esculpido: p.esculpido, tapa });
  return tapa;
}

function dentroDe(t: Tapa, p: Vector3): boolean {
  const d = p.clone().sub(t.caja.centro);
  if (d.lengthSq() > t.alcance * t.alcance) return false;
  if (t.caja.ejes.some((e, i) => Math.abs(d.dot(e)) > t.caja.mitad[i]! + 1e-4)) return false;
  if (!t.redondo) return true;
  const largo = d.dot(t.redondo.eje);
  return d.addScaledVector(t.redondo.eje, -largo).length() <= t.redondo.radio + 1e-4;
}

/** Los lugares de una cara que ninguna otra pieza tapa (N16): se dibujan y reciben una pieza. */
export function lugaresLibres(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, cara: CaraPuesta): number[] {
  const cerca: Tapa[] = [];
  const alcanceCara = Math.hypot(...cara.cara.largoM) / 2 + ALTO_BOTON_M;
  for (const p of grafo.piezas) {
    if (p.uid === cara.pieza) continue;
    const t = tapaDe(def, p);
    if (t && t.caja.centro.distanceTo(cara.centro) <= t.alcance + alcanceCara) cerca.push(t);
  }
  if (!cerca.length) return cara.cara.lugares;
  return cara.cara.lugares.filter((i) => {
    const p = botonPuesto(cara, i).addScaledVector(cara.normal, ALTO_BOTON_M / 2);
    return !cerca.some((t) => dentroDe(t, p));
  });
}

/** La cara con cuadrícula de una pieza donde cae el punto tocado, o null (cara curva, chica o tallada fuera de sus botones). */
export function caraTocada(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, pieza: Uid, punto: Vector3, normal: Vector3): CaraPuesta | null {
  const p = grafo.piezas.find((x) => x.uid === pieza);
  const d = p && def(p.tipo);
  if (!p || !d) return null;
  for (const c of conectoresPuestos(d, p).caras) {
    if (c.normal.dot(normal) < 0.999) continue;
    const dif = punto.clone().sub(c.centro);
    if (Math.abs(dif.dot(c.normal)) > 5e-3) continue;
    if (Math.abs(dif.dot(c.u)) <= c.cara.largoM[0] / 2 + 1e-3 && Math.abs(dif.dot(c.v)) <= c.cara.largoM[1] / 2 + 1e-3) return c;
  }
  return null;
}
