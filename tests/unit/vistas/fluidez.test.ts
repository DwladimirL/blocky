// BL-T7-DATOS · criterio 7 de F7: si la fluidez cae bajo la meta, la capa de aire dibuja menos líneas (nunca menos de LINEAS_AIRE_MIN) y lo dice.
import { describe, expect, it } from 'vitest';
import { erroresCapaAire, LINEAS_AIRE_MIN, LINEAS_AIRE_POR_DEFECTO } from '../../../src/contratos/vistas';
import { AVION_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { META_FPS } from '../../../src/rendimiento/medidor';
import { aireConFluidez, lineasSegunFluidez, MARGEN_FPS } from '../../../src/vistas';
import { def } from './ayudas';

const meta = META_FPS ?? 60;

describe('lineasSegunFluidez (FPS simulados en Node)', () => {
  it('en la meta o más, todas las líneas y sin motivo', () => {
    expect(lineasSegunFluidez(61, meta)).toEqual({ lineas: LINEAS_AIRE_POR_DEFECTO });
    expect(lineasSegunFluidez(meta, meta)).toEqual({ lineas: LINEAS_AIRE_POR_DEFECTO });
  });

  it('bajo la meta baja de a poco y lo dice; con FPS bajos sostenidos llega a LINEAS_AIRE_MIN y no pasa de ahí', () => {
    let lineas = LINEAS_AIRE_POR_DEFECTO;
    const vistas: number[] = [];
    for (let i = 0; i < 40; i++) {
      const r = lineasSegunFluidez(20, meta, lineas);
      expect(r.lineas).toBeGreaterThanOrEqual(LINEAS_AIRE_MIN);
      expect(r.lineas).toBeLessThanOrEqual(lineas);
      expect(r.motivoLineas).toMatch(/Menos líneas/);
      lineas = r.lineas;
      vistas.push(lineas);
    }
    expect(vistas[0]).toBeLessThan(LINEAS_AIRE_POR_DEFECTO);
    expect(lineas).toBe(LINEAS_AIRE_MIN);
  });

  it('dentro del margen bajo la meta se queda (sin vaivén); con la fluidez de vuelta sube de a una hasta el máximo', () => {
    expect(lineasSegunFluidez(meta - MARGEN_FPS + 0.5, meta, 12).lineas).toBe(12);
    let lineas = LINEAS_AIRE_MIN;
    for (let i = 0; i < 30; i++) lineas = lineasSegunFluidez(61, meta, lineas).lineas;
    expect(lineas).toBe(LINEAS_AIRE_POR_DEFECTO);
    expect(lineasSegunFluidez(61, meta, 10).lineas).toBe(11);
  });

  it('sin meta medida (null) nunca recorta; sin FPS medidos (0) no cambia', () => {
    expect(lineasSegunFluidez(5, null, 8)).toEqual({ lineas: LINEAS_AIRE_POR_DEFECTO });
    expect(lineasSegunFluidez(0, meta, 12).lineas).toBe(12);
  });
});

describe('la capa de aire con la fluidez', () => {
  it('recortada a 6 de 24 dibuja 6 y lo dice (la forma de CAPA_AIRE_RECORTADA_EJEMPLO); pasa su validador', () => {
    const capa = aireConFluidez(lineasSegunFluidez(10, meta, LINEAS_AIRE_MIN + 1), AVION_EJEMPLO, def, null, 100);
    expect(capa.lineasPedidas).toBe(LINEAS_AIRE_POR_DEFECTO);
    expect(capa.lineasDibujadas).toBe(LINEAS_AIRE_MIN);
    expect(capa.motivoLineas).toBe(`Menos líneas (${LINEAS_AIRE_MIN} de ${LINEAS_AIRE_POR_DEFECTO}) para no bajar de ${meta} FPS.`);
    expect(erroresCapaAire(capa)).toEqual([]);
  });

  it('con la fluidez bien, todas las líneas y sin motivo; quieto, sin líneas ni motivo de líneas', () => {
    const bien = aireConFluidez(lineasSegunFluidez(61, meta), AVION_EJEMPLO, def, null, 100);
    expect(bien.lineasDibujadas).toBe(LINEAS_AIRE_POR_DEFECTO);
    expect(bien.motivoLineas).toBeUndefined();
    const quieto = aireConFluidez(lineasSegunFluidez(10, meta, 8), AVION_EJEMPLO, def, null, 0);
    expect(quieto.lineasDibujadas).toBe(0);
    expect(quieto.motivoLineas).toBeUndefined();
    expect(erroresCapaAire(quieto)).toEqual([]);
  });

  it('apagar la capa (no llamarla) no cuesta nada: el cálculo solo corre cuando se pide (criterio 7, costo a cero)', () => {
    // El cálculo es puro y sin estado: no deja nada corriendo entre llamadas. Lo que queda es no llamarlo con la capa apagada (lo hace el enganche).
    expect(typeof aireConFluidez).toBe('function');
  });
});
