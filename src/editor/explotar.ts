// Nodo `vista-explotada` (F22, D-195, D-196, `MoverYExplotar.md`): en qué orden, hacia dónde y cuánto sale cada pieza. Puro: ni escena ni pantalla, y nunca cambia el vehículo.
// Salen al revés de como se arman (`proponerEtapas`), las iguales juntas. Un conjunto sale entero y después se abre. Lo soldado es una sola cosa. Cuánto: lo justo para que, con todo
// afuera, ninguna caja toque a otra.
import { Box3, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import { papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import type { PoseTaller } from '../contratos/vista-piezas';
import { proponerEtapas } from '../kits/orden';
import { ponerReferencia } from '../relaciones/referencia';
import { cajaPieza, cuaternionDe, puntosEnVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { conArticulo } from './conectores/nombres';
import { baseDe, nombreAlMover, soloPiezas } from './mover-mecanismo';

/** Lo que sale de una vez. */
export interface PasoExplotar {
  piezas: Uid[];
  /** En singular: «Perno», «Conjunto Motor». */
  nombre: string;
  /** Cuántas cosas iguales salen. */
  cuantas: number;
  /** «El cigüeñal sale atravesando el bloque», o null. */
  nota: string | null;
}

export interface Explosion {
  /** En el orden en que salen. */
  pasos: PasoExplotar[];
  /** De cada pieza que se mueve, sus tramos: en qué paso y cuánto corre. Una de un conjunto tiene dos: el del conjunto y el suyo. */
  tramos: ReadonlyMap<Uid, readonly { paso: number; corre: Vector3 }[]>;
  /** La caja de todo, con todo afuera. */
  caja: Box3;
}

/** Entre dos piezas afuera queda este aire: una parte de lo que mide la menor, con un mínimo. */
const AIRE = 0.5;
const AIRE_MIN_M = 0.015;
/** Dos piezas que apenas se rozan, en m. */
const ROCE_M = 1e-4;

/** Lo que sale junto y no se abre en este nivel. */
interface Unidad {
  uids: Uid[];
  conjunto: string | null;
  /** Lugar en el orden de armado. */
  orden: number;
  /** Para saber si dos son iguales. */
  clase: string;
  /** Con todo lo suyo afuera, respecto de donde se arma. */
  cajas: Box3[];
  dentro: Nivel | null;
}
interface Nivel {
  pasos: { unidades: Unidad[]; nota: string | null }[];
  corre: Map<Unidad, Vector3>;
}

const claseDe = (p: PiezaColocada) => `${p.tipo}|${JSON.stringify([p.medidas ?? null, p.parametros?.escala ?? null])}`;

/** Cuánto se prefiere cada unión para salir por ella: un pistón sale por su cilindro, no por su bulón. */
const PREFERIDA: Partial<Record<Union['tipo'], number>> = { corredera: 0, fija: 1, bisagra: 2 };

export function explotar(g: GrafoVehiculo, def: BuscarDef, mesa: string | null = null): Explosion {
  const suyo = mesa === null ? g : soloPiezas(g, g.piezas.filter((p) => p.conjunto === mesa).map((p) => p.uid));
  const deUid = new Map(suyo.piezas.map((p) => [p.uid, p]));
  const caja = new Map(suyo.piezas.map((p) => [p.uid, def(p.tipo) ? cajaPieza(def(p.tipo)!, p) : new Box3().setFromCenterAndSize(new Vector3(...p.posicion), new Vector3(0.01, 0.01, 0.01))]));
  const orden = proponerEtapas(suyo, def).flatMap((e) => e.piezas);
  const lugar = new Map(orden.map((u, i) => [u, i]));
  for (const p of suyo.piezas) if (!lugar.has(p.uid)) lugar.set(p.uid, lugar.size);

  const nivelDe = (uids: readonly Uid[], porConjunto: boolean): Nivel => {
    const grupos = new Map<string, Uid[]>();
    for (const u of [...uids].sort((a, b) => lugar.get(a)! - lugar.get(b)!)) {
      const p = deUid.get(u)!;
      const k = porConjunto && p.conjunto ? `c:${p.conjunto}` : p.soldadura ? `s:${p.soldadura}` : `p:${u}`;
      grupos.set(k, [...(grupos.get(k) ?? []), u]);
    }
    const unidades = [...grupos].map(([k, l]): Unidad => {
      const conjunto = k.startsWith('c:') ? k.slice(2) : null;
      const dentro = conjunto !== null ? nivelDe(l, false) : null;
      const cajas = l.map((u) => caja.get(u)!.clone());
      if (dentro) for (const [x, v] of dentro.corre) for (const u of x.uids) cajas[l.indexOf(u)]!.translate(v);
      return { uids: l, conjunto, orden: lugar.get(l[0]!)!, clase: l.length === 1 ? claseDe(deUid.get(l[0]!)!) : k, cajas, dentro };
    });
    // Lo que se queda: la base de verdad (el bloque del motor) o, si no hay, lo primero que se arma.
    const b = baseDe(soloPiezas(suyo, uids), def, mesa);
    const base = (b.esBase && unidades.find((x) => x.uids.includes(b.uid!))) || unidades[0];
    const otras = unidades.filter((x) => x !== base);
    const corre = new Map<Unidad, Vector3>();
    if (!base) return { pasos: [], corre };
    // Las iguales salen juntas, cuando le toca a la última que se armó.
    const clases = new Map<string, Unidad[]>();
    for (const u of otras) clases.set(u.clase, [...(clases.get(u.clase) ?? []), u]);
    const armado = [...clases.values()].sort((a, b) => a.at(-1)!.orden - b.at(-1)!.orden);
    // De adentro hacia afuera: cada una se aparta de todas las que ya tienen su sitio.
    const puestas: Box3[] = [...base.cajas];
    const armadas: Uid[] = [...base.uids];
    const pasos: Nivel['pasos'] = [];
    for (const grupo of armado) {
      const medio = union(armadas.map((u) => caja.get(u)!)).getCenter(new Vector3());
      const dirs = grupo.map((x) => porDonde(x, armadas, medio));
      let lejos = grupo.map((x, i) => cuantoSale(x, dirs[i]!, puestas));
      // Parejas, si así también caben: cuatro pernos salen a la misma altura.
      const max = Math.max(...lejos);
      if (grupo.length > 1 && grupo.every((x, i) => cabe(x.cajas, dirs[i]!, max, puestas))) lejos = lejos.map(() => max);
      const notas = new Set<string>();
      grupo.forEach((x, i) => {
        // Entre iguales tampoco se enciman.
        const k = cabe(x.cajas, dirs[i]!, lejos[i]!, puestas) ? lejos[i]! : cuantoSale(x, dirs[i]!, puestas);
        const v = dirs[i]!.clone().multiplyScalar(k);
        corre.set(x, v);
        puestas.push(...x.cajas.map((c) => c.clone().translate(v)));
        const tapa = encerrada(x, armadas);
        if (tapa) notas.add(`${mayuscula(conArticulo(nombreDe(x).toLowerCase()))} sale atravesando ${conArticulo(nombreAlMover(suyo, def, tapa).toLowerCase())}`);
      });
      for (const x of grupo) armadas.push(...x.uids);
      pasos.unshift({ unidades: grupo, nota: [...notas][0] ?? null });
    }
    return { pasos, corre };

    /** La pieza que la encierra por todos lados, o null. Lo que corre dentro de un cilindro no atraviesa nada: sale por su boca. */
    function encerrada(x: Unidad, quietas: readonly Uid[]): Uid | null {
      if (x.uids.length > 1) return null;
      const suya = caja.get(x.uids[0]!)!;
      if (unionesDe(x.uids, new Set(quietas)).some((u) => u.tipo === 'corredera')) return null;
      return quietas.find((u) => caja.get(u)!.clone().expandByScalar(ROCE_M).containsBox(suya)) ?? null;
    }
  };

  function unionesDe(uids: readonly Uid[], con: ReadonlySet<Uid>) {
    const mias = new Set(uids);
    return suyo.uniones.filter((u) => !u.rota && ((mias.has(u.a.pieza) && con.has(u.b.pieza)) || (mias.has(u.b.pieza) && con.has(u.a.pieza))));
  }

  /** Hacia dónde sale: por el eje de su unión con lo que se queda; sin unión, por la normal de su relación; sin nada, hacia afuera. */
  function porDonde(x: Unidad, quietas: readonly Uid[], medio: Vector3): Vector3 {
    const suya = union(x.uids.map((u) => caja.get(u)!));
    const centro = suya.getCenter(new Vector3());
    const afuera = centro.clone().sub(medio);
    const con = new Set(quietas);
    const uniones = unionesDe(x.uids, con).sort((a, b) => (PREFERIDA[a.tipo] ?? 3) - (PREFERIDA[b.tipo] ?? 3));
    for (const u of uniones) {
      let eje = u.eje ? new Vector3(...u.eje) : null;
      let sentido = 0;
      if (!eje) {
        // La normal del punto por donde se une, desde la que se queda hacia la que sale.
        for (const [lado, signo] of [[u.a, con.has(u.a.pieza) ? 1 : -1], [u.b, con.has(u.b.pieza) ? 1 : -1]] as const) {
          const p = deUid.get(lado.pieza)!;
          const n = def(p.tipo) && puntosEnVehiculo(def(p.tipo)!, p).find((y) => y.id === lado.punto)?.normal;
          if (n) {
            [eje, sentido] = [n.clone().multiplyScalar(signo), 1];
            break;
          }
        }
      }
      if (!eje || eje.lengthSq() < 1e-9) continue;
      eje.normalize();
      const hacia = afuera.dot(eje);
      if (sentido === 0 && hacia < -1e-6) eje.negate();
      return eje;
    }
    for (const r of g.relaciones ?? []) {
      const [mia, otra] = x.uids.includes(r.a.pieza) ? [r.a, r.b] : [r.b, r.a];
      if (r.apagada || !x.uids.includes(mia.pieza) || !con.has(otra.pieza)) continue;
      const n = ponerReferencia(suyo, def, otra)?.direccion;
      if (n) return n.clone().normalize().multiplyScalar(otra.clase !== 'cara' && afuera.dot(n) < 0 ? -1 : 1);
    }
    // Hacia afuera, por el eje que más la aleja.
    const [ax, ay, az] = [Math.abs(afuera.x), Math.abs(afuera.y), Math.abs(afuera.z)];
    if (Math.max(ax, ay, az) < 1e-6) return new Vector3(0, 1, 0);
    return ax >= ay && ax >= az ? new Vector3(Math.sign(afuera.x), 0, 0) : ay >= az ? new Vector3(0, Math.sign(afuera.y), 0) : new Vector3(0, 0, Math.sign(afuera.z));
  }

  function nombreDe(x: Unidad): string {
    if (x.conjunto !== null) return suyo.conjuntos?.find((c) => c.id === x.conjunto)?.nombre ?? (x.uids.some((u) => papelDeTipo(deUid.get(u)!.tipo) === 'bloque') ? 'Motor' : 'Conjunto');
    if (x.uids.length > 1) return 'Pieza soldada';
    return nombreAlMover(suyo, def, x.uids[0]!);
  }
  /** De varias iguales, el nombre de todas: «Perno», no «Perno 3». */
  const nombreDelGrupo = (l: readonly Unidad[]): string => (l.length === 1 ? nombreDe(l[0]!) : (def(deUid.get(l[0]!.uids[0]!)!.tipo)?.nombre ?? nombreDe(l[0]!)).replace(/ (con agujeros|de motor)\b/i, ''));

  const todo = nivelDe(suyo.piezas.map((p) => p.uid), mesa === null);
  const pasos: PasoExplotar[] = [];
  const tramos = new Map<Uid, { paso: number; corre: Vector3 }[]>();
  const sumar = (n: Nivel) => {
    for (const { unidades, nota } of n.pasos) {
      const paso = pasos.length;
      pasos.push({ piezas: unidades.flatMap((x) => x.uids), nombre: nombreDelGrupo(unidades), cuantas: unidades.length, nota });
      for (const x of unidades) for (const u of x.uids) tramos.set(u, [...(tramos.get(u) ?? []), { paso, corre: n.corre.get(x)! }]);
    }
  };
  sumar(todo);
  // Los conjuntos se abren después, cuando ya salieron enteros.
  const conDentro = new Map<string, Nivel>();
  if (mesa === null) {
    for (const p of suyo.piezas) if (p.conjunto && !conDentro.has(p.conjunto)) conDentro.set(p.conjunto, nivelDe(suyo.piezas.filter((y) => y.conjunto === p.conjunto).map((y) => y.uid), false));
    for (const n of conDentro.values()) sumar(n);
  }
  const final = union([...caja].map(([u, c]) => (tramos.get(u) ?? []).reduce((b, t) => b.translate(t.corre), c.clone())));
  return { pasos, tramos, caja: final };
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const union = (l: readonly Box3[]): Box3 => l.reduce((a, b) => a.union(b), new Box3());

const seTocan = (a: Box3, b: Box3): boolean =>
  a.min.x < b.max.x - ROCE_M && a.max.x > b.min.x + ROCE_M && a.min.y < b.max.y - ROCE_M && a.max.y > b.min.y + ROCE_M && a.min.z < b.max.z - ROCE_M && a.max.z > b.min.z + ROCE_M;
function cabe(cajas: readonly Box3[], dir: Vector3, k: number, puestas: readonly Box3[]): boolean {
  const v = dir.clone().multiplyScalar(k);
  return cajas.every((c) => {
    const x = c.clone().translate(v);
    return !puestas.some((p) => seTocan(x, p));
  });
}

/** Lo menos que sale por `dir` para no tocar a ninguna puesta, con su aire. */
function cuantoSale(x: Unidad, dir: Vector3, puestas: readonly Box3[]): number {
  const mide = union(x.cajas).getSize(new Vector3());
  const aire = Math.max(AIRE_MIN_M, AIRE * Math.min(mide.x, mide.y, mide.z));
  /** Los tramos de `k` en que alguna caja suya toca a una puesta. */
  const tapados: [number, number][] = [];
  for (const c of x.cajas) {
    for (const p of puestas) {
      let [desde, hasta] = [-Infinity, Infinity];
      for (const e of ['x', 'y', 'z'] as const) {
        const [a, b] = [p.min[e] - aire - c.max[e], p.max[e] + aire - c.min[e]];
        const d = dir[e];
        if (Math.abs(d) < 1e-9) {
          // De lado no hace falta aire: basta con no tocarse.
          if (a + aire + ROCE_M >= 0 || b - aire - ROCE_M <= 0) [desde, hasta] = [1, 0];
        } else {
          desde = Math.max(desde, Math.min(a / d, b / d));
          hasta = Math.min(hasta, Math.max(a / d, b / d));
        }
      }
      if (desde < hasta && hasta > 0) tapados.push([desde, hasta]);
    }
  }
  // Siempre se aparta algo, aunque ya cupiera.
  let k = aire;
  for (const [desde, hasta] of tapados.sort((a, b) => a[0] - b[0])) if (k > desde && k < hasta) k = hasta;
  return k;
}

const suave = (t: number) => t * t * (3 - 2 * t);

/** Dónde se dibuja cada pieza con `avance` de 0 (todo junto) a 1 (todo afuera). Vacío en 0. Pura. */
export function posesEn(e: Explosion, g: Pick<GrafoVehiculo, 'piezas'>, avance: number): Map<Uid, PoseTaller> {
  const r = new Map<Uid, PoseTaller>();
  if (avance <= 0) return r;
  const van = avance >= 1 ? e.pasos.length : avance * e.pasos.length;
  for (const p of g.piezas) {
    const v = new Vector3(...p.posicion);
    let corre = false;
    for (const t of e.tramos.get(p.uid) ?? []) {
      const k = suave(Math.min(1, Math.max(0, van - t.paso)));
      if (k > 0) [corre] = [true, v.addScaledVector(t.corre, k)];
    }
    if (!corre) continue;
    const q = cuaternionDe(p.rotacion);
    r.set(p.uid, { posicion: [v.x, v.y, v.z] as Vec3, giro: [q.x, q.y, q.z, q.w] });
  }
  return r;
}

/** En qué paso va: 0, todo junto; `n`, el último. Pura. */
export const pasoEn = (e: Pick<Explosion, 'pasos'>, avance: number): number => Math.min(e.pasos.length, Math.max(0, Math.ceil(avance * e.pasos.length - 1e-6)));
/** El avance al dar un paso más o uno menos: termina el que va a medias. Pura. */
export function avanceDePaso(e: Pick<Explosion, 'pasos'>, avance: number, sentido: 1 | -1): number {
  const n = e.pasos.length;
  if (!n) return 0;
  const x = avance * n;
  return Math.min(1, Math.max(0, (sentido > 0 ? Math.floor(x + 1e-6) + 1 : Math.ceil(x - 1e-6) - 1) / n));
}
