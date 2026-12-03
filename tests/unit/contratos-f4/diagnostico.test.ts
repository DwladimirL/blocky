// BL-T4-CONTRATOS: contrato `diagnostico` (nodo `diagnostico-fallas`, D-35, D-45).
import { describe, expect, it } from 'vitest';
import type { DeficitRecurso, Diagnostico } from '../../../src/contratos/diagnostico';
import { deficitBienFormado, diagnosticoBienFormado, erroresDiagnostico, fraccionDeficit, nivelDeUso, UMBRAL_AMARILLO } from '../../../src/contratos/diagnostico';
import type { DeficitRecurso as DeficitDeFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { DIAGNOSTICO_EJEMPLO, DIAGNOSTICO_EMPATE_EJEMPLO, DIAGNOSTICO_VACIO } from '../../../src/contratos/ejemplos';

/** La forma estrecha que exporta BL-VR-1 en src/diagnostico/falta-fuerza.ts (D-36): tiene que poder asignarse a la ancha. */
type DeficitFaltaFuerza = { recurso: 'par'; pedido: number; disponible: number; unidad: 'N·m' };

describe('contrato diagnostico', () => {
  it('UMBRAL_AMARILLO es 0,8 y el nivel sale del uso: amarillo desde 80 %, rojo desde 100 %', () => {
    expect(UMBRAL_AMARILLO).toBe(0.8);
    expect(nivelDeUso(0.79)).toBeNull();
    expect(nivelDeUso(0.8)).toBe('amarillo');
    expect(nivelDeUso(0.99)).toBe('amarillo');
    expect(nivelDeUso(1)).toBe('rojo');
    expect(nivelDeUso(5)).toBe('rojo');
    expect(nivelDeUso(Number.NaN)).toBeNull();
  });

  it('el DeficitRecurso de «Falta fuerza» es asignable al del contrato', () => {
    const estrecho: DeficitFaltaFuerza = { recurso: 'par', pedido: 1450, disponible: 1100, unidad: 'N·m' };
    const ancho: DeficitRecurso = estrecho;
    // El tipo real que exporta BL-VR-1 (tsc lo comprueba al compilar las pruebas).
    const real: DeficitDeFaltaFuerza = estrecho;
    const anchoReal: DeficitRecurso = real;
    expect(anchoReal).toBe(estrecho);
    expect(deficitBienFormado(ancho)).toBe(true);
    expect(fraccionDeficit(ancho)).toBeCloseTo(350 / 1450, 9);
  });

  it('fraccionDeficit compara déficits de distinta unidad como fracción de lo pedido (D-45)', () => {
    expect(fraccionDeficit({ recurso: 'energia', pedido: 12000, disponible: 8000, unidad: 'W' })).toBeCloseTo(1 / 3, 9);
    expect(fraccionDeficit({ recurso: 'combustible', pedido: 10, disponible: 20, unidad: 'L' })).toBe(0);
    expect(fraccionDeficit({ recurso: 'fuerza-actuador', pedido: 300, disponible: 0, unidad: 'N·m' })).toBe(1);
  });

  it('los ejemplos validan: uno con un causante, otro con dos que empatan, otro vacío', () => {
    for (const d of [DIAGNOSTICO_EJEMPLO, DIAGNOSTICO_EMPATE_EJEMPLO, DIAGNOSTICO_VACIO]) expect(erroresDiagnostico(d)).toEqual([]);
    expect(DIAGNOSTICO_EJEMPLO.causantes).toHaveLength(1);
    expect(DIAGNOSTICO_EMPATE_EJEMPLO.causantes).toHaveLength(2);
  });

  it('rechaza un nivel que no cuadra con el uso, pieza repetida, tres causantes y causante sin pieza ni déficit', () => {
    const mal: Diagnostico = {
      marcadas: [
        { uid: 'a', nivel: 'rojo', uso: 0.85, motivo: 'x' },
        { uid: 'a', nivel: 'amarillo', uso: 0.9, motivo: 'x' },
      ],
      causantes: [{ motivo: 'nada' }, { uid: 'a', motivo: 'x' }, { uid: 'b', motivo: 'y' }],
    };
    const e = erroresDiagnostico(mal);
    expect(e.some((x) => x.includes('85 %'))).toBe(true);
    expect(e.some((x) => x.includes('dos veces'))).toBe(true);
    expect(e.some((x) => x.includes('como mucho dos'))).toBe(true);
    expect(e.some((x) => x.includes('ni pieza ni déficit'))).toBe(true);
    expect(diagnosticoBienFormado(mal)).toBe(false);
    expect(deficitBienFormado({ recurso: 'agua', pedido: 1, disponible: 0, unidad: 'L' })).toBe(false);
  });
});
