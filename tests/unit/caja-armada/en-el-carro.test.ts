// F19 (BL-T19-CAJA, D-172, D-177): la caja armada en un carro es una caja más. Sale en el árbol, da la fuerza de su relación, no suma cuerpos, aguanta lo de sus dientes y se rompe.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { arbolesDeGiro, conMasaDeTransmision, estimarTransmision, medidasDeTransmision, TransmisionesDePrueba } from '../../../src/transmision';
import { nodosDeGiro, problemasDeArbol, REVERSA } from '../../../src/contratos/transmision';
import { parCajaNm } from '../../../src/taller-motores/transmision';
import { carroConCaja, carroConComprada, conPaso, def, U } from './ayudas';

beforeAll(() => RAPIER.init());

const soloArbol = (g: GrafoVehiculo) => {
  const a = arbolesDeGiro(g, def);
  expect(a).toHaveLength(1);
  return a[0]!;
};

describe('la caja armada en el carro', () => {
  it('sale en el árbol en el lugar de la comprada, con las mismas uniones a cada lado', () => {
    const a = soloArbol(carroConCaja());
    expect(problemasDeArbol(a)).toEqual([]);
    expect(a.falta).toBeNull();
    expect(nodosDeGiro(a.raiz).map((n) => [n.papel, n.pieza])).toEqual([['motor', U.motor], ['acople', U.acople], ['caja', 'f1'], ['cardan', U.cardan], ['diferencial', U.diferencial], ['rueda', U.atrasIzq], ['rueda', U.atrasDer]]);
  });

  it('da la misma fuerza que una comprada con esas marchas', () => {
    const [mia, comprada] = [carroConCaja(), carroConComprada([2, 1])];
    const [x, y] = [mia, comprada].map((g) => estimarTransmision(soloArbol(g), g, def));
    expect(x!.marchas.map((m) => m.marcha)).toEqual([1, 2]);
    for (const m of x!.marchas) {
      const igual = y!.marchas.find((n) => n.marcha === m.marcha)!;
      // Dientes rectos contra inclinados: 97,5 % contra 96 %.
      expect(Math.abs((m.parRuedasNm! * 0.96) / 0.975 / igual.parRuedasNm! - 1)).toBeLessThan(0.02);
      expect(Math.abs(m.velocidadMs! / igual.velocidadMs! - 1)).toBeLessThan(0.02);
    }
    expect(x!.marchas[0]!.parRuedasNm! / x!.marchas[1]!.parRuedasNm!).toBeCloseTo(2, 2);
  });

  it('aguanta lo que dice `parCajaNm` de sus dientes, no la medida del motor', () => {
    const g = carroConCaja();
    const a = soloArbol(g);
    const c = medidasDeTransmision(a, g, def).get('f1')!;
    expect(parCajaNm(c, 2)).toBeCloseTo(3881.25, 1);
    expect(estimarTransmision(a, g, def).usos.find((u) => u.papel === 'caja')).toMatchObject({ pieza: 'f1', aguanta: expect.closeTo(3881.25, 3) });
  });

  it('pesa lo que sus piezas: no se le suma nada', () => {
    const g = carroConCaja();
    const con = conMasaDeTransmision(g, def);
    for (const p of g.piezas.filter((x) => x.tipo === 'brida-chica' || x.tipo === 'engranaje-chico')) expect(con.grafo.piezas.find((x) => x.uid === p.uid)).toBe(p);
  });

  it('en la prueba pasa la fuerza con su relación, y si algo de adentro se va, la corta', () => {
    const rodar = (g: GrafoVehiculo, marcha: number, quita: string | null = null) => {
      const t = new TransmisionesDePrueba(arbolesDeGiro(g, def), g, def);
      t.fijarMarcha({ modo: 'manual', pedida: marcha });
      const rueda = { sueloMs: 1.5, radioM: 0.25, inerciaKgM2: 0.5, cargaN: 1e5, agarreMu: 1, frenoNm: 0 };
      let suma = 0;
      for (let i = 0; i < 180; i++) {
        t.decidir(1 / 60, () => ({ mando: 1, energia: 1 }), () => rueda);
        t.paso(1 / 60, () => rueda);
        if (i === 90 && quita) t.revisarCortes((p) => p !== quita, new Set());
        if (i >= 120) suma += t.salidaDe(U.atrasIzq)!.parNm / 60;
      }
      return { suma, t };
    };
    const g = carroConCaja();
    const [primera, segunda] = [rodar(g, 1).suma, rodar(g, 2).suma];
    const [suya1, suya2] = [rodar(carroConComprada([2, 1]), 1).suma, rodar(carroConComprada([2, 1]), 2).suma];
    expect(Math.abs((primera * 0.96) / 0.975 / suya1 - 1)).toBeLessThan(0.02);
    expect(Math.abs((segunda * 0.96) / 0.975 / suya2 - 1)).toBeLessThan(0.02);
    const cortada = rodar(g, 1, 'n2');
    expect(Math.abs(cortada.suma)).toBeLessThan(primera * 0.02);
    expect(cortada.t.telemetria[0]!.falta).toMatchObject({ codigo: 'rota', pieza: 'f1' });
  });

  it('sin reversa armada no va hacia atrás: pedirlo frena y queda en neutro', () => {
    const g = carroConCaja();
    const t = new TransmisionesDePrueba(arbolesDeGiro(g, def), g, def);
    const parada = { sueloMs: 0, radioM: 0.25, inerciaKgM2: 0.5, cargaN: 3000, agarreMu: 1, frenoNm: 0 };
    let freno = 0;
    for (let i = 0; i < 90; i++) {
      freno = t.decidir(1 / 60, () => ({ mando: -1, energia: 1 }), () => parada);
      t.paso(1 / 60, () => parada);
    }
    expect(freno).toBe(1);
    expect(t.telemetria[0]!.puesta).toBe(0);
    expect(Math.abs(t.salidaDe(U.atrasIzq)!.parNm)).toBeLessThan(1);
  });

  it('con un engranaje de paso, va hacia atrás', () => {
    const g = carroConCaja(conPaso());
    expect(estimarTransmision(soloArbol(g), g, def).marchas.map((m) => [m.marcha, m.relacion])).toEqual([[REVERSA, 2], [1, 2]]);
  });

  it('una unión rota de adentro corta el camino en la caja', () => {
    const g = carroConCaja();
    const u = g.uniones.find((x) => x.a.pieza === 'n1')!;
    const roto = { ...g, uniones: g.uniones.map((x) => (x === u ? { ...x, rota: true as const } : x)) };
    expect(soloArbol(roto).falta).toMatchObject({ codigo: 'rota', pieza: 'f1' });
  });

  it('las compradas siguen igual: el mismo vehículo entra a las cuentas', () => {
    const g = carroConComprada([3, 1]);
    expect(nodosDeGiro(soloArbol(g).raiz).find((n) => n.papel === 'caja')!.pieza).toBe(U.caja);
  });
});
