import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../src/catalogo';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO, HOJA_EJEMPLO } from '../../src/contratos/ejemplos';
import { CLAVES_STAT } from '../../src/contratos/stats';
import { calcularHoja, diferenciaGrafos } from '../../src/stats/calculo';

const def = cargarCatalogo(CATALOGO_EJEMPLO).obtener;

describe('HojaStats y DiferenciaStats (calculo-stats)', () => {
  it('toda cifra lleva unidad, marca de estimada y su línea de qué la sube o la baja (RD-10)', () => {
    for (const hoja of [calcularHoja(CARRO_EJEMPLO, def), HOJA_EJEMPLO]) {
      for (const k of CLAVES_STAT) {
        const c = hoja[k];
        expect(c.unidad.trim(), k).not.toBe('');
        expect(c.queLaMueve.trim(), k).not.toBe('');
        expect(c.estimada, k).toBe(true);
        if (c.valor === null) expect(c.motivo, k).toBeTruthy();
      }
    }
  });

  it('el carro de ejemplo: masa sumada, 8 kW, balance positivo y velocidad máxima estimada', () => {
    const h = calcularHoja(CARRO_EJEMPLO, def);
    expect(h.masa.valor).toBeCloseTo(6 * 25 + 4 * 15 + 40 + 30, 5);
    expect(h.potencia.valor).toBe(8000);
    expect(h.balanceEnergia.valor).toBe(2000);
    expect(h.autonomia.valor).toBeCloseTo((500 / 8000) * 60, 5);
    expect(h.velocidadMax.valor!).toBeGreaterThan(50);
    expect(h.velocidadMax.valor!).toBeLessThan(160);
  });

  it('lo que no se puede calcular sale «—» con motivo, nunca 0', () => {
    const h = calcularHoja(CARRO_EJEMPLO, def);
    expect(h.sustentacion.valor).toBeNull();
    expect(h.sustentacion.motivo).toBe('no hay alas ni aletas');
    const sinCable = { ...structuredClone(CARRO_EJEMPLO), cables: [] };
    const h2 = calcularHoja(sinCable, def);
    expect(h2.potencia.valor).toBeNull();
    expect(h2.velocidadMax.valor).toBeNull();
  });

  it('la diferencia dice qué sube y qué baja, y si es mejor (verde) o peor (rojo)', () => {
    const sinCable = { ...structuredClone(CARRO_EJEMPLO), cables: [] };
    const d = diferenciaGrafos(sinCable, CARRO_EJEMPLO, def);
    const vel = d.cambios.find((c) => c.clave === 'velocidadMax')!;
    expect(vel.sentido).toBe('aparece');
    expect(vel.esMejor).toBe(true);
    expect(d.cambios.find((c) => c.clave === 'autonomia')!.sentido).toBe('aparece');
    // Un consumidor más baja el balance aunque aún no tenga cable: es lo que pedirá a pleno.
    const sinMotor = { ...structuredClone(CARRO_EJEMPLO), piezas: CARRO_EJEMPLO.piezas.filter((p) => p.uid !== 'm1'), cables: [] };
    const bal = diferenciaGrafos(sinMotor, sinCable, def).cambios.find((c) => c.clave === 'balanceEnergia')!;
    expect(bal.sentido).toBe('baja');
    expect(bal.esMejor).toBe(false);
    expect(bal.delta).toBe(-8000);
    expect(d.cambios.find((c) => c.clave === 'masa')!.sentido).toBe('igual');
  });
});
