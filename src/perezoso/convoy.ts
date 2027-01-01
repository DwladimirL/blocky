// El convoy de la prueba (F8 tanda 4, BL-T8-ENGANCHE), en el trozo del mundo desde F20: sin vía no hay convoy.
import type { Contexto } from '../arranque/contexto';
import type { EscenarioMundo } from '../contratos/mundo';
import { prepararVia, type ConvoyEnVia } from '../contratos/rieles';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { convoyEnFila, posicionInicial, type CreacionElegida } from '../rieles';
import { filaDePlano } from '../ui/convoy';
import { cajaVehiculo } from '../vehiculo/geometria';

/** El convoy de la prueba: la creación del taller adelante y las elegidas detrás, en fila desde la aparición proyectada a la vía. null sin nada elegido. */
export const convoyDePrueba = (ctx: Contexto) => (esc: EscenarioMundo, g: GrafoVehiculo): ConvoyEnVia | null => {
  const { def, pantallaConvoy } = ctx;
  const elegidas = pantallaConvoy.elegidasAhora.filter((e) => ctx.planosConvoy.has(e.plano));
  if (!esc.via || elegidas.length === 0) return null;
  const prep = prepararVia(esc.via);
  const caja = cajaVehiculo(g, def);
  const taller: CreacionElegida = { id: 'mi-creacion', plano: null, atrasM: caja.isEmpty() ? 0 : Math.max(0, -caja.min.z), adelanteM: caja.isEmpty() ? 0 : Math.max(0, caja.max.z) };
  const filas: CreacionElegida[] = [taller];
  for (const e of elegidas) {
    const f = filaDePlano(ctx.planosConvoy.get(e.plano)!, def);
    if (f.motivo) continue;
    filas.push({ id: e.id, plano: e.plano, atrasM: f.atrasM, adelanteM: f.adelanteM });
  }
  if (filas.length < 2) return null;
  const ap = esc.apariciones[0] ?? { posicion: [0, 0, 0] as [number, number, number], rumboGrados: 0 };
  // El tren entero tiene que caber detrás de la primera: se pide el inicio con el largo de todo el convoy hacia atrás.
  const largoAtras = filas.reduce((s, f, i) => s + (i === 0 ? f.atrasM : f.adelanteM + f.atrasM + 0.15), 0);
  const inicio = posicionInicial(prep, { cerca: ap.posicion, rumboGrados: ap.rumboGrados }, largoAtras, taller.adelanteM);
  return inicio ? convoyEnFila(prep, inicio, filas) : null;
};
