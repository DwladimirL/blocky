// H12 (F24): la llanta deportiva que se elige en la rueda. Los vehículos de antes no cambian; la deportiva agarra más a lo largo, no de lado, y sale más rápido.
import { describe, expect, it } from 'vitest';
import { conGoma, esRuedaAjustable, cambiarRueda, grafoConRueda, medidaActualDeRueda, mismaMedida } from '../../../src/editor/rueda';
import { ruedaBienFormada } from '../../../src/contratos/vehiculo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { FACTOR_GOMA_DEPORTIVA } from '../../../src/fisica/constantes';
import { agarreDeLado, parametrosDeRueda } from '../../../src/fisica/ruedas';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { carro, def, modelo, ruedasDe } from './ayudas';

const rueda = def('rueda')!;
if (!esRuedaAjustable(rueda)) throw new Error('la rueda del catálogo debe tener rangosRueda');
const conTodas = (g: GrafoVehiculo) =>
  ruedasDe(g).reduce((x, uid) => grafoConRueda(x, uid, conGoma(medidaActualDeRueda(rueda, g.piezas.find((p) => p.uid === uid)!), 'deportiva')), g);

describe('la goma de la rueda', () => {
  it('sin elegir es la de serie y no se escribe; cambiar el radio no pierde la deportiva', () => {
    const p = carro().piezas.find((x) => x.tipo === 'rueda')!;
    const m = medidaActualDeRueda(rueda, p);
    expect('goma' in m).toBe(false);
    const dep = { ...p, rueda: conGoma(m, 'deportiva') };
    expect(cambiarRueda(rueda, dep, 'radioM', 0.5).config).toEqual({ radioM: 0.5, anchoM: 0.25, llantaPct: 60, goma: 'deportiva' });
    expect(mismaMedida(m, dep.rueda)).toBe(false);
    expect(conGoma(dep.rueda, 'serie')).toEqual(m);
  });

  it('agarra más a lo largo y lo mismo de lado; la de serie queda como estaba', () => {
    const g = carro();
    const uid = ruedasDe(g)[0]!;
    const serie = parametrosDeRueda(def, g, uid)!;
    const dep = parametrosDeRueda(def, conTodas(g), uid)!;
    expect(serie.deLado).toBe(1);
    expect(dep.agarreMu).toBeCloseTo(serie.agarreMu * FACTOR_GOMA_DEPORTIVA, 9);
    expect(agarreDeLado(def, conTodas(g), uid)).toBeCloseTo(serie.agarreMu, 9);
    const [a, d] = [calcularHojaCarro(g, def), calcularHojaCarro(conTodas(g), def)];
    expect(d.radioGiro.valor).toBeCloseTo(a.radioGiro.valor!, 6);
    expect(d.masa.valor).toBe(a.masa.valor);
  });

  it('un valor que no existe se rechaza', () => {
    expect(ruedaBienFormada({ radioM: 0.35, anchoM: 0.25, goma: 'deportiva' })).toBe(true);
    expect(ruedaBienFormada({ radioM: 0.35, anchoM: 0.25, goma: 'pegamento' })).toBe(false);
  });

  it('se guarda en el plano y viaja en el enlace', async () => {
    const g = conTodas(carro());
    const leido = JSON.stringify(leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g))), (t) => !!def(t)));
    expect(leido.split('"goma":"deportiva"')).toHaveLength(5);
    const e = await crearEnlace(g, 'https://ejemplo.test/juego/', (t) => !!def(t));
    if (!e.ok) throw new Error(e.motivo);
    const r = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, (t) => !!def(t));
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r).split('"goma":"deportiva"').length).toBeGreaterThanOrEqual(5);
  });

  it('ponerla en todas es UN paso que se deshace', () => {
    const m = modelo();
    const antes = JSON.stringify(m.grafo);
    expect(m.aplicarConNombre(conTodas(m.grafo), 'Llanta deportiva')).toBe(true);
    expect(m.grafo.piezas.filter((p) => p.rueda?.goma === 'deportiva')).toHaveLength(4);
    m.deshacer();
    expect(JSON.stringify(m.grafo)).toBe(antes);
  });
});
