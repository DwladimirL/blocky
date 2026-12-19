// Nombres de los pasos del historial (BL-MJ-22). Las operaciones con nombre propio lo dan ellas; un grafo ya calculado (`aplicarCambio`: forma, giro,
// soldadura, pegar, moldear…) recibe uno por lo que cambió entre antes y después. Nunca vacío. Puro.
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';

/** «1 pieza», «2 piezas». */
export function cuenta(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

const igual = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Los campos de una pieza que son su forma (moldear, esculpir, escalar). */
const CAMPOS_FORMA = ['parametros', 'esculpido', 'malla'] as const;

function cambioDePieza(a: PiezaColocada, b: PiezaColocada): Set<string> {
  const r = new Set<string>();
  if (a === b) return r;
  if (!igual(a.posicion, b.posicion)) r.add('mover');
  if (!igual(a.rotacion, b.rotacion)) r.add('girar');
  const ra = a as unknown as Record<string, unknown>;
  const rb = b as unknown as Record<string, unknown>;
  for (const c of CAMPOS_FORMA) if (ra[c] !== rb[c] && !igual(ra[c], rb[c])) r.add('forma');
  if (a.soldadura !== b.soldadura) r.add('soldar');
  if (a.material !== b.material) r.add('material');
  if (a.nombre !== b.nombre) r.add('nombre');
  const resto = new Set([...Object.keys(ra), ...Object.keys(rb)]);
  for (const c of ['uid', 'posicion', 'rotacion', 'enGrilla', ...CAMPOS_FORMA, 'soldadura', 'material', 'nombre']) resto.delete(c);
  for (const c of resto) if (ra[c] !== rb[c] && !igual(ra[c], rb[c])) r.add('ajuste');
  return r;
}

/**
 * El nombre de un cambio del vehículo leído de lo que cambió: «Añadir 2 piezas», «Borrar pieza», «Mover 3 piezas», «Girar pieza», «Moldear pieza»,
 * «Soldar 2 piezas», «Unir», «Separar», «Cablear», «Cambiar reglas»… Si no reconoce nada, «Cambiar vehículo».
 */
export function nombreCambioGrafo(antes: Readonly<GrafoVehiculo>, despues: Readonly<GrafoVehiculo>): string {
  const ia = new Map(antes.piezas.map((p) => [p.uid, p]));
  const id = new Map(despues.piezas.map((p) => [p.uid, p]));
  const nuevas = despues.piezas.filter((p) => !ia.has(p.uid)).length;
  const fuera = antes.piezas.filter((p) => !id.has(p.uid)).length;
  if (nuevas && !fuera) return nuevas === 1 ? 'Añadir pieza' : `Añadir ${cuenta(nuevas, 'pieza', 'piezas')}`;
  if (fuera && !nuevas) return fuera === 1 ? 'Borrar pieza' : `Borrar ${cuenta(fuera, 'pieza', 'piezas')}`;
  if (fuera && nuevas) return 'Cambiar piezas';
  const tipos = new Map<string, number>();
  for (const b of despues.piezas) {
    const a = ia.get(b.uid);
    if (!a) continue;
    for (const t of cambioDePieza(a, b)) tipos.set(t, (tipos.get(t) ?? 0) + 1);
  }
  const n = (t: string) => tipos.get(t) ?? 0;
  const conPiezas = (verbo: string, k: number) => (k === 1 ? `${verbo} pieza` : `${verbo} ${cuenta(k, 'pieza', 'piezas')}`);
  if (n('forma')) return conPiezas('Moldear', n('forma'));
  if (n('soldar')) return conPiezas(despues.piezas.some((p) => p.soldadura && ia.get(p.uid)?.soldadura !== p.soldadura) ? 'Soldar' : 'Separar', n('soldar'));
  // Girar un grupo mueve sus centros: si algo giró, el paso es un giro.
  if (n('girar')) return conPiezas('Girar', Math.max(n('girar'), n('mover')));
  if (n('mover')) return conPiezas('Mover', n('mover'));
  if (n('material')) return conPiezas('Cambiar material de', n('material')).replace('de pieza', 'de la pieza');
  if (n('nombre')) return 'Nombrar pieza';
  if (n('ajuste')) return conPiezas('Ajustar', n('ajuste'));
  const ua = antes.uniones.length;
  const ud = despues.uniones.length;
  if (ud > ua) return ud - ua === 1 ? 'Unir' : `Unir ${cuenta(ud - ua, 'vez', 'veces')}`;
  if (ud < ua) return 'Separar';
  if (!igual(antes.uniones, despues.uniones)) return 'Cambiar unión';
  if (despues.cables.length > antes.cables.length) return 'Cablear';
  if (despues.cables.length < antes.cables.length) return 'Quitar cable';
  if (!igual(antes.controles, despues.controles)) return 'Asignar control';
  if (!igual(antes.logica, despues.logica)) return 'Cambiar reglas';
  if (antes.anclaBanco !== despues.anclaBanco) return despues.anclaBanco ? 'Anclar al banco' : 'Soltar del banco';
  if (antes.nombre !== despues.nombre) return 'Renombrar vehículo';
  return 'Cambiar vehículo';
}

/** «Mover 0,5 m», «Extruir 100 mm»: una medida con coma decimal y su unidad, para un nombre de paso. */
export function conMedida(verbo: string, valor: number, unidad: string): string {
  const v = Math.round(valor * 100) / 100;
  return `${verbo} ${String(v).replace('.', ',')} ${unidad}`;
}
