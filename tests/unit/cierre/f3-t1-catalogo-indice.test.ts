// Cierre F3 tanda 1: `src/catalogo/index.ts` exporta materiales y motor; el motor de cilindros entra a la paleta con la tanda 2.
import { describe, expect, it } from 'vitest';
import * as catalogo from '../../../src/catalogo';

describe('índice del catálogo', () => {
  it('exporta los materiales y el motor de cilindros', () => {
    expect(catalogo.MATERIALES.map((m) => m.id)).toEqual(['madera', 'aluminio', 'acero', 'fibra']);
    expect(typeof catalogo.masaConMaterialKg).toBe('function');
    expect(typeof catalogo.calcularMotorCilindros).toBe('function');
    expect(catalogo.PIEZA_MOTOR_CILINDROS.id).toBeTruthy();
    expect(catalogo.RANGOS_MOTOR.cilindros).toEqual([1, 12]);
  });

  it('el motor de cilindros ya está en CATALOGO_BASE (tanda 2, BL-T3-TREN) junto con el tanque y las piezas de transmisión', () => {
    const ids = catalogo.CATALOGO_BASE.piezas.map((p) => p.id);
    expect(ids).toContain(catalogo.PIEZA_MOTOR_CILINDROS.id);
    expect(ids).toContain('tanque-combustible');
    expect(ids).toContain('eje-transmision');
    expect(ids).toContain('caja-cambios');
    expect(catalogo.cargarCatalogo().obtener(catalogo.PIEZA_MOTOR_CILINDROS.id)).toBeDefined();
  });
});
