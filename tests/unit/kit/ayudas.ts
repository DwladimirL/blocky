// Ayudas de BL-T18-KIT: armar un kit pieza por pieza o por etapas con las mismas funciones que la pantalla, y comparar vehículos sin mirar el orden de sus listas.
import type { ComparacionKit, PiezaKit } from '../../../src/contratos/kit';
import { erroresDeComparacion } from '../../../src/contratos/kit';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { completarEtapa, crearComparador, KitAbierto, ponerPieza, type ResultadoPoner } from '../../../src/kits';
import { def } from '../motor-chico/ayudas';

export { catalogo, def } from '../motor-chico/ayudas';

/** Compara y comprueba que el resultado cumpla el contrato. */
export function comparar(referencia: GrafoVehiculo, armado: GrafoVehiculo): ComparacionKit {
  const { comparacion } = crearComparador(referencia, def).comparar(armado);
  const errores = erroresDeComparacion(comparacion, referencia, armado);
  if (errores.length) throw new Error(errores.join(' · '));
  return comparacion;
}

export const pieza = (c: ComparacionKit, uid: string): PiezaKit => c.etapas.flatMap((e) => e.piezas).find((p) => p.pieza === uid)!;
export const estados = (c: ComparacionKit): Record<string, string> => Object.fromEntries(c.etapas.flatMap((e) => e.piezas).map((p) => [p.pieza, p.estado]));
export const sinHacer = (c: ComparacionKit): string[] => Object.entries(estados(c)).filter(([, e]) => e !== 'hecha').map(([u]) => u);

export const bien = (r: ResultadoPoner): Extract<ResultadoPoner, { ok: true }> => {
  if (!r.ok) throw new Error(r.motivo);
  return r;
};
export const abrir = (referencia: GrafoVehiculo): KitAbierto => {
  const r = KitAbierto.abrir(referencia, def);
  if (!r.ok) throw new Error(r.motivo);
  return r.kit;
};

const vacioPara = (referencia: GrafoVehiculo): GrafoVehiculo => ({ ...grafoVacio(), nombre: referencia.nombre });
/** El kit armado tocando siempre la que sigue. */
export function piezaPorPieza(referencia: GrafoVehiculo): GrafoVehiculo {
  const kit = abrir(referencia);
  let g = vacioPara(referencia);
  for (let a = kit.avance(g); a.sigue; a = kit.avance(g)) g = bien(ponerPieza(kit.enCurso(g, null), def, a.sigue.pieza)).grafo;
  return g;
}
/** El kit armado con «Completar la etapa». */
export function porEtapas(referencia: GrafoVehiculo): GrafoVehiculo {
  const kit = abrir(referencia);
  let g = vacioPara(referencia);
  for (let a = kit.avance(g); a.etapa !== null; a = kit.avance(g)) g = bien(completarEtapa(kit.enCurso(g, null), def, a.etapa)).grafo;
  return g;
}

/** Un vehículo sin sus etapas y con sus listas en orden: dos iguales dan lo mismo aunque se armaran en otro orden. */
export function ordenado({ kit: _kit, ...g }: GrafoVehiculo): GrafoVehiculo {
  const porClave = <T,>(l: readonly T[]) => [...l].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  return { ...g, piezas: porClave(g.piezas), uniones: porClave(g.uniones), cables: porClave(g.cables), controles: porClave(g.controles) };
}

/** Un kit de 100 piezas con 40 en su segunda etapa: un piso de bloques de 10 × 6 y, encima, 30 bloques y 10 ruedas a los lados. Para medir el ritmo. */
export function kitGrande(): { referencia: GrafoVehiculo; armado: GrafoVehiculo } {
  const g = grafoVacio();
  g.nombre = 'Kit grande';
  const poner = (uid: string, tipo: string, posicion: [number, number, number]) => g.piezas.push({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true });
  const unir = (a: string, pa: string, b: string, pb: string) => g.uniones.push({ uid: `u-${a}-${b}`, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  for (let i = 0; i < 90; i++) {
    const [x, z, y] = [i % 6, Math.floor(i / 6) % 10, i < 60 ? 0 : 1];
    poner(`p${i}`, 'bloque', [x * 0.5, 0.25 + y * 0.5, z * 0.5]);
    if (y) unir(`p${i - 60}`, 'y+', `p${i}`, 'y-');
    else if (x) unir(`p${i - 1}`, 'x+', `p${i}`, 'x-');
    else if (z) unir(`p${i - 6}`, 'z+', `p${i}`, 'z-');
  }
  for (let i = 0; i < 10; i++) {
    poner(`r${i}`, 'rueda', [3, 0.25, i * 0.5]);
    g.uniones.push({ uid: `ur${i}`, tipo: 'fija', a: { pieza: `p${i * 6 + 5}`, punto: 'libre' }, b: { pieza: `r${i}`, punto: 'libre' }, ancla: [2.75, 0.25, i * 0.5] });
  }
  const uids = g.piezas.map((p) => p.uid);
  const [primera, segunda] = [uids.slice(0, 60), uids.slice(60)];
  const referencia: GrafoVehiculo = { ...g, kit: { etapas: [{ id: 'e1', nombre: 'El piso', piezas: primera }, { id: 'e2', nombre: 'Lo de encima', piezas: segunda }] } };
  const puesta = new Set(primera);
  const armado: GrafoVehiculo = { ...g, piezas: g.piezas.filter((p) => puesta.has(p.uid)), uniones: g.uniones.filter((u) => puesta.has(u.a.pieza) && puesta.has(u.b.pieza)) };
  return structuredClone({ referencia, armado });
}
