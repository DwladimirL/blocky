// Ayuda de las pruebas del motor suelto (puerta de F22): las 480 maneras de juntar sus cuatro piezas con cuatro «Mismo eje»: 24 órdenes, 5 posturas de partida y 4 maneras de tocar primero una u otra.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { acomodar, comoEsta, quienSeMueve, unirAqui } from '../../../src/editor/relacionar';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { def, eje, motorSuelto, SUELTAS, type Paso, type Sueltas } from './ayudas';

export const POSTURAS: Record<string, Sueltas> = {
  ...SUELTAS,
  torcidas: { m2: [[0.24, 0.25, 0.12], [20, 120, 0]], m3: [[-0.2, 0.5, 0.1], [0, 40, 70]], m4: [[0.2, 0.52, 0.05], [115, 0, 30]] },
};
export const PAREJAS: Record<string, Paso> = {
  C: ['m2', 'munon', 'm1', 'apoyo'],
  B: ['m3', 'pie', 'm2', 'munequilla'],
  P: ['m4', 'costado', 'm1', 'cilindro'],
  V: ['m4', 'bulon', 'm3', 'cabeza'],
};
const permutar = (l: string[]): string[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => permutar([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])));

export interface Caso {
  orden: string;
  postura: string;
  alReves: string;
  resultado: 'bien' | 'negado' | 'mal';
  /** Qué quedó mal, o qué se negó. */
  detalle: string;
  g: GrafoVehiculo;
}

/** Dónde queda una pieza, vista desde el bloque como estaba al empezar: tocarlo primero puede moverlo a él. */
function lugar(g: GrafoVehiculo, u: Uid): Vec3 {
  const p = g.piezas.find((x) => x.uid === u)!;
  const b = g.piezas.find((x) => x.uid === 'm1')!;
  const era = motorSuelto({}).piezas.find((x) => x.uid === 'm1')!;
  return new Vector3(...p.posicion).sub(new Vector3(...b.posicion)).applyQuaternion(cuaternionDe(b.rotacion).invert()).applyQuaternion(cuaternionDe(era.rotacion)).add(new Vector3(...era.posicion)).toArray() as Vec3;
}
/** Qué tiene de malo el motor armado; vacío si está bien. */
export function queTieneMal(g: GrafoVehiculo): string[] {
  const mal = ['m2', 'm3', 'm4'].filter((u) => Math.abs(lugar(g, u)[0]) > 1e-3).map((u) => `${u} corrida ${Math.round(lugar(g, u)[0] * 1000)} mm`);
  if (lugar(g, 'm4')[1] <= 0.44) mal.push(`pistón abajo (${lugar(g, 'm4')[1]})`);
  if (eje(g, 'm4', 'costado').direccion!.dot(eje(g, 'm1', 'cilindro').direccion!) < 0.99) mal.push('pistón boca abajo');
  // Sin unir da la vuelta: ninguna está «Fija» ni «Armada», tampoco con el pistón en su punto muerto.
  for (const p of g.piezas) if (/Fija|Armada/.test(comoEsta(g, def, p.uid).texto)) mal.push(`${p.uid} dice «${comoEsta(g, def, p.uid).texto}»`);
  const u = unirAqui(g, def, 'm4');
  if (!u.ok) mal.push('no une');
  return mal;
}

/** `alReves`: B y V tocadas al revés cuando sus dos piezas siguen sueltas; si una ya está puesta, la suelta se toca primero. O, con letras, las parejas que se tocan siempre al revés. */
export function armarCaso(orden: string, postura: string, alReves: [boolean, boolean] | string): Caso {
  let g = motorSuelto(POSTURAS[postura]!);
  const puestas = new Set<Uid>(['m1']);
  for (const k of orden) {
    let [a, ca, b, cb] = PAREJAS[k]!;
    const [pa, pb] = [puestas.has(a), puestas.has(b)];
    if (typeof alReves === 'string' ? alReves.includes(k) : pa !== pb ? pa : (k === 'B' && alReves[0]) || (k === 'V' && alReves[1])) [a, ca, b, cb] = [b, cb, a, ca];
    const caso = { orden, postura, alReves: String(alReves), g };
    const q = quienSeMueve(g, def, eje(g, a, ca).ref, eje(g, b, cb).ref);
    if (!q.ok) return { ...caso, resultado: 'negado', detalle: `${k}: ${q.motivo}` };
    const r = acomodar(g, def, { tipo: 'concentrica', a: q.a, b: q.b });
    if (!r.ok) return { ...caso, resultado: 'negado', detalle: `${k}: ${r.motivo}` };
    if (r.aviso) return { ...caso, resultado: 'mal', detalle: `${k}: ${r.aviso}`, g: r.grafo };
    g = r.grafo;
    puestas.add(a).add(b);
  }
  const mal = queTieneMal(g);
  return { orden, postura, alReves: String(alReves), resultado: mal.length ? 'mal' : 'bien', detalle: mal.join(', '), g };
}

export const ORDENES_24 = permutar(['C', 'B', 'P', 'V']).map((o) => o.join(''));
export const LADOS: [boolean, boolean][] = [[false, false], [true, false], [false, true], [true, true]];
export const TODOS_LOS_LADOS = Array.from({ length: 16 }, (_, n) => ['C', 'B', 'P', 'V'].filter((_x, i) => n & (1 << i)).join(''));

/** Los casos que empiezan por esa pareja: 6 órdenes, 5 posturas y 4 maneras de tocar primero una u otra. */
export const barrer = (empieza: string): Caso[] => ORDENES_24.filter((o) => o[0] === empieza).flatMap((o) => Object.keys(POSTURAS).flatMap((p) => LADOS.map((l) => armarCaso(o, p, l))));
