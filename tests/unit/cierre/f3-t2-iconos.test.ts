// Cierre F3 tanda 2 (BL-T3-TREN): la paleta no pinta el rombo de «sin ícono» en ninguna categoría del catálogo base, transmisión incluida.
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE } from '../../../src/catalogo';
import { ICONOS } from '../../../src/ui/interfaz';

describe('íconos de la paleta', () => {
  it('la categoría «transmision» tiene su ícono', () => {
    expect(ICONOS.transmision).toBeTruthy();
    expect(ICONOS.transmision).not.toBe('◆');
  });

  it('las piezas de transmisión del catálogo base (eje y caja de cambios) caen en esa categoría y muestran su ícono, no el rombo', () => {
    const piezas = CATALOGO_BASE.piezas.filter((p) => p.categoria === 'transmision');
    expect(piezas.map((p) => p.id).sort()).toEqual(['caja-cambios', 'eje-transmision']);
    for (const p of piezas) expect(ICONOS[p.categoria]).toBe(ICONOS.transmision);
  });
});
