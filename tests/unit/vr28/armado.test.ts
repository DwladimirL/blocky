// BL-VR-28 (sigue a BL-T17-HOJA, D-154): el motor armado a mano se ve en el panel del taller y en la capa de flujo, como uno de catálogo.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { DatosFlujo } from '../../../src/contratos/vistas';
import { motoresQueQueman } from '../../../src/energia/combustible';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { clavesDelPanel } from '../../../src/ui/claves-panel';
import { calcularFlujoConSentido, erroresCuadreRed } from '../../../src/vistas';
import { carroArmado, carroSinMotor, conMotor, conMotorDeCatalogo, def, motorEnLinea } from '../hoja-armado/ayudas';

const TALLER: DatosFlujo = { reparto: null, ordenes: null, balance: null, combustible: null };
const flujo = (g: GrafoVehiculo) => {
  const r = calcularFlujoConSentido(g, def, TALLER);
  expect(erroresCuadreRed(r)).toEqual([]);
  return r;
};
const plenoLh = (g: GrafoVehiculo) => Object.fromEntries(motoresQueQueman(g, def).map((m) => [m.armado ? 'armado' : 'catalogo', m.resultado.consumoLh]));

describe('la capa de flujo', () => {
  it('por el conducto de un motor armado pasa lo que gasta a pleno, del tanque al cilindro', () => {
    const g = carroArmado();
    const r = flujo(g);
    const [t] = r.capa.tramos;
    expect(r.capa.tramos).toHaveLength(1);
    expect(t!.unidad).toBe('L/h');
    expect(t!.caudal).toBeCloseTo(plenoLh(g).armado!, 6);
    expect(t!.caudal).toBeGreaterThan(0);
    expect(t!.pedido).toBeCloseTo(t!.caudal, 6);
    expect(r.sentido[t!.cable]).toBe(1);
  });
  it('con uno de catálogo al lado, cada conducto lleva solo lo del suyo', () => {
    const base = carroArmado();
    const tanque = base.cables[0]!.desde;
    const g = conMotorDeCatalogo(base, tanque);
    const r = flujo(g);
    const lleva = (uid: string) => r.capa.tramos.find((t) => t.hasta === uid)!.caudal;
    expect(lleva('mc')).toBeCloseTo(plenoLh(g).catalogo!, 6);
    expect(lleva(base.cables[0]!.hasta)).toBeCloseTo(plenoLh(g).armado!, 6);
  });
  it('en uno de cuatro cilindros, por los cables pasa el gasto del motor una sola vez, estén todos cableados o solo uno', () => {
    const todos = conMotor(carroSinMotor(), motorEnLinea(4, 30));
    const uno = { ...todos, cables: todos.cables.slice(0, 1) };
    for (const [g, n] of [[todos, 4], [uno, 1]] as const) {
      const r = flujo(g);
      const caudales = r.capa.tramos.map((t) => t.caudal);
      expect(caudales).toHaveLength(n);
      expect(caudales.reduce((s, x) => s + x, 0)).toBeCloseTo(plenoLh(g).armado!, 6);
      for (const x of caudales) expect(x).toBeCloseTo(plenoLh(g).armado! / n, 6);
    }
  });
  it('con el tanque vacío no pasa nada y lo dice', () => {
    const g = carroArmado();
    const tanque = g.cables[0]!.desde;
    const uid = motoresQueQueman(g, def)[0]!.uid;
    const r = calcularFlujoConSentido(g, def, {
      reparto: { fracciones: {}, sinEnergia: [], fraccionesCombustible: { [uid]: 0 } },
      ordenes: null,
      balance: null,
      combustible: { consumoLh: 0, faltanteLh: 1, litros: { [tanque]: 0 }, litrosTotal: 0, capacidadTotalL: 10, sinCombustible: [uid] },
    } as unknown as DatosFlujo);
    expect(r.capa.tramos[0]).toMatchObject({ caudal: 0, unidad: 'L/h' });
    expect(r.capa.tramos[0]!.motivo).toMatch(/tanque está vacío/);
  });
});

describe('el panel del taller', () => {
  it('enseña par y 0 a 30 de un motor armado, y no sale sin motor', () => {
    const hay = (g: GrafoVehiculo) => {
      const hoja = calcularHojaCarro(g, def);
      return clavesDelPanel(false, motoresQueQueman(g, def).length > 0, hoja).filter((k) => /par|tiempo0/i.test(k) && hoja[k].valor !== null);
    };
    expect(hay(carroArmado()).length).toBeGreaterThan(0);
    expect(hay(carroSinMotor())).toEqual([]);
  });
});
