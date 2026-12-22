// BL-T16-CONTRATOS (criterio 11 de F16): prueba un vehículo unos segundos como la app (F12 y F13 encendidas) y dice dónde quedó cada cuerpo. Con este mismo
// archivo se midió `fijos/marcha.json` en el código de antes de F16 (`develop` ccc8018).
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { escenaMuda } from '../repeticion/ayudas';

export const def = cargarCatalogo(CATALOGO_F13).obtener;
export const existe = (tipo: string): boolean => def(tipo) !== undefined;

export const SEGUNDOS = 3;
const PASO_S = 1 / 60;

/** A fondo y con la dirección a medias durante `SEGUNDOS`; lo anclado al banco se prueba en el banco. Las posiciones salen en m, en el orden de los cuerpos. */
export function marcha(grafo: GrafoVehiculo): { cuerpos: number; posiciones: number[][] } {
  const s = new SesionPrueba(grafo, def, grafo.anclaBanco ? BANCO : SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  a.ejes.girar = 0.4;
  s.fijarAcciones(a);
  for (let i = 0; i < Math.round(SEGUNDOS / PASO_S); i++) s.avanzar(PASO_S);
  const posiciones = Array.from({ length: s.sim.cantidadCuerpos }, (_, id) => {
    const p = s.sim.poseInterpolada(id, 1)!.posicion;
    return [p.x, p.y, p.z].map((x) => Math.round(x * 1e4) / 1e4 || 0);
  });
  const cuerpos = s.sim.cantidadCuerpos;
  s.salir();
  return { cuerpos, posiciones };
}
