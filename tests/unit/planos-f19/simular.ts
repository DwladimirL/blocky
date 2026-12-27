// BL-T19-CONTRATOS (criterio 10 de F19): lo que se compara de un plano viejo, con las cifras de su hoja y una prueba corta como la de la app. Con este mismo archivo se midió
// `fijos/medidas.json` en el código de antes de F19 (`develop` c36294f).
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { def } from '../planos-f16/simular';
import { escenaMuda } from '../repeticion/ayudas';

export { def, existe } from '../planos-f16/simular';

const SEGUNDOS = 3;
const PASO_S = 1 / 60;
const redondo = (x: number, cifras: number): number => Number(x.toPrecision(cifras)) || 0;

/** Un cuerpo de la física: dónde quedó y cuánto se movió desde donde empezó, en m. */
export interface CuerpoMedido {
  posicion: number[];
  recorridoM: number;
}
export interface Medida {
  /** Las cifras de la hoja: el número, o null donde la pantalla dice «—». */
  hoja: Record<string, number | null>;
  cuerpos: CuerpoMedido[];
}

export function hojaDe(grafo: GrafoVehiculo): Medida['hoja'] {
  return Object.fromEntries(Object.entries(calcularHojaCarro(grafo, def)).map(([clave, c]) => [clave, typeof c.valor === 'number' ? redondo(c.valor, 9) : null]));
}

/** A fondo y con la dirección a medias durante 3 s, y frenando en el último medio; lo anclado al banco, en el banco. `enVivo`: con «Mecanismos en vivo» encendido. */
export function marcha(grafo: GrafoVehiculo, enVivo = false): CuerpoMedido[] {
  const s = new SesionPrueba(grafo, def, grafo.anclaBanco ? BANCO : SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true, mecanismosEnVivo: enVivo });
  const poses = () => Array.from({ length: s.sim.cantidadCuerpos }, (_, id) => ({ ...s.sim.poseInterpolada(id, 1)!.posicion }));
  const inicio = poses();
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  a.ejes.girar = 0.4;
  s.fijarAcciones(a);
  for (let i = 0; i < Math.round(SEGUNDOS / PASO_S); i++) {
    if (i === Math.round(2.5 / PASO_S)) {
      a.ejes.acelerar = 0;
      a.botones.frenar = true;
      s.fijarAcciones(a);
    }
    s.avanzar(PASO_S);
  }
  const fin = poses();
  s.salir();
  return fin.map((p, i) => {
    const o = inicio[i]!;
    return { posicion: [p.x, p.y, p.z].map((x) => Math.round(x * 1e5) / 1e5 || 0), recorridoM: Math.round(Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) * 1e5) / 1e5 };
  });
}

export const medir = (grafo: GrafoVehiculo, enVivo = false): Medida => ({ hoja: hojaDe(grafo), cuerpos: marcha(grafo, enVivo) });
