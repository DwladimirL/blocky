// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): «Pieza nueva»: el contorno dibujado en una cara, levantado, como una pieza aparte unida a esa cara (el Boceto
// sobre una pieza, desde cualquier ángulo). Es un bloque con malla propia: su Y mira hacia afuera de la cara y su centro es el de su caja. Puro.
import { Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import type { Vec3 } from '../../contratos/comunes';
import type { CaraMalla, MallaPieza } from '../../contratos/malla';
import { MM_POR_M, VERSION_MALLA, validarMalla } from '../../contratos/malla';
import type { ContornoPendiente, PuntoCara } from '../../contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';
import { PUNTO_LIBRE } from '../../contratos/vehiculo';
import { TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import { areaDeContorno, contornosEnPieza } from '../../catalogo/malla/rasgos';
import type { BuscarDef } from '../../vehiculo/geometria';
import { gradosDe } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { chocaConAlguna } from '../candidata';
import { direccionEnVehiculo, enVehiculoM } from './marco';

export const TIPO_PIEZA_NUEVA = 'bloque';

export type ResultadoPiezaNueva = { ok: true; grafo: GrafoVehiculo; uid: string } | { ok: false; motivo: string };

const r4 = (x: number) => Math.round(x * 10000) / 10000 || 0;

/** El prisma de un contorno (con sus agujeros) de `altoMm` mm: la base en y = 0 y la tapa en y = alto; x = u, z = −v. null si el contorno no sirve. Pura. */
function prisma(vueltas: readonly PuntoCara[][], altoMm: number): MallaPieza | null {
  const limpias = vueltas.map((v) => {
    const q = v.map(([x, y]): PuntoCara => [Math.round(x) || 0, Math.round(y) || 0]);
    return q.filter((p, i) => {
      const s = q[(i + 1) % q.length]!;
      return p[0] !== s[0] || p[1] !== s[1];
    });
  });
  if (limpias.some((v) => v.length < 3)) return null;
  const todos = limpias.flat();
  const n = todos.length;
  const vertices = [0, altoMm].flatMap((y, k) => todos.map((p, i) => ({ id: k * n + i, p: [p[0], y, -p[1] || 0] as [number, number, number] })));
  const caras: Omit<CaraMalla, 'id'>[] = [];
  if (limpias.length === 1) {
    const ids = todos.map((_, i) => i);
    caras.push({ v: ids.map((i) => i + n) }, { v: [...ids].reverse() });
  } else {
    const [fuera, ...dentro] = limpias.map((v) => v.map((p) => new Vector2(p[0], p[1])));
    for (const [a, b, c] of ShapeUtils.triangulateShape(fuera!, dentro) as [number, number, number][]) {
      const s = areaDeContorno([todos[a]!, todos[b]!, todos[c]!]);
      if (Math.abs(s) < 1e-9) continue;
      const t = s > 0 ? [a, b, c] : [a, c, b];
      caras.push({ v: t.map((i) => i + n) }, { v: [...t].reverse() });
    }
  }
  let k = 0;
  for (const v of limpias) {
    for (let i = 0; i < v.length; i++) {
      const [a, b] = [k + i, k + ((i + 1) % v.length)];
      caras.push({ v: [a, b, b + n, a + n] });
    }
    k += v.length;
  }
  return { version: VERSION_MALLA, vertices, caras: caras.map((c, i) => ({ ...c, id: 2 * n + i })), siguienteId: 2 * n + caras.length };
}

/**
 * Una pieza nueva con la forma del dibujo `c`, hecho en la cara de `base`, de `altoMm` mm hacia afuera; queda unida fija a esa cara. Si no se puede (varios trozos,
 * choca con otra pieza, se cruza), el motivo. Pura.
 */
export function piezaNuevaDeDibujo(g: GrafoVehiculo, def: BuscarDef, base: PiezaColocada, c: ContornoPendiente, altoMm: number): ResultadoPiezaNueva {
  const d = def(TIPO_PIEZA_NUEVA);
  if (!d || d.masa.modo !== 'parametrica') return { ok: false, motivo: 'no hay bloque en el catálogo' };
  const alto = Math.round(altoMm);
  if (!(alto >= 1)) return { ok: false, motivo: 'una pieza nueva necesita 1 mm de alto o más' };
  // En el marco del vehículo: hacia afuera de la cara es Y; el contorno, en los otros dos ejes. Una pieza espejada ya sale reflejada.
  const N = new Vector3(...direccionEnVehiculo(base, c.plano.normal)).normalize();
  const U = new Vector3(...direccionEnVehiculo(base, c.plano.ejeU)).normalize();
  const V = new Vector3().crossVectors(N, U);
  const enPlano = contornosEnPieza(c).map((v) => v.map((p) => new Vector3(...enVehiculoM(base, p)).multiplyScalar(MM_POR_M)));
  const o = enPlano[0]?.[0];
  if (!o) return { ok: false, motivo: 'el dibujo no encierra nada' };
  const uv = enPlano.map((v) => v.map((p): PuntoCara => [p.clone().sub(o).dot(U), p.clone().sub(o).dot(V)]));
  // Lo de adentro a la izquierda: en una pieza espejada las vueltas salen al revés.
  const alDerecho = base.espejada ? uv.map((v) => [...v].reverse()) : uv;
  alDerecho.sort((a, b) => areaDeContorno(b) - areaDeContorno(a));
  if (alDerecho.filter((v) => areaDeContorno(v) > 0).length !== 1) return { ok: false, motivo: 'este dibujo son varios trozos sueltos, y una pieza nueva es de uno solo: hazlo en «Esta pieza»' };
  const xs = alDerecho[0]!.map((p) => p[0]);
  const ys = alDerecho[0]!.map((p) => p[1]);
  const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  const [cx, cy] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  const cruda = prisma(alDerecho.map((v) => v.map(([x, y]): PuntoCara => [x - cx, y - cy])), alto);
  if (!cruda) return { ok: false, motivo: 'el dibujo es demasiado chico' };
  // El centro de la pieza, a media altura (en mm enteros).
  const medio = Math.floor(alto / 2);
  const malla: MallaPieza = { ...cruda, vertices: cruda.vertices.map((x) => ({ id: x.id, p: [x.p[0], x.p[1] - medio, x.p[2]] })) };
  const v = validarMalla(malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
  if (!v.ok) return { ok: false, motivo: v.motivo };
  const centroCara = o.clone().addScaledVector(U, cx).addScaledVector(V, cy);
  const centro = centroCara.clone().addScaledVector(N, medio).divideScalar(MM_POR_M);
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(U, N, V.clone().negate()));
  const uid = nuevoUid(g, 'b');
  const lado = d.collider.tipo === 'caja' ? d.collider.medidas : ([0.5, 0.5, 0.5] as Vec3);
  const pieza: PiezaColocada = {
    uid,
    tipo: TIPO_PIEZA_NUEVA,
    posicion: [r4(centro.x), r4(centro.y), r4(centro.z)],
    rotacion: gradosDe(q, 0.001),
    enGrilla: false,
    parametros: { escala: [r4(w / MM_POR_M / lado[0]), r4(alto / MM_POR_M / lado[1]), r4(h / MM_POR_M / lado[2])], ahusado: 0, densidadKgM3: d.masa.densidadKgM3 },
    malla,
  };
  if (chocaConAlguna(g, def, pieza, new Set([base.uid]))) return { ok: false, motivo: 'la pieza nueva quedaría dentro de otra' };
  const n = structuredClone(g);
  n.piezas.push(pieza);
  // Unida fija a la cara, por un punto que está dentro del contorno: el medio de su primer lado.
  const [a, b] = [alDerecho[0]![0]!, alDerecho[0]![1]!];
  const toca = o.clone().addScaledVector(U, (a[0] + b[0]) / 2).addScaledVector(V, (a[1] + b[1]) / 2).divideScalar(MM_POR_M);
  const union: Union = {
    uid: nuevoUid(n, 'u'),
    tipo: 'fija',
    a: { pieza: base.uid, punto: PUNTO_LIBRE, normal: [N.x, N.y, N.z].map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3 },
    b: { pieza: uid, punto: 'y-' },
    ancla: [r4(toca.x), r4(toca.y), r4(toca.z)],
  };
  n.uniones.push(union);
  return { ok: true, grafo: n, uid };
}
