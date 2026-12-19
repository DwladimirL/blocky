// Mallas de la medida de `PA-21` (BL-T11-MALLA): las mismas en Node (prueba en tests/unit/malla-f11/) y en Chromium (medir.ts).
// `subdividirTriangulos` es solo para medir (cada triángulo en cuatro por los puntos medios): la operación «Subdividir» de verdad es de OPS-B.
import { cargarCatalogo } from '../../../src/catalogo';
import { aMalla } from '../../../src/catalogo/malla';
import { conPuntoEnCara, conPuntoSumado, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza, VerticeMm } from '../../../src/contratos/malla';
import { VERSION_MALLA } from '../../../src/contratos/malla';
import type { Esculpido, PiezaColocada } from '../../../src/contratos/vehiculo';
import { triangularMalla } from '../../../src/catalogo/malla/nucleo/triangular';

const CATALOGO = cargarCatalogo();
export const BLOQUE_DEF = CATALOGO.obtener('bloque')!;
const pieza = (esculpido?: Esculpido): PiezaColocada => ({ uid: 'm', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, ...(esculpido ? { esculpido } : {}) });

function aMallaOFalla(e?: Esculpido): MallaPieza {
  const r = aMalla(pieza(e), BLOQUE_DEF, { topeTriangulos: 1e9 });
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
}

/** Bloque con 6 puntos de control movidos o sumados (dos movidos, dos en aristas, dos libres en caras). */
export function esculpidaSeisPuntos(): MallaPieza {
  let e = esculpidoInicial(BLOQUE_DEF);
  e = { ...e, puntos: e.puntos.map((q) => (q.id === 'v7' ? { ...q, posicion: [0.35, 0.3, 0.3] as Vec3 } : q.id === 'v1' ? { ...q, posicion: [-0.25, -0.25, 0.3] as Vec3 } : q)) };
  e = conPuntoSumado(e, ['v4', 'v5'])!.esculpido;
  e = conPuntoSumado(e, ['v0', 'v2'])!.esculpido;
  e = conPuntoEnCara(e, 'y-', [0.05, -0.25, 0.05])!.esculpido;
  e = conPuntoEnCara(e, 'x-', [-0.25, 0.05, -0.05])!.esculpido;
  return aMallaOFalla(e);
}

export const bloque = (): MallaPieza => aMallaOFalla();
export const enL = (): MallaPieza => aMallaOFalla({ ...esculpidoInicial(BLOQUE_DEF), huecos: [{ id: 'h', tipo: 'caja', posicion: [0.15, 0.15, 0], medidas: [0.3, 0.3, 0.6] }] });
export const huecoCilindro = (): MallaPieza =>
  aMallaOFalla({ ...esculpidoInicial(BLOQUE_DEF), huecos: [{ id: 'h', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.08, largo: 0.54, eje: 'z' }] });

/** Cada triángulo en cuatro, `veces` veces (Loop sin suavizar: la forma no cambia). La malla sale toda de triángulos, ids 0…n−1 y caras después. */
export function subdividirTriangulos(m: MallaPieza, veces: number): MallaPieza {
  const t = triangularMalla(m);
  let pos: VerticeMm[] = [];
  for (let i = 0; i < t.posiciones.length; i += 3) pos.push([t.posiciones[i]!, t.posiciones[i + 1]!, t.posiciones[i + 2]!]);
  let tris: [number, number, number][] = [];
  for (let i = 0; i < t.indices.length; i += 3) tris.push([t.indices[i]!, t.indices[i + 1]!, t.indices[i + 2]!]);
  for (let k = 0; k < veces; k++) {
    const medio = new Map<string, number>();
    const nuevos = [...pos];
    const m2 = (a: number, b: number) => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      let i = medio.get(key);
      if (i === undefined) {
        // Al mm entero: en una cara plana el medio redondeado se aparta ≤ 0,87 mm (dentro de TOLERANCIA_PLANA_MM).
        nuevos.push([0, 1, 2].map((e) => Math.round((pos[a]![e]! + pos[b]![e]!) / 2)) as VerticeMm);
        medio.set(key, (i = nuevos.length - 1));
      }
      return i;
    };
    const out: [number, number, number][] = [];
    for (const [a, b, c] of tris) {
      const ab = m2(a, b);
      const bc = m2(b, c);
      const ca = m2(c, a);
      out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    pos = nuevos;
    tris = out;
  }
  const vertices = pos.map((p, id) => ({ id, p }));
  const caras = tris.map((v, k) => ({ id: pos.length + k, v: [...v] }));
  return { version: VERSION_MALLA, vertices, caras, siguienteId: pos.length + tris.length };
}

/** Hunde `hondoMm` los vértices de arriba dentro de un radio (un golpe de pincel «Empujar» ya soltado): la malla deja de ser convexa. */
export function conHundido(m: MallaPieza, radioMm = 150, hondoMm = 60): MallaPieza {
  const arriba = Math.max(...m.vertices.map((v) => v.p[1]));
  return {
    ...m,
    vertices: m.vertices.map((v) => {
      const d = Math.hypot(v.p[0], v.p[2]);
      if (v.p[1] !== arriba || d >= radioMm) return v;
      const f = 1 - d / radioMm;
      return { ...v, p: [v.p[0], v.p[1] - Math.round(hondoMm * f * f * (3 - 2 * f)), v.p[2]] as VerticeMm };
    }),
  };
}

/** Las mallas que se miden, por nombre. */
export function mallasDeMedida(): Record<string, MallaPieza> {
  const b = bloque();
  return {
    'Bloque': b,
    'Esculpida 6 puntos': esculpidaSeisPuntos(),
    'En L (hueco de esquina)': enL(),
    'Hueco cilíndrico': huecoCilindro(),
    'Subdividida 2 veces': subdividirTriangulos(b, 2),
    'Subdividida 3 veces': subdividirTriangulos(b, 3),
    'Subdividida 4 veces': subdividirTriangulos(b, 4),
    'Esculpida 6 puntos subdividida 3 veces': subdividirTriangulos(esculpidaSeisPuntos(), 3),
    'Subdividida 2 + hundido': conHundido(subdividirTriangulos(b, 2)),
    'Subdividida 3 + hundido': conHundido(subdividirTriangulos(b, 3)),
    'Subdividida 4 + hundido': conHundido(subdividirTriangulos(b, 4)),
  };
}
