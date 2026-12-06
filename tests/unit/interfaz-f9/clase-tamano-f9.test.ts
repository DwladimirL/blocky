// F9 (BL-T9-INTERFAZ): las clases de tamaño de `Distribucion.md` v1.6 — A solo en horizontal; el iPad Air 13" vertical (1024 × 1366) es M.
import { describe, expect, it } from 'vitest';
import { claseDeVentana } from '../../../src/ui/clase-tamano';

describe('claseDeVentana con la regla de v1.6', () => {
  const casos: [string, number, number, 'CH' | 'CV' | 'M' | 'A'][] = [
    ['iPad Air 13" vertical', 1024, 1366, 'M'],
    ['iPad Air 13" horizontal', 1366, 1024, 'A'],
    ['laptop', 1280, 800, 'A'],
    ['iPad Air 13" en Safari vertical (sin barra de pestañas)', 1024, 1292, 'M'],
    ['iPad Air 13" en Safari horizontal', 1366, 950, 'A'],
    ['ventana de laptop más alta que ancha (se acepta M)', 1100, 1200, 'M'],
    ['ventana cuadrada (cuenta como horizontal)', 1200, 1200, 'A'],
    ['M de siempre: 810 × 1080', 810, 1080, 'M'],
    ['teléfono vertical sigue CV', 390, 844, 'CV'],
    ['teléfono horizontal sigue CH', 844, 390, 'CH'],
  ];
  for (const [nombre, w, h, c] of casos) it(`${nombre} (${w} × ${h}) es ${c}`, () => expect(claseDeVentana(w, h)).toBe(c));

  it('el corte de 1024 sigue: 1023 de ancho es M aunque sea horizontal', () => {
    expect(claseDeVentana(1023, 700)).toBe('M');
    expect(claseDeVentana(1024, 700)).toBe('A');
  });
});
