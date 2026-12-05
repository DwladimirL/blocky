// BL-T7-DATOS · los añadidos aditivos a src/contratos/vistas.ts pedidos por BL-P5: cifras del detalle de esfuerzo, centro de masa y aire por pieza,
// lo pedido por cable, los tres tramos de la rampa y el ejemplo del eje pasado. Todos opcionales: lo de antes sigue valiendo igual.
import { describe, expect, it } from 'vitest';
import { erroresCapaAire, erroresCapaFlujo, erroresEsfuerzo } from '../../../src/contratos/vistas';
import type { TokenEsfuerzo } from '../../../src/contratos/vistas';
import {
  CAPA_AIRE_AVION_EJEMPLO,
  CAPA_FLUJO_EJEMPLO,
  ESFUERZO_CARRO_EJEMPLO,
  ESFUERZO_EJE_PASADO_EJEMPLO,
  TELEMETRIA_EJE_PASADO_EJEMPLO,
} from '../../../src/contratos/ejemplos/vistas';

describe('añadidos aditivos a vistas.ts', () => {
  it('los ejemplos de antes siguen pasando sus validadores (nada nuevo es obligatorio)', () => {
    expect(erroresEsfuerzo(ESFUERZO_CARRO_EJEMPLO)).toEqual([]);
    expect(erroresCapaAire(CAPA_AIRE_AVION_EJEMPLO)).toEqual([]);
    expect(erroresCapaFlujo(CAPA_FLUJO_EJEMPLO)).toEqual([]);
  });

  it('el eje pasado: 112 % con pedido y capacidad en N·m, igual a lo que dice el límite de su telemetría', () => {
    expect(erroresEsfuerzo(ESFUERZO_EJE_PASADO_EJEMPLO)).toEqual([]);
    const x1 = ESFUERZO_EJE_PASADO_EJEMPLO.find((e) => e.uid === 'x1')!;
    const l = TELEMETRIA_EJE_PASADO_EJEMPLO.limites![0]!;
    expect(x1.uso).toBeCloseTo(l.pedidoNm / l.capacidadNm, 9);
    expect(x1.uso!).toBeGreaterThanOrEqual(1);
    expect([x1.pedido, x1.capacidad, x1.unidad]).toEqual([l.pedidoNm, l.capacidadNm, 'N·m']);
  });

  it('los validadores marcan los añadidos mal armados', () => {
    expect(erroresEsfuerzo([{ uid: 'a', uso: 0.5, pedido: -1, capacidad: 2, unidad: 'N·m' }]).length).toBeGreaterThan(0);
    expect(erroresEsfuerzo([{ uid: 'a', uso: 0.5, pedido: 1, capacidad: 2 }]).length).toBeGreaterThan(0);
    expect(erroresCapaAire({ ...CAPA_AIRE_AVION_EJEMPLO, centroMasa: [0, 0] as unknown as [number, number, number] }).length).toBeGreaterThan(0);
    expect(erroresCapaAire({ ...CAPA_AIRE_AVION_EJEMPLO, porPieza: [{ uid: '', sustentacionN: 1, arrastreN: 1 }] }).length).toBeGreaterThan(0);
    expect(erroresCapaAire({ ...CAPA_AIRE_AVION_EJEMPLO, centroMasa: [0, 0.3, -0.4], porPieza: [{ uid: 'w1', sustentacionN: 59, arrastreN: 21 }] })).toEqual([]);
    expect(erroresCapaFlujo({ tramos: [{ ...CAPA_FLUJO_EJEMPLO.tramos[0]!, pedido: -5 }] }).length).toBeGreaterThan(0);
    expect(erroresCapaFlujo({ tramos: [{ ...CAPA_FLUJO_EJEMPLO.tramos[0]!, pedido: 8000 }] })).toEqual([]);
  });

  it('TokenEsfuerzo trae los tres tramos de la rampa', () => {
    const tramos: TokenEsfuerzo[] = ['esfuerzo-bajo', 'esfuerzo-1', 'esfuerzo-2', 'esfuerzo-3', 'diag-cerca', 'diag-pasado', 'esfuerzo-sin-dato'];
    expect(new Set(tramos).size).toBe(7);
  });
});
