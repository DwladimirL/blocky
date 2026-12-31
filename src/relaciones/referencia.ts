// Nodo `relaciones` (F22): nombrar lo que se toca de una pieza (una cara, un eje, un borde o una esquina) y volver a encontrarlo después. Lo usan las relaciones, las medidas y,
// más adelante, el historial. Puro: no toca la escena ni el vehículo.
import { Ray, Vector3 } from 'three';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { conectoresPuestos, type PasantePuesto } from '../editor/conectores/puestos';
import type { RayoVehiculo, TrianguloVehiculo } from '../editor/encaje-superficie';
import { cuaternionDe, type BuscarDef } from '../vehiculo/geometria';
import { formaDePieza, type Borde, type FormaPieza, type Superficie } from './forma';
import type { ClaseReferencia, Referencia } from './tipos';

const MM = 1000;
/** Dos direcciones son la misma si se apartan menos que esto (unos 2,5°). */
const COS_MISMA = 0.999;

/** Una referencia ya encontrada en la pieza de hoy, en el marco del vehículo. */
export interface ReferenciaPuesta {
  ref: Referencia;
  clase: ClaseReferencia;
  punto: Vector3;
  /** Unitaria; null en un punto. */
  direccion: Vector3 | null;
  /** Solo un eje. */
  radioM?: number;
  /** Un eje o una arista. */
  largoM?: number;
  /** Solo una cara. */
  areaM2?: number;
  /** Solo un eje: es de un agujero. */
  hueco?: boolean;
  /** Solo un eje: su medida es aproximada (`SuperficieCilindrica`). */
  aproximada?: true;
  /** Solo una cara: sus triángulos. */
  tris?: TrianguloVehiculo[];
  /** Solo si salió de `tocar`: dónde dio el dedo; en un borde o una esquina, sobre ellos. */
  toque?: Vector3;
}

const r2 = (x: number) => Math.round(x * 1e5) / 1e5 || 0;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
const aMm = (v: Vector3): Vec3 => [r2(v.x * MM), r2(v.y * MM), r2(v.z * MM)];
const unitario = (v: Vector3): Vec3 => [r6(v.x), r6(v.y), r6(v.z)];
/** El sentido de un eje o de un borde no significa nada: se guarda siempre el mismo, para que tocarlo dos veces dé lo mismo. */
function conSentidoFijo(v: Vector3): Vector3 {
  const u = v.clone().normalize();
  const primero = [u.x, u.y, u.z].find((x) => Math.abs(x) > 1e-4) ?? 1;
  return primero < 0 ? u.negate() : u;
}

/** Lo que hay en una pieza, todavía en su marco. */
interface Hallado {
  clase: ClaseReferencia;
  punto: Vector3;
  direccion: Vector3 | null;
  radioM?: number;
  largoM?: number;
  areaM2?: number;
  hueco?: boolean;
  aproximada?: true;
  tris?: TrianguloVehiculo[];
  conector?: string;
}

const deSuperficie = (s: Superficie): Hallado =>
  s.tipo === 'plana'
    ? { clase: 'cara', punto: s.centro, direccion: s.normal, areaM2: s.areaM2, tris: s.tris }
    : { clase: 'eje', punto: s.centro, direccion: conSentidoFijo(s.eje), radioM: s.radioM, largoM: s.largoM, hueco: s.hueco, ...(s.aproximada ? { aproximada: true as const } : {}) };
const deBorde = (b: Borde): Hallado => ({ clase: 'arista', punto: b.a.clone().add(b.b).multiplyScalar(0.5), direccion: conSentidoFijo(b.b.clone().sub(b.a)), largoM: b.a.distanceTo(b.b) });
const dePasante = (c: PasantePuesto): Hallado => ({ clase: 'eje', punto: c.posicion, direccion: conSentidoFijo(c.eje), radioM: c.radioM, largoM: c.largoM, hueco: c.clase === 'agujero' || c.clase === 'camisa', conector: c.id });

const enSuMarco = (p: PiezaColocada): PiezaColocada => ({ ...p, posicion: [0, 0, 0], rotacion: [0, 0, 0] });
/** Los agujeros, ejes, camisas y émbolos de una pieza. Los agujeros de una viga no están en sus triángulos: solo se encuentran aquí. */
const pasantesDe = (d: DefinicionPieza, p: PiezaColocada): PasantePuesto[] => conectoresPuestos(d, enSuMarco(p)).pasantes.filter((c) => c.clase !== 'boton' && c.clase !== 'brida');

/** La cara de la malla de una pieza moldeada en la que cae un punto (en su marco), o undefined. */
function caraDeMalla(p: PiezaColocada, punto: Vector3, normal: Vector3): number | undefined {
  if (!p.malla) return undefined;
  const pos = new Map(p.malla.vertices.map((v) => [v.id, new Vector3(p.espejada ? -v.p[0] : v.p[0], v.p[1], v.p[2]).divideScalar(MM)]));
  let mejor: { id: number; d: number } | undefined;
  for (const c of p.malla.caras) {
    const vs = c.v.map((i) => pos.get(i)!);
    const n = new Vector3();
    const centro = new Vector3();
    vs.forEach((v, i) => (n.add(v.clone().cross(vs[(i + 1) % vs.length]!)), centro.add(v)));
    if (p.espejada) n.negate();
    if (n.normalize().dot(normal) < COS_MISMA) continue;
    centro.divideScalar(vs.length);
    if (Math.abs(punto.clone().sub(centro).dot(n)) > 2e-3) continue;
    const d = centro.distanceTo(punto);
    if (!mejor || d < mejor.d) mejor = { id: c.id, d };
  }
  return mejor?.id;
}

function crear(p: PiezaColocada, h: Hallado): Referencia {
  const caraMalla = h.clase === 'cara' ? caraDeMalla(p, h.punto, h.direccion!) : undefined;
  return {
    pieza: p.uid,
    clase: h.clase,
    puntoMm: aMm(h.punto),
    ...(h.direccion ? { direccion: unitario(h.direccion) } : {}),
    ...(h.conector !== undefined ? { conector: h.conector } : {}),
    ...(caraMalla !== undefined ? { caraMalla } : {}),
  };
}

function poner(p: PiezaColocada, ref: Referencia, h: Hallado): ReferenciaPuesta {
  const q = cuaternionDe(p.rotacion);
  const o = new Vector3(...p.posicion);
  const en = (v: Vector3) => v.clone().applyQuaternion(q).add(o);
  return {
    ref,
    clase: h.clase,
    punto: en(h.punto),
    direccion: h.direccion ? h.direccion.clone().applyQuaternion(q).normalize() : null,
    ...(h.radioM !== undefined ? { radioM: h.radioM } : {}),
    ...(h.largoM !== undefined ? { largoM: h.largoM } : {}),
    ...(h.areaM2 !== undefined ? { areaM2: h.areaM2 } : {}),
    ...(h.hueco !== undefined ? { hueco: h.hueco } : {}),
    ...(h.aproximada ? { aproximada: true as const } : {}),
    ...(h.tris ? { tris: h.tris.map((t) => ({ a: en(t.a), b: en(t.b), c: en(t.c), normal: t.normal.clone().applyQuaternion(q) })) } : {}),
  };
}

/** Todo lo de una clase que tiene la pieza, en su marco. */
function todos(d: DefinicionPieza, p: PiezaColocada, clase: ClaseReferencia): Hallado[] {
  const f = formaDePieza(d, p);
  if (clase === 'punto') return f.esquinas.map((v) => ({ clase: 'punto', punto: v, direccion: null }));
  if (clase === 'arista') return f.bordes.map(deBorde);
  if (clase === 'cara') return f.superficies.filter((s) => s.tipo === 'plana').map(deSuperficie);
  const pasantes = pasantesDe(d, p).map(dePasante);
  const cilindros = f.superficies.filter((s) => s.tipo === 'cilindrica').map(deSuperficie);
  return [...pasantes, ...cilindros.filter((c) => !pasantes.some((x) => mismaLinea(x, c) && !!x.hueco === !!c.hueco && Math.abs(x.radioM! - c.radioM!) < 2e-3 && x.punto.distanceTo(c.punto) < 2e-3))];
}
function mismaLinea(x: Hallado, y: Hallado): boolean {
  if (Math.abs(x.direccion!.dot(y.direccion!)) < COS_MISMA) return false;
  const d = y.punto.clone().sub(x.punto);
  return d.addScaledVector(x.direccion!, -d.dot(x.direccion!)).length() < 1e-3;
}

/**
 * Busca una referencia en la pieza de hoy. Primero por su id (conector o cara de la malla); si no, lo de su clase que mira igual y está más cerca de donde se guardó: así la cara de
 * un bloque se encuentra aunque el bloque se haya estirado. null si se perdió: la pieza no está, ya no tiene nada que mire así, o lo que queda está demasiado lejos.
 */
export function ponerReferencia(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, ref: Referencia): ReferenciaPuesta | null {
  const p = grafo.piezas.find((x) => x.uid === ref.pieza);
  const d = p && def(p.tipo);
  if (!p || !d) return null;
  if ((ref.clase !== 'punto') !== (ref.direccion !== undefined)) return null;
  let candidatos = todos(d, p, ref.clase);
  const punto = new Vector3(...ref.puntoMm).divideScalar(MM);
  const direccion = ref.direccion ? new Vector3(...ref.direccion).normalize() : null;
  if (ref.conector !== undefined) {
    const suyo = candidatos.find((c) => c.conector === ref.conector);
    if (suyo) return poner(p, ref, suyo);
  } else if (ref.clase === 'eje') {
    // Salió del costado de un cilindro: el agujero que lleva en medio tiene la misma línea, pero no es él.
    const sinConector = candidatos.filter((c) => c.conector === undefined);
    if (sinConector.length) candidatos = sinConector;
  }
  if (ref.caraMalla !== undefined && p.malla) {
    // La misma cara, aunque la hayan inclinado.
    const suyas = candidatos.filter((c) => caraDeMalla(p, c.punto, c.direccion!) === ref.caraMalla);
    if (suyas.length) candidatos = suyas;
    else candidatos = candidatos.filter((c) => c.direccion!.dot(direccion!) > COS_MISMA);
  } else if (direccion) candidatos = candidatos.filter((c) => (ref.clase === 'cara' ? c.direccion!.dot(direccion) : Math.abs(c.direccion!.dot(direccion))) > COS_MISMA);
  let mejor: { c: Hallado; d: number } | null = null;
  for (const c of candidatos) {
    const x = c.punto.distanceTo(punto);
    if (!mejor || x < mejor.d - 1e-9) mejor = { c, d: x };
  }
  return mejor && mejor.d <= formaDePieza(d, p).diagonalM ? poner(p, ref, mejor.c) : null;
}

/** Todo lo que se puede tocar de una clase en una pieza: para elegir con el teclado. Vacío si la pieza no está. */
export function referenciasDe(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, pieza: string, clase: ClaseReferencia): ReferenciaPuesta[] {
  const p = grafo.piezas.find((x) => x.uid === pieza);
  const d = p && def(p.tipo);
  return p && d ? todos(d, p, clase).map((h) => poner(p, crear(p, h), h)) : [];
}

export interface OpcionesTocar {
  /** Lo que se puede tocar; sin esto, todo. */
  clases?: readonly ClaseReferencia[];
  /** A menos de esto de una esquina o de un borde, se toca eso y no la cara, en m. Quien llama lo saca de los píxeles del dedo o del ratón. */
  imanM?: number;
  /** Piezas que el rayo atraviesa. */
  ignorar?: ReadonlySet<string>;
}

/** Lo que toca un rayo: la esquina o el borde si pasa cerca; el eje si da en un cilindro, en un borde redondo o en un agujero; y si no, la cara. null si no da en nada de eso. */
export function tocar(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, rayo: RayoVehiculo, op: OpcionesTocar = {}): ReferenciaPuesta | null {
  const dir = new Vector3(...rayo.dir);
  if (dir.lengthSq() < 1e-12) return null;
  dir.normalize();
  let mejor: { s: number; p: PiezaColocada; d: DefinicionPieza; f: FormaPieza; tri: number; punto: Vector3 } | null = null;
  const corte = new Vector3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d || op.ignorar?.has(p.uid)) continue;
    const f = formaDePieza(d, p);
    const inv = cuaternionDe(p.rotacion).invert();
    const local = new Ray(new Vector3(...rayo.origen).sub(new Vector3(...p.posicion)).applyQuaternion(inv), dir.clone().applyQuaternion(inv));
    f.tris.forEach((t, i) => {
      if (!local.intersectTriangle(t.a, t.b, t.c, true, corte)) return;
      const s = corte.distanceTo(local.origin);
      if (!mejor || s < mejor.s) mejor = { s, p, d, f, tri: i, punto: corte.clone() };
    });
  }
  // TypeScript no ve la asignación de dentro del `forEach`.
  const m = mejor as { p: PiezaColocada; d: DefinicionPieza; f: FormaPieza; tri: number; punto: Vector3 } | null;
  if (!m) return null;
  const h = queEsAhi(m.d, m.p, m.f, m.tri, m.punto, op);
  if (!h) return null;
  const r = poner(m.p, crear(m.p, h), h);
  const toque = m.punto.applyQuaternion(cuaternionDe(m.p.rotacion)).add(new Vector3(...m.p.posicion));
  if (r.clase === 'punto') toque.copy(r.punto);
  if (r.clase === 'arista') {
    const largo = Math.min(r.largoM! / 2, Math.max(-r.largoM! / 2, toque.sub(r.punto).dot(r.direccion!)));
    toque.copy(r.punto).addScaledVector(r.direccion!, largo);
  }
  return { ...r, toque };
}

function queEsAhi(d: DefinicionPieza, p: PiezaColocada, f: FormaPieza, tri: number, punto: Vector3, op: OpcionesTocar): Hallado | null {
  const vale = (c: ClaseReferencia) => !op.clases || op.clases.includes(c);
  const iman = op.imanM ?? 0;
  const s = f.superficies[f.deTriangulo[tri]!]!;
  const normal = f.tris[tri]!.normal;
  if (vale('punto')) {
    const v = masCerca(f.esquinas, (x) => x.distanceTo(punto), iman);
    if (v) return { clase: 'punto', punto: v, direccion: null };
  }
  if (vale('arista')) {
    const b = masCerca(f.bordes, (x) => aSegmento(punto, x).distanceTo(punto), iman);
    if (b) return deBorde(b);
  }
  if (vale('eje')) {
    const c = pasanteAhi(d, p, punto, normal);
    if (c) return dePasante(c);
    if (s.tipo === 'cilindrica') return deSuperficie(s);
    // El borde de un círculo: el eje de su cilindro.
    const aro = masCerca(
      f.superficies.filter((x) => x.tipo === 'cilindrica' && Math.abs(x.eje.dot(normal)) > COS_MISMA),
      (x) => {
        if (x.tipo !== 'cilindrica') return Infinity;
        const e = punto.clone().sub(x.centro);
        const largo = e.dot(x.eje);
        return Math.hypot(Math.abs(largo) - x.largoM / 2, e.addScaledVector(x.eje, -largo).length() - x.radioM);
      },
      iman,
    );
    if (aro) return deSuperficie(aro);
  }
  return vale('cara') && s.tipo === 'plana' ? deSuperficie(s) : null;
}

/** El agujero en cuya boca se tocó, o el eje o el pistón que se tocó por su costado. */
function pasanteAhi(d: DefinicionPieza, p: PiezaColocada, punto: Vector3, normal: Vector3): PasantePuesto | null {
  const cerca = pasantesDe(d, p).filter((c) => {
    const e = punto.clone().sub(c.posicion);
    const largo = e.dot(c.eje);
    const fuera = e.addScaledVector(c.eje, -largo).length();
    if (Math.abs(largo) > c.largoM / 2 + 2e-3) return false;
    const deFrente = Math.abs(normal.dot(c.eje)) > 0.7;
    return c.clase === 'agujero' || c.clase === 'camisa' ? deFrente && fuera <= c.radioM : !deFrente && fuera <= c.radioM * 1.5;
  });
  return cerca.sort((x, y) => x.radioM - y.radioM)[0] ?? null;
}

function masCerca<T>(lista: readonly T[], distancia: (x: T) => number, tope: number): T | null {
  let mejor: { x: T; d: number } | null = null;
  for (const x of lista) {
    const d = distancia(x);
    if (d <= tope && (!mejor || d < mejor.d)) mejor = { x, d };
  }
  return mejor?.x ?? null;
}
function aSegmento(p: Vector3, b: Borde): Vector3 {
  const d = b.b.clone().sub(b.a);
  const t = Math.min(1, Math.max(0, p.clone().sub(b.a).dot(d) / d.lengthSq()));
  return b.a.clone().addScaledVector(d, t);
}
