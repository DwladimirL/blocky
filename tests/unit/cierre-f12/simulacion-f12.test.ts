// BL-T12-CIERRE: el enganche de F12 en `SimulacionVehiculo` detrás de la opción `f12` (D-108): objetos sueltos y cinemáticos, cintas del mundo, contacto por
// material y el aviso «la cinta no arrastra». Sin la bandera, la física queda como F11.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_BASE, CATALOGO_CON_CINTA } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { ElementoMundo, EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';

const cat = cargarCatalogo(CATALOGO_EJEMPLO);
const def = cat.obtener;

const caja = (id: string, x: number, y: number, z: number, extra: Partial<ElementoMundo> = {}): ElementoMundo => ({
  id,
  tipo: 'suelto',
  posicion: [x, y, z],
  medidas: [0.5, 0.5, 0.5],
  rotacion: [0, 0, 0],
  friccion: 0.6,
  masaKg: 10,
  ...extra,
});
const cinta = (id: string, x: number, z: number, friccion = 0.8, velocidadMs = 1): ElementoMundo => ({
  id,
  tipo: 'cinta',
  posicion: [x, 0.1, z],
  medidas: [1, 0.2, 8],
  rotacion: [0, 0, 0],
  friccion,
  cinta: { velocidadMs },
});
const con = (els: ElementoMundo[]): EscenarioMundo => ({ ...ESCENARIO_EJEMPLO, geometria: [...ESCENARIO_EJEMPLO.geometria, ...els] });

function quieto(sim: SimulacionVehiculo, pasos: number, g: GrafoVehiculo = CARRO_EJEMPLO): void {
  let carga = cargasIniciales(g, def);
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(a, g, def, i);
    const r = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    sim.avanzar(o, r.reparto);
  }
}

describe('F12 en la física (BL-T12-CIERRE)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('sin f12: ni objetos ni cintas, y un suelto no se vuelve una caja fija (la física de F11)', () => {
    const esc = con([caja('c1', 10, 2, 10)]);
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, esc);
    expect(sim.objetos).toBeNull();
    expect(sim.cintas).toBeNull();
    const base = new SimulacionVehiculo(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO);
    expect(sim.mundo.colliders.len()).toBe(base.mundo.colliders.len());
    expect(sim.tomarEventosCinta()).toEqual([]);
    sim.liberar();
    base.liberar();
  });

  it('con f12: el suelto cae y se apoya en el suelo; reiniciar lo devuelve a su salida', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, con([caja('c1', 10, 2, 10)]), { f12: true });
    expect(sim.objetos).not.toBeNull();
    quieto(sim, 120);
    const y = sim.objetos!.poses()[0]!.posicion[1];
    expect(y).toBeGreaterThan(0.2);
    expect(y).toBeLessThan(0.3);
    sim.reaparecer();
    expect(sim.objetos!.poses()[0]!.posicion[1]).toBeCloseTo(2, 3);
    sim.liberar();
  });

  it('con f12: la cinta del mundo lleva una caja a lo largo de su +Z (y no es una caja fija de más)', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, con([cinta('k1', 10, 10), caja('c1', 10, 0.5, 8)]), { f12: true });
    expect(sim.cintas!.cantidad).toBe(1);
    quieto(sim, 30);
    const z0 = sim.objetos!.poses()[0]!.posicion[2];
    quieto(sim, 120);
    const z1 = sim.objetos!.poses()[0]!.posicion[2];
    // 2 s a ~1 m/s (llega a la lona en ~0,2 s).
    expect(z1 - z0).toBeGreaterThan(1.6);
    expect(z1 - z0).toBeLessThan(2.2);
    expect(sim.tomarEventosCinta()).toEqual([]);
    sim.liberar();
  });

  it('con f12: con poca fricción sale «la cinta no arrastra» una vez, con el objeto que resbala', () => {
    const sim = new SimulacionVehiculo(CARRO_EJEMPLO, def, con([cinta('k1', 10, 10, 0.02, 2), caja('c1', 10, 0.5, 7, { friccion: 0.02 })]), { f12: true });
    quieto(sim, 150);
    const evs = sim.tomarEventosCinta();
    expect(evs).toHaveLength(1);
    expect(evs[0]!.tipo).toBe('cinta-no-arrastra');
    expect(evs[0]!.cinta).toBe('k1');
    expect(evs[0]!.id).toBe('c1');
    expect(evs[0]!.cifra).toMatch(/m\/s.*2,0 m\/s/);
    quieto(sim, 60);
    expect(sim.tomarEventosCinta()).toEqual([]);
    sim.liberar();
  });

  it('con f12: los elementos del mundo chocan con su rebote (D-107); sin f12, rebote 0 como hoy', () => {
    const rampa: ElementoMundo = { id: 'goma', tipo: 'plataforma', posicion: [20, 0.1, 20], medidas: [2, 0.2, 2], rotacion: [0, 0, 0], friccion: 0.8, rebote: 0.75 };
    const conF = new SimulacionVehiculo(CARRO_EJEMPLO, def, con([rampa]), { f12: true });
    const sinF = new SimulacionVehiculo(CARRO_EJEMPLO, def, con([rampa]));
    const rebotes = (s: SimulacionVehiculo) => {
      const r: number[] = [];
      s.mundo.forEachCollider((c) => {
        if (!c.parent() || c.parent()!.isFixed()) r.push(c.restitution());
      });
      return r;
    };
    expect(rebotes(conF)).toContain(0.75);
    expect(rebotes(sinF)).not.toContain(0.75);
    conF.liberar();
    sinF.liberar();
  });

  it('con f12: una pieza Cinta del vehículo suma su lona; el catálogo con cinta solo con la bandera', () => {
    expect(CATALOGO_BASE.piezas.some((p) => p.id === 'cinta')).toBe(false);
    expect(CATALOGO_CON_CINTA.piezas.some((p) => p.id === 'cinta')).toBe(true);
    const catC = cargarCatalogo(CATALOGO_CON_CINTA);
    const g: GrafoVehiculo = {
      ...CARRO_EJEMPLO,
      piezas: [{ uid: 'k', tipo: 'cinta', posicion: [0, 0.125, 0], rotacion: [0, 0, 0], enGrilla: true, cinta: { velocidadMs: 1 } }],
      uniones: [],
    };
    const sim = new SimulacionVehiculo(g, catC.obtener, ESCENARIO_EJEMPLO, { f12: true });
    expect(sim.cintas!.cantidad).toBe(1);
    sim.reaparecer();
    expect(sim.cintas!.cantidad).toBe(1);
    sim.liberar();
  });
});
