// Nodo `mecanismos-vivos` (F19, D-178, BL-T19-VIVOS): lo que el taller y la prueba dicen de las articulaciones hechas a mano: cuál se mueve al manejar, cuál va rígida y por qué, y cuáles
// de un plano de antes se pueden soltar. El reparto es el mismo que hace la física (`repartirVivas`). Puro.
import type { Uid } from '../../contratos/comunes';
import { puedeSerViva } from '../../contratos/transmision';
import type { GrafoVehiculo, Union } from '../../contratos/vehiculo';
import { MAX_VIVAS, type RazonRigida } from '../../contratos/vivos';
import { esUnionDeMecanismo } from '../../fisica/puras';
import { esBisagraDeRueda } from '../../fisica/ruedas';
import { repartirVivas, type RepartoConPiezas } from '../../fisica/vivos';
import { unionesDelMotor } from '../../manejo/motor-armado';
import { unionesDeCajas } from '../../transmision/caja-armada';
import type { BuscarDef } from '../../vehiculo/geometria';
import { motoresArmados } from '../../vehiculo/reconocer-mecanismos';
import { conArticulo, esFemenino, nombreCortoDe } from '../conectores/nombres';
import { NOMBRE_UNION } from '../unir';

type Vista = Readonly<GrafoVehiculo>;

/** Lo que impide que se mueva aunque el jugador la suelte. */
export type RazonDeForma = Exclude<RazonRigida, 'elegida' | 'de-antes' | 'se-abrio'>;

const DE_FORMA: ReadonlySet<RazonRigida> = new Set<RazonRigida>(['rueda', 'formula', 'banco', 'tope']);

const memoReparto = new WeakMap<object, RepartoConPiezas>();
/** El reparto de este vehículo tal como está. El grafo del modelo es otro objeto en cada cambio: se calcula una vez. */
export function repartoDe(g: Vista, def: BuscarDef): RepartoConPiezas {
  let r = memoReparto.get(g);
  if (!r) {
    r = repartirVivas(g, def, new Set([...motoresArmados(g, def).flatMap((m) => unionesDelMotor(g, m)), ...unionesDeCajas(g as GrafoVehiculo, def)]));
    memoReparto.set(g, r);
  }
  return r;
}

const sueltas = (g: Vista, uids: ReadonlySet<Uid>): GrafoVehiculo => ({ ...g, uniones: g.uniones.map((u) => (uids.has(u.uid) ? { ...u, viva: true as const } : u)) });

const memoSoltar = new WeakMap<object, Uid[]>();
/** Las articulaciones de un plano de antes que se moverían si se sueltan todas. Las que no aguantarían no salen: soltarlas no cambia nada. */
export function porSoltar(g: Vista, def: BuscarDef): Uid[] {
  let r = memoSoltar.get(g);
  if (!r) {
    const quietas = new Set(repartoDe(g, def).rigidas.filter((x) => x.razon === 'elegida' || x.razon === 'de-antes').map((x) => x.union));
    r = [];
    if (quietas.size) {
      const { vivas } = repartoDe(sueltas(g, quietas), def);
      r = [...quietas].filter((uid) => vivas.has(uid));
    }
    memoSoltar.set(g, r);
  }
  return r;
}

/** ¿Hay que preguntar por los mecanismos al abrirlo? Solo si nadie decidió y soltar cambia algo (D-178). */
export const esDeAntes = (g: Vista, def: BuscarDef): boolean => !g.vivasDecididas && porSoltar(g, def).length > 0;

/** Cómo van al manejar las articulaciones de lo elegido. */
export interface EstadoRigidez {
  uniones: readonly Union[];
  /** Ninguna se mueve. */
  rigida: boolean;
  /** Por qué va rígida; null si alguna se mueve. */
  razon: RazonRigida | null;
  /** Las que el jugador puede cambiar. Vacío: el interruptor va apagado con su motivo. */
  cambiables: readonly Uid[];
}

/** El estado de lo elegido, o null si no se une con ninguna articulación. */
export function rigidezDe(g: Vista, def: BuscarDef, piezas: readonly Uid[]): EstadoRigidez | null {
  const r = repartoDe(g, def);
  if (!r.cuelga.size) return null;
  const uniones = g.uniones.filter((u) => r.cuelga.has(u.uid) && piezas.includes(u.a.pieza) !== piezas.includes(u.b.pieza));
  if (!uniones.length) return null;
  const razones = new Map(r.rigidas.map((x) => [x.union, x.razon]));
  const quietas = new Set(uniones.filter((u) => razones.get(u.uid) === 'elegida' || razones.get(u.uid) === 'de-antes').map((u) => u.uid));
  // Con una quieta no basta la razón de hoy: si soltarla no la mueve, lo que cuenta es lo que lo impide.
  if (quietas.size) for (const x of repartoDe(sueltas(g, quietas), def).rigidas) if (quietas.has(x.union)) razones.set(x.union, x.razon);
  const rigida = uniones.every((u) => razones.has(u.uid));
  const cambiables = uniones.filter((u) => !DE_FORMA.has(razones.get(u.uid)!)).map((u) => u.uid);
  const manda = uniones.find((u) => cambiables.includes(u.uid)) ?? uniones[0]!;
  return { uniones, rigida, razon: rigida ? razones.get(manda.uid)! : null, cambiables };
}

/** Por qué va rígida, en palabras del jugador (`MecanismosVivos.md`, «Elegir»). `elegida` no necesita más que su línea. */
export const TEXTO_RIGIDA: Record<RazonDeForma | 'de-antes', string> = {
  rueda: 'Va rígida al manejar: carga el carro sin resorte. Ponle un pistón o una bisagra con motor.',
  formula: 'Va rígida: el motor o la caja que armaste se mueve por cálculo.',
  banco: 'Va rígida: los engranajes se prueban en el banco.',
  tope: `Va rígida: ya hay ${MAX_VIVAS} que se mueven.`,
  'de-antes': 'Va rígida: el plano es de antes.',
};
export const textoRigida = (razon: RazonRigida | null): string | null => (razon === null || razon === 'elegida' || razon === 'se-abrio' ? null : TEXTO_RIGIDA[razon]);

/** El motivo en el contrato visual (`data-rigida-motivo`). */
export const datoMotivo = (razon: RazonRigida): string => (razon === 'rueda' ? 'carga-sin-resorte' : razon);

/** «con bisagra al Chasis · se mueve al manejar». */
export function lineaRigidez(g: Vista, def: BuscarDef, piezas: readonly Uid[], e: EstadoRigidez): string {
  const como = e.rigida ? 'rígida al manejar' : 'se mueve al manejar';
  if (e.uniones.length > 1) return `${e.uniones.length} uniones móviles · ${como}`;
  const u = e.uniones[0]!;
  const otra = conArticulo(nombreCortoDe(g as GrafoVehiculo, def, piezas.includes(u.a.pieza) ? u.b.pieza : u.a.pieza));
  return `con ${NOMBRE_UNION[u.tipo]} ${otra.startsWith('el ') ? `al ${otra.slice(3)}` : `a ${otra}`} · ${como}`;
}

/** Dónde se mueve una unión recién hecha, para la ayuda y el aviso de «Unir». */
export function dondeSeMueve(g: Vista, def: BuscarDef, uid: Uid): string {
  const u = g.uniones.find((x) => x.uid === uid);
  // BL-VR-7: la bisagra de una rueda gira como rueda también al probar el vehículo.
  if (u && esBisagraDeRueda(u, g as GrafoVehiculo, def)) return 'Gira como rueda también al probar el vehículo.';
  const r = repartoDe(g, def);
  if (r.vivas.has(uid)) return 'Se mueve en el banco y al manejar.';
  const razon = r.rigidas.find((x) => x.union === uid)?.razon;
  return razon ? `Se mueve en el banco. ${textoRigida(razon) ?? 'Al manejar va rígida.'}` : 'Se mueve en el banco.';
}

const cuantas = (g: Vista, uids: readonly Uid[]): { n: number; nombre: string } => {
  const tipos = new Set(g.uniones.filter((u) => uids.includes(u.uid)).map((u) => u.tipo));
  const n = uids.length;
  const tipo = tipos.size === 1 ? NOMBRE_UNION[[...tipos][0]!] : 'unión móvil';
  return { n, nombre: n === 1 ? tipo : tipo === 'unión móvil' ? 'uniones móviles' : `${tipo}s` };
};

/** Lo que pregunta un plano de antes. */
export function textoPlanoDeAntes(g: Vista, uids: readonly Uid[]): string {
  const { n, nombre } = cuantas(g, uids);
  return n === 1 ? `Su ${nombre} va rígida al manejar. ¿La soltamos? El carro puede andar distinto.` : `Sus ${n} ${nombre} van rígidas al manejar. ¿Las soltamos? El carro puede andar distinto.`;
}
export function textoSoltados(g: Vista, uids: readonly Uid[]): string {
  const { n, nombre } = cuantas(g, uids);
  return `${n} ${nombre} se ${n === 1 ? 'mueve' : 'mueven'} ya al manejar · se puede deshacer`;
}

/** «El Cajón quedó rígido.» y su porqué, cuando una se abre de más en la prueba. */
export function textoQuedoRigida(g: Vista, def: BuscarDef, union: Uid, pieza: Uid): { titulo: string; texto: string } {
  const nombre = nombreCortoDe(g as GrafoVehiculo, def, pieza);
  const u = g.uniones.find((x) => x.uid === union);
  const o = esFemenino(nombre) ? 'a' : 'o';
  const art = conArticulo(nombre);
  return {
    titulo: `${art.charAt(0).toUpperCase()}${art.slice(1)} quedó rígid${o}.`,
    texto: `Su ${u ? NOMBRE_UNION[u.tipo] : 'unión'} se abrió más de 25 cm. Sigue unid${o}, pero ya no se mueve en esta prueba.`,
  };
}

/** Las uniones que nacen ahora entre piezas que ya estaban, o entre una nueva y una de antes, se mueven al manejar. Lo que un conjunto trae unido por dentro llega como se guardó. */
export function conVivasNuevas(antes: Vista, despues: GrafoVehiculo, def: BuscarDef): GrafoVehiculo {
  const [uniones, piezas] = [new Set(antes.uniones.map((u) => u.uid)), new Set(antes.piezas.map((p) => p.uid))];
  const nace = (u: Union) => !uniones.has(u.uid) && (piezas.has(u.a.pieza) || piezas.has(u.b.pieza)) && !u.viva && puedeSerViva(u) && esUnionDeMecanismo(u, despues, def);
  return despues.uniones.some(nace) ? { ...despues, uniones: despues.uniones.map((u) => (nace(u) ? { ...u, viva: true as const } : u)) } : despues;
}
