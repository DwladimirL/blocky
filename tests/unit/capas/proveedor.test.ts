// BL-T7-CAPAS: el proveedor de ejemplo y el «sin cálculo» entregan datos válidos del contrato y no cambian el grafo (criterio 8).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { AVION_EJEMPLO, CARRO_ESFUERZO_EJEMPLO, RED_FLUJO_EJEMPLO, SALIDA_FUENTES_FLUJO_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { erroresCapaAire, erroresCapaFlujo, erroresCuadreFlujo, erroresEsfuerzo, LINEAS_AIRE_POR_DEFECTO } from '../../../src/contratos/vistas';
import { EJEMPLOS_CAPAS, MOTIVO_SIN_CALCULO, PROVEEDOR_SIN_CALCULO, proveedorDeEjemplo } from '../../../src/ui/capas-ejemplos';

const def = cargarCatalogo().obtener;
const nada = { reparto: null, ordenes: null, balance: null, combustible: null };

describe('proveedor de ejemplo', () => {
  it('cada ejemplo da datos válidos en las tres capas y no toca su grafo', () => {
    for (const [id, j] of Object.entries(EJEMPLOS_CAPAS)) {
      const g = j.grafo();
      const antes = JSON.stringify(g);
      const p = proveedorDeEjemplo(id)!;
      expect(erroresEsfuerzo(p.esfuerzo(g, def, null))).toEqual([]);
      expect(erroresCapaAire(p.aire(g, def, null, 100, LINEAS_AIRE_POR_DEFECTO))).toEqual([]);
      expect(erroresCapaAire(p.aire(g, def, null, 0, LINEAS_AIRE_POR_DEFECTO))).toEqual([]);
      expect(erroresCapaFlujo(p.flujo(g, def, nada), g)).toEqual([]);
      expect(JSON.stringify(g)).toBe(antes);
    }
  });

  it('el carro: el eje al 95 % y la pieza faltante sin dato; la variante pasada al 112 %', () => {
    const e = proveedorDeEjemplo('capas-carro')!.esfuerzo(CARRO_ESFUERZO_EJEMPLO, def, null);
    expect(e.find((x) => x.uid === 'x1')?.uso).toBe(0.95);
    expect(e.find((x) => x.uid === 'z1')?.uso).toBeNull();
    expect(proveedorDeEjemplo('capas-carro-pasado')!.esfuerzo(CARRO_ESFUERZO_EJEMPLO, def, null).find((x) => x.uid === 'x1')?.uso).toBe(1.12);
  });

  it('el avión a 100 km/h da 118 N y 69 N; con el doble de viento, el cuádruple; sin viento, sin centro de presión', () => {
    const p = proveedorDeEjemplo('capas-avion')!;
    const a = p.aire(AVION_EJEMPLO, def, null, 100, 24);
    expect(a.sustentacionN).toBeCloseTo(118.15, 2);
    expect(a.arrastreN).toBeCloseTo(69.38, 2);
    expect(a.lineasDibujadas).toBe(24);
    expect(p.aire(AVION_EJEMPLO, def, null, 200, 24).sustentacionN).toBeCloseTo(4 * 118.15, 1);
    const q = p.aire(AVION_EJEMPLO, def, null, 0, 24);
    expect(q.centroPresion).toBeNull();
    expect(q.motivo).toBeTruthy();
    expect(p.aire(AVION_EJEMPLO, def, null, 100, 6).lineasDibujadas).toBe(6);
  });

  it('la red cuadra por fuente (±1 %)', () => {
    const f = proveedorDeEjemplo('capas-red')!.flujo(RED_FLUJO_EJEMPLO, def, nada);
    expect(erroresCuadreFlujo(f, SALIDA_FUENTES_FLUJO_EJEMPLO)).toEqual([]);
  });
});

describe('sin cálculo conectado', () => {
  it('cada capa sale «—» con su motivo, nunca 0 con dato', () => {
    const g = RED_FLUJO_EJEMPLO;
    const e = PROVEEDOR_SIN_CALCULO.esfuerzo(g, def, null);
    expect(e.every((x) => x.uso === null && x.motivo === MOTIVO_SIN_CALCULO)).toBe(true);
    expect(erroresEsfuerzo(e)).toEqual([]);
    const a = PROVEEDOR_SIN_CALCULO.aire(g, def, null, 100, 24);
    expect(a.centroPresion).toBeNull();
    expect(erroresCapaAire(a)).toEqual([]);
    const f = PROVEEDOR_SIN_CALCULO.flujo(g, def, nada);
    expect(f.tramos.every((t) => t.caudal === 0 && t.motivo === MOTIVO_SIN_CALCULO)).toBe(true);
    expect(erroresCapaFlujo(f, g)).toEqual([]);
  });
});
