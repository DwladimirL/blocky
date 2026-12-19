// BL-VR-19 · punto 5 (pedido de BL-VR-18): mover un vértice, una arista o una cara con el gizmo deja su paso del historial con nombre y medida
// («Mover cara 90 mm»), también con el enganche del taller que calcula los convexos al soltar (`aplicarMalla`), y el paso se deshace entero.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { nombrePasoSubelemento } from '../../../src/editor/gizmo';
import { bloqueConMalla, caraDeArriba, malla } from '../subsel-f11/ayuda';

describe('nombrePasoSubelemento (pura)', () => {
  it('mover y girar, uno o varios, con su medida sin signo', () => {
    expect(nombrePasoSubelemento({ clase: 'cara', ids: [8] }, { modo: 'mover', delta: [0, 0.025, 0] })).toBe('Mover cara 25 mm');
    expect(nombrePasoSubelemento({ clase: 'vertice', ids: [1, 2, 3] }, { modo: 'mover', delta: [0, -0.01, 0] })).toBe('Mover 3 vértices 10 mm');
    expect(nombrePasoSubelemento({ clase: 'arista', ids: ['3-7'] }, { modo: 'mover', delta: [0.003, 0, 0.004] })).toBe('Mover arista 5 mm');
    expect(nombrePasoSubelemento({ clase: 'arista', ids: ['3-7'] }, { modo: 'girar', eje: 'x', grados: -15 })).toBe('Girar arista 15°');
    expect(nombrePasoSubelemento({ clase: 'vertice', ids: [7] }, { modo: 'mover', delta: [0.0015, 0, 0] })).toBe('Mover vértice 1,5 mm');
  });
});

describe('el paso del gizmo en el historial', () => {
  it('arrastrar la cara de arriba 90 mm deja «Mover cara 90 mm»; deshacer lo quita entero', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'cara', [caraDeArriba(malla(t.modelo, t.uid))]);
    t.gizmo.empezarArrastre('flechaY');
    t.gizmo.arrastrar(0.0937);
    expect(t.gizmo.soltar().ok).toBe(true);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Mover cara 90 mm');
  });
  it('con el enganche del taller (aplicarMalla que aplica con aplicarCambio), el paso lleva igual el nombre y aplicarCambio vuelve a ser el de siempre', () => {
    const recibidos: (string | undefined)[] = [];
    const t = bloqueConMalla({
      gizmo: {
        aplicarMalla: (g: GrafoVehiculo, _p, nombre) => {
          recibidos.push(nombre);
          t.modelo.aplicarCambio(g);
        },
      },
    });
    const aplicarCambio = t.modelo.aplicarCambio;
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    expect(t.gizmo.moverSubelementoMm([0, 25, 0]).ok).toBe(true);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Mover vértice 25 mm');
    expect(recibidos).toEqual(['Mover vértice 25 mm']);
    expect(Object.prototype.hasOwnProperty.call(t.modelo, 'aplicarCambio')).toBe(false);
    expect(t.modelo.aplicarCambio).toBe(aplicarCambio);
    const largo = t.modelo.historial.largo;
    t.modelo.deshacer();
    expect(t.modelo.historial.indice).toBe(largo - 2);
  });
  it('girar una arista con números deja «Girar arista 15°»', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'arista', ['3-7']);
    expect(t.gizmo.girarSubelemento('x', 15).ok).toBe(true);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Girar arista 15°');
  });
});
