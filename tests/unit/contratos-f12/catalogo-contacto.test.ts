// F12 · BL-T12-CONTRATOS: fricción y rebote por material, reglas fijas de combinación y la pieza cinta en el catálogo (D-106, D-107).
import { describe, expect, it } from 'vitest';
import {
  acotarCoeficiente,
  combinarCoeficientes,
  contactoDeMaterial,
  erroresDeCintaPieza,
  erroresDeContactoMaterial,
  erroresDePieza,
  REBOTE_SIN_CIFRA,
  REGLA_FRICCION,
  REGLA_REBOTE,
  validarCatalogo,
} from '../../../src/contratos/catalogo';
import { MATERIALES } from '../../../src/catalogo/materiales';
import { CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { ACERO_SIN_CONTACTO_EJEMPLO, CATALOGO_F12_EJEMPLO, CINTA_PIEZA_EJEMPLO, MADERA_CONTACTO_EJEMPLO } from '../../../src/contratos/ejemplos/f12';

describe('materiales con fricción y rebote (D-107)', () => {
  it('las reglas son fijas: fricción promedio (la de hoy) y rebote el mayor', () => {
    expect(REGLA_FRICCION).toBe('promedio');
    expect(REGLA_REBOTE).toBe('maximo');
    expect(combinarCoeficientes(0.4, 1, REGLA_FRICCION)).toBeCloseTo(0.7);
    expect(combinarCoeficientes(0.2, 0.8, REGLA_REBOTE)).toBe(0.8);
  });
  it('un material con cifras las usa; uno sin cifras choca como hoy y lo dice', () => {
    expect(contactoDeMaterial(MADERA_CONTACTO_EJEMPLO, 1.1)).toEqual({ friccion: 0.5, rebote: 0.3, sinCifra: { friccion: false, rebote: false } });
    expect(contactoDeMaterial(ACERO_SIN_CONTACTO_EJEMPLO, 1.1)).toEqual({ friccion: 1.1, rebote: REBOTE_SIN_CIFRA, sinCifra: { friccion: true, rebote: true } });
    expect(contactoDeMaterial(undefined, 0.9).friccion).toBe(0.9);
    expect(REBOTE_SIN_CIFRA).toBe(0);
  });
  it('un rebote mayor que 1 se acota a 1; lo no numérico no es 0 sino sin cifra', () => {
    expect(acotarCoeficiente(1.4)).toBe(1);
    expect(acotarCoeficiente(-0.2)).toBe(0);
    expect(acotarCoeficiente(Number.NaN)).toBeNull();
    expect(acotarCoeficiente('0.5')).toBeNull();
    expect(contactoDeMaterial({ rebote: 3 }, 1).rebote).toBe(1);
  });
  it('los campos son opcionales: la tabla de materiales de hoy sigue válida', () => {
    for (const m of MATERIALES) expect(erroresDeContactoMaterial(m)).toEqual([]);
    expect(erroresDeContactoMaterial(MADERA_CONTACTO_EJEMPLO)).toEqual([]);
    expect(erroresDeContactoMaterial({ friccion: 1.5 })).toHaveLength(1);
    expect(erroresDeContactoMaterial({ rebote: Number.NaN, friccion: -1 })).toHaveLength(2);
  });
});

describe('la pieza cinta (D-106)', () => {
  it('una definición con cinta bien armada es válida y el catálogo de antes no cambia', () => {
    expect(erroresDePieza(CINTA_PIEZA_EJEMPLO)).toEqual([]);
    expect(validarCatalogo(CATALOGO_F12_EJEMPLO).ok).toBe(true);
    expect(validarCatalogo(CATALOGO_EJEMPLO).ok).toBe(true);
    expect(CATALOGO_EJEMPLO.piezas.some((d) => d.cinta !== undefined)).toBe(false);
  });
  it('rango al revés o velocidad por defecto fuera del rango son errores', () => {
    expect(erroresDeCintaPieza({ velocidadMs: [2, -2], porDefectoMs: 0 })).toHaveLength(1);
    expect(erroresDeCintaPieza({ velocidadMs: [-2, 2], porDefectoMs: 3 })).toHaveLength(1);
    expect(erroresDeCintaPieza({ velocidadMs: [-2, Number.NaN], porDefectoMs: 0 })).toHaveLength(1);
    expect(erroresDePieza({ ...CINTA_PIEZA_EJEMPLO, cinta: { velocidadMs: [0, 1], porDefectoMs: 2 } })).toContain('la velocidad por defecto de la cinta no está dentro de su rango');
  });
});
