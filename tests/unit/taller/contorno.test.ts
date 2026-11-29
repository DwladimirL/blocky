import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { contornoSoldadura } from '../../../src/render/contorno';

const def = cargarCatalogo().obtener('bloque')!;
const en = (uid: string, x: number): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });

describe('render: contorno de una soldadura', () => {
  it('un bloque suelto: 12 aristas', () => {
    expect(contornoSoldadura([{ def, pieza: en('b1', 0) }]).length / 6).toBe(12);
  });

  it('dos bloques soldados se ven como un prisma: la cara de contacto y las aristas coplanares desaparecen', () => {
    const seg = contornoSoldadura([
      { def, pieza: en('b1', 0) },
      { def, pieza: en('b2', 0.5) },
    ]);
    // 4 aristas largas partidas en 2 + 4 aristas por cada extremo = 16 (sin el anillo de la costura, que serían 8 más).
    expect(seg.length / 6).toBe(16);
  });
});
