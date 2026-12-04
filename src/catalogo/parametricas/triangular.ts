// Nodo `esculpido-piezas` (BL-MOD): triangulación de una cara con puntos libres adentro (Steiner points). La cara se proyecta a su plano,
// el borde se triangula por recorte de orejas (ear clipping), cada punto de adentro parte el triángulo que lo contiene (o la arista en la
// que cae) y al final se dan vuelta las aristas que no cumplen Delaunay (Lawson flips) para que no queden triángulos muy finos.
// Puro: trabaja con índices sobre puntos 2D; se prueba en Node.

export type P2 = [number, number];
export type Tri = [number, number, number];

const EPS = 1e-9;

const area2 = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function dentroTri(p: P2, a: P2, b: P2, c: P2): boolean {
  return area2(a, b, p) >= -EPS && area2(b, c, p) >= -EPS && area2(c, a, p) >= -EPS;
}

/** Recorte de orejas de un polígono simple en sentido antihorario (índices en `pts`). null si el borde se cruza o da vuelta. */
export function orejas(pts: readonly P2[], borde: readonly number[]): Tri[] | null {
  const idx = [...borde];
  let area = 0;
  for (let i = 0; i < idx.length; i++) {
    const a = pts[idx[i]!]!;
    const b = pts[idx[(i + 1) % idx.length]!]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (!(area > EPS)) return null;
  const tris: Tri[] = [];
  let guardia = idx.length * idx.length + 8;
  while (idx.length > 3 && guardia-- > 0) {
    let cortada = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length]!;
      const ib = idx[i]!;
      const ic = idx[(i + 1) % idx.length]!;
      const a = pts[ia]!;
      const b = pts[ib]!;
      const c = pts[ic]!;
      const ar = area2(a, b, c);
      if (ar <= EPS) continue;
      let vacia = true;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        const p = pts[j]!;
        // Un punto del borde que toca el triángulo (aunque sea en su borde) impide la oreja, salvo que coincida con un vértice.
        const enVertice = (q: P2) => Math.abs(q[0] - p[0]) < EPS && Math.abs(q[1] - p[1]) < EPS;
        if (dentroTri(p, a, b, c) && !enVertice(a) && !enVertice(b) && !enVertice(c)) {
          vacia = false;
          break;
        }
      }
      if (!vacia) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cortada = true;
      break;
    }
    if (!cortada) {
      // Quedan vértices alineados: se quita uno colineal sin triángulo, o el borde se cruza.
      const k = idx.findIndex((_, i) => Math.abs(area2(pts[idx[(i + idx.length - 1) % idx.length]!]!, pts[idx[i]!]!, pts[idx[(i + 1) % idx.length]!]!)) <= EPS);
      if (k < 0) return null;
      idx.splice(k, 1);
    }
  }
  if (idx.length === 3) {
    if (area2(pts[idx[0]!]!, pts[idx[1]!]!, pts[idx[2]!]!) > EPS) tris.push([idx[0]!, idx[1]!, idx[2]!]);
  }
  return tris.length ? tris : null;
}

/** ¿Está `d` dentro del círculo que pasa por a, b, c (antihorario)? */
function enCirculo(a: P2, b: P2, c: P2, d: P2): boolean {
  const ax = a[0] - d[0];
  const ay = a[1] - d[1];
  const bx = b[0] - d[0];
  const by = b[1] - d[1];
  const cx = c[0] - d[0];
  const cy = c[1] - d[1];
  const det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
  return det > 1e-12;
}

const claveArista = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Triangula una cara: `borde` (índices en sentido antihorario) y `interiores` (índices de puntos que deben quedar dentro). Devuelve los
 * triángulos antihorarios, o un error con el índice del punto que no cae dentro de la cara.
 */
export function triangularCara(pts: readonly P2[], borde: readonly number[], interiores: readonly number[]): { tris: Tri[] } | { error: 'borde' } | { error: 'fuera'; punto: number } {
  const base = orejas(pts, borde);
  if (!base) return { error: 'borde' };
  let tris = base;
  const esBorde = new Set<string>();
  for (let i = 0; i < borde.length; i++) esBorde.add(claveArista(borde[i]!, borde[(i + 1) % borde.length]!));
  for (const q of interiores) {
    const p = pts[q]!;
    const k = tris.findIndex(([a, b, c]) => dentroTri(p, pts[a]!, pts[b]!, pts[c]!));
    if (k < 0) return { error: 'fuera', punto: q };
    const [a, b, c] = tris[k]!;
    // ¿Cae sobre una arista? Entonces se parten los dos triángulos que la comparten.
    const lados: [number, number, number][] = [[a, b, c], [b, c, a], [c, a, b]];
    const sobre = lados.find(([x, y]) => Math.abs(area2(pts[x]!, pts[y]!, p)) <= 1e-7 * Math.max(1, Math.hypot(pts[y]![0] - pts[x]![0], pts[y]![1] - pts[x]![1])));
    if (sobre) {
      const [x, y, z] = sobre;
      if (esBorde.has(claveArista(x, y))) return { error: 'fuera', punto: q };
      const j = tris.findIndex((t, i) => i !== k && t.includes(x) && t.includes(y));
      const nuevos: Tri[] = [[x, q, z], [q, y, z]];
      const quitar = new Set([k]);
      if (j >= 0) {
        const t = tris[j]!;
        const w = t.find((v) => v !== x && v !== y)!;
        nuevos.push([y, q, w], [q, x, w]);
        quitar.add(j);
      }
      tris = [...tris.filter((_, i) => !quitar.has(i)), ...nuevos];
    } else {
      tris = [...tris.filter((_, i) => i !== k), [a, b, q], [b, c, q], [c, a, q]];
    }
  }
  if (interiores.length) tris = delaunay(pts, tris, esBorde);
  return { tris };
}

/** Lawson: da vuelta cada arista interna que no es localmente Delaunay, hasta que no quede ninguna (con tope). */
function delaunay(pts: readonly P2[], tris: Tri[], fijas: ReadonlySet<string>): Tri[] {
  const t = tris.map((x) => [...x] as Tri);
  for (let vuelta = 0; vuelta < 256; vuelta++) {
    let cambio = false;
    const duenos = new Map<string, number[]>();
    t.forEach((tri, i) => {
      for (let k = 0; k < 3; k++) {
        const c = claveArista(tri[k]!, tri[(k + 1) % 3]!);
        duenos.set(c, [...(duenos.get(c) ?? []), i]);
      }
    });
    for (const [c, ds] of duenos) {
      if (ds.length !== 2 || fijas.has(c)) continue;
      const [i, j] = ds as [number, number];
      const [x, y] = c.split('|').map(Number) as [number, number];
      const ti = t[i]!;
      const tj = t[j]!;
      const u = ti.find((v) => v !== x && v !== y)!;
      const w = tj.find((v) => v !== x && v !== y)!;
      // Orden antihorario de ti empezando por u: u → a → b.
      const k = ti.indexOf(u);
      const a = ti[(k + 1) % 3]!;
      const b = ti[(k + 2) % 3]!;
      if (!enCirculo(pts[u]!, pts[a]!, pts[b]!, pts[w]!)) continue;
      // La vuelta solo vale si el cuadrilátero es convexo.
      if (area2(pts[u]!, pts[a]!, pts[w]!) <= EPS || area2(pts[w]!, pts[b]!, pts[u]!) <= EPS) continue;
      t[i] = [u, a, w];
      t[j] = [w, b, u];
      cambio = true;
      break;
    }
    if (!cambio) break;
  }
  return t;
}
