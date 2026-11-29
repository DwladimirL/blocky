// Nodo `render-escena`: contorno de una soldadura. Varias piezas soldadas se dibujan como una sola: las caras que se
// tocan de frente desaparecen y las aristas entre caras en el mismo plano no se pintan (outline del estilo D-22).
// Puro: se prueba en Node.
import { Quaternion, Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { PiezaColocada } from '../contratos/vehiculo';
import { collidersConvexos, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { cuaternionDe, esculpidaDe } from '../vehiculo/geometria';

/** Caras del casco de 8 vértices de `verticesTronco`: índice = (arriba ? 4 : 0) + (+x ? 2 : 0) + (+z ? 1 : 0). */
const CARAS = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
];

const clave = (v: Vector3) => `${Math.round(v.x * 1000)},${Math.round(v.y * 1000)},${Math.round(v.z * 1000)}`;

interface Cara {
  puntos: Vector3[];
  normal: Vector3;
}

function carasDe(def: DefinicionPieza, p: PiezaColocada): Cara[] {
  // Una pieza esculpida dibuja su propio contorno (escena.ts): sus caras no son las de la caja base.
  if (esculpidaDe(def, p)) return [];
  const [c] = collidersConvexos(def, parametrosEfectivos(def, p.parametros));
  if (!c) return [];
  const q: Quaternion = cuaternionDe(p.rotacion);
  const v = c.vertices.map((x) => new Vector3(...x).applyQuaternion(q).add(new Vector3(...p.posicion)));
  return CARAS.map((idx) => {
    const puntos = idx.map((i) => v[i]!);
    const normal = new Vector3().crossVectors(puntos[1]!.clone().sub(puntos[0]!), puntos[2]!.clone().sub(puntos[1]!)).normalize();
    // Que apunte hacia afuera de la pieza.
    const centro = v.reduce((a, b) => a.add(b), new Vector3()).divideScalar(v.length);
    if (normal.dot(puntos[0]!.clone().sub(centro)) < 0) normal.negate();
    return { puntos, normal };
  });
}

/**
 * Segmentos del contorno de un conjunto de piezas soldadas: [x1, y1, z1, x2, y2, z2, …] en el marco del vehículo.
 * Se descartan las caras que coinciden con la de otra pieza (contacto interno) y las aristas entre caras casi coplanares.
 */
export function contornoSoldadura(piezas: { def: DefinicionPieza; pieza: PiezaColocada }[], umbralGrados = 30): number[] {
  const caras = piezas.flatMap(({ def, pieza }) => carasDe(def, pieza));
  const conteo = new Map<string, number>();
  const claveCara = (c: Cara) => c.puntos.map(clave).sort().join('|');
  for (const c of caras) conteo.set(claveCara(c), (conteo.get(claveCara(c)) ?? 0) + 1);
  const visibles = caras.filter((c) => (conteo.get(claveCara(c)) ?? 0) === 1);
  const aristas = new Map<string, { a: Vector3; b: Vector3; normales: Vector3[] }>();
  for (const c of visibles) {
    for (let i = 0; i < c.puntos.length; i++) {
      const a = c.puntos[i]!;
      const b = c.puntos[(i + 1) % c.puntos.length]!;
      const k = [clave(a), clave(b)].sort().join('>');
      const e = aristas.get(k) ?? { a, b, normales: [] };
      e.normales.push(c.normal);
      aristas.set(k, e);
    }
  }
  const coseno = Math.cos((umbralGrados * Math.PI) / 180);
  const r: number[] = [];
  for (const e of aristas.values()) {
    // Una arista se pinta si es borde (una sola cara) o si las caras que comparte forman un quiebre.
    const liso = e.normales.length >= 2 && e.normales.every((n) => n.dot(e.normales[0]!) >= coseno);
    if (liso) continue;
    r.push(e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z);
  }
  return r;
}
