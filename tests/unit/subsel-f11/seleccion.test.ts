// F11 · BL-T11-SUBSEL: el caso `subelemento` (D-101) en el editor de la selección: elegir vértice, arista o cara con Modelar abierto, sumar con Mayús,
// la clase del segmento (V, A, C), la placa de `Seleccion.md` v4, Esc por niveles y la selección tras deshacer u otra operación.
import { describe, expect, it } from 'vitest';
import { medidaDeSubelemento, placaDeSubelemento } from '../../../src/editor/seleccion';
import { bloqueConMalla, caraDeArriba, malla } from './ayuda';

describe('F11 · elegir vértices, aristas y caras', () => {
  it('solo con Modelar abierto sobre una pieza con malla; la selección del taller lleva el subelemento y la de F9 sigue en la pieza', () => {
    const t = bloqueConMalla();
    expect(t.sel.eligeSubelementos).toBe(true);
    expect(t.sel.elegirSubelemento(t.uid, 'vertice', [7]).ok).toBe(true);
    expect(t.sel.seleccionTaller).toEqual({ tipo: 'subelemento', pieza: t.uid, clase: 'vertice', ids: [7] });
    expect(t.sel.seleccion).toEqual({ tipo: 'pieza', pieza: t.uid });
    t.sel.cerrarHerramienta();
    expect(t.sel.subelemento).toBeNull();
    const r = t.sel.elegirSubelemento(t.uid, 'cara', [10]);
    expect(r).toEqual({ ok: false, motivo: 'Abre Modelar para elegir vértices, aristas o caras.' });
  });

  it('una pieza sin malla no tiene subelementos y un id que no está no se toma', () => {
    const t = bloqueConMalla();
    expect(t.sel.elegirSubelemento(t.uid, 'cara', [99]).ok).toBe(false);
    expect(t.sel.elegirSubelemento(t.uid, 'arista', ['0-7']).ok).toBe(false);
    expect(t.sel.elegirSubelemento('no-esta', 'vertice', [1]).ok).toBe(false);
    expect(t.sel.subelemento).toBeNull();
  });

  it('Mayús + clic suma o quita de la misma clase; otra clase empieza de nuevo', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    t.sel.elegirSubelemento(t.uid, 'vertice', [6], { sumar: true });
    expect(t.sel.subelemento?.ids).toEqual([7, 6]);
    t.sel.elegirSubelemento(t.uid, 'vertice', [7], { sumar: true });
    expect(t.sel.subelemento?.ids).toEqual([6]);
    t.sel.elegirSubelemento(t.uid, 'arista', ['3-7'], { sumar: true });
    expect(t.sel.subelemento).toEqual({ tipo: 'subelemento', pieza: t.uid, clase: 'arista', ids: ['3-7'] });
  });

  it('la clase del segmento (V, A, C) suelta un subelemento de otra clase; Esc suelta el subelemento y deja la pieza con Modelar', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'cara', [10]);
    t.sel.elegirClaseSubelemento('cara');
    expect(t.sel.subelemento?.clase).toBe('cara');
    t.sel.elegirClaseSubelemento('arista');
    expect(t.sel.claseSubelemento).toBe('arista');
    expect(t.sel.subelemento).toBeNull();
    t.sel.elegirSubelemento(t.uid, 'arista', ['3-7']);
    expect(t.sel.subirNivel()).toBe('subelemento');
    expect(t.sel.seleccionTaller).toEqual({ tipo: 'pieza', pieza: t.uid });
    expect(t.sel.herramienta).toBe('modelar');
    expect(t.sel.subirNivel()).toBe('herramienta');
  });

  it('tocar la pieza otra vez sube al nivel de la pieza; elegir otra cosa lo suelta', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'cara', [10]);
    t.sel.tocarPieza(t.uid);
    expect(t.sel.subelemento).toBeNull();
    t.sel.elegirSubelemento(t.uid, 'cara', [10]);
    t.sel.tocarPieza(null);
    expect(t.sel.seleccionTaller.tipo).toBe('nada');
  });

  it('tras deshacer el paso a malla (la pieza vuelve de fábrica), el subelemento se limpia y queda la pieza', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    t.modelo.deshacer();
    expect(t.sel.subelemento).toBeNull();
    expect(t.sel.seleccion).toEqual({ tipo: 'pieza', pieza: t.uid });
  });

  it('la placa de Seleccion.md v4: clase, pieza y medida', () => {
    const t = bloqueConMalla();
    const m = malla(t.modelo, t.uid);
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    expect(t.sel.nombre()).toBe('Vértice · Bloque · X 500 · Y 500 · Z 500 mm');
    t.sel.elegirSubelemento(t.uid, 'arista', ['3-7']);
    expect(t.sel.nombre()).toBe('Arista · Bloque · 500 mm');
    t.sel.elegirSubelemento(t.uid, 'cara', [caraDeArriba(m)]);
    expect(t.sel.nombre()).toBe('Cara de arriba · Bloque · 500 × 500 mm');
    t.sel.elegirSubelemento(t.uid, 'arista', ['2-3', '3-7', '6-7', '2-6']);
    expect(t.sel.nombre()).toBe('4 aristas · Bloque · 2\u00a0000 mm');
    t.sel.elegirSubelemento(t.uid, 'vertice', [0, 1, 2]);
    expect(t.sel.nombre()).toBe('3 vértices · Bloque');
    // Sin pasar al vehículo: en el marco de la pieza, con el signo.
    expect(medidaDeSubelemento(m, { clase: 'vertice', ids: [0] })).toBe('X −250 · Y −250 · Z −250 mm');
    expect(placaDeSubelemento(m, { clase: 'cara', ids: [8] }, 'Bloque')).toBe('Cara izquierda · Bloque · 500 × 500 mm');
  });

  it('la barra de un subelemento es la de su clase (accionesMoldearPara): Espejo · las de la clase · Quitar · Elegir más · Más', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'cara', [10]);
    const barra = t.sel.accionesMoldear().filter((a) => a.lugar === 'barra').map((a) => a.id);
    expect(barra).toEqual(['espejo', 'dibujar', 'extruir', 'hueco', 'barrer', 'bisel', 'subdividir', 'quitarSubelemento', 'elegirMas', 'mas']);
  });
});
