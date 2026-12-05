// BL-T8-CIERRE: «Masa del tren» y «Sube hasta» en las stats «Vía y tren» (BL-F8-VIVO pregunta 1, opción a) y la placa con cuerpos (hallazgo 3).
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, LOCOMOTORA_EJEMPLO, VAGON_EJEMPLO } from '../../../src/contratos/ejemplos';
import { cifrasTrenEnVia, cifrasTrenVia } from '../../../src/stats/tren-via';
import { masaGrafoKg, textoPlacaTren } from '../../../src/ui/convoy';
import { def } from '../via-f8/ayudas';

describe('stats del tren en la vía', () => {
  it('la locomotora sola: masa 430 kg y «Sube hasta» igual a la cuesta máxima de la hoja del tren', () => {
    const [masa, sube] = cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def);
    expect(masa!.nombre).toBe('Masa del tren');
    expect(masa!.unidad).toBe('kg');
    expect(masa!.valor).toBeCloseTo(430, 6);
    expect(sube!.nombre).toBe('Sube hasta');
    expect(sube!.unidad).toBe('%');
    expect(sube!.valor).toBeCloseTo(cifrasTrenVia(LOCOMOTORA_EJEMPLO, def).cuestaMax.valor!, 6);
    for (const c of [masa!, sube!]) expect(c.queLaMueve.length).toBeGreaterThan(20);
  });

  it('con vagones detrás la masa suma la de ellos y «Sube hasta» baja; lo dice qué la mueve', () => {
    const vagon = masaGrafoKg(VAGON_EJEMPLO, def);
    const [m0, s0] = cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def);
    const [m2, s2] = cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def, { creaciones: 2, masaKg: 2 * vagon });
    expect(m2!.valor).toBeCloseTo(m0!.valor! + 2 * vagon, 6);
    expect(s2!.valor!).toBeLessThan(s0!.valor!);
    expect(s2!.queLaMueve).toContain('las 2 creaciones enganchadas');
  });

  it('una creación sin ruedas de tren no da cifras de tren; un vagón sin motor da «—» con su motivo, nunca 0', () => {
    expect(cifrasTrenEnVia(CARRO_EJEMPLO, def)).toEqual([]);
    const [, sube] = cifrasTrenEnVia(VAGON_EJEMPLO, def);
    expect(sube!.valor).toBeNull();
    expect(sube!.motivo).toMatch(/motriz/);
  });

  it('la placa dice los cuerpos cuando hay más de uno', () => {
    expect(textoPlacaTren([{ masaKg: 430 }])).toBe('1 creación · 430 kg');
    expect(textoPlacaTren([{ masaKg: 1100 }], 3)).toBe('1 creación · 3 cuerpos · 1,1 t');
  });
});
