// BL-MOD parte 7: ruedas chicas (radio desde 0,05 m, ancho desde 0,03 m, de a 1 cm) y llanta (solo se ve). La física aguanta una rueda chica.
import { beforeAll, describe, expect, it } from 'vitest';
import { LLANTA_DEFECTO_PCT, ruedaBienFormada } from '../../../src/contratos/vehiculo';
import { parametrosDeRueda } from '../../../src/fisica/ruedas';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { BancoRuedas, CARRO_EJEMPLO, conRuedas, def, iniciarRapier } from '../ruedas/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

describe('modelado · ruedas ajustables', () => {
  it('una rueda de 5 cm de radio y 3 cm de ancho es válida y la física la usa tal cual', () => {
    const g = conRuedas(CARRO_EJEMPLO, 0.05, 0.03);
    expect(parametrosDeRueda(def, g, 'r1')).toMatchObject({ radioM: 0.05, anchoM: 0.03 });
    expect(ruedaBienFormada({ radioM: 0.05, anchoM: 0.03 }, def('rueda')!.rangosRueda)).toBe(true);
  });
  it('la llanta va de 0 a 85 % y viaja en el plano; fuera de eso el archivo la rechaza', () => {
    expect(ruedaBienFormada({ radioM: 0.3, anchoM: 0.2, llantaPct: 40 })).toBe(true);
    expect(ruedaBienFormada({ radioM: 0.3, anchoM: 0.2, llantaPct: 120 })).toBe(false);
    const g = conRuedas(CARRO_EJEMPLO, 0.3, 0.2);
    g.piezas.find((p) => p.uid === 'r1')!.rueda!.llantaPct = 40;
    const r = leerGrafo(serializarGrafo(g), (t) => !!def(t));
    expect(r.ok && r.grafo.piezas.find((p) => p.uid === 'r1')!.rueda).toEqual({ radioM: 0.3, anchoM: 0.2, llantaPct: 40 });
    expect(LLANTA_DEFECTO_PCT).toBe(60);
  });
  it('la llanta no cambia la física: el mismo carro, paso a paso, con 0 % o 85 %', () => {
    const correr = (pct: number) => {
      const g = conRuedas(CARRO_EJEMPLO, 0.3, 0.2);
      for (const p of g.piezas) if (p.rueda) p.rueda.llantaPct = pct;
      const b = new BancoRuedas(g);
      const t = b.correr(120, { acelerar: 1 }).telemetria;
      const v = b.velAdelante;
      b.liberar();
      return [t.altitudM, t.velocidadKmh, v];
    };
    expect(correr(0)).toEqual(correr(85));
  });
  it('un carro con ruedas de 0,1 m no se vuelve loco: sin NaN; su chasis de 0,5 m de alto queda apoyado en el suelo (la rueda es más chica que medio chasis) y no avanza', () => {
    const b = new BancoRuedas(conRuedas(CARRO_EJEMPLO, 0.1, 0.08));
    const quieto = b.correr(180, {}).telemetria;
    const andando = b.correr(240, { acelerar: 1 }).telemetria;
    const v = b.velAdelante;
    b.liberar();
    expect(Number.isFinite(quieto.altitudM) && Number.isFinite(andando.velocidadKmh) && Number.isFinite(v)).toBe(true);
    expect(quieto.altitudM).toBeGreaterThan(-0.05);
    expect(Math.abs(v)).toBeLessThan(0.5);
  });

  it('con un chasis bajo (bloques de 15 cm de alto), el carro de ruedas de 0,1 m sí rueda', () => {
    const g = conRuedas(CARRO_EJEMPLO, 0.1, 0.08);
    for (const p of g.piezas) if (p.tipo === 'bloque') p.parametros = { escala: [1, 0.3, 1], ahusado: 0, densidadKgM3: 200 };
    const b = new BancoRuedas(g);
    b.correr(120, {});
    b.correr(240, { acelerar: 1 });
    const v = b.velAdelante;
    b.liberar();
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThan(0.5);
  });
});
