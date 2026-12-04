// BL-T4-VISTA · la rueda se dibuja con el radio y el ancho con que la usa la física (`parametrosDeRueda`), en el taller y en la prueba.
import { describe, expect, it } from 'vitest';
import { parametrosDeRueda } from '../../../src/fisica/ruedas';
import { medidaDeRuedaDibujada } from '../../../src/render/rueda-dibujo';
import { carro, def, defRenombrada, ruedasDe } from './ayudas';

describe('medida de dibujo de una rueda', () => {
  it('con medida elegida es la misma que lee la física: radio y ancho de parametrosDeRueda', () => {
    for (const [radioM, anchoM] of [[0.2, 0.1], [0.5, 0.4], [0.8, 0.6], [0.35, 0.25]] as const) {
      const g = carro();
      for (const p of g.piezas) if (p.tipo === 'rueda') p.rueda = { radioM, anchoM };
      for (const uid of ruedasDe(g)) {
        const pieza = g.piezas.find((p) => p.uid === uid)!;
        const dibujo = medidaDeRuedaDibujada(def(pieza.tipo), pieza)!;
        const fisica = parametrosDeRueda(def, g, uid)!;
        expect(dibujo.radioM).toBe(fisica.radioM);
        expect(dibujo.anchoM).toBe(fisica.anchoM);
        expect(dibujo.eje).toBe('x');
      }
    }
  });

  it('una medida fuera de rango se dibuja recortada, igual que la usa la física', () => {
    const g = carro();
    const p = g.piezas.find((x) => x.tipo === 'rueda')!;
    p.rueda = { radioM: 3, anchoM: 0.01 };
    const dibujo = medidaDeRuedaDibujada(def('rueda'), p)!;
    expect(dibujo).toMatchObject({ radioM: 0.8, anchoM: 0.03 });
    expect(parametrosDeRueda(def, g, p.uid)).toMatchObject({ radioM: 0.8, anchoM: 0.03 });
  });

  it('sin medida elegida se dibuja con la de su collider y la llanta por defecto (60 %); una pieza que no es rueda, con su collider de siempre', () => {
    const g = carro();
    const rueda = g.piezas.find((p) => p.tipo === 'rueda')!;
    expect(medidaDeRuedaDibujada(def('rueda'), rueda)).toMatchObject({ radioM: 0.35, anchoM: 0.25, llantaPct: 60 });
    expect(medidaDeRuedaDibujada(def('rueda'), { ...rueda, rueda: { radioM: 0.1, anchoM: 0.05, llantaPct: 0 } })).toMatchObject({ radioM: 0.1, anchoM: 0.05, llantaPct: 0 });
    const motor = g.piezas.find((p) => p.tipo === 'motor-electrico')!;
    expect(medidaDeRuedaDibujada(def('motor-electrico'), motor)).toBeNull();
    expect(medidaDeRuedaDibujada(undefined, rueda)).toBeNull();
  });

  it('es general: otra pieza con categoría rueda y rangosRueda se dibuja igual, sea cual sea su id', () => {
    const g = carro();
    const p = g.piezas.find((x) => x.tipo === 'rueda')!;
    p.rueda = { radioM: 0.6, anchoM: 0.3 };
    expect(medidaDeRuedaDibujada(defRenombrada('neumatico-x'), p)).toMatchObject({ radioM: 0.6, anchoM: 0.3 });
  });
});
