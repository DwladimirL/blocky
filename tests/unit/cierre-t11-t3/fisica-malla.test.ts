// BL-T11-T3-CIERRE (criterio 18 de F11): una pieza con malla choca con sus convexos (`convexosDeMalla ?? convexosDePieza`) y una espejada los refleja en X.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla';
import { esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import { accionesVacias } from '../../../src/contratos/entrada';
import { ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { Esculpido, GrafoVehiculo, Hueco, PiezaColocada } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { convexosDeLaPieza, iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { convexosDeMalla, mallaConConvexos } from '../../../src/vehiculo/colliders-malla';
import { CAT } from './huella';

const BLOQUE = CAT.obtener('bloque')!;
const def = CAT.obtener;
const conHueco = (h: Hueco): Esculpido => ({ ...esculpidoInicial(BLOQUE), huecos: [h] });
const HUECO_PASANTE = conHueco({ id: 'h1', tipo: 'caja', posicion: [0, 0, 0], medidas: [0.2, 0.2, 0.54] });
const EN_L = conHueco({ id: 'h1', tipo: 'caja', posicion: [0.15, 0.15, 0], medidas: [0.3, 0.3, 0.6] });

/** La malla de un Bloque esculpido (`aMalla`), como la deja Modelar. */
function mallaDe(e: Esculpido) {
  const r = aMalla({ uid: 'a', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, esculpido: e }, BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
}

/** Una caja en mm (marco de la pieza) como convexo: sus 8 esquinas. */
const cajaMm = (lo: [number, number, number], hi: [number, number, number]): [number, number, number][] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);

/**
 * La malla del hueco pasante con sus convexos guardados como los deja el taller al soltar: las 4 barras alrededor del hueco de 200 × 200 mm. Se dan a mano
 * para probar el enganche de la física sin depender de VHACD (la prueba con `mallaConConvexos` va aparte).
 */
function mallaHuecoConBarras() {
  const m = mallaDe(HUECO_PASANTE);
  m.convexos = [
    cajaMm([-250, -250, -250], [-100, 250, 250]),
    cajaMm([100, -250, -250], [250, 250, 250]),
    cajaMm([-100, -250, -250], [100, -100, 250]),
    cajaMm([-100, 100, -250], [100, 250, 250]),
  ];
  return m;
}

/** Suelo, y un poste de 16 × 16 cm y 2 m de alto en el origen (el hueco es de 20 × 20 cm). El Bloque aparece justo encima. */
const CON_POSTE: EscenarioMundo = {
  ...ESCENARIO_EJEMPLO,
  geometria: [ESCENARIO_EJEMPLO.geometria[0]!, { id: 'poste', tipo: 'rampa', posicion: [0, 1, 0], medidas: [0.16, 2, 0.16], rotacion: [0, 0, 0], friccion: 1 }],
  apariciones: [{ id: 'arriba', posicion: [0, 2, 0], rumboGrados: 0 }],
};

/** Deja caer un Bloque (con el hueco en vertical: girado 90° en X) sobre el poste 1,5 s y devuelve la altura de su centro. */
function caer(extra: Partial<PiezaColocada>, ladoPosteM = 0.16): number {
  const grafo: GrafoVehiculo = { ...vacio(), piezas: [{ uid: 'b', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [90, 0, 0], enGrilla: true, ...extra }] };
  const poste = { ...CON_POSTE.geometria[1]!, medidas: [ladoPosteM, 2, ladoPosteM] as [number, number, number] };
  const sim = new SimulacionVehiculo(grafo, def, { ...CON_POSTE, geometria: [CON_POSTE.geometria[0]!, poste] });
  let y = NaN;
  let carga = cargasIniciales(grafo, def);
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  for (let i = 0; i < 90; i++) {
    const o = generarOrdenes(a, grafo, def, i);
    const e = repartirEnergia(grafo, def, o, carga, 1 / 60);
    carga = e.cargaWh;
    const r = sim.avanzar(o, e.reparto);
    y = r.estado.cuerpos[0]!.posicion[1];
  }
  sim.liberar();
  return y;
}

function vacio(): GrafoVehiculo {
  return { nombre: 'prueba', piezas: [], uniones: [], cables: [], controles: [] };
}

beforeAll(async () => {
  await iniciarRapier();
  await RAPIER.init();
});

describe('la física usa los convexos de la malla', () => {
  it('convexosDeMalla ?? convexosDePieza: con malla manda la malla aunque la pieza siga esculpida', () => {
    const malla = mallaDe(HUECO_PASANTE);
    const p: PiezaColocada = { uid: 'b', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, esculpido: esculpidoInicial(BLOQUE), malla };
    const c = convexosDeLaPieza(BLOQUE, p)!;
    expect(c).toEqual(convexosDeMalla(p));
    expect(c.convexos.length).toBeGreaterThanOrEqual(2);
    // Sin malla: la esculpida (un Bloque sin tocar es un solo convexo).
    expect(convexosDeLaPieza(BLOQUE, { ...p, malla: undefined })!.convexos).toHaveLength(1);
    // Ni malla ni esculpido: collider de siempre.
    expect(convexosDeLaPieza(BLOQUE, { uid: 'b', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true })).toBeNull();
  });

  it('un Bloque con malla de hueco pasante deja pasar el poste; sin malla se queda encima', () => {
    const conMalla = caer({ malla: mallaHuecoConBarras() });
    const sinMalla = caer({});
    // Con malla baja hasta el suelo (centro a 0,25 m); sin malla queda sobre el poste (2 m + 0,25 m).
    expect(conMalla).toBeLessThan(0.5);
    expect(sinMalla).toBeGreaterThan(2);
  });

  it('con los convexos que calcula VHACD (`mallaConConvexos`), un hueco pasante, cuadrado o redondo, también deja pasar el poste', () => {
    const cuadrado = mallaConConvexos(mallaDe(HUECO_PASANTE));
    expect(cuadrado.choqueAproximado).toBeUndefined();
    // Los cascos entran hasta ~16 mm en el hueco de 200 mm: poste de 14 × 14 cm.
    expect(caer({ malla: cuadrado }, 0.14)).toBeLessThan(0.5);
    // Ningún convexo cruza el centro del hueco (en mm, marco de la pieza; el hueco va a lo largo de Z).
    const cruzan = (m: typeof cuadrado, r: number) =>
      m.convexos!.filter((c) => Math.min(...c.map((p) => p[0])) < -r && Math.max(...c.map((p) => p[0])) > r && Math.min(...c.map((p) => p[1])) < -r && Math.max(...c.map((p) => p[1])) > r).length;
    expect(cruzan(cuadrado, 50)).toBe(0);
    const redondo = mallaConConvexos(mallaDe(conHueco({ id: 'h1', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.08, largo: 0.54, eje: 'z' })));
    expect(redondo.choqueAproximado).toBeUndefined();
    expect(cruzan(redondo, 40)).toBe(0);
    // Hueco de 16 cm de diámetro, poste de 8 × 8 cm.
    expect(caer({ malla: redondo }, 0.08)).toBeLessThan(0.5);
  });

  it('una pieza espejada refleja sus convexos en X (como su dibujo)', () => {
    const malla = mallaDe(EN_L);
    const xs = (espejada: boolean) => {
      const grafo: GrafoVehiculo = { ...vacio(), piezas: [{ uid: 'b', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, malla, ...(espejada ? { espejada: true as const } : {}) }] };
      const sim = new SimulacionVehiculo(grafo, def, ESCENARIO_EJEMPLO);
      const cols = (sim as unknown as { cuerpos: { colliders: RAPIER.Collider[] }[] }).cuerpos[0]!.colliders;
      // El centro de masa del cuerpo (local) se va hacia el lado que tiene más material: la L sin la esquina +X sesga a −X.
      const com = (sim as unknown as { cuerpos: { cuerpo: RAPIER.RigidBody }[] }).cuerpos[0]!.cuerpo.localCom().x;
      const n = cols.length;
      sim.liberar();
      return { com, n };
    };
    const normal = xs(false);
    const espejo = xs(true);
    expect(normal.n).toBe(espejo.n);
    expect(normal.com).toBeLessThan(-0.01);
    expect(espejo.com).toBeCloseTo(-normal.com, 3);
  });
});
