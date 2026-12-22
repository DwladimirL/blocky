// Nodo `conectores-piezas` (F16, D-137): los conectores de fábrica de cada pieza. Se calculan desde lo que el catálogo ya declara: los puntos de unión con
// nombre y la forma dan los botones de cada cara plana; `agujeros`, los agujeros. A mano solo van los que no salen de ahí: el de la Varilla (una caja) lo
// declara su definición (`DefinicionPieza.conectores`) y el del Eje (un cilindro de transmisión) sale de su collider. Puro.
import { Vector3 } from 'three';
import type { DefinicionPieza, PuntoUnion } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import { PASO_CUADRICULA_M, type Conector } from '../contratos/conectores';
import type { PiezaColocada } from '../contratos/vehiculo';
import { agujerosLocales } from '../vehiculo/agujeros';
import { colliderEscalado, defAjustada, esculpidaDe, escalaDe, puntosEnVehiculo } from '../vehiculo/geometria';
import { triangularMalla } from './malla/nucleo/triangular';

/** El botón es un cuadrado bajo (`Encajar.md`): medio lado y alto, en m. */
export const MEDIO_LADO_BOTON_M = 0.035;
export const ALTO_BOTON_M = 0.02;
/** El canto del botón, en m: lo que su cara de arriba se mete por cada lado. */
export const CANTO_BOTON_M = 0.005;
/** Holgura para comparar puntos y planos de una misma pieza, en m. */
const IGUAL_M = 1e-3;

/**
 * Una cara plana con su cuadrícula de botones, en el marco local de la pieza (ya con su tamaño; sin el reflejo de una pieza `espejada`). Los botones van cada
 * `PASO_CUADRICULA_M`, centrados en la región plana: `cuantos` por lado, y lo que sobra queda en el borde.
 */
export interface CaraPlana {
  /** El punto de unión de fábrica de esta cara: con él se guarda la unión. */
  punto: string;
  centro: Vec3;
  normal: Vec3;
  /** Los ejes de la cuadrícula sobre la cara (unitarios, `u` × `v` a lo largo de la normal o en contra). */
  u: Vec3;
  v: Vec3;
  largoM: [number, number];
  cuantos: [number, number];
  /** `boton`: sale; `base`: ahí entra. Las dos se dibujan y encajan igual (D-138). */
  tipo: 'boton' | 'base';
  /** Los lugares de la cuadrícula que de verdad caen en la cara (una cara redonda o tallada no los tiene todos): índice `j · cuantos[0] + i`. */
  lugares: number[];
}

/** Cuántos botones caben en un largo, en m. */
export function botonesEnLargo(largoM: number): number {
  return Math.max(0, Math.floor(largoM / PASO_CUADRICULA_M + 1e-6));
}

const v3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];

/** Los ejes de la cuadrícula en una cara de normal `n`: X y Z en una cara de arriba o de abajo, y así con las demás. */
function ejesDeCara(n: Vector3): [Vector3, Vector3] {
  const guia = Math.abs(n.x) > 0.7 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
  const u = guia.addScaledVector(n, -guia.dot(n)).normalize();
  const v = new Vector3().crossVectors(n, u).normalize();
  // Hacia el lado positivo, para que el orden de los botones no dependa de qué cara es.
  if (v.x + v.y + v.z < 0) v.negate();
  return [u, v];
}

/** El centro del lugar `i` de la cuadrícula, en el marco local. */
export function lugarDeBoton(c: Pick<CaraPlana, 'centro' | 'u' | 'v' | 'cuantos'>, i: number): Vec3 {
  const [nu, nv] = c.cuantos;
  const a = ((i % nu) - (nu - 1) / 2) * PASO_CUADRICULA_M;
  const b = (Math.floor(i / nu) - (nv - 1) / 2) * PASO_CUADRICULA_M;
  return [0, 1, 2].map((k) => c.centro[k]! + c.u[k]! * a + c.v[k]! * b) as Vec3;
}

export const idDeBoton = (c: Pick<CaraPlana, 'punto' | 'tipo'>, lugar: number): string => `${c.tipo}-${c.punto}${lugar + 1}`;

function armarCara(punto: PuntoUnion, centro: Vector3, n: Vector3, u: Vector3, v: Vector3, largoM: [number, number], cabe: ((p: Vector3) => boolean) | null): CaraPlana | null {
  const cuantos: [number, number] = [botonesEnLargo(largoM[0]), botonesEnLargo(largoM[1])];
  if (cuantos[0] < 1 || cuantos[1] < 1) return null;
  const c: CaraPlana = { punto: punto.id, centro: v3(centro), normal: v3(n), u: v3(u), v: v3(v), largoM, cuantos, tipo: n.x + n.y + n.z < 0 ? 'base' : 'boton', lugares: [] };
  const m = MEDIO_LADO_BOTON_M;
  for (let i = 0; i < cuantos[0] * cuantos[1]; i++) {
    const p = new Vector3(...lugarDeBoton(c, i));
    const esquinas = cabe ? [p, ...[[m, m], [m, -m], [-m, m], [-m, -m]].map(([a, b]) => p.clone().addScaledVector(u, a!).addScaledVector(v, b!))] : [];
    if (esquinas.every((e) => cabe!(e))) c.lugares.push(i);
  }
  return c.lugares.length ? c : null;
}

/** Los triángulos locales de una pieza esculpida o con malla; null si es la forma de su collider. */
function triangulosTallados(d: DefinicionPieza, p: PiezaColocada): [Vec3, Vec3, Vec3][] | null {
  if (p.malla) {
    const { posiciones: q, indices } = triangularMalla(p.malla, { enMetros: true });
    const en = (i: number): Vec3 => [q[i * 3]!, q[i * 3 + 1]!, q[i * 3 + 2]!];
    return Array.from({ length: indices.length / 3 }, (_, k) => [en(indices[k * 3]!), en(indices[k * 3 + 1]!), en(indices[k * 3 + 2]!)]);
  }
  return esculpidaDe(d, p)?.triangulos ?? null;
}

/** La región plana de una cara tallada: los triángulos en el plano del punto. */
function caraTallada(punto: PuntoUnion, tris: readonly [Vec3, Vec3, Vec3][]): CaraPlana | null {
  const n = new Vector3(...punto.normal).normalize();
  const o = new Vector3(...punto.posicion);
  const propios: [Vector3, Vector3, Vector3][] = [];
  for (const t of tris) {
    const [a, b, c] = t.map((x) => new Vector3(...x)) as [Vector3, Vector3, Vector3];
    if ([a, b, c].some((x) => Math.abs(x.clone().sub(o).dot(n)) > IGUAL_M)) continue;
    const nt = b.clone().sub(a).cross(c.clone().sub(a));
    if (nt.lengthSq() < 1e-14 || nt.dot(n) <= 0) continue;
    propios.push([a, b, c]);
  }
  if (!propios.length) return null;
  const [u, v] = ejesDeCara(n);
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const x of propios.flat()) {
    const [a, b] = [x.clone().sub(o).dot(u), x.clone().sub(o).dot(v)];
    [u0, u1, v0, v1] = [Math.min(u0, a), Math.max(u1, a), Math.min(v0, b), Math.max(v1, b)];
  }
  const centro = o.clone().addScaledVector(u, (u0 + u1) / 2).addScaledVector(v, (v0 + v1) / 2);
  const dentro = (p: Vector3) =>
    propios.some(([a, b, c]) =>
      ([[a, b], [b, c], [c, a]] as const).every(([x, y]) => {
        const borde = y.clone().sub(x);
        return borde.clone().cross(p.clone().sub(x)).dot(n) >= -1e-6 * Math.max(1, borde.length());
      }),
    );
  return armarCara(punto, centro, n, u, v, [u1 - u0, v1 - v0], dentro);
}

/** Los puntos de unión con nombre en el marco local, con el tamaño de la pieza y sin su reflejo. */
function puntosLocales(d: DefinicionPieza, p: PiezaColocada): PuntoUnion[] {
  const { espejada: _e, ...sinReflejo } = p;
  return puntosEnVehiculo(d, { ...sinReflejo, posicion: [0, 0, 0], rotacion: [0, 0, 0] }).map((q) => ({ id: q.id, posicion: v3(q.posicion), normal: v3(q.normal), tipos: q.tipos }));
}

const INDICE = { x: 0, y: 1, z: 2 } as const;

/**
 * Las caras planas de una pieza donde van botones: las que tienen un punto de unión fijo con nombre y al menos 0,125 m por lado. No llevan una cara curva, una
 * con agujeros (ahí entra un eje, no un botón) ni las ruedas, hélices y cintas, que no se arman por sus caras. Marco local, sin el reflejo de `espejada`.
 */
export function carasDePieza(deFabrica: DefinicionPieza, p: PiezaColocada): CaraPlana[] {
  const d = defAjustada(deFabrica, p);
  if (d.categoria === 'rueda' || d.categoria === 'rueda-tren' || d.helice || d.cinta) return [];
  const puntos = puntosLocales(d, p).filter((x) => x.tipos.includes('fija') && !x.id.startsWith('agujero-'));
  const col = colliderEscalado(d, p);
  const tallada = triangulosTallados(d, p);
  const ahusada = !tallada && !!p.parametros?.ahusado;
  const r: CaraPlana[] = [];
  for (const punto of puntos) {
    const n = new Vector3(...punto.normal).normalize();
    const eje = [0, 1, 2].find((i) => Math.abs(n.getComponent(i)) > 0.999) ?? -1;
    if (d.agujeros && eje === INDICE[d.agujeros.eje]) continue;
    // El Ahusado achica la cara de arriba e inclina las de los lados: solo la de abajo sigue entera.
    if (ahusada && punto.normal[1] > -0.999) continue;
    let c: CaraPlana | null = null;
    if (tallada) c = caraTallada(punto, tallada);
    else if (eje >= 0 && col.tipo === 'caja') {
      const [u, v] = ejesDeCara(n);
      const largo = (x: Vector3) => Math.abs(x.x) * col.medidas[0] + Math.abs(x.y) * col.medidas[1] + Math.abs(x.z) * col.medidas[2];
      c = armarCara(punto, n.clone().multiplyScalar(col.medidas[eje]! / 2), n, u, v, [largo(u), largo(v)], null);
    } else if (eje >= 0 && col.tipo === 'cilindro' && eje === INDICE[col.eje]) {
      const [u, v] = ejesDeCara(n);
      const centro = n.clone().multiplyScalar(col.alto / 2);
      c = armarCara(punto, centro, n, u, v, [col.radio * 2, col.radio * 2], (x) => x.distanceTo(centro) <= col.radio + 1e-6);
    }
    if (c) r.push(c);
  }
  return r;
}

/** Los agujeros de una pieza como conectores: el eje a lo largo, y el punto de fábrica de su boca de adelante (el del centro de una viga es `z+`). */
function agujerosDe(d: DefinicionPieza, p: PiezaColocada): Conector[] {
  const a = d.agujeros;
  if (!a || p.malla || esculpidaDe(d, p)) return [];
  const puntos = puntosLocales(d, p);
  const eje: Vec3 = [a.eje === 'x' ? 1 : 0, a.eje === 'y' ? 1 : 0, a.eje === 'z' ? 1 : 0];
  const r: Conector[] = [];
  agujerosLocales(d, p).forEach((posicion, i) => {
    const c = new Vector3(...posicion);
    const boca = puntos.find((x) => {
      const dif = new Vector3(...x.posicion).sub(c);
      const largo = dif.dot(new Vector3(...eje));
      return largo > 0 && x.normal[INDICE[a.eje]]! > 0.99 && dif.addScaledVector(new Vector3(...eje), -largo).length() < IGUAL_M;
    });
    if (!boca) return;
    r.push({ id: `agujero-${i}`, clase: 'agujero', sexo: 'hembra', posicion, eje, radioM: a.radioM, largoM: 2 * Math.abs(boca.posicion[INDICE[a.eje]]!), punto: boca.id });
  });
  return r;
}

/** El Eje de transmisión: un cilindro macizo que pasa por los agujeros con todo su largo. */
function ejeDe(d: DefinicionPieza, p: PiezaColocada): Conector[] {
  const c = colliderEscalado(d, p);
  if (!d.transmision || c.tipo !== 'cilindro') return [];
  const eje: Vec3 = [c.eje === 'x' ? 1 : 0, c.eje === 'y' ? 1 : 0, c.eje === 'z' ? 1 : 0];
  return [{ id: 'eje', clase: 'eje', sexo: 'macho', posicion: [0, 0, 0], eje, radioM: c.radio, largoM: c.alto, punto: `${c.eje}+` }];
}

/** Los conectores que declara la definición, con la escala de la pieza: el largo crece a lo largo del eje; el grueso, con el lado más ancho. */
function declarados(d: DefinicionPieza, p: PiezaColocada): Conector[] {
  const s = escalaDe(p);
  return d.conectores!.map((c) => {
    const largo = Math.hypot(...c.eje.map((x, i) => x * s[i]!));
    const lados = s.filter((_, i) => Math.abs(c.eje[i]!) < 0.5);
    return { ...c, posicion: c.posicion.map((x, i) => x * s[i]!) as Vec3, largoM: c.largoM * largo, radioM: c.radioM * (lados.length ? Math.max(...lados) : 1) };
  });
}

/** Los conectores por los que pasa algo (eje, pasador y agujero), sin los botones. Marco local. */
export function pasantesDePieza(deFabrica: DefinicionPieza, p: PiezaColocada): Conector[] {
  const d = defAjustada(deFabrica, p);
  if (d.conectores) return declarados(d, p).filter((c) => c.clase !== 'boton');
  return [...agujerosDe(d, p), ...ejeDe(d, p)];
}

/** El botón de un lugar de la cara, como conector. */
export function botonDeCara(c: CaraPlana, lugar: number): Conector {
  return { id: idDeBoton(c, lugar), clase: 'boton', sexo: c.tipo === 'boton' ? 'macho' : 'hembra', posicion: lugarDeBoton(c, lugar), eje: c.normal, radioM: MEDIO_LADO_BOTON_M, largoM: ALTO_BOTON_M, punto: c.punto };
}

/** Todos los conectores de una pieza (D-137): los pasantes y los botones de sus caras. Con `conectores` en la definición, son esos y no los calculados. */
export function conectoresDePieza(deFabrica: DefinicionPieza, p: PiezaColocada): Conector[] {
  const d = defAjustada(deFabrica, p);
  if (d.conectores) return declarados(d, p);
  return [...pasantesDePieza(d, p), ...carasDePieza(d, p).flatMap((c) => c.lugares.map((i) => botonDeCara(c, i)))];
}
