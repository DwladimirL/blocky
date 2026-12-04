// BL-VR-5 · el banco en el teléfono: sin joystick ni freno si no hay nada que acelerar (Distribucion.md D8), y un HUD con lo que mide la mesa
// (giro, par y potencia) en lugar del frenado y el radio de giro de un carro.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { cifrasBancoHUD, MOTIVO_BANCO_QUIETO } from '../../../src/manejo/cifras-hud';
import { usaJoystick } from '../../../src/manejo/ordenes';
import { def } from '../actuadores/ayudas';

describe('joystick y freno en el banco', () => {
  it('un mecanismo sin ruedas ni motores no usa joystick; un carro sí', () => {
    expect(usaJoystick(bielaManivela(def), def)).toBe(false);
    expect(usaJoystick(CARRO_EJEMPLO, def)).toBe(true);
  });

  it('la puerta del ejemplo (bisagra con motor y nada más que acelerar) no usa joystick', () => {
    const categorias = PUERTA_EJEMPLO.piezas.map((p) => def(p.tipo)?.categoria);
    const conMarcha = categorias.some((c) => c === 'motor' || c === 'motor-cilindros' || c === 'propulsor' || c === 'rueda' || c === 'rueda-tren');
    expect(usaJoystick(PUERTA_EJEMPLO, def)).toBe(conMarcha);
  });
});

describe('cifras del HUD en el banco', () => {
  it('sin ejes que giren: «—» con su motivo, nunca 0, y cada cifra con unidad y qué la mueve', () => {
    for (const ejes of [undefined, [], [{ rpm: 0, parNm: 12, potenciaKW: 0 }]]) {
      const c = cifrasBancoHUD(ejes);
      expect(c.map((x) => x.nombre)).toEqual(['Giro máx.', 'Par máx.', 'Potencia']);
      for (const x of c) {
        expect(x.valor).toBeNull();
        expect(x.motivo).toBe(MOTIVO_BANCO_QUIETO);
        expect(x.unidad.length).toBeGreaterThan(0);
        expect(x.queLaMueve.length).toBeGreaterThan(0);
      }
    }
  });

  it('con ejes en marcha: el giro y el par más altos (en valor absoluto) y la suma de las potencias', () => {
    const [giro, par, potencia] = cifrasBancoHUD([
      { rpm: 240, parNm: 38.5, potenciaKW: 5 },
      { rpm: -12, parNm: -210, potenciaKW: 0.26 },
    ]);
    expect(giro!.valor).toBe(240);
    expect(giro!.unidad).toBe('rpm');
    expect(par!.valor).toBe(210);
    expect(par!.unidad).toBe('N·m');
    expect(potencia!.valor).toBeCloseTo(5.26, 6);
    expect(potencia!.unidad).toBe('kW');
    expect(giro!.motivo).toBeUndefined();
  });

  it('ninguna se llama como las del carro (el HUD del teléfono acorta «Radio de giro» a «Giro»)', () => {
    const nombres = cifrasBancoHUD([]).map((c) => c.nombre);
    expect(nombres).not.toContain('Giro');
    expect(nombres.some((n) => n.startsWith('Radio de giro') || n.startsWith('Distancia de frenado'))).toBe(false);
  });
});
