// BL-T4-INTERFAZ · interfaz-informacion: las cuatro clases de tamaño de `Distribucion.md` y que ningún otro archivo repita los cortes.
import { describe, expect, it } from 'vitest';
import { claseDeVentana, CORTE_ALTO_CH, CORTE_ANCHO_CV, CORTE_ANCHO_M, esTelefonoClase } from '../../../src/ui/clase-tamano';

describe('claseDeVentana: los siete tamaños de BL-P2', () => {
  const casos: [string, number, number, 'CH' | 'CV' | 'M' | 'A'][] = [
    ['iPhone vertical', 390, 844, 'CV'],
    ['iPhone grande vertical', 430, 932, 'CV'],
    ['teléfono de pruebas vertical', 440, 956, 'CV'],
    ['iPhone horizontal', 844, 390, 'CH'],
    ['iPhone grande horizontal', 932, 430, 'CH'],
    ['teléfono de pruebas horizontal', 956, 440, 'CH'],
    ['iPad 9 vertical', 810, 1080, 'M'],
    ['iPad 9 horizontal', 1080, 810, 'A'],
    ['laptop', 1280, 800, 'A'],
  ];
  for (const [nombre, w, h, esperada] of casos) it(`${nombre} (${w} × ${h}) es ${esperada}`, () => expect(claseDeVentana(w, h)).toBe(esperada));

  it('un iPhone horizontal ya no recibe la distribución de laptop (el error de BL-P2: se decidía solo por el ancho)', () => {
    expect(claseDeVentana(844, 390)).not.toBe('A');
    expect(claseDeVentana(956, 440)).toBe('CH');
  });

  it('los cortes caen donde dice el contrato: 500 de alto, 640 y 1023 de ancho', () => {
    expect([CORTE_ALTO_CH, CORTE_ANCHO_CV, CORTE_ANCHO_M]).toEqual([500, 640, 1023]);
    expect(claseDeVentana(1280, 500)).toBe('CH');
    expect(claseDeVentana(1280, 501)).toBe('A');
    expect(claseDeVentana(640, 800)).toBe('CV');
    expect(claseDeVentana(641, 800)).toBe('M');
    expect(claseDeVentana(1023, 800)).toBe('M');
    expect(claseDeVentana(1024, 800)).toBe('A');
  });

  it('la primera regla que cumple gana: una ventana angosta y baja es CH, no CV', () => {
    expect(claseDeVentana(600, 400)).toBe('CH');
  });

  it('solo CV y CH son teléfono', () => {
    expect(['CH', 'CV', 'M', 'A'].map((c) => esTelefonoClase(c as 'CH'))).toEqual([true, true, false, false]);
  });
});

describe('ningún `max-width: 640px` suelto en src/', () => {
  // Todos los .ts y .css de src/ como texto, menos el módulo que define los cortes.
  const todos = import.meta.glob<string>('../../../src/**/*.{ts,css}', { query: '?raw', import: 'default', eager: true });
  const propios = Object.entries(todos).filter(([ruta]) => !ruta.endsWith('/ui/clase-tamano.ts'));

  it('hay archivos que revisar', () => expect(propios.length).toBeGreaterThan(50));

  it('ni en TypeScript ni en CSS: todo pregunta a clase-tamano.ts', () => {
    const sueltos = propios.filter(([, texto]) => /max-width:\s*640px|\(max-width: *640/.test(texto)).map(([ruta]) => ruta);
    expect(sueltos).toEqual([]);
  });

  it('los siete `matchMedia` por ancho de antes ya no existen', () => {
    const conMatchMedia = propios.filter(([, texto]) => /matchMedia\(\s*['"`]\(max-width/.test(texto)).map(([ruta]) => ruta);
    expect(conMatchMedia).toEqual([]);
  });
});
