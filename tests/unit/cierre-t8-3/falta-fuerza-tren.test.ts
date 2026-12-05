import { describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { PENDIENTE_MAX_PCT } from '../../../src/contratos/rieles';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { calcularFaltaFuerza, datosCuesta } from '../../../src/diagnostico/falta-fuerza';
import { datosDeCuesta } from '../../../src/diagnostico/diagnostico';
import { datosTrenVia } from '../../../src/stats/tren-via';
import { def } from '../via-f8/ayudas';

const CUESTA_GRADOS = (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI;

describe('«Falta fuerza» de un tren (cierre de la tanda 3 de F8)', () => {
  it('el tren de tres cuerpos en la cuesta máxima da su déficit en N·m, con la masa de todo el tren', () => {
    const hoja = calcularHojaCarro(TREN_ROTULA_EJEMPLO, def);
    for (const d of [datosCuesta(TREN_ROTULA_EJEMPLO, def, hoja), datosDeCuesta(TREN_ROTULA_EJEMPLO, def, hoja)]) {
      expect(d.radioM).not.toBeNull();
      expect(d.ruedasMotrices).toBeGreaterThan(0);
      expect(d.masaKg).toBeCloseTo(datosTrenVia(TREN_ROTULA_EJEMPLO, def).masaKg!, 3);
      const f = calcularFaltaFuerza(d, CUESTA_GRADOS);
      expect(f.tipo).toBe('deficit');
      if (f.tipo !== 'deficit') return;
      expect(f.deficit.unidad).toBe('N·m');
      expect(f.deficit.pedido).toBeGreaterThan(f.deficit.disponible);
    }
  });

  it('la locomotora sola sí sube la cuesta máxima con el mismo motor', () => {
    const hoja = calcularHojaCarro(LOCOMOTORA_EJEMPLO, def);
    expect(calcularFaltaFuerza(datosDeCuesta(LOCOMOTORA_EJEMPLO, def, hoja), CUESTA_GRADOS).tipo).toBe('alcanza');
  });
});
