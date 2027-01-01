// Nodo `pasos-pieza` (F23, D-199): biselar una pieza que ya tiene dibujos. Un dibujo deja la cara partida en triángulos, y `biselar` espera pocas caras en cada esquina: con varias del mismo plano
// deja una lámina doblada sobre sí misma, que `validarMalla` no ve y que hace fallar el dibujo siguiente. Aquí se juntan antes las caras del mismo plano que tocan los bordes, y se revisa que el
// resultado no quede doblado. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { IdArista, IdCara, IdVertice, MallaPieza, PedidoBiselar, ResultadoOperacion } from '../../../contratos/malla';
import { idArista, leerIdArista } from '../../../contratos/malla';
import { biselar } from '../operaciones/poligonal';
import { dot, newell, regionesPlanas, unitario } from '../rasgos/cara';

export const MOTIVO_DOBLADA = 'el canto no se puede hacer ahí: la cara de al lado está muy partida';

/** El contorno de dos caras juntas, sin sus lados comunes; null si no es una sola vuelta simple. */
function contornoJunto(a: readonly IdVertice[], b: readonly IdVertice[]): IdVertice[] | null {
  const sigue = new Map<IdVertice, IdVertice>();
  const lados = new Set<string>();
  const todos = [a, b].flatMap((v) => v.map((x, i) => [x, v[(i + 1) % v.length]!] as const));
  for (const [p, q] of todos) lados.add(`${p}>${q}`);
  for (const [p, q] of todos) {
    if (lados.has(`${q}>${p}`)) continue;
    if (sigue.has(p)) return null;
    sigue.set(p, q);
  }
  const primero = a.find((x) => sigue.has(x));
  if (primero === undefined) return null;
  const out: IdVertice[] = [];
  for (let x = primero; out.length <= sigue.size; ) {
    out.push(x);
    const y = sigue.get(x);
    if (y === undefined) return null;
    if (y === primero) return out.length === sigue.size && out.length >= 3 ? out : null;
    x = y;
  }
  return null;
}

/** La malla con las caras del mismo plano que tocan esos bordes juntas en las menos posibles. Las que se juntan conservan el id menor. */
function juntarJuntoA(m: MallaPieza, aristas: readonly IdArista[]): MallaPieza {
  const elegidas = new Set(aristas);
  const cuantas = new Map<IdVertice, number>();
  for (const a of elegidas) for (const v of leerIdArista(a)!) cuantas.set(v, (cuantas.get(v) ?? 0) + 1);
  const regionDe = new Map<IdCara, number>();
  regionesPlanas(m).forEach((r, k) => {
    if (r.caras.size > 1) for (const c of r.caras) regionDe.set(c, k);
  });
  if (!m.caras.some((c) => regionDe.has(c.id) && c.v.some((v) => cuantas.has(v)))) return m;
  const caras = new Map(m.caras.map((c) => [c.id, c.v]));
  const deLado = new Map<string, IdCara>();
  const poner = (id: IdCara, v: IdVertice[]) => {
    caras.set(id, v);
    v.forEach((x, i) => deLado.set(`${x}>${v[(i + 1) % v.length]!}`, id));
  };
  for (const [id, v] of caras) poner(id, v);
  // Primero donde un borde termina: ahí no puede quedar ningún lado suelto; donde sigue otro borde, uno no estorba.
  const orden = [...cuantas].sort((x, y) => x[1] - y[1] || x[0] - y[0]).map(([v]) => v);
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const v of orden)
      for (const [id, lazo] of [...caras].filter(([c, l]) => regionDe.has(c) && l.includes(v))) {
        if (caras.get(id) !== lazo) continue;
        const u = lazo[(lazo.indexOf(v) + 1) % lazo.length]!;
        const otra = deLado.get(`${u}>${v}`);
        if (otra === undefined || otra === id || elegidas.has(idArista(u, v)) || regionDe.get(otra) !== regionDe.get(id)) continue;
        const junto = contornoJunto(lazo, caras.get(otra)!);
        if (!junto) continue;
        const [queda, sobra] = id < otra ? [id, otra] : [otra, id];
        for (const l of [lazo, caras.get(otra)!]) l.forEach((x, i) => deLado.delete(`${x}>${l[(i + 1) % l.length]!}`));
        caras.delete(sobra);
        poner(queda, junto);
        cambio = true;
      }
  }
  const usados = new Set([...caras.values()].flat());
  return { ...m, vertices: m.vertices.filter((v) => usados.has(v.id)), caras: [...caras].map(([id, v]) => ({ id, v })) };
}

/** ¿Hay dos caras vecinas una encima de la otra, mirando a lados contrarios? Pura. */
export function estaDoblada(m: Pick<MallaPieza, 'vertices' | 'caras'>): boolean {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  const normal = new Map(m.caras.map((c) => [c.id, unitario(newell(c.v.map((i) => pos.get(i)!)))]));
  const deLado = new Map<string, IdCara>();
  for (const c of m.caras) c.v.forEach((x, i) => deLado.set(`${x}>${c.v[(i + 1) % c.v.length]!}`, c.id));
  return m.caras.some((c) =>
    c.v.some((x, i) => {
      const otra = deLado.get(`${c.v[(i + 1) % c.v.length]!}>${x}`);
      return otra !== undefined && otra > c.id && dot(normal.get(c.id)!, normal.get(otra)!) < -0.9998;
    }),
  );
}

/** `biselar`, para una pieza con las caras partidas. Pura. */
export function biselarPartida(m: MallaPieza, pedido: PedidoBiselar): ResultadoOperacion {
  const junta = juntarJuntoA(m, pedido.aristas);
  let falla: ResultadoOperacion | undefined;
  for (const x of junta === m ? [m] : [junta, m]) {
    const r = biselar(x, pedido);
    if (r.ok && !estaDoblada(r.malla)) return r;
    falla ??= r.ok ? { ok: false, motivo: MOTIVO_DOBLADA } : r;
  }
  return falla!;
}
