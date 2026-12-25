// F17 (BL-T17-MESA): lo puro de la pantalla de la mesa: el tablero, la paleta, la ficha del conjunto y lo que se avisa al abrir un plano.
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { ladoDeMesa, rayasDeMesa } from '../../../src/render/aislar';
import { entradasDePaleta, ID_BOCETO } from '../../../src/catalogo/paleta';
import { detalleDeConjunto, htmlPaletaMesa } from '../../../src/ui/mesa';
import { htmlPaleta } from '../../../src/ui/paleta';

const piezas = CATALOGO_F13.piezas;

describe('el tablero', () => {
  it('mide 800 mm vacío y crece en pasos de 200 mm con lo que se arma', () => {
    expect(ladoDeMesa(new Box3(), [0, 0, 0])).toBe(0.8);
    const grande = ladoDeMesa(new Box3(new Vector3(-0.3, 0, -0.1), new Vector3(0.3, 0.2, 0.1)), [0, 0, 0]);
    expect(grande).toBeCloseTo(1.8, 9);
  });
  it('raya cada 25 mm, y más grueso cada 100 mm, sin repetir ninguna', () => {
    const { finas, gruesas } = rayasDeMesa(0.8);
    // 31 rayas por sentido: 7 gruesas y 24 finas. Cada una son dos puntos (x, z).
    expect(gruesas.length / 4).toBe(7 * 2);
    expect(finas.length / 4).toBe(24 * 2);
  });
});

describe('la paleta', () => {
  it('las 11 chicas están solo en la mesa', () => {
    const idsEn = (html: string) => [...html.matchAll(/data-pieza="([^"]+)"/g)].map((m) => m[1]!);
    const enMesa = idsEn(htmlPaletaMesa(piezas));
    expect(enMesa).toHaveLength(11);
    const afuera = idsEn(htmlPaleta(entradasDePaleta(piezas), { enMesa: false, icono: () => '' })).filter((id) => id !== ID_BOCETO);
    expect(afuera).toHaveLength(piezas.length - 11);
    expect(afuera.filter((id) => enMesa.includes(id))).toEqual([]);
  });
});

describe('la ficha del conjunto', () => {
  it('dice sus piezas, su masa y a qué está unido, o que está suelto', () => {
    expect(detalleDeConjunto({ piezas: 5, masaKg: 3.25, unidoA: ['el Bloque'] })).toMatch(/5 piezas · 3,\d+ kg · unido a el Bloque|unido al Bloque/);
    expect(detalleDeConjunto({ piezas: 1, masaKg: 0.5, unidoA: [] })).toMatch(/1 pieza · .*kg · suelto/);
  });
});
