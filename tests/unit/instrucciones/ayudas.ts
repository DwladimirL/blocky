// Ayudas de BL-T18-INSTRUCCIONES: los vehículos de las pruebas y lo que tiene que cumplir cualquier lista de etapas.
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vehiculo';
import { LOCOMOTORA_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { etapasDe, type EtapaKit } from '../../../src/contratos/kit';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { convertirEnKit, vecinasDe } from '../../../src/kits';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { def, kitGrande } from '../kit/ayudas';

export { def } from '../kit/ayudas';

const sinEtapas = ({ kit: _, ...g }: GrafoVehiculo): GrafoVehiculo => structuredClone(g);

export const motor = (): GrafoVehiculo => sinEtapas(kitDeFabrica('kit-motor')!.crear());
export const carro = (): GrafoVehiculo => sinEtapas(CARRO_EJEMPLO);
export const locomotora = (): GrafoVehiculo => sinEtapas(LOCOMOTORA_EJEMPLO);
export const grande = (): GrafoVehiculo => sinEtapas(kitGrande().referencia);

/** Uno propio: el carro con el motor chico, que es un conjunto, montado sobre un bloque, y un bloque que cuelga de la culata. */
export function carroConMotor(): GrafoVehiculo {
  const g = carro();
  const m = motor();
  const uid = (u: string) => `x${u}`;
  // Sobre el bloque b1 del carro (su cara de arriba está a 0,5 m).
  const b1 = g.piezas.find((p) => p.uid === 'b1')!;
  const [dx, dy, dz] = [b1.posicion[0], b1.posicion[1] + 0.25, b1.posicion[2]];
  const mover = (v: [number, number, number]): [number, number, number] => [v[0] + dx, v[1] + dy, v[2] + dz];
  g.piezas.push(...m.piezas.map((p) => ({ ...p, uid: uid(p.uid), posicion: mover(p.posicion) })));
  g.uniones.push(...m.uniones.map((u) => ({ ...u, uid: uid(u.uid), a: { ...u.a, pieza: uid(u.a.pieza) }, b: { ...u.b, pieza: uid(u.b.pieza) }, ...(u.ancla ? { ancla: mover(u.ancla) } : {}) })));
  g.uniones.push({ uid: 'xb', tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: 'xt1', punto: 'y-' } });
  g.cables.push(...m.cables.map((c) => ({ uid: uid(c.uid), desde: uid(c.desde), hasta: uid(c.hasta) })));
  g.controles.push(...m.controles.map((c) => ({ ...c, pieza: uid(c.pieza) })));
  g.conjuntos = m.conjuntos!.map((c) => ({ ...c, nombre: 'Motor de mi carro', posicion: mover(c.posicion) }));
  g.piezas.push({ uid: 'techo', tipo: 'bloque', posicion: mover([0, 1, 0]), rotacion: [0, 0, 0], enGrilla: false });
  g.uniones.push({ uid: 'xt', tipo: 'fija', a: { pieza: 'xm5', punto: 'libre' }, b: { pieza: 'techo', punto: 'libre' }, ancla: mover([0, 0.6, 0]) });
  g.nombre = 'Carro con motor';
  return g;
}

export const VEHICULOS: [string, () => GrafoVehiculo][] = [['motor', motor], ['carro', carro], ['locomotora', locomotora], ['100 piezas', grande], ['carro con un conjunto', carroConMotor]];

export const enKit = (g: GrafoVehiculo): GrafoVehiculo => {
  const r = convertirEnKit(g, def);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
};

/** Lo que no cuadra en unas etapas: piezas que faltan o sobran, un conjunto mezclado, una etapa vacía, ids repetidos o algo que `etapasDe` cambiaría. */
export function errores(g: GrafoVehiculo, etapas: readonly EtapaKit[]): string[] {
  const r: string[] = [];
  const uids = etapas.flatMap((e) => e.piezas);
  if ([...uids].sort().join() !== g.piezas.map((p) => p.uid).sort().join()) r.push('no están todas las piezas, una vez cada una');
  if (new Set(etapas.map((e) => e.id)).size !== etapas.length) r.push('hay ids repetidos');
  const conjunto = new Map(g.piezas.map((p) => [p.uid, p.conjunto ?? null]));
  for (const e of etapas) {
    if (!e.piezas.length) r.push(`«${e.nombre}» está vacía`);
    if (new Set(e.piezas.map((u) => conjunto.get(u))).size > 1) r.push(`«${e.nombre}» mezcla un conjunto`);
  }
  if (JSON.stringify(etapasDe({ ...g, kit: { etapas: [...etapas] } })) !== JSON.stringify(etapas)) r.push('al leerlas cambian');
  return r;
}

/** Las piezas que tienen vecinas y llegan sin ninguna puesta. La primera de cada parte unida no cuenta: por algo se empieza. */
export function sinVecinaPuesta(g: GrafoVehiculo, etapas: readonly EtapaKit[]): string[] {
  const vecinas = vecinasDe(g);
  const puestas = new Set<string>();
  const empezada = new Set<string>();
  const parteDe = (u: string): string => {
    const vistas = new Set([u]);
    for (const x of vistas) for (const v of vecinas.get(x)!) vistas.add(v);
    return [...vistas].sort()[0]!;
  };
  const r: string[] = [];
  for (const u of etapas.flatMap((e) => e.piezas)) {
    const parte = parteDe(u);
    if (empezada.has(parte) && ![...vecinas.get(u)!].some((v) => puestas.has(v))) r.push(u);
    empezada.add(parte);
    puestas.add(u);
  }
  return r;
}
