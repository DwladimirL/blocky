// BL-T4-INTERFAZ · interfaz-informacion: la placa «+N» de la paleta, el resumen de la hoja asomada y el ⓘ de cada cifra.
import { describe, expect, it } from 'vitest';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { htmlCifra } from '../../../src/ui/cifras';
import { contarOcultas, textoPlacaMas } from '../../../src/ui/paleta-mas';
import { ayudaDeResumen, CLAVES_RESUMEN, resumenDeHoja, textoCifraCorta } from '../../../src/ui/resumen-hoja';
import { carroDeFilas, def } from '../carro/ayudas';

describe('paleta: cuántas piezas quedan sin ver', () => {
  const tira = Array.from({ length: 10 }, (_, i) => ({ inicio: i * 72, fin: i * 72 + 68 }));

  it('cuenta las que no se ven enteras más allá del final de la ventana', () => {
    expect(contarOcultas(tira, 390)).toBe(5);
    expect(contarOcultas(tira, 720)).toBe(0);
  });

  it('una pieza que asoma un píxel por el redondeo cuenta como vista', () => {
    expect(contarOcultas([{ inicio: 0, fin: 391 }], 390)).toBe(0);
    expect(contarOcultas([{ inicio: 0, fin: 395 }], 390)).toBe(1);
  });

  it('la placa dice «+N ›» en la tira y «+N ▾» en el riel, y nada si no queda ninguna', () => {
    expect(textoPlacaMas(17, true)).toBe('+17 ›');
    expect(textoPlacaMas(17, false)).toBe('+17 ▾');
    expect(textoPlacaMas(0, true)).toBe('');
  });
});

describe('resumen de la hoja asomada (teléfono vertical)', () => {
  const hoja = calcularHojaCarro(carroDeFilas(5), def);

  it('trae masa, potencia y autonomía, cada una con su unidad', () => {
    expect(CLAVES_RESUMEN).toEqual(['masa', 'potencia', 'autonomia']);
    const partes = resumenDeHoja(hoja).split(' · ');
    expect(partes).toHaveLength(3);
    expect(partes[0]).toMatch(/kg$/);
  });

  it('una cifra que no se puede calcular sale «—», nunca 0', () => {
    const sin = { ...hoja, potencia: { ...hoja.potencia, valor: null, motivo: 'no hay motor' } };
    expect(textoCifraCorta(sin.potencia)).toBe('—');
    expect(resumenDeHoja(sin)).toContain('—');
    expect(resumenDeHoja(sin)).not.toMatch(/(^| )0 W/);
    expect(ayudaDeResumen(sin)).toContain('no hay motor');
  });

  it('el title de cada cifra dice qué la sube o la baja', () => {
    const ayuda = ayudaDeResumen(hoja);
    for (const k of CLAVES_RESUMEN) expect(ayuda).toContain(hoja[k].queLaMueve);
  });
});

describe('el ⓘ de «qué la mueve»', () => {
  const c = calcularHojaCarro(carroDeFilas(5), def).masa;

  it('con `conInfo` la cifra trae el botón ⓘ (cerrado, con nombre accesible) y su línea de «qué la mueve» sigue en el HTML', () => {
    const html = htmlCifra(c, { conInfo: true });
    expect(html).toContain('bl-cifra__info');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Qué mueve «Masa»"');
    expect(html).toContain(c.queLaMueve);
  });

  it('sin `conInfo` (HUD, paneles de forma) no hay botón', () => {
    expect(htmlCifra(c)).not.toContain('bl-cifra__info');
    expect(htmlCifra(c, { conInfo: true, conDetalle: false })).not.toContain('bl-cifra__info');
  });
});
