// BL-T11-NUCLEO2: `mallaDeTriangulos` busca las uniones en T en decimales antes de redondear al mm, nunca mete en una cara un vértice que ya tiene ni el
// mismo dos veces, y arregla lo que rompe el redondeo (caras sin área o dadas vuelta). El caso que fallaba (entrega de BL-T11-OPS-A): una booleana sobre
// la tapa de relieve inclinado de 1 516 triángulos.
import { describe, expect, it } from 'vitest';
import { conservarIds, mallaAPoligonos } from '../../../src/catalogo/malla/operaciones/booleanas';
import { mallaDeTriangulos } from '../../../src/catalogo/malla/nucleo/convertir';
import { booleana, triangulos, volumenPoligonos } from '../../../src/catalogo/parametricas/csg';
import type { Vec3 } from '../../../src/contratos/comunes';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza, TipoBooleana } from '../../../src/contratos/malla';
import { validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import { mallaRelieve } from '../ops-a/comun';
import { mover } from './comun';

type Tri = [Vec3, Vec3, Vec3];
const mm = (p: Vec3): Vec3 => [p[0] / 1000, p[1] / 1000, p[2] / 1000];

/** La booleana del CSG entre dos mallas, en triángulos (m), y su volumen en mm³; null si el propio CSG no la da. */
function sopa(base: MallaPieza, tipo: TipoBooleana, otra: MallaPieza): { tris: Tri[]; volumenMm3: number } | null {
  const r = booleana(tipo, mallaAPoligonos(base), mallaAPoligonos(otra));
  if (!r.ok) return null;
  return { tris: triangulos(r.poligonos), volumenMm3: volumenPoligonos(r.poligonos) * 1e9 };
}

describe('uniones en T en decimales', () => {
  it('un triángulo fino cuyo vértice queda a 0,3 mm de su arista de enfrente: la malla sale válida, sin vértices repetidos en una cara', () => {
    // Un cubo de 100 mm con la tapa en abanico desde P = (50, 100, 0,3) mm: el triángulo A-B-P es una astilla junto a la arista del frente.
    const [A, B, C, D]: Vec3[] = [[0, 100, 0], [100, 100, 0], [100, 100, 100], [0, 100, 100]];
    const [a, b, c, d]: Vec3[] = [[0, 0, 0], [100, 0, 0], [100, 0, 100], [0, 0, 100]];
    const P: Vec3 = [50, 100, 0.3];
    const quad = (p?: Vec3, q?: Vec3, r?: Vec3, s?: Vec3): Tri[] => [[p!, q!, r!], [p!, r!, s!]];
    const t = (p?: Vec3, q?: Vec3, r?: Vec3): Tri => [p!, q!, r!];
    const tris: Tri[] = [
      // tapa (normal +Y): orden antihorario visto desde arriba
      t(A, P, B), t(B, P, C), t(C, P, D), t(D, P, A),
      ...quad(a, b, c, d), // fondo (normal −Y)
      ...quad(a, A, B, b), // frente z = 0 (normal −Z)
      ...quad(b, B, C, c), // x = 100
      ...quad(c, C, D, d), // z = 100
      ...quad(d, D, A, a), // x = 0
    ].map((x) => x.map(mm) as Tri);
    const r = mallaDeTriangulos(tris);
    if (!r.ok) throw new Error(r.motivo);
    expect(validarMalla(r.malla).ok).toBe(true);
    expect(volumenMallaMm3(r.malla)).toBe(1_000_000);
    for (const cara of r.malla.caras) expect(new Set(cara.v).size).toBe(cara.v.length);
  });

  it('una unión en T de verdad (un punto sobre la arista de la cara vecina, en decimales) entra en esa cara', () => {
    // Dos cajas de 100 × 100 × 50 apiladas, la de arriba partida en dos a lo largo de X: su arista del medio cae sobre la cara de abajo del todo.
    const r0 = sopa(mallaCaja(100, 100, 100), 'unir', mover(mallaCaja(50, 40, 100), [25, 70, 0]));
    if (!r0) throw new Error('csg');
    const r = mallaDeTriangulos(r0.tris);
    if (!r.ok) throw new Error(r.motivo);
    expect(Math.abs(volumenMallaMm3(r.malla) - r0.volumenMm3)).toBeLessThan(1);
    for (const cara of r.malla.caras) expect(new Set(cara.v).size).toBe(cara.v.length);
  });

  it('el caso de OPS-A: restar un poste de 100 × 100 mm a la tapa de relieve inclinado (1 516 triángulos) da malla válida', () => {
    const base = mallaRelieve();
    const s = sopa(base, 'restar', mallaCaja(100, 1000, 100));
    if (!s) throw new Error('csg');
    const t0 = performance.now();
    const r = mallaDeTriangulos(s.tris);
    const ms = performance.now() - t0;
    if (!r.ok) throw new Error(r.motivo);
    const v = validarMalla(r.malla);
    expect(v.ok).toBe(true);
    // Al mm: el volumen se aparta del de los decimales menos de 0,1 %.
    expect(Math.abs(volumenMallaMm3(r.malla) - s.volumenMm3) / s.volumenMm3).toBeLessThan(0.001);
    // Los ids de lo que no cambió se conservan (como en `booleanaConSolido`).
    const conIds = conservarIds(base, r.malla);
    expect(validarMalla(conIds).ok).toBe(true);
    console.log(`[BL-T11-NUCLEO2] relieve − poste: ${ms.toFixed(0)} ms en mallaDeTriangulos`);
  });

  it('booleanas al azar sobre el relieve inclinado: 33 o más de 38 salen válidas (antes, ninguna)', () => {
    let semilla = 7;
    const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
    let validas = 0;
    let total = 0;
    const motivos: Record<string, number> = {};
    for (let n = 0; n < 40; n++) {
      const amp = Math.round(5 + azar() * 50);
      const w = Math.round(20 + azar() * 180);
      const d = Math.round(20 + azar() * 180);
      const dx = Math.round((azar() - 0.5) * 200);
      const dz = Math.round((azar() - 0.5) * 200);
      const tipo = (['restar', 'unir', 'intersecar'] as const)[n % 3]!;
      const s = sopa(mallaRelieve(26, 27, amp), tipo, mover(mallaCaja(w, 1000, d), [dx, 0, dz]));
      if (!s) continue; // el CSG mismo no la da (fuera del núcleo)
      total++;
      const r = mallaDeTriangulos(s.tris);
      if (r.ok) validas++;
      else motivos[r.motivo] = (motivos[r.motivo] ?? 0) + 1;
    }
    console.log(`[BL-T11-NUCLEO2] booleanas sobre relieve: ${validas}/${total} válidas`, motivos);
    expect(total).toBe(38);
    expect(validas).toBeGreaterThanOrEqual(33);
  });
});

describe('operarBooleana usa el núcleo en decimales (booleanaConSolido)', () => {
  it('restar un poste a la tapa de relieve inclinado de 1 516 triángulos: válida, volumen al 0,1 % y la entrada no cambia', async () => {
    const { operarBooleana } = await import('../../../src/catalogo/malla/operaciones/booleanas');
    const base = mallaRelieve();
    const copia = structuredClone(base);
    const s = sopa(base, 'restar', mallaCaja(100, 1000, 100))!;
    const r = operarBooleana(base, { tipo: 'restar', otra: mallaCaja(100, 1000, 100) });
    if (!r.ok) throw new Error(r.motivo);
    expect(validarMalla(r.malla).ok).toBe(true);
    expect(Math.abs(volumenMallaMm3(r.malla) - s.volumenMm3) / s.volumenMm3).toBeLessThan(0.001);
    expect(base).toEqual(copia);
  });

  it('con distintas amplitudes y postes, la mayoría sale válida', async () => {
    const { operarBooleana } = await import('../../../src/catalogo/malla/operaciones/booleanas');
    let validas = 0;
    for (const amp of [10, 30, 50])
      for (const [w, d] of [[100, 100], [150, 70], [33, 77]] as const) if (operarBooleana(mallaRelieve(26, 27, amp), { tipo: 'restar', otra: mallaCaja(w, 1000, d) }).ok) validas++;
    expect(validas).toBeGreaterThanOrEqual(7);
  });
});
