// Nodo `encaje-conectores` (F16, D-139): la cuadrícula de botones. Dónde cae una pieza sobre la cara de otra para que sus botones coincidan, qué botones agarra
// y cuáles tapa otra pieza. Las dos cuadrículas van centradas en su cara, así que un lado par sobre uno impar se corre medio paso. Puro.
import { Quaternion, Vector3 } from 'three';
import { alcanceDeCara, ALTO_BOTON_M, caraFina, escalaDeBoton, idDeBoton, limitesDeCara, type CaraPlana } from '../../catalogo/conectores';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { cajaParaChoque } from '../candidata';
import type { BuscarDef, CajaOrientada } from '../../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, gradosDe, normalizarGrados } from '../../vehiculo/geometria';
import { botonPuesto, conectoresPuestos, type CaraPuesta } from './puestos';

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

/** La cara puesta con la cuadrícula de 25 mm. */
const enFino = (c: CaraPuesta): CaraPuesta => {
  const cara = caraFina(c.cara);
  return cara === c.cara ? c : { ...c, cara };
};

/** Dos caras que se van a juntar, con la misma cuadrícula: si una de las dos es de una pieza chica, las dos cada 25 mm (F17, D-149). */
export function conMismoPaso(mia: CaraPlana, cara: CaraPuesta): { mia: CaraPlana; cara: CaraPuesta } {
  return mia.pasoM === cara.cara.pasoM ? { mia, cara } : { mia: caraFina(mia), cara: enFino(cara) };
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
  const P = cara.cara.pasoM;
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

/** Los lugares de una cara, para preguntar por uno sin recorrerlos; null si están todos. */
const HUECOS = new WeakMap<CaraPlana, Set<number> | null>();
function tieneLugar(c: CaraPlana, i: number): boolean {
  let s = HUECOS.get(c);
  if (s === undefined) HUECOS.set(c, (s = c.lugares.length === c.cuantos[0] * c.cuantos[1] ? null : new Set(c.lugares)));
  return !s || s.has(i);
}

/** El lugar de la cuadrícula de `c` que está en `p`, o null si ahí no hay botón. Un vigésimo de paso de holgura. */
function lugarEn(c: CaraPuesta, p: Vector3): number | null {
  const [nu, nv] = c.cara.cuantos;
  const d = p.clone().sub(c.centro);
  const [a, b] = [d.dot(c.u) / c.cara.pasoM + (nu - 1) / 2, d.dot(c.v) / c.cara.pasoM + (nv - 1) / 2];
  const [i, j] = [Math.round(a), Math.round(b)];
  if (Math.abs(a - i) > 0.05 || Math.abs(b - j) > 0.05 || i < 0 || j < 0 || i >= nu || j >= nv) return null;
  return tieneLugar(c.cara, j * nu + i) ? j * nu + i : null;
}

/** Los botones que se agarran entre dos caras de frente: id de cada lado y su centro. Vacío si no coincide ninguno. */
export function botonesQueAgarran(a: CaraPuesta, b: CaraPuesta): { a: string; b: string; centro: Vector3 }[] {
  if (a.normal.dot(b.normal) > -0.9999) return [];
  if (Math.abs(b.centro.clone().sub(a.centro).dot(a.normal)) > 2e-3) return [];
  const lejos = alcanceDeCara(a.cara) + alcanceDeCara(b.cara);
  if (a.centro.distanceTo(b.centro) > lejos) return [];
  if (a.cara.pasoM !== b.cara.pasoM) [a, b] = [enFino(a), enFino(b)];
  // Se recorre la cara con menos botones: una cara de 0,5 m mirada cada 25 mm tiene 400.
  const alReves = b.cara.lugares.length < a.cara.lugares.length;
  const [corta, larga] = alReves ? [b, a] : [a, b];
  const r: { i: number; j: number; centro: Vector3 }[] = [];
  for (const k of corta.cara.lugares) {
    const centro = botonPuesto(corta, k);
    const otro = lugarEn(larga, centro);
    if (otro !== null) r.push(alReves ? { i: otro, j: k, centro } : { i: k, j: otro, centro });
  }
  if (alReves) r.sort((x, y) => x.i - y.i);
  return r.map(({ i, j, centro }) => ({ a: idDeBoton(a.cara, i), b: idDeBoton(b.cara, j), centro }));
}

/** Lo que hace falta de una pieza para saber si tapa un punto: su caja y, si es un cilindro entero, su eje y su radio. */
export interface Tapa {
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

/** Lo que tapa cada pieza del vehículo: quien pregunta por muchas caras seguidas lo saca una vez y lo pasa (con 100 piezas, 50 000 miradas menos). */
export function tapasDe(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef): readonly Tapa[] {
  return grafo.piezas.flatMap((p) => tapaDe(def, p) ?? []);
}

/** Si un botón de la cara está tapado por otra pieza; null si no hay ninguna cerca. */
function quienTapa(tapas: readonly Tapa[], cara: CaraPuesta): ((lugar: number) => boolean) | null {
  const altoM = ALTO_BOTON_M * escalaDeBoton(cara.cara.pasoM);
  const cerca: Tapa[] = [];
  const alcanceCara = alcanceDeCara(cara.cara) + altoM;
  for (const t of tapas) {
    if (t.uid !== cara.pieza && t.caja.centro.distanceTo(cara.centro) <= t.alcance + alcanceCara) cerca.push(t);
  }
  if (!cerca.length) return null;
  return (i) => {
    const p = botonPuesto(cara, i).addScaledVector(cara.normal, altoM / 2);
    return cerca.some((t) => dentroDe(t, p));
  };
}

/** Los lugares de una cara que ninguna otra pieza tapa (N16): se dibujan y reciben una pieza. */
export function lugaresLibres(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, cara: CaraPuesta, tapas: readonly Tapa[] = tapasDe(grafo, def)): number[] {
  const tapado = quienTapa(tapas, cara);
  return tapado ? cara.cara.lugares.filter((i) => !tapado(i)) : cara.cara.lugares;
}

/** ¿Le queda a la cara algún lugar libre? `fino`: para una pieza chica, que cabe entre los botones grandes. */
export function quedaLugar(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, cara: CaraPuesta, fino: boolean, tapas: readonly Tapa[] = tapasDe(grafo, def)): boolean {
  const c = fino ? enFino(cara) : cara;
  const tapado = quienTapa(tapas, c);
  return tapado ? c.cara.lugares.some((i) => !tapado(i)) : c.cara.lugares.length > 0;
}

/**
 * F17: la cara donde va una pieza chica que apunta a `cara`: si otra pieza tiene ahí mismo, a ras y mirando igual, una cara más chica, es esa. La punta del cigüeñal
 * queda a ras del costado del bloque, y quien toca la punta quiere la punta.
 */
export function caraMasChica(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, cara: CaraPuesta, punto: Vector3): CaraPuesta {
  const area = (c: CaraPuesta) => c.cara.largoM[0] * c.cara.largoM[1];
  let mejor = cara;
  for (const p of grafo.piezas) {
    if (p.uid === cara.pieza) continue;
    const c = caraTocada(grafo, def, p.uid, punto, cara.normal);
    if (c && Math.abs(c.centro.clone().sub(cara.centro).dot(cara.normal)) < 1e-3 && area(c) < area(mejor)) mejor = c;
  }
  return mejor;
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
    const [u, v] = [dif.dot(c.u), dif.dot(c.v)];
    const [u0, u1, v0, v1] = limitesDeCara(c.cara);
    if (u >= u0 - 1e-3 && u <= u1 + 1e-3 && v >= v0 - 1e-3 && v <= v1 + 1e-3) return c;
  }
  return null;
}
