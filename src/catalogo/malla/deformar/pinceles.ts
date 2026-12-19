// Nodo `pinceles-esculpido` (F11 · BL-T11-PINCELES, D-98, D-100): los pinceles puros sobre una malla de `malla-editable`.
// - Empujar y tirar mueven los vértices bajo el pincel por la normal local de la zona (la normal de las caras que tocan, pesada por su área), hacia adentro
//   o hacia afuera; suavizar los lleva hacia el promedio de sus vecinos; aplanar, hacia el plano medio bajo el pincel.
// - Durante el trazo se trabaja en decimales, solo sobre los vértices dentro del radio (los busca la grilla espacial del contrato), en una copia de trabajo
//   (`CopiaTrazo`): la malla de entrada no cambia nunca. Sin física y sin topología dinámica durante el trazo (D-100).
// - Al soltar (`terminarTrazo`), las posiciones se redondean al milímetro, las caras de cuatro o más lados que quedaron torcidas se parten en triángulos
//   (mismos vértices: no se crea ninguno), y la malla se valida; si queda cruzada (u otro problema), no se aplica y el motivo lo dice. Los convexos los pide
//   quien llama, una vez por trazo (`src/editor/malla/pinceles.ts`).
// - «Afinar» (D-100) subdivide con `subdividir` de `operaciones-malla` (por su firma del contrato) hasta aristas de un tercio del radio, sin pasar el tope.
// Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type {
  AjustePincel,
  CopiaTrazo,
  GrillaEspacial,
  IdCara,
  IdVertice,
  MallaPieza,
  OperacionSubdividir,
  PasoPincel,
  ResultadoOperacion,
  TerminarTrazo,
  VecindadMalla,
  VerticeMm,
} from '../../../contratos/malla';
import {
  AFINAR_HASTA_ARISTA_SOBRE_RADIO,
  codigoDeProblema,
  COORDENADA_MAX_MM,
  grillaEspacial,
  pincelPideAfinar,
  redondearMm,
  TOLERANCIA_PLANA_MM,
  triangulosDeMalla,
  validarMalla,
  vecindadDeMalla,
} from '../../../contratos/malla';
import type { Uid } from '../../../contratos/comunes';
import type { P2, Tri } from '../../parametricas/triangular';
import { orejas } from '../../parametricas/triangular';
import { TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';

// — Cuánto mueve cada pincel por cuadro —

/** Empujar y tirar: mm por cuadro en el centro del pincel = fuerza × radio × esto (con 60 mm y 40 %, 2,4 mm por cuadro). */
export const AVANCE_EMPUJAR_POR_RADIO = 0.1;
/** Suavizar: fracción del camino al promedio de los vecinos por cuadro, en el centro, con fuerza 1. */
export const AVANCE_SUAVIZAR = 0.5;
/** Aplanar: fracción del camino al plano medio por cuadro, en el centro, con fuerza 1. */
export const AVANCE_APLANAR = 0.3;

/** El motivo de un trazo que deja la malla cruzada consigo misma (BL-P9 `Pinceles.md` PI2). */
export const MOTIVO_TRAZO_CRUZADO = 'dejaba caras cruzadas';
/** El motivo de un trazo que saca un vértice fuera de ±100 m. */
export const MOTIVO_TRAZO_FUERA = 'llevaba un punto fuera del alcance de una pieza';
/** «Afinar» sin la operación `subdividir` de `operaciones-malla` (BL-T11-OPS-B) enganchada. */
export const MOTIVO_SIN_SUBDIVIDIR = 'sin subdividir todavía';

/** El aviso de un trazo deshecho al soltar (BL-P9 `Pinceles.md` PI2). */
export function avisoTrazoDeshecho(numero: number, motivo: string): string {
  return `Se deshizo el trazo ${numero}: ${motivo}. Pasa más suave (menos fuerza) o usa «Afinar» antes.`;
}

/** Caída del pincel: 1 en el centro, 0 en el borde, suave (`(1 − (d/r)²)²`). */
export function caidaPincel(distanciaMm: number, radioMm: number): number {
  if (!(radioMm > 0) || !(distanciaMm < radioMm)) return 0;
  const t = distanciaMm / radioMm;
  const u = 1 - t * t;
  return u * u;
}

// — Copia de trabajo y ayudas —

/** Una copia de trabajo vacía para un trazo nuevo sobre la pieza `pieza`. Pura. */
export function nuevaCopiaTrazo(pieza: Uid): CopiaTrazo {
  return { pieza, movidos: new Map(), antes: new Map() };
}

/** La vecindad y la grilla de una malla para todo un trazo (se arman una vez, al empezar: D-100). Pura. */
export function ayudaPincel(malla: MallaPieza): { vecindad: VecindadMalla; grilla: GrillaEspacial } {
  return { vecindad: vecindadDeMalla(malla), grilla: grillaEspacial(malla) };
}

// Posiciones y caras por id, guardadas por malla (la malla no cambia durante el trazo).
const indices = new WeakMap<MallaPieza, { pos: Map<IdVertice, VerticeMm>; caras: Map<IdCara, readonly IdVertice[]> }>();
function indiceDe(m: MallaPieza) {
  let i = indices.get(m);
  if (!i) {
    i = { pos: new Map(m.vertices.map((v) => [v.id, v.p])), caras: new Map(m.caras.map((c) => [c.id, c.v])) };
    indices.set(m, i);
  }
  return i;
}

const sumar = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const restar = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const largo = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const finito = (a: readonly number[]) => a.every((x) => Number.isFinite(x));

/** Normal de Newell (largo = 2 × área) de unos puntos. */
function newell(ps: readonly Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/** La posición de un vértice en el trazo: la movida si la hay, si no la de la malla. */
function posicionEnTrazo(copia: CopiaTrazo, base: Map<IdVertice, VerticeMm>, id: IdVertice): Vec3 {
  return copia.movidos.get(id) ?? (base.get(id) as Vec3);
}

// — Un paso del trazo —

/**
 * Un paso del trazo con uno o más pinceles a la vez sobre el mismo estado (el pincel y su reflejo en X = 0 sobre la misma pieza, D-92): cada desplazamiento
 * se calcula con las posiciones de antes del paso y luego se suman, así un trazo sobre una malla simétrica sigue simétrico. Devuelve una copia nueva (la de
 * entrada no cambia). Pura.
 */
export function pasoPincelVarios(
  copia: CopiaTrazo,
  malla: MallaPieza,
  ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial },
  ajuste: AjustePincel,
  sobres: readonly { puntoMm: Vec3; normal: Vec3 }[],
): CopiaTrazo {
  const r = ajuste.radioMm;
  const fuerza = Math.min(1, Math.max(0, Number.isFinite(ajuste.fuerza) ? ajuste.fuerza : 0));
  if (!(r > 0) || !Number.isFinite(r) || fuerza === 0 || sobres.length === 0) return copia;
  const { pos: base, caras } = indiceDe(malla);

  // La grilla es una foto de la malla de antes del trazo: se busca con el radio más lo que ya se movió el vértice que más se movió.
  let margen = 0;
  for (const [id, p] of copia.movidos) margen = Math.max(margen, largo(restar(p, base.get(id) as Vec3)));

  const deltas = new Map<IdVertice, Vec3>();
  for (const sobre of sobres) {
    if (!finito(sobre.puntoMm) || !finito(sobre.normal)) continue;
    const pesos = new Map<IdVertice, number>();
    for (const id of ayuda.grilla.buscar(sobre.puntoMm, r + margen)) {
      const w = caidaPincel(largo(restar(posicionEnTrazo(copia, base, id), sobre.puntoMm)), r);
      if (w > 0) pesos.set(id, w);
    }
    if (pesos.size === 0) continue;

    // Normal local de la zona: Newell de las caras que tocan los vértices bajo el pincel (pesada por su área), del lado de la normal de la superficie.
    let n: Vec3 = [0, 0, 0];
    const vistas = new Set<IdCara>();
    for (const id of pesos.keys())
      for (const c of ayuda.vecindad.carasDeVertice.get(id) ?? []) {
        if (vistas.has(c)) continue;
        vistas.add(c);
        n = sumar(n, newell((caras.get(c) ?? []).map((v) => posicionEnTrazo(copia, base, v))));
      }
    const ln = largo(n);
    const ls = largo(sobre.normal);
    if (ln > 1e-9) {
      n = [n[0] / ln, n[1] / ln, n[2] / ln];
      if (ls > 1e-9 && punto(n, sobre.normal) < 0) n = [-n[0], -n[1], -n[2]];
    } else if (ls > 1e-9) n = [sobre.normal[0] / ls, sobre.normal[1] / ls, sobre.normal[2] / ls];
    else continue;

    // Centro pesado de la zona (el plano de aplanar pasa por él).
    let c: Vec3 = [0, 0, 0];
    let total = 0;
    for (const [id, w] of pesos) {
      c = sumar(c, posicionEnTrazo(copia, base, id), w);
      total += w;
    }
    c = [c[0] / total, c[1] / total, c[2] / total];

    for (const [id, w] of pesos) {
      const p = posicionEnTrazo(copia, base, id);
      let d: Vec3;
      switch (ajuste.tipo) {
        case 'empujar':
        case 'tirar': {
          const paso = fuerza * r * AVANCE_EMPUJAR_POR_RADIO * w * (ajuste.tipo === 'empujar' ? -1 : 1);
          d = [n[0] * paso, n[1] * paso, n[2] * paso];
          break;
        }
        case 'suavizar': {
          const vecinos = ayuda.vecindad.vecinosDeVertice.get(id) ?? [];
          if (vecinos.length === 0) continue;
          let m: Vec3 = [0, 0, 0];
          for (const v of vecinos) m = sumar(m, posicionEnTrazo(copia, base, v));
          m = [m[0] / vecinos.length, m[1] / vecinos.length, m[2] / vecinos.length];
          d = restar(m, p);
          const k = fuerza * AVANCE_SUAVIZAR * w;
          d = [d[0] * k, d[1] * k, d[2] * k];
          break;
        }
        case 'aplanar': {
          const k = -punto(restar(p, c), n) * fuerza * AVANCE_APLANAR * w;
          d = [n[0] * k, n[1] * k, n[2] * k];
          break;
        }
        default:
          continue;
      }
      deltas.set(id, sumar(deltas.get(id) ?? [0, 0, 0], d));
    }
  }
  if (deltas.size === 0) return copia;

  const movidos = new Map(copia.movidos);
  const antes = new Map(copia.antes);
  for (const [id, d] of deltas) {
    const b = base.get(id);
    if (!b) continue;
    if (!antes.has(id)) antes.set(id, [b[0], b[1], b[2]]);
    movidos.set(id, sumar(posicionEnTrazo(copia, base, id), d));
  }
  return { pieza: copia.pieza, movidos, antes };
}

/** `PasoPincel` del contrato: un cuadro del trazo con un pincel. Pura. */
export const pasoPincel: PasoPincel = (copia, malla, ayuda, ajuste, sobre) => pasoPincelVarios(copia, malla, ayuda, ajuste, [sobre]);

/** La malla tal como se ve durante el trazo (decimales, sin validar; para dibujar la huella). No cambia la de entrada. Pura. */
export function mallaEnTrazo(malla: MallaPieza, copia: CopiaTrazo): MallaPieza {
  if (copia.movidos.size === 0) return malla;
  return { ...malla, vertices: malla.vertices.map((v) => (copia.movidos.has(v.id) ? { id: v.id, p: copia.movidos.get(v.id) as VerticeMm } : v)) };
}

// — Soltar —

/**
 * Las caras de cuatro o más lados que quedaron torcidas (un vértice fuera de su plano más que `TOLERANCIA_PLANA_MM`) se parten en triángulos por recorte de
 * orejas, con los mismos vértices (no se crea ninguno; la primera conserva el id de la cara, las demás toman ids nuevos de `siguienteId`). Los triángulos de
 * la malla no cambian. Pura (devuelve una malla nueva si partió alguna).
 */
export function partirCarasTorcidas(m: MallaPieza): MallaPieza {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  let siguiente = m.siguienteId;
  let partio = false;
  const caras: MallaPieza['caras'] = [];
  for (const c of m.caras) {
    if (c.v.length <= 3) {
      caras.push(c);
      continue;
    }
    const ps = c.v.map((i) => pos.get(i)!);
    const nw = newell(ps);
    const l = largo(nw);
    const n: Vec3 = l > 1e-9 ? [nw[0] / l, nw[1] / l, nw[2] / l] : [0, 0, 0];
    const centro: Vec3 = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k]!, 0) / ps.length) as Vec3;
    const d = punto(n, centro);
    if (l > 1e-9 && ps.every((p) => Math.abs(punto(n, p) - d) <= TOLERANCIA_PLANA_MM)) {
      caras.push(c);
      continue;
    }
    const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
    const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
    const signo = n[ax]! >= 0 ? 1 : -1;
    const pts: P2[] = ps.map((p) => [p[u]!, p[w]! * signo]);
    let tris: Tri[] | null = orejas(pts, ps.map((_, i) => i));
    if (!tris) {
      tris = [];
      for (let i = 1; i + 1 < ps.length; i++) tris.push([0, i, i + 1]);
    }
    tris.forEach((t, k) => caras.push({ id: k === 0 ? c.id : siguiente++, v: [c.v[t[0]]!, c.v[t[1]]!, c.v[t[2]]!] }));
    partio = true;
  }
  return partio ? { ...m, caras, siguienteId: siguiente } : m;
}

/**
 * `TerminarTrazo` del contrato: redondea al mm lo movido, parte las caras torcidas, valida (con el tope de `PA-21`) y quita los convexos viejos (los pide
 * quien llama, una vez). Si la malla queda inválida, `ok: false` con el motivo (con caras cruzadas, `MOTIVO_TRAZO_CRUZADO`) y la pieza queda como estaba.
 * Un trazo que no movió nada devuelve la misma malla. Pura.
 */
export const terminarTrazo: TerminarTrazo = (malla, copia) => terminarTrazoCon(malla, copia);

/** `terminarTrazo` con el tope de triángulos elegible (por defecto el de `PA-21`). Pura. */
export function terminarTrazoCon(malla: MallaPieza, copia: CopiaTrazo, opciones: { topeTriangulos?: number } = {}): ResultadoOperacion {
  if (copia.movidos.size === 0) return { ok: true, malla: structuredClone(malla) };
  const vertices = malla.vertices.map((v) => {
    const p = copia.movidos.get(v.id);
    return p ? { id: v.id, p: redondearMm(p) } : { id: v.id, p: [...v.p] as VerticeMm };
  });
  if (vertices.some((v) => !finito(v.p) || v.p.some((x) => Math.abs(x) > COORDENADA_MAX_MM))) return { ok: false, motivo: MOTIVO_TRAZO_FUERA, problema: 'forma' };
  const { convexos: _c, choqueAproximado: _a, ...resto } = malla;
  const nueva = partirCarasTorcidas({ ...structuredClone(resto), vertices });
  const v = validarMalla(nueva, { topeTriangulos: opciones.topeTriangulos ?? TOPE_TRIANGULOS_MALLA });
  if (!v.ok) {
    const codigo = codigoDeProblema(v.problema);
    return { ok: false, motivo: v.problema === 'cruzada' ? MOTIVO_TRAZO_CRUZADO : v.motivo, problema: v.problema, ...(codigo ? { codigo } : {}) };
  }
  return { ok: true, malla: nueva };
}

// — Afinar —

/** Las caras que tocan algún vértice a `radioMm` o menos de `puntoMm` (lo que «Afinar» subdivide). Ordenadas por id. Pura. */
export function carasBajoPincel(ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial }, puntoMm: Vec3, radioMm: number): IdCara[] {
  const caras = new Set<IdCara>();
  for (const id of ayuda.grilla.buscar(puntoMm, radioMm)) for (const c of ayuda.vecindad.carasDeVertice.get(id) ?? []) caras.add(c);
  return [...caras].sort((a, b) => a - b);
}

/**
 * La arista más larga bajo el pincel (mm): de las caras que tocan los vértices dentro del radio. Si no hay ningún vértice dentro (la malla es gruesa: el
 * pincel cae en medio de una cara grande), las aristas de toda la malla cuentan como bajo el pincel. Pura.
 */
export function aristaMasLargaBajoPincel(malla: MallaPieza, ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial }, puntoMm: Vec3, radioMm: number): number {
  const { pos } = indiceDe(malla);
  let caras = carasBajoPincel(ayuda, puntoMm, radioMm);
  if (caras.length === 0) caras = malla.caras.map((c) => c.id);
  let max = 0;
  for (const c of caras)
    for (const ar of ayuda.vecindad.aristasDeCara.get(c) ?? []) {
      const [a, b] = ar.split('-').map(Number) as [number, number];
      max = Math.max(max, largo(restar(pos.get(a) as Vec3, pos.get(b) as Vec3)));
    }
  return max;
}

/** ¿Ofrece el pincel «Afinar» aquí? (`pincelPideAfinar` del contrato con la arista más larga bajo el pincel). Pura. */
export function ofreceAfinar(malla: MallaPieza, ayuda: { vecindad: VecindadMalla; grilla: GrillaEspacial }, puntoMm: Vec3, radioMm: number): boolean {
  return pincelPideAfinar(aristaMasLargaBajoPincel(malla, ayuda, puntoMm, radioMm), radioMm);
}

/**
 * «Afinar» (D-100): subdivide (las caras bajo el pincel si se dan, si no todas) hasta aristas de un tercio del radio con `subdividir` de `operaciones-malla`.
 * Sin `subdividir`, `MOTIVO_SIN_SUBDIVIDIR`. Si el resultado pasaría el tope de triángulos (`PA-21`), no se aplica y el motivo lleva la cifra. La validación
 * completa la hace `moldearPieza` al aplicarlo. Pura si `subdividir` lo es.
 */
export function afinarMalla(
  malla: MallaPieza,
  pedido: { radioMm: number; caras?: IdCara[] },
  subdividir: OperacionSubdividir | null,
  topeTriangulos: number = TOPE_TRIANGULOS_MALLA,
): ResultadoOperacion {
  if (!subdividir) return { ok: false, motivo: MOTIVO_SIN_SUBDIVIDIR };
  if (!(pedido.radioMm > 0)) return { ok: false, motivo: 'el radio del pincel tiene que ser mayor que 0 mm' };
  const r = subdividir(structuredClone(malla), {
    aristaMaxMm: pedido.radioMm * AFINAR_HASTA_ARISTA_SOBRE_RADIO,
    ...(pedido.caras && pedido.caras.length ? { caras: [...pedido.caras] } : {}),
  });
  if (!r.ok) return r;
  const t = triangulosDeMalla(r.malla);
  if (t > topeTriangulos) return { ok: false, motivo: `Afinar pasaría el tope: ${t} triángulos de ${topeTriangulos}`, problema: 'tope', codigo: 'no-cabe' };
  return r;
}
