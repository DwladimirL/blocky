// H5 de la revisión en vivo de F24: el «+» del acople no le cae encima al motor.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { CajaOrientada } from '../../../src/vehiculo/geometria';
import { lugarDe, sitiosDe, type Vista } from '../../../src/ui/motor-propio/marca';

const caja = (centro: Vec3, mitad: Vec3): CajaOrientada => ({ centro: new Vector3(...centro), ejes: [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)], mitad });
/** Una cámara en −Z que mira hacia +Z, sin perspectiva: 200 px por metro. */
const vista: Vista = { aPantalla: ([x, y]) => ({ x: x * 200, y: -y * 200 }), rayoPantalla: (x, y) => ({ origen: [x / 200, -y / 200, -10], dir: [0, 0, 1] }) };
const motor = caja([0, 0, 0], [0.5, 0.5, 0.5]);

describe('el sitio del «+»', () => {
  it('prueba el medio, las seis caras y las ocho esquinas', () => {
    expect(sitiosDe(motor)).toHaveLength(15);
    expect(sitiosDe(motor)[0]).toEqual([0, 0, 0]);
  });
  it('si el motor no lo toca, va en el medio', () => {
    expect(lugarDe(motor, caja([2, 0, 0], [0.3, 0.3, 0.3]), vista)).toEqual([2, 0, 0]);
  });
  it('asomado detrás del motor, va en la parte que se ve', () => {
    const p = lugarDe(motor, caja([0.4, 0, 1], [0.3, 0.3, 0.3]), vista)!;
    expect(p[0]).toBeGreaterThan(0.5);
  });
  it('delante del motor, lejos de su medio', () => {
    const p = lugarDe(motor, caja([0, 0, -1], [0.4, 0.4, 0.3]), vista)!;
    expect(Math.hypot(p[0], p[1]) * 200).toBeGreaterThanOrEqual(48);
  });
  it('tapado del todo, no sale', () => {
    expect(lugarDe(motor, caja([0, 0, 1], [0.3, 0.3, 0.3]), vista)).toBeNull();
  });
});
