// Nodo `pasos-pieza` (F23, D-199): qué paso hizo cada cara y cada vértice, comparando la malla de antes y la de después. Con esto un id solo vale si lo hizo el mismo paso, y se sabe qué paso hay
// que encender cuando otro queda perdido. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza } from '../../../contratos/malla';
import type { Rasgo } from '../../../contratos/rasgos';
import { dot, newell, unitario } from '../rasgos/cara';
import { contornosDeRasgo, puntoEnCara } from '../rasgos/formas';
import { rasgoEnPunto } from '../rasgos/rehacer';
import { PLANO_MM, type Origen } from './lugares';

export const SIN_ORIGEN: Origen = { hizo: new Map(), plano: new Map() };

/** Todo es de un paso: el que gira un perfil y hace la pieza. */
export function todoDe(m: MallaPieza, paso: string): Origen {
  const caras = m.caras.map((c) => [c.id, paso] as const);
  return { hizo: new Map([...caras, ...m.vertices.map((v) => [v.id, paso] as const)]), plano: new Map(caras) };
}

/** El origen de `despues`: lo que ya estaba conserva el suyo y lo nuevo es del paso que dice `pasoEn` para ese punto. */
export function origenDespues(antes: MallaPieza, origen: Origen, despues: MallaPieza, pasoEn: (p: Vec3) => string): Origen {
  if (despues === antes) return origen;
  const hizo = new Map<number, string>();
  const plano = new Map<number, string>();
  const viejos = new Set([...antes.vertices, ...antes.caras].map((x) => x.id));
  const pos = new Map<number, Vec3>();
  for (const v of despues.vertices) {
    pos.set(v.id, v.p);
    const de = viejos.has(v.id) ? origen.hizo.get(v.id) : pasoEn(v.p);
    if (de !== undefined) hizo.set(v.id, de);
  }
  // Los planos de las caras que se fueron: una nueva en el mismo plano es un trozo de aquella.
  const quedan = new Set(despues.caras.map((c) => c.id));
  const posAntes = new Map(antes.vertices.map((v) => [v.id, v.p as Vec3]));
  const planos = new Map<string, { n: Vec3; d: number; de: string | undefined }>();
  for (const c of antes.caras) {
    if (quedan.has(c.id)) continue;
    const n = unitario(newell(c.v.map((i) => posAntes.get(i)!)));
    const d = dot(n, posAntes.get(c.v[0]!)!);
    const k = [...n.map((x) => x.toFixed(3)), Math.round(d)].join();
    if (!planos.has(k)) planos.set(k, { n, d, de: origen.plano.get(c.id) });
  }
  const lista = [...planos.values()];
  for (const c of despues.caras) {
    if (viejos.has(c.id)) {
      const [h, p] = [origen.hizo.get(c.id), origen.plano.get(c.id)];
      if (h !== undefined) hizo.set(c.id, h);
      if (p !== undefined) plano.set(c.id, p);
      continue;
    }
    const ps = c.v.map((i) => pos.get(i)!);
    const centro = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / ps.length) as Vec3;
    const suyo = pasoEn(centro);
    hizo.set(c.id, suyo);
    const n = unitario(newell(ps));
    const viejo = lista.find((x) => dot(x.n, n) > 0.9986 && Math.abs(dot(x.n, centro) - x.d) <= PLANO_MM);
    const de = viejo ? viejo.de : suyo;
    if (de !== undefined) plano.set(c.id, de);
  }
  return { hizo, plano };
}

/** De quién es un punto nuevo después de marcar varios dibujos juntos: del último que tiene ahí su piso o su pared. */
export function pasoEnPunto(rasgos: readonly Rasgo[], pasoDe: (rasgo: string) => string): (p: Vec3) => string {
  const ultimo = pasoDe(rasgos.at(-1)!.id);
  if (new Set(rasgos.map((r) => pasoDe(r.id))).size === 1) return () => ultimo;
  const cajas = rasgos.map((r) => {
    const ps = contornosDeRasgo(r).flat();
    const [us, vs] = [ps.map((p) => p[0]), ps.map((p) => p[1])];
    return { r, u0: Math.min(...us) - 2, u1: Math.max(...us) + 2, v0: Math.min(...vs) - 2, v1: Math.max(...vs) + 2, h0: r.atravesar ? -Infinity : Math.min(0, -r.hondoMm) - 2, h1: Math.max(0, -r.hondoMm) + 2 };
  });
  return (p) => {
    const cerca = cajas.filter(({ r, ...c }) => {
      const { uv, alturaMm } = puntoEnCara(r.plano, p);
      return uv[0] >= c.u0 && uv[0] <= c.u1 && uv[1] >= c.v0 && uv[1] <= c.v1 && alturaMm >= c.h0 && alturaMm <= c.h1;
    });
    if (cerca.length === 0) return ultimo;
    return pasoDe((cerca.length > 1 ? rasgoEnPunto(cerca.map((c) => c.r), p) : null) ?? cerca.at(-1)!.r.id);
  };
}
