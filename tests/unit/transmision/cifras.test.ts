// Las cifras y el diagnóstico de una transmisión armada (F19, D-6, D-174, D-180): lo que dice la hoja es lo que da la prueba.
import { describe, expect, it } from 'vitest';
import { CASOS_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { datosCuesta, DetectorFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { calcularHoja } from '../../../src/stats/calculo';
import { cifrasTransmision } from '../../../src/stats/transmision';
import { camino, masaTransmisionKg } from '../../../src/taller-motores/transmision';
import { arbolesDeGiro, conMasaDeTransmision, masasDeTransmisionKg, medidasDeTransmision } from '../../../src/transmision';
import { carro, def, manejar, transmisionDe, U, type Ajustes } from './ayudas';

/** El motor de prueba no gasta; este sí, como los del juego. */
const conGasto: typeof def = (tipo) => {
  const d = def(tipo);
  return d && tipo === 'motor-con-brida' ? { ...d, energia: { ...d.energia, consumoW: 500 } } : d;
};
/** El carro con una batería cableada a su motor: sin ella no hay par que decir. */
function conBateria(a: Ajustes = {}): GrafoVehiculo {
  const g = carro(a);
  return {
    ...g,
    piezas: [...g.piezas, { uid: 'e1', tipo: 'bateria', posicion: [0, 0.6, -1.7], rotacion: [0, 0, 0], enGrilla: false }],
    uniones: [...g.uniones, { uid: 'ue', tipo: 'fija', a: { pieza: U.chasisAtras, punto: 'y+' }, b: { pieza: 'e1', punto: 'base' } }],
    cables: [{ uid: 'ce', desde: 'e1', hasta: U.motor }],
  };
}

describe('la hoja de la transmisión', () => {
  it('da el par y la velocidad de cada marcha como `camino`, con la reversa', () => {
    const [c] = cifrasTransmision(carro(), def);
    const conf = medidasDeTransmision(arbolesDeGiro(carro(), def)[0]!, carro(), def).get(U.caja)!;
    expect(c!.hoja.marchas.map((m) => m.marcha)).toEqual([REVERSA, 1, 2, 3, 4, 5]);
    for (const m of c!.hoja.marchas.slice(1)) {
      const debe = camino(conf, 400, 1200, m.marcha);
      expect(m.parRuedas.valor).toBeCloseTo(debe.parRuedasNm, 6);
      expect(m.velocidad.valor).toBeCloseTo(((debe.rpmRuedas * Math.PI) / 30) * 0.35 * 3.6, 6);
      for (const x of [m.parRuedas, m.velocidad]) expect(x.unidad && x.queLaMueve).toBeTruthy();
    }
    expect(c!.hoja.parRuedas.valor).toBe(Math.max(...c!.hoja.marchas.slice(1).map((m) => m.parRuedas.valor!)));
  });

  it('la pieza que limita es la que se rompe primero en la prueba', () => {
    for (const [a, uid] of [
      [{ cardan: { cardanDiametroMm: 25, cardanParedMm: 1 } }, U.cardan],
      [{ caja: { engraneTamanoMm: 40, engraneAnchoMm: 6 } }, U.caja],
      [{ diferencial: { coronaMm: 80 } }, U.diferencial],
    ] as const) {
      const [c] = cifrasTransmision(carro(a), def);
      expect(c!.limita).toMatchObject({ pieza: uid });
      expect(c!.limita!.uso).toBeGreaterThan(1);
      expect(manejar(transmisionDe(carro(a)), 5, { mu: 3 }).paso.telemetria.rotas[0]).toMatchObject({ pieza: uid });
    }
    expect(cifrasTransmision(carro(), def)[0]!.limita!.uso).toBeLessThan(0.75);
  });

  it('un cardán largo y delgado se queda corto por sus vueltas, en rpm', () => {
    const g = carro({ cardan: { cardanDiametroMm: 60, cardanParedMm: 2 }, caja: { marchas: [0.4] } });
    const largo = { ...g, piezas: g.piezas.map((p) => (p.uid === U.cardan ? { ...p, parametros: { escala: [1, 1, 3] as [number, number, number], ahusado: 0, densidadKgM3: 7850 } } : p)) };
    // El de prueba es un cilindro, que no se estira; el del juego es una caja y sí.
    const queSeEstira: typeof def = (tipo) => (tipo === 'cardan' ? { ...def(tipo)!, collider: { tipo: 'caja', medidas: [0.07, 0.07, 1] } } : def(tipo));
    const u = cifrasTransmision(largo, queSeEstira)[0]!.usos.find((x) => x.pieza === U.cardan)!;
    expect(u.unidad).toBe('rpm');
    expect(u.llega).toBeCloseTo(1200 / 0.4, 6);
  });

  it('si falta una pieza sale «—» con cuál, en la hoja, en las cifras y en el diagnóstico', () => {
    for (const { nombre, grafo, arbol } of CASOS_TRANSMISION_EJEMPLO.filter((c) => c.arbol.falta)) {
      const [c] = cifrasTransmision(grafo, def);
      expect(c!.hoja.parRuedas, nombre).toMatchObject({ valor: null, motivo: arbol.falta!.motivo });
      expect(c!.limita).toBeNull();
      const h = calcularHoja(grafo, def);
      for (const k of ['parRueda', 'velocidadMax', 'aceleracion'] as const) expect(h[k], `${nombre} ${k}`).toMatchObject({ valor: null, motivo: arbol.falta!.motivo });
      const d = diagnosticarTaller(grafo, def, h);
      expect(d.causantes[0], nombre).toMatchObject({ uid: arbol.falta!.pieza });
      expect(d.marcadas.find((m) => m.uid === arbol.falta!.pieza)?.nivel).toBe('rojo');
    }
  });
});

describe('las cifras del vehículo', () => {
  it('el par en las ruedas es el de la marcha que más empuja y la velocidad, la de la más larga', () => {
    const g = conBateria();
    const h = calcularHoja(g, conGasto);
    const [c] = cifrasTransmision(g, conGasto);
    expect(h.parRueda.valor).toBeCloseTo(c!.hoja.parRuedas.valor!, 6);
    expect(h.potencia.valor).toBe(8000);
    expect(h.velocidadMax.valor!).toBeGreaterThan(0.6 * c!.hoja.marchas.at(-1)!.velocidad.valor!);
    expect(h.velocidadMax.valor!).toBeLessThanOrEqual(c!.hoja.marchas.at(-1)!.velocidad.valor! + 1e-6);
    // Con una caja más corta empuja más y corre menos.
    const corta = calcularHoja(conBateria({ caja: { marchas: [5, 3, 2] } }), conGasto);
    expect(corta.parRueda.valor!).toBeGreaterThan(h.parRueda.valor!);
    expect(corta.velocidadMax.valor!).toBeLessThan(h.velocidadMax.valor!);
  });

  it('las cuatro piezas pesan lo de las fórmulas de F21 a la medida del motor, en la hoja y en la prueba', () => {
    const g = carro();
    const conf = medidasDeTransmision(arbolesDeGiro(g, def)[0]!, g, def).get(U.caja)!;
    const kg = [...masasDeTransmisionKg(g, def).values()].reduce((a, b) => a + b, 0);
    expect(kg).toBeCloseTo(masaTransmisionKg({ ...conf, marchas: [...conf.marchas, conf.reversa] }), 6);
    const deFabrica = g.piezas.reduce((s, p) => s + (def(p.tipo)!.piezaTransmision && def(p.tipo)!.masa.modo === 'fija' ? (def(p.tipo)!.masa as { kg: number }).kg : 0), 0);
    const sinMedir = calcularHoja({ ...g, giros: [], uniones: g.uniones.map(({ conector: _c, ...u }) => u) }, def).masa.valor!;
    expect(calcularHoja(g, def).masa.valor! - sinMedir).toBeCloseTo(kg - deFabrica, 6);
    // Sin transmisión no se toca nada: ni el grafo ni el catálogo.
    const nada = { ...g, giros: [], uniones: [] };
    expect(conMasaDeTransmision(nada, def)).toEqual({ grafo: nada, def });
    expect(conMasaDeTransmision(nada, def).grafo).toBe(nada);
  });

  it('«Falta fuerza» cuenta el par de la marcha puesta', () => {
    const g = conBateria();
    const datos = datosCuesta(g, conGasto, calcularHoja(g, conGasto));
    const t = transmisionDe(g);
    const { paso } = manejar(t, 0.5, { marcha: () => 5, mando: () => 0 });
    const avisoEn = (puesta: number) => {
      const d = new DetectorFaltaFuerza(datos);
      const lee = (ahoraMs: number) => d.leer({ acelerador: 1, inclinacionGrados: 35, velocidadKmh: 0, velocidadVerticalMs: 0, ahoraMs, masaKg: 2000, transmisiones: [{ ...paso.telemetria, puesta, cambio: null }] });
      lee(0);
      return lee(1500);
    };
    const [c] = cifrasTransmision(g, conGasto);
    expect(avisoEn(5)?.deficit?.disponible).toBeCloseTo(c!.hoja.marchas.at(-1)!.parRuedas.valor!, 6);
    // En primera alcanza: si no sube, la causa es otra.
    expect(avisoEn(1)).toBeNull();
    expect(avisoEn(0)).toMatchObject({ deficit: null, motivo: expect.stringContaining('neutro') });
  });
});
