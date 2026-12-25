// BL-T11-T3-CIERRE: la «huella» de un plano sin malla (masa, volumen, cajas, hoja y 60 pasos de física) para comprobar que da lo mismo que antes del cierre.
import { cargarCatalogo } from '../../../src/catalogo';
import { esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { calcularHoja } from '../../../src/stats/calculo';
import { cajaOrientada, cajaPieza, colliderEscalado, masaKg, volumenM3 } from '../../../src/vehiculo/geometria';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

export const CAT = cargarCatalogo(CATALOGO_EJEMPLO);

/** El carro de ejemplo con un Bloque esculpido con un hueco pasante (sin malla) encima. */
/** Lo que une `x1` al carro: suelta no contaría en la hoja (D-165). */
export const UNION_X1: Union = { uid: 'ux1', tipo: 'fija', a: { pieza: CARRO_EJEMPLO.piezas[0]!.uid, punto: 'y+' }, b: { pieza: 'x1', punto: 'y-' } };

export function carroConEsculpida(): GrafoVehiculo {
  const bloque = CAT.obtener('bloque')!;
  const e = { ...esculpidoInicial(bloque), huecos: [{ id: 'h1', tipo: 'caja' as const, posicion: [0, 0, 0] as [number, number, number], medidas: [0.2, 0.2, 0.54] as [number, number, number] }] };
  const extra: PiezaColocada = { uid: 'x1', tipo: 'bloque', posicion: [0, 1.5, 0], rotacion: [0, 90, 0], enGrilla: true, esculpido: e };
  return { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, extra] };
}

export function huella(grafo: GrafoVehiculo): unknown {
  const def = CAT.obtener;
  const piezas = grafo.piezas.map((p) => {
    const d = def(p.tipo)!;
    const c = cajaPieza(d, p);
    const o = cajaOrientada(d, p);
    return {
      uid: p.uid,
      masa: r4(masaKg(d, p)),
      volumen: r4(volumenM3(d, p)),
      caja: [c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z].map(r4),
      centro: [o.centro.x, o.centro.y, o.centro.z].map(r4),
      collider: JSON.stringify(colliderEscalado(d, p)),
    };
  });
  // La huella se tomó cuando la hoja contaba lo suelto: la hoja se compara con `x1` unida, y la física con el plano tal como era.
  const unida = grafo.piezas.some((p) => p.uid === 'x1') ? { ...grafo, uniones: [...grafo.uniones, UNION_X1] } : grafo;
  const hoja = calcularHoja(unida, def);
  const sim = new SimulacionVehiculo(grafo, def, ESCENARIO_EJEMPLO);
  let carga = cargasIniciales(grafo, def);
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  let ultimo: ReturnType<SimulacionVehiculo['avanzar']> | null = null;
  for (let i = 0; i < 60; i++) {
    const o = generarOrdenes(a, grafo, def, i);
    const r = repartirEnergia(grafo, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    ultimo = sim.avanzar(o, r.reparto);
  }
  sim.liberar();
  return {
    piezas,
    masaHoja: r4(hoja.masa.valor ?? -1),
    centroMasaAltura: r4(hoja.centroMasaAltura.valor ?? -1),
    cuerpos: ultimo!.estado.cuerpos.map((c) => ({ piezas: c.piezas, pos: c.posicion.map((x) => Math.round(x * 1e3) / 1e3) })),
  };
}
