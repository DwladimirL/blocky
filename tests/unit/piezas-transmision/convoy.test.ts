// F19 (BL-T19-PIEZAS con BL-T19-FUERZA): una locomotora con las cuatro piezas de verdad, puestas como en el taller, arranca y tira de un vagón; sus giros viajan en la copia del convoy.
import { beforeAll, describe, expect, it } from 'vitest';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { CONVOY_EJEMPLO, ESCENARIO_CONVOY_EJEMPLO, PLANOS_CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { accionesVacias } from '../../../src/contratos/entrada';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { def, llega } from './ayudas';

const DT = 1 / 60;
beforeAll(() => iniciarRapier());

/** El chasis de escalera eléctrico, del ancho de un vagón y con ruedas de tren, y las cuatro piezas puestas con «Poner lo que falta». */
function locomotora(): GrafoVehiculo {
  const g = chasisDeEscalera('motor-electrico');
  const piezas = g.piezas.map((p) => {
    if (p.tipo === 'bloque') return { ...p, parametros: { escala: [2, 0.4, 2] as [number, number, number], ahusado: 0, densidadKgM3: 900 } };
    return p.tipo === 'rueda' ? { ...p, tipo: 'rueda-tren', posicion: [0.625 * Math.sign(p.posicion[0]), p.posicion[1], p.posicion[2]] as [number, number, number] } : p;
  });
  return ponerLoQueFalta({ ...g, piezas, controles: g.controles.filter((c) => c.accion !== 'girar') }, def, 'm1', true).grafo;
}

describe('convoy', () => {
  it('la locomotora con las piezas del taller tira de sus vagones', () => {
    const loco = locomotora();
    expect(llega(loco)).toBe(true);
    // Es 1,4 m más larga que la de ejemplo: su centro va más adelante para que el primer vagón quede a la misma distancia.
    const convoy = { ...CONVOY_EJEMPLO, creaciones: CONVOY_EJEMPLO.creaciones.map((c, i) => (i === 0 ? { ...c, plano: null, inicio: { ...c.inicio, distanciaM: c.inicio.distanciaM + 0.7 } } : c)) };
    const armado = armarGrafoConvoy(convoy, loco, (id) => PLANOS_CONVOY_EJEMPLO.find((p) => p.id === id)?.vehiculo.grafo ?? null);
    expect(armado.grafo.giros).toHaveLength(loco.giros!.length);
    const sim = new SimulacionVehiculo(armado.grafo, def, { ...ESCENARIO_CONVOY_EJEMPLO, convoy }, { creacionDe: armado.creacionDe });
    const vagon = sim.cuerpoDe(armado.piezasDe.get('vagon-2')![0]!)!;
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    let cargas = cargasIniciales(armado.grafo, def);
    let recorrido = 0;
    let antes = { ...sim.poseInterpolada(vagon, 1)!.posicion };
    let r!: ReturnType<SimulacionVehiculo['avanzar']>;
    for (let i = 0; i < 600; i++) {
      const o = generarOrdenes(a, armado.grafo, def, i);
      const e = repartirEnergia(armado.grafo, def, o, cargas, DT);
      cargas = e.cargaWh;
      r = sim.avanzar(o, e.reparto);
      const p = sim.poseInterpolada(vagon, 1)!.posicion;
      recorrido += Math.hypot(p.x - antes.x, p.z - antes.z);
      antes = { ...p };
    }
    expect(r.telemetria.transmisiones![0]!.falta).toBeNull();
    expect(r.telemetria.enganches!.every((x) => x.estado === 'enganchado')).toBe(true);
    expect(recorrido).toBeGreaterThan(5);
    sim.liberar();
  });
});
