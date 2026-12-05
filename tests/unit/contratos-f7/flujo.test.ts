// BL-T7-CONTRATOS: capa de flujo (criterio 5 de F7): caudal por cable en W o L/h, y en cada fuente lo que sale es lo que entrega (±1 %).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { erroresCapaFlujo, erroresCuadreFlujo, salidaPorFuente, TOLERANCIA_FLUJO } from '../../../src/contratos/vistas';
import {
  BALANCE_FLUJO_EJEMPLO,
  CAPA_FLUJO_BATERIA_VACIA_EJEMPLO,
  CAPA_FLUJO_EJEMPLO,
  COMBUSTIBLE_FLUJO_EJEMPLO,
  RED_FLUJO_EJEMPLO,
  REPARTO_FLUJO_EJEMPLO,
  SALIDA_FUENTES_FLUJO_EJEMPLO,
} from '../../../src/contratos/ejemplos';

describe('red de batería, dos motores y tanque', () => {
  it('la capa pasa su validador, con un tramo por cable del grafo', () => {
    expect(erroresCapaFlujo(CAPA_FLUJO_EJEMPLO, RED_FLUJO_EJEMPLO)).toEqual([]);
    expect(CAPA_FLUJO_EJEMPLO.tramos.map((t) => t.cable)).toEqual(RED_FLUJO_EJEMPLO.cables.map((c) => c.uid));
    expect(erroresCapaFlujo(CAPA_FLUJO_BATERIA_VACIA_EJEMPLO, RED_FLUJO_EJEMPLO)).toEqual([]);
  });

  it('en cada fuente, la suma de lo que sale es su producción (W) o su gasto (L/h), ±1 %', () => {
    expect(erroresCuadreFlujo(CAPA_FLUJO_EJEMPLO, SALIDA_FUENTES_FLUJO_EJEMPLO)).toEqual([]);
    const s = salidaPorFuente(CAPA_FLUJO_EJEMPLO);
    expect(Math.abs(s.e1!.caudal - BALANCE_FLUJO_EJEMPLO.produccionW)).toBeLessThanOrEqual(TOLERANCIA_FLUJO * BALANCE_FLUJO_EJEMPLO.produccionW);
    expect(Math.abs(s.t1!.caudal - COMBUSTIBLE_FLUJO_EJEMPLO.consumoLh)).toBeLessThanOrEqual(TOLERANCIA_FLUJO * COMBUSTIBLE_FLUJO_EJEMPLO.consumoLh);
    expect(s.e1!.unidad).toBe('W');
    expect(s.t1!.unidad).toBe('L/h');
  });

  it('el caudal de cada motor eléctrico es su consumo del catálogo por la fracción del reparto (D-7)', () => {
    const cat = cargarCatalogo();
    for (const t of CAPA_FLUJO_EJEMPLO.tramos.filter((t) => t.unidad === 'W')) {
      const p = RED_FLUJO_EJEMPLO.piezas.find((x) => x.uid === t.hasta)!;
      const consumo = cat.obtener(p.tipo)!.energia.consumoW;
      expect(t.caudal).toBeCloseTo(consumo * REPARTO_FLUJO_EJEMPLO.fracciones[t.hasta]!, 6);
    }
    const fuente = RED_FLUJO_EJEMPLO.piezas.find((x) => x.uid === 'e1')!;
    expect(cat.obtener(fuente.tipo)!.energia.produccionW).toBe(BALANCE_FLUJO_EJEMPLO.produccionW);
  });

  it('el cuadre detecta una fuente que no suma, una unidad cambiada y una fuente de más', () => {
    const mal = { tramos: CAPA_FLUJO_EJEMPLO.tramos.map((t) => (t.cable === 'c1' ? { ...t, caudal: 4000 } : t)) };
    expect(erroresCuadreFlujo(mal, SALIDA_FUENTES_FLUJO_EJEMPLO)).toHaveLength(1);
    // Dentro del ±1 % cuadra.
    const casi = { tramos: CAPA_FLUJO_EJEMPLO.tramos.map((t) => (t.cable === 'c1' ? { ...t, caudal: 5050 } : t)) };
    expect(erroresCuadreFlujo(casi, SALIDA_FUENTES_FLUJO_EJEMPLO)).toEqual([]);
    expect(erroresCuadreFlujo(CAPA_FLUJO_EJEMPLO, { ...SALIDA_FUENTES_FLUJO_EJEMPLO, t1: { caudal: 12, unidad: 'W' } }).length).toBeGreaterThan(0);
    expect(erroresCuadreFlujo(CAPA_FLUJO_EJEMPLO, { e1: SALIDA_FUENTES_FLUJO_EJEMPLO.e1! })).toHaveLength(1);
  });

  it('el validador marca: quieto sin motivo, unidades mezcladas en una fuente, cable que no existe o con otras piezas', () => {
    const t0 = CAPA_FLUJO_EJEMPLO.tramos[0]!;
    expect(erroresCapaFlujo({ tramos: [{ ...t0, caudal: 0 }] })).toHaveLength(1);
    expect(erroresCapaFlujo({ tramos: [t0, { ...CAPA_FLUJO_EJEMPLO.tramos[1]!, unidad: 'L/h' }] })).toHaveLength(1);
    expect(erroresCapaFlujo({ tramos: [{ ...t0, cable: 'c9' }] }, RED_FLUJO_EJEMPLO)).toHaveLength(1);
    expect(erroresCapaFlujo({ tramos: [{ ...t0, hasta: 'm2' }] }, RED_FLUJO_EJEMPLO)).toHaveLength(1);
    expect(erroresCapaFlujo({ tramos: [{ ...t0, caudal: -1 }] })).toHaveLength(1);
  });
});
