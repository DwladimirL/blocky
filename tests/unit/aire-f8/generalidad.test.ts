// BL-T8-AIRE · generalidad (criterios 3 y 4 de F8): una sola función del área de frente del cuerpo para las cuatro lecturas, y nada del código
// trata un vehículo de ejemplo como caso especial.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Las rutas son del repo: Vitest corre desde su raíz, como las demás pruebas que leen el código. */
const leer = (ruta: string) => readFileSync(ruta, 'utf8');

/** Las cuatro lecturas del arrastre del cuerpo (física, stats del carro, stats del tren y aceleración, capa de aire del taller). */
const LECTURAS = ['src/fisica/simulacion.ts', 'src/stats/calculo.ts', 'src/stats/carro.ts', 'src/stats/tren.ts', 'src/vistas/aire.ts'];
const TOCADOS = [...LECTURAS, 'src/fisica/constantes.ts', 'src/fisica/aletas.ts'];

describe('una sola función del área de frente del cuerpo', () => {
  for (const ruta of LECTURAS) {
    it(`${ruta} usa cdACuerpoVehiculoM2 y no calcula su propia área de frente`, () => {
      const s = leer(ruta);
      expect(s).toMatch(/cdACuerpoVehiculoM2\(/);
      expect(s).not.toMatch(/areaFrontalM2\(/);
    });
  }
});

describe('nada trata un vehículo de ejemplo como caso especial', () => {
  for (const ruta of TOCADOS) {
    it(`${ruta} no nombra vehículos ni piezas de ejemplo`, () => {
      const s = leer(ruta);
      expect(s).not.toMatch(/_EJEMPLO|contratos\/ejemplos|camionDeReferencia|Avión de dos alas/);
      expect(s).not.toMatch(/['"](w1|w2|f1|b1)['"]/);
    });
  }
});
