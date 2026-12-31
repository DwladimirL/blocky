// Nodo `operaciones-malla` (F23, BL-T23-ARREGLOS H1): el choque de una pieza hueca a la que después se le dibujó encima. Parte de las paredes que ya se saben (`convexosDeVaciado`, `convexosDeGiro`) y
// les quita cada agujero (*convex subtraction by half-space clipping*) y les suma cada relieve, mientras quepan en el tope de convexos. Un agujero que no cabe se queda sin contar, y se dice cuál: el
// hueco de la pieza no se pierde por él. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, VerticeMm } from '../../../contratos/malla';
import { redondearMm } from '../../../contratos/malla';
import { cross, dot, sub, unitario } from '../rasgos/cara';
import { cascoDe, juntarConvexos } from './juntar-convexos';
import { recortar } from './vaciar';

/** Un agujero o un relieve, con su contorno en el marco de la pieza (mm). */
export interface CambioDeChoque {
  contornoMm: readonly Vec3[];
  /** Hacia afuera de la cara. */
  normal: Vec3;
  /** Positivo, hundido; negativo, levantado; Infinity, de lado a lado. */
  hondoMm: number;
}
/** Lo que cuenta junto o no cuenta: un dibujo y sus copias. */
export interface GrupoDeChoque {
  id: string;
  cambios: readonly CambioDeChoque[];
}

/** Un agujero redondo se abre con un polígono por dentro: el de más lados que quepa, porque cada lado pide un convexo. */
const LADOS_AGUJERO = [8, 6, 4];
/** Un agujero cuenta si le queda abierta al menos esta parte. */
const ABIERTO_MIN = 0.75;
/** Cuántos convexos pide, como poco, abrir un agujero más. */
const CONVEXOS_POR_AGUJERO = 4;

type Solido = Vec3[][];
interface Plano {
  n: Vec3;
  d: number;
}

function volumenDe(s: Solido): number {
  const o = s[0]?.[0];
  if (!o) return 0;
  let v = 0;
  for (const c of s) for (let i = 1; i + 1 < c.length; i++) v += dot(sub(c[0]!, o), cross(sub(c[i]!, o), sub(c[i + 1]!, o)));
  return Math.abs(v) / 6;
}

/** ¿Está ese punto dentro de la malla? Suma el ángulo sólido de cada triángulo (*winding number*). */
function dentroDeMalla(m: MallaPieza, q: Vec3): boolean {
  const pos = new Map(m.vertices.map((v) => [v.id, sub(v.p, q)]));
  let s = 0;
  for (const c of m.caras)
    for (let i = 1; i + 1 < c.v.length; i++) {
      const [a, b, d] = [pos.get(c.v[0]!)!, pos.get(c.v[i]!)!, pos.get(c.v[i + 1]!)!];
      const [x, y, z] = [Math.hypot(...a), Math.hypot(...b), Math.hypot(...d)];
      s += 2 * Math.atan2(dot(a, cross(b, d)), x * y * z + dot(a, b) * z + dot(b, d) * x + dot(d, a) * y);
    }
  return Math.abs(s) > 2 * Math.PI;
}

/** Los planos que encierran el agujero, con su normal hacia afuera; null si su contorno no es convexo. */
function planosDe(c: CambioDeChoque, max = LADOS_AGUJERO[0]!): Plano[] | null {
  const n = unitario(c.normal);
  const lados = (p: readonly Vec3[]) => p.map((a, i) => cross(sub(p[(i + 1) % p.length]!, a), n));
  const todos = lados(c.contornoMm);
  const signo = Math.sign(c.contornoMm.reduce((s, a, i, l) => s + dot(cross(sub(a, l[0]!), sub(l[(i + 1) % l.length]!, l[0]!)), n), 0));
  if (!signo || todos.some((a, i) => signo * dot(cross(a, todos[(i + 1) % todos.length]!), n) < -1e-3 * Math.hypot(...a) * Math.hypot(...todos[(i + 1) % todos.length]!))) return null;
  const k = c.contornoMm.length;
  const p = k <= max ? c.contornoMm : Array.from({ length: max }, (_, i) => c.contornoMm[Math.round((i * k) / max)]!);
  const h = dot(n, p[0]!);
  const out = lados(p).map((x, i): Plano => {
    const u = unitario(x.map((q) => q * signo) as Vec3);
    return { n: u, d: dot(u, p[i]!) };
  });
  out.push({ n, d: h + 1 });
  if (Number.isFinite(c.hondoMm)) out.push({ n: [-n[0], -n[1], -n[2]], d: c.hondoMm - h });
  return out;
}

const adentro = (s: Solido, planos: readonly Plano[]) => planos.reduce<Solido>((q, { n, d }) => (q.length ? recortar(q, n, d) : q), s);
const puntosDe = (s: Solido): VerticeMm[] => s.flat().map(redondearMm);

/** Un convexo sin lo que cae dentro de esos planos: a lo sumo un trozo por plano. */
function sinAgujero(s: Solido, planos: readonly Plano[]): Solido[] {
  const out: Solido[] = [];
  let queda = s;
  for (const { n, d } of planos) {
    const fuera = recortar(queda, [-n[0], -n[1], -n[2]], -d);
    if (volumenDe(fuera) > 1) out.push(fuera);
    queda = recortar(queda, n, d);
    if (volumenDe(queda) <= 1) break;
  }
  return out;
}

const solidoDe = (ps: readonly VerticeMm[]): Solido | null => cascoDe(ps)?.caras ?? null;

interface Abierto {
  planos: Plano[];
  /** Lo que se le quitó a la pieza, y lo que hay detrás del dibujo y sigue macizo (mm³). */
  volumen: number;
  detras: number;
}

/** Los convexos con ese grupo de agujeros abierto, cada uno con `lados` lados como mucho; null si no caben sin tapar demasiado de alguno. */
function abrir(partes: readonly VerticeMm[][], g: GrupoDeChoque, lados: number, antes: readonly Abierto[], malla: MallaPieza, tope: number): { convexos: VerticeMm[][]; abiertos: Abierto[] } | null {
  let solidos = partes.map(solidoDe).filter((s) => s !== null);
  const suyos: Abierto[] = [];
  for (const c of g.cambios) {
    const planos = planosDe(c, lados);
    if (!planos) return null;
    let [volumen, detras] = [0, 0];
    solidos = solidos.flatMap((s) => {
      const quita = adentro(s, planos);
      const v = volumenDe(quita);
      if (v <= 1) return [s];
      const ps = quita.flat();
      // De lado a lado, el dibujo puede no haber llegado a la pared de enfrente.
      if (dentroDeMalla(malla, [0, 1, 2].map((k) => ps.reduce((x, q) => x + q[k]!, 0) / ps.length) as Vec3)) return (detras += v), [s];
      volumen += v;
      return sinAgujero(s, planos);
    });
    suyos.push({ planos, volumen, detras });
  }
  const abiertos = [...antes, ...suyos];
  const quitado = suyos.reduce((s, x) => s + x.volumen, 0);
  if (!quitado) return { convexos: [...partes], abiertos: [...antes] };
  const r = juntarConvexos(solidos.map(puntosDe), tope, 0, { tapaMaxMm3: (1 - ABIERTO_MIN) * quitado });
  const s = r?.map(solidoDe).filter((x) => x !== null);
  if (!r || !s) return null;
  return abiertos.every((a) => s.reduce((t, x) => t + volumenDe(adentro(x, a.planos)), 0) <= a.detras + (1 - ABIERTO_MIN) * a.volumen) ? { convexos: r, abiertos } : null;
}

/**
 * Los convexos de una pieza hueca después de tallarle `grupos`, los más grandes primero. `partes`: los de la pieza hueca. `malla`: cómo quedó, para no abrir donde no se abrió. `sinContar`: los
 * grupos que no entraron en el tope. Pura.
 */
export function convexosConCambios(partes: readonly (readonly VerticeMm[])[], grupos: readonly GrupoDeChoque[], malla: MallaPieza, tope: number): { convexos: VerticeMm[][]; sinContar: string[] } {
  const area = (c: CambioDeChoque) => Math.abs(c.contornoMm.reduce((s, a, i, l) => s + dot(cross(sub(a, l[0]!), sub(l[(i + 1) % l.length]!, l[0]!)), c.normal), 0));
  const agujeros = grupos.filter((g) => g.cambios.some((c) => c.hondoMm > 0)).sort((a, b) => area(b.cambios[0]!) - area(a.cambios[0]!));
  let ahora = partes.map((p) => [...p]);
  let sinContar: string[] = [];
  if (agujeros.length) {
    // Los gajos de un disco macizo son un solo convexo: juntar lo que no tapa nada deja sitio para los agujeros.
    const junta = juntarConvexos(ahora, tope, 0, { gratis: true, tapaMaxMm3: Infinity }) ?? ahora;
    const caben = agujeros.filter((g) => junta.length + CONVEXOS_POR_AGUJERO * g.cambios.length <= tope + 3);
    let mejor = { convexos: junta, fuera: caben.map((g) => g.id) };
    // Con menos lados por agujero entran más: gana el reparto que más abre, y el más fino si empatan.
    for (const lados of LADOS_AGUJERO) {
      if (!mejor.fuera.length) break;
      let hasta: { convexos: VerticeMm[][]; abiertos: Abierto[] } = { convexos: junta, abiertos: [] };
      const fuera: string[] = [];
      for (const g of caben) {
        const r = abrir(hasta.convexos, g, lados, hasta.abiertos, malla, tope);
        if (r) hasta = r;
        else fuera.push(g.id);
      }
      if (fuera.length < mejor.fuera.length) mejor = { convexos: hasta.convexos, fuera };
    }
    ahora = mejor.convexos;
    sinContar = [...agujeros.filter((g) => !caben.includes(g)).map((g) => g.id), ...mejor.fuera];
  }
  for (const g of grupos) {
    const suben = g.cambios.filter((c) => c.hondoMm < 0);
    if (!suben.length) continue;
    if (ahora.length + suben.length > tope || suben.some((c) => !planosDe(c))) {
      if (!sinContar.includes(g.id)) sinContar.push(g.id);
      continue;
    }
    for (const { contornoMm, normal, hondoMm } of suben) {
      const n = unitario(normal);
      ahora.push([...contornoMm, ...contornoMm.map((q): Vec3 => [q[0] - n[0] * hondoMm, q[1] - n[1] * hondoMm, q[2] - n[2] * hondoMm])].map(redondearMm));
    }
  }
  return { convexos: ahora, sinContar };
}
