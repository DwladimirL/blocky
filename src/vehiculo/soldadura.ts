// Soldar (weld / compound merge): varias piezas de estructura unidas fijas pasan a ser una sola pieza para el editor
// (se eligen, giran y quitan juntas) y para la física (un cuerpo con un collider convexo por pieza, y una unión que no se rompe).
//
// Representación: cada pieza soldada lleva el mismo `soldadura` (id del grupo) en su `PiezaColocada`. El campo no está
// en `src/contratos/vehiculo.ts` todavía: se declara aquí como extensión, viaja en el JSON del plano y se pide
// en la entrega como cambio de contrato (`soldadura?: string` en `PiezaColocada`). Un plano sin él sigue cargando.
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import type { BuscarDef } from './geometria';
import { masaKg, volumenM3 } from './geometria';

export type PiezaConSoldadura = PiezaColocada & { soldadura?: string };

export function grupoDe(p: PiezaColocada): string | undefined {
  return (p as PiezaConSoldadura).soldadura;
}

/** Grupos soldados con al menos dos piezas: id del grupo → uids de sus piezas. */
export function gruposSoldados(grafo: GrafoVehiculo): Map<string, Uid[]> {
  const m = new Map<string, Uid[]>();
  for (const p of grafo.piezas) {
    const g = grupoDe(p);
    if (g) m.set(g, [...(m.get(g) ?? []), p.uid]);
  }
  for (const [g, uids] of m) if (uids.length < 2) m.delete(g);
  return m;
}

/** Las piezas que se mueven juntas con esta: su grupo soldado, o ella sola. */
export function miembrosDe(grafo: GrafoVehiculo, uid: Uid): Uid[] {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const g = p && grupoDe(p);
  if (!g) return p ? [uid] : [];
  const todos = gruposSoldados(grafo).get(g);
  return todos ?? [uid];
}

export function estaSoldada(grafo: GrafoVehiculo, uid: Uid): boolean {
  return miembrosDe(grafo, uid).length > 1;
}

export type EvaluacionSoldadura =
  | { ok: true; piezas: Uid[]; uniones: Union[] }
  | { ok: false; motivo: string };

/** Amplía la elección con los demás miembros de los grupos ya soldados que toca. */
export function ampliarConGrupos(grafo: GrafoVehiculo, uids: Uid[]): Uid[] {
  const r = new Set<Uid>();
  for (const u of uids) for (const m of miembrosDe(grafo, u)) r.add(m);
  return [...r];
}

/**
 * ¿Se pueden soldar estas piezas? Hacen falta dos o más, todas de estructura, y que estén unidas entre sí
 * por uniones fijas (una bisagra no se suelda: se perdería el giro).
 */
export function evaluarSoldadura(grafo: GrafoVehiculo, def: BuscarDef, uids: Uid[]): EvaluacionSoldadura {
  const piezas = ampliarConGrupos(grafo, uids);
  if (piezas.length < 2) return { ok: false, motivo: 'elige dos o más piezas de estructura' };
  for (const uid of piezas) {
    const p = grafo.piezas.find((x) => x.uid === uid);
    const d = p && def(p.tipo);
    if (!d || d.categoria !== 'estructura') return { ok: false, motivo: `${d?.nombre ?? 'esa pieza'} no es de estructura: solo se sueldan bloques de estructura` };
  }
  const conjunto = new Set(piezas);
  const internas = grafo.uniones.filter((u) => conjunto.has(u.a.pieza) && conjunto.has(u.b.pieza));
  if (internas.some((u) => u.tipo === 'bisagra')) return { ok: false, motivo: 'una bisagra no se puede soldar: perdería el giro' };
  // Conexión por uniones fijas dentro de la elección.
  const vecinos = new Map<Uid, Uid[]>(piezas.map((u) => [u, []]));
  for (const u of internas) {
    vecinos.get(u.a.pieza)!.push(u.b.pieza);
    vecinos.get(u.b.pieza)!.push(u.a.pieza);
  }
  const vistos = new Set<Uid>([piezas[0]!]);
  const cola = [piezas[0]!];
  while (cola.length) for (const y of vecinos.get(cola.pop()!) ?? []) if (!vistos.has(y)) (vistos.add(y), cola.push(y));
  if (vistos.size !== piezas.length) return { ok: false, motivo: 'las piezas elegidas no están todas unidas con unión fija' };
  return { ok: true, piezas, uniones: internas };
}

function nuevoGrupo(grafo: GrafoVehiculo): string {
  const usados = new Set(grafo.piezas.map(grupoDe).filter(Boolean));
  let n = 1;
  while (usados.has(`s${n}`)) n++;
  return `s${n}`;
}

/** Suelda las piezas en una copia del grafo. Si no se puede, devuelve el motivo. */
export function soldar(grafo: GrafoVehiculo, def: BuscarDef, uids: Uid[]): { ok: true; grafo: GrafoVehiculo; grupo: string; piezas: Uid[] } | { ok: false; motivo: string } {
  const ev = evaluarSoldadura(grafo, def, uids);
  if (!ev.ok) return ev;
  const g = structuredClone(grafo);
  const grupo = nuevoGrupo(g);
  const conjunto = new Set(ev.piezas);
  for (const p of g.piezas) if (conjunto.has(p.uid)) (p as PiezaConSoldadura).soldadura = grupo;
  return { ok: true, grafo: g, grupo, piezas: ev.piezas };
}

/** Separa un grupo soldado: las piezas siguen unidas por sus uniones fijas, sin la fusión. */
export function desoldar(grafo: GrafoVehiculo, uid: Uid): { ok: true; grafo: GrafoVehiculo; piezas: Uid[] } | { ok: false; motivo: string } {
  const miembros = miembrosDe(grafo, uid);
  if (miembros.length < 2) return { ok: false, motivo: 'esa pieza no está soldada' };
  const g = structuredClone(grafo);
  const conjunto = new Set(miembros);
  for (const p of g.piezas) if (conjunto.has(p.uid)) delete (p as PiezaConSoldadura).soldadura;
  return { ok: true, grafo: g, piezas: miembros };
}

export interface ResumenSoldadura {
  piezas: number;
  masaKg: number;
  volumenM3: number;
  /** Centro de masa del conjunto en el marco del vehículo, en m. */
  centroMasa: Vec3;
}

/** Lo que se funde: cuántas piezas, su masa, su volumen y su centro de masa (la masa de la unión es la suma de las partes). */
export function resumenDe(grafo: GrafoVehiculo, def: BuscarDef, uids: Uid[]): ResumenSoldadura {
  let masa = 0;
  let volumen = 0;
  const c: Vec3 = [0, 0, 0];
  let n = 0;
  for (const uid of uids) {
    const p = grafo.piezas.find((x) => x.uid === uid);
    const d = p && def(p.tipo);
    if (!p || !d) continue;
    const m = masaKg(d, p);
    masa += m;
    volumen += volumenM3(d, p);
    for (let i = 0; i < 3; i++) c[i]! += p.posicion[i]! * m;
    n++;
  }
  return { piezas: n, masaKg: masa, volumenM3: volumen, centroMasa: masa > 0 ? [c[0]! / masa, c[1]! / masa, c[2]! / masa] : [0, 0, 0] };
}
