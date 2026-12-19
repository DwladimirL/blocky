// BL-T12-ARREGLOS (BL-F12-VIVO 5): A1 «La cinta no arrastra» con fricción 0 en la caja y en la lona (el caso de la revisión: la caja quieta a 0 m/s, sin aviso).
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { ElementoMundo, EscenarioMundo } from '../../../src/contratos/mundo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { SeguidorNoArrastra, type LecturaCinta } from '../../../src/fisica/cinta';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';

const def = cargarCatalogo(CATALOGO_EJEMPLO).obtener;
const con = (els: ElementoMundo[]): EscenarioMundo => ({ ...ESCENARIO_EJEMPLO, geometria: [...ESCENARIO_EJEMPLO.geometria, ...els] });

function quieto(sim: SimulacionVehiculo, pasos: number, alPaso?: () => void): void {
  let carga = cargasIniciales(CARRO_EJEMPLO, def);
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(a, CARRO_EJEMPLO, def, i);
    const r = repartirEnergia(CARRO_EJEMPLO, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    sim.avanzar(o, r.reparto);
    alPaso?.();
  }
}

describe('A1 con fricción 0 (BL-F12-VIVO 5)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('caja de fricción 0 sobre lona de fricción 0 a 2 m/s: sale A1 en menos de 3 s', () => {
    const els: ElementoMundo[] = [
      { id: 'k1', tipo: 'cinta', posicion: [6, 0.1, 8], medidas: [1, 0.2, 6], rotacion: [0, 0, 0], friccion: 0, cinta: { velocidadMs: 2 } },
      { id: 'c2', tipo: 'suelto', posicion: [6, 0.5, 6], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0, masaKg: 10 },
    ];
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, con(els), { f12: true });
    let vacias = 0;
    let pasos = 0;
    quieto(sim, 180, () => {
      pasos++;
      if ((sim.cintas!.lecturas()[0]?.llevados.length ?? 0) === 0) vacias++;
    });
    const evs = sim.tomarEventosCinta();
    expect(evs.map((e) => e.tipo)).toEqual(['cinta-no-arrastra']);
    expect(evs[0]!.id).toBe('c2');
    expect(pasos).toBe(180);
    // Las lecturas vacías existen (al caer y cuando la caja se duerme): la cuenta no debe reiniciarse por ellas.
    expect(vacias).toBeGreaterThan(0);
    sim.liberar();
  });
});

describe('SeguidorNoArrastra: una lectura vacía suelta no reinicia la cuenta', () => {
  it('lo llevado que falta en 1 de cada 4 pasos igual avisa a los 1,5 s', () => {
    const s = new SeguidorNoArrastra();
    const llena: LecturaCinta = { id: 'k', velocidadMs: 2, llevados: [{ collider: 7, velocidadMs: 0, impulsoNs: 0, patina: true }] };
    const vacia: LecturaCinta = { id: 'k', velocidadMs: 2, llevados: [] };
    for (let i = 0; i < 160; i++) s.seguir([i % 4 === 3 ? vacia : llena], 1 / 60);
    expect(s.tomarEventos()).toHaveLength(1);
  });

  it('lo que se va de la lona (ausente más de 0,25 s) sí reinicia la cuenta', () => {
    const s = new SeguidorNoArrastra();
    const llena: LecturaCinta = { id: 'k', velocidadMs: 2, llevados: [{ collider: 7, velocidadMs: 0, impulsoNs: 0, patina: true }] };
    const vacia: LecturaCinta = { id: 'k', velocidadMs: 2, llevados: [] };
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 60; i++) s.seguir([llena], 1 / 60); // 1 s
      for (let i = 0; i < 30; i++) s.seguir([vacia], 1 / 60); // 0,5 s fuera
    }
    expect(s.tomarEventos()).toEqual([]);
  });
});
