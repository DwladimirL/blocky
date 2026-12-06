// Nodo `editor-construccion`: dar forma a una pieza de estructura ya colocada (escala por eje, ahusado, densidad).
// Puro: calcula el grafo nuevo y lo que cambia; no toca el modelo. El taller lo usa para la vista previa y para aplicar.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, ParametrosForma, PiezaColocada } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import type { CambioForma, Recorte } from '../catalogo/parametricas/forma';
import { esParametrica, recortarParametros, sonDeFabrica } from '../catalogo/parametricas/forma';
import type { BuscarDef } from '../vehiculo/geometria';
import type { CajaOrientada, PuntoEnVehiculo } from '../vehiculo/geometria';
import { cajaOrientada, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { estaSoldada } from '../vehiculo/soldadura';
import { cajaParaChoque, chocaConAlguna } from './candidata';

export interface ResultadoForma {
  /** false si la forma no se puede aplicar (`motivo`); el grafo vuelve igual para dibujar el fantasma en rojo. */
  ok: boolean;
  grafo: GrafoVehiculo;
  parametros: ParametrosForma | null;
  recortes: Recorte[];
  motivo?: string;
  /** Piezas que se corrieron para seguir pegadas a la pieza que cambió. */
  desplazadas: Uid[];
  /** Uniones que quedan con las dos piezas separadas por más de 2 cm (un anillo de uniones no se puede acomodar entero). */
  estiradas: number;
}

const TOLERANCIA_UNION_M = 0.02;

function puntoDe(g: GrafoVehiculo, def: BuscarDef, e: { pieza: Uid; punto: string }): PuntoEnVehiculo | undefined {
  const p = g.piezas.find((x) => x.uid === e.pieza);
  const d = p && def(p.tipo);
  return d && p ? puntosEnVehiculo(d, p).find((x) => x.id === e.punto) : undefined;
}

/** Un punto llevado con la caja de la pieza que cambió de forma: las mismas coordenadas relativas a sus semimedidas (una cara queda en su cara). */
function llevarConCaja(q: Vector3, de: CajaOrientada, a: CajaOrientada): Vector3 {
  const d = q.clone().sub(de.centro);
  const r = a.centro.clone();
  for (let i = 0; i < 3; i++) {
    const t = de.mitad[i]! > 1e-9 ? d.dot(de.ejes[i]!) / de.mitad[i]! : 0;
    r.addScaledVector(a.ejes[i]!, t * a.mitad[i]!);
  }
  return r;
}

function distanciaUnion(g: GrafoVehiculo, def: BuscarDef, u: GrafoVehiculo['uniones'][number]): number {
  const a = puntoDe(g, def, u.a);
  const b = puntoDe(g, def, u.b);
  return a && b ? a.posicion.distanceTo(b.posicion) : 0;
}

/**
 * Cuánto se corre una pieza vecina unida por el punto `id`. `ancla` es el punto de unión de la vecina; `antes` y `despues`, el punto de la pieza
 * que cambió. Sin otra regla, la vecina sigue al punto entero (`despues − antes`).
 */
export type SeguirUnion = (id: string, ancla: PuntoEnVehiculo, antes: PuntoEnVehiculo, despues: PuntoEnVehiculo, vecina: CajaOrientada | null, uidVecina: Uid) => Vector3;

export interface OpcionesAcomodo {
  /** Regla propia para las vecinas. Con ella, las uniones de la pieza que cambió no cuentan como estiradas: la regla ya deja a cada vecina apoyada. */
  seguir?: SeguirUnion;
  /** BL-MOD: piezas con las que la pieza que cambió puede quedar encimada sin que se rechace (las de su mismo cuerpo rígido). */
  ignorarChoque?: ReadonlySet<Uid>;
}

/**
 * Cambia la forma de una pieza de estructura. Cada valor fuera de rango se recorta al límite (y se avisa en `recortes`).
 * Las piezas que cuelgan de ella se corren lo que se corrió el punto de unión, para seguir pegadas; si una pieza
 * queda alcanzable por dos lados, sigue al primero y la unión de cierre queda «estirada» (se cuenta en `estiradas`).
 */
export function cambiarForma(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, cambio: CambioForma): ResultadoForma {
  const vacio = (motivo: string): ResultadoForma => ({ ok: false, grafo, parametros: null, recortes: [], motivo, desplazadas: [], estiradas: 0 });
  const original = grafo.piezas.find((p) => p.uid === uid);
  const d = original && def(original.tipo);
  if (!original || !d) return vacio('esa pieza ya no existe');
  if (!esParametrica(d)) return vacio(`${d.nombre} no tiene forma ajustable: solo las piezas de estructura`);
  if (estaSoldada(grafo, uid)) return vacio('está soldada: ajusta su forma antes de soldar, o sepárala');
  // Una pieza esculpida ya tiene la escala y el ahusado en sus puntos de control: solo se le puede cambiar la densidad.
  if (original.esculpido && (cambio.escala || cambio.ahusado !== undefined)) return vacio('está esculpida: su escala y su ahusado ya están en sus puntos; usa «Forma de fábrica» en Esculpir para volver a ajustarlos');

  const { parametros, recortes } = recortarParametros(d, cambio, original.parametros);
  const nueva: PiezaColocada = structuredClone(original);
  if (sonDeFabrica(d, parametros)) delete nueva.parametros;
  else nueva.parametros = parametros;
  const r = reemplazarYAcomodar(grafo, def, original, nueva);
  return { ok: r.ok, grafo: r.grafo, parametros, recortes, ...(r.motivo ? { motivo: r.motivo } : {}), desplazadas: r.desplazadas, estiradas: r.estiradas };
}

export interface ResultadoAcomodo {
  ok: boolean;
  grafo: GrafoVehiculo;
  motivo?: string;
  desplazadas: Uid[];
  estiradas: number;
}

/**
 * Pone `nueva` en lugar de `original` en una copia del grafo y corre las piezas que cuelgan de ella lo que se corrieron sus puntos de unión,
 * para seguir pegadas (también lo usa el esculpido). Si la pieza o las corridas chocan con otra, `ok` es false con el motivo.
 */
export function reemplazarYAcomodar(grafo: GrafoVehiculo, def: BuscarDef, original: PiezaColocada, nueva: PiezaColocada, opciones: OpcionesAcomodo = {}): ResultadoAcomodo {
  const uid = original.uid;
  const d = def(original.tipo)!;
  const g = structuredClone(grafo);
  g.piezas = g.piezas.map((p) => (p.uid === uid ? nueva : p));
  // Cuánto se corrió cada punto de unión de la pieza.
  const antes = new Map(puntosEnVehiculo(d, original).map((p) => [p.id, p]));
  const despues = new Map(puntosEnVehiculo(d, nueva).map((p) => [p.id, p]));
  // F10 (D-90): un extremo en un punto libre de esta pieza se lleva con su caja (cara a cara) y su `ancla` va al punto nuevo.
  const anclaNueva = new Map<string, PuntoEnVehiculo>();
  const cajaAntes = cajaOrientada(d, original);
  const cajaDespues = cajaOrientada(d, nueva);
  for (const u of g.uniones) {
    const mio = u.a.pieza === uid ? u.a : u.b.pieza === uid ? u.b : null;
    if (!mio || mio.punto !== PUNTO_LIBRE || !u.ancla) continue;
    const a = new Vector3(...u.ancla);
    const b = llevarConCaja(a, cajaAntes, cajaDespues);
    const base = { pieza: uid, id: PUNTO_LIBRE, normal: new Vector3(0, 1, 0), tipos: [] } as unknown as PuntoEnVehiculo;
    antes.set(`${PUNTO_LIBRE}:${u.uid}`, { ...base, posicion: a });
    despues.set(`${PUNTO_LIBRE}:${u.uid}`, { ...base, posicion: b });
    anclaNueva.set(u.uid, { ...base, posicion: b });
    u.ancla = v3(b).map((x) => Math.round(x * 10000) / 10000) as Vec3;
  }
  const idDe = (u: GrafoVehiculo['uniones'][number], e: { punto: string }) => (e.punto === PUNTO_LIBRE ? `${PUNTO_LIBRE}:${u.uid}` : e.punto);
  const visitadas = new Set<Uid>([uid]);
  const corridas = new Map<Uid, Vector3>();
  for (const u of grafo.uniones) {
    const mio = u.a.pieza === uid ? u.a : u.b.pieza === uid ? u.b : null;
    if (!mio) continue;
    const otro = mio === u.a ? u.b : u.a;
    if (visitadas.has(otro.pieza)) continue;
    const a = antes.get(idDe(u, mio));
    const b = despues.get(idDe(u, mio));
    if (!a || !b) continue;
    const ancla = opciones.seguir ? puntoDe(grafo, def, otro) : undefined;
    const vecina = grafo.piezas.find((x) => x.uid === otro.pieza);
    const dv = vecina && def(vecina.tipo);
    const delta = opciones.seguir && ancla ? opciones.seguir(mio.punto, ancla, a, b, dv && vecina ? cajaParaChoque(dv, vecina) : null, otro.pieza) : b.posicion.clone().sub(a.posicion);
    if (delta.length() < 1e-6) continue;
    // Todo lo que cuelga de ese vecino, sin pasar por la pieza que cambió.
    const cola = [otro.pieza];
    visitadas.add(otro.pieza);
    while (cola.length) {
      const x = cola.pop()!;
      corridas.set(x, delta);
      for (const v of grafo.uniones) {
        const sig = v.a.pieza === x ? v.b.pieza : v.b.pieza === x ? v.a.pieza : null;
        if (sig && !visitadas.has(sig)) (visitadas.add(sig), cola.push(sig));
      }
    }
  }
  for (const p of g.piezas) {
    const dl = corridas.get(p.uid);
    if (dl) p.posicion = v3(new Vector3(...p.posicion).add(dl)).map((x) => Math.round(x * 10000) / 10000) as PiezaColocada['posicion'];
  }
  // El ancla de una unión en un punto libre entre dos piezas corridas juntas se corre con ellas.
  for (const u of g.uniones) {
    if (!u.ancla || anclaNueva.has(u.uid)) continue;
    const dl = corridas.get(u.a.punto === PUNTO_LIBRE ? u.a.pieza : u.b.pieza);
    if (dl && (u.a.punto === PUNTO_LIBRE || u.b.punto === PUNTO_LIBRE)) u.ancla = v3(new Vector3(...u.ancla).add(dl)).map((x) => Math.round(x * 10000) / 10000) as Vec3;
  }

  // La pieza que cambió y las que se corrieron no pueden meterse en otras.
  const tocadas = new Set<Uid>([uid, ...corridas.keys()]);
  for (const uidT of tocadas) {
    const p = g.piezas.find((x) => x.uid === uidT)!;
    const ignorar = new Set<Uid>(corridas.has(uidT) ? corridas.keys() : []);
    if (uidT === uid) for (const x of opciones.ignorarChoque ?? []) ignorar.add(x);
    if (chocaConAlguna(g, def, p, ignorar)) {
      return { ok: false, grafo: g, motivo: 'con esa forma choca con otra pieza', desplazadas: [...corridas.keys()], estiradas: 0 };
    }
  }
  const propia = (u: GrafoVehiculo['uniones'][number]) => !!opciones.seguir && (u.a.pieza === uid || u.b.pieza === uid);
  const estiradas = g.uniones.filter((u) => !propia(u) && distanciaUnion(grafo, def, u) <= TOLERANCIA_UNION_M && distanciaUnion(g, def, u) > TOLERANCIA_UNION_M).length;
  return { ok: true, grafo: g, desplazadas: [...corridas.keys()], estiradas };
}
