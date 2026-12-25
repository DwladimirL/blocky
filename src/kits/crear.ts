// Nodo `kit-etapas` (F18, D-159): convertir en kit lo que ya está armado. Un kit es el mismo vehículo con su lista de etapas; el de un conjunto lleva solo ese conjunto y se guarda en
// un plano aparte. Puro: no toca el grafo que recibe. Guardar y abrir la pantalla lo hacen `src/arranque/instrucciones.ts` y `src/arranque/planos.ts`.
import { etapasDe, MAX_ETAPAS_KIT } from '../contratos/kit';
import type { Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { subgrafoDe } from '../ensambles/guardar';
import { cajaVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { proponerEtapas } from './orden';

export type ResultadoConvertir = { ok: true; grafo: GrafoVehiculo } | { ok: false; motivo: string };

/** El vehículo con sus etapas: las que ya tenía, ajustadas a lo de ahora, o las que propone el juego. Pura. */
export function convertirEnKit(g: GrafoVehiculo, def: BuscarDef): ResultadoConvertir {
  if (!g.piezas.length) return { ok: false, motivo: 'No tiene piezas: no hay nada que armar.' };
  if (!g.piezas.some((p) => def(p.tipo))) return { ok: false, motivo: 'Ninguna de sus piezas está en el catálogo.' };
  const suyas = etapasDe(g);
  const etapas = suyas.length ? suyas : proponerEtapas(g, def);
  if (etapas.length > MAX_ETAPAS_KIT) return { ok: false, motivo: `Tiene demasiados conjuntos: un kit lleva hasta ${MAX_ETAPAS_KIT} etapas.` };
  return { ok: true, grafo: { ...structuredClone(g), kit: { etapas } } };
}

const limpio = (n: number): number => Math.round(n * 1e9) / 1e9 + 0;

/** El kit de un solo conjunto: sus piezas con sus uniones, cables, controles y reglas de adentro, apoyadas en el suelo del taller. Pura. */
export function kitDeConjunto(g: GrafoVehiculo, def: BuscarDef, conjunto: string, nombre: string): ResultadoConvertir {
  const piezas = g.piezas.filter((p) => p.conjunto === conjunto);
  if (!piezas.length) return { ok: false, motivo: 'Ese conjunto ya no tiene piezas.' };
  const caja = cajaVehiculo({ ...g, piezas }, def);
  // Solo se corre: ni se gira ni se lleva a la grilla, para que las medidas entre piezas sean las mismas. El redondeo a la milésima de micra quita el polvo de restar decimales.
  const [x, y, z] = [(caja.min.x + caja.max.x) / 2, caja.min.y, (caja.min.z + caja.max.z) / 2].map((n) => (Number.isFinite(n) ? n : 0)) as Vec3;
  return convertirEnKit(subgrafoDe(g, new Set(piezas.map((p) => p.uid)), nombre, (v) => [limpio(v[0] - x), limpio(v[1] - y), limpio(v[2] - z)]), def);
}
