// F9 · BL-T9-EDITOR: la selección única del taller (`src/editor/seleccion.ts`): se valida tras cada cambio del grafo, «Elegir más», lo unido, Esc por niveles,
// tres herramientas con sus pestañas y el punto que vive solo en la selección.
import { describe, expect, it } from 'vitest';
import type { Herramienta } from '../../../src/editor/taller';
import { herramientaViejaDe } from '../../../src/editor/taller';
import { seleccionDePiezas, seTocan } from '../../../src/editor/seleccion';
import { def, fila, poner, taller } from './ayuda';

describe('taller F9 · selección única', () => {
  it('elegir, sumar con Mayús o «Elegir más», y soltar en el suelo vacío', () => {
    const f = fila();
    f.sel.tocarPieza(f.b1);
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b1 });
    f.sel.tocarPieza(f.b2, { sumar: true });
    expect(f.sel.seleccion).toEqual({ tipo: 'varias', piezas: [f.b1, f.b2] });
    f.sel.tocarPieza(f.b1, { sumar: true });
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b2 });
    // «Elegir más» encendido: cada toque suma o quita, y un toque en el vacío no suelta.
    expect(f.sel.aplicarAccion('elegirMas').ok).toBe(true);
    f.sel.tocarPieza(f.b3);
    expect(f.sel.seleccion).toEqual({ tipo: 'varias', piezas: [f.b2, f.b3] });
    f.sel.tocarPieza(null);
    expect(f.sel.seleccion.tipo).toBe('varias');
    expect(f.sel.subirNivel()).toBe('elegirMas');
    let avisos = 0;
    const dejar = f.sel.escuchar(() => avisos++);
    f.sel.tocarPieza(null);
    dejar();
    f.sel.tocarPieza(f.b1);
    expect(avisos).toBe(1);
    f.sel.tocarPieza(null);
    expect(f.sel.seleccion).toEqual({ tipo: 'nada' });
  });

  it('se valida tras quitar, deshacer y cargar otro plano: nunca apunta a una pieza que no existe', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'varias', piezas: [f.b2, f.b3] });
    f.modelo.quitar(f.b2);
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b3 });
    f.modelo.deshacer();
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b3 });
    // Deshacer hasta antes de b3: la selección se suelta.
    f.modelo.deshacer();
    f.modelo.deshacer();
    expect(f.sel.seleccion).toEqual({ tipo: 'nada' });
    f.modelo.rehacer();
    f.modelo.rehacer();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    const otro = taller('Otro');
    poner(otro.modelo, 'motor-electrico');
    f.modelo.reemplazar(otro.modelo.grafo);
    expect(f.sel.seleccion).toEqual({ tipo: 'nada' });
  });

  it('lo unido: la pieza y todo lo que cuelga; Esc baja de grupo a nada', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    expect(f.sel.aplicarAccion('elegirLoUnido').ok).toBe(true);
    expect(f.sel.seleccion).toMatchObject({ tipo: 'grupo', ancla: f.b2 });
    expect(new Set(f.sel.piezas)).toEqual(new Set([f.b1, f.b2, f.b3, f.r]));
    expect(f.sel.nombre()).toBe('Lo unido · 4 piezas');
    expect(f.sel.subirNivel()).toBe('seleccion');
    expect(f.sel.subirNivel()).toBeNull();
  });

  it('tres herramientas con sus pestañas según la pieza; la batería no tiene Ajustar', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b1 });
    expect(f.sel.acciones().filter((a) => a.lugar === 'barra').map((a) => a.id)).toEqual(['modelar', 'conectar', 'duplicar', 'quitar', 'elegirMas', 'mas']);
    expect(f.sel.pestanas('modelar')).toEqual(['forma', 'puntos', 'huecos']);
    expect(f.sel.pestanas('conectar')).toEqual(['unir', 'soldar']);
    expect(f.sel.abrirHerramienta('modelar').ok).toBe(true);
    expect([f.sel.herramienta, f.sel.pestana]).toEqual(['modelar', 'forma']);
    expect(f.sel.elegirPestana('huecos').ok).toBe(true);
    expect(f.sel.elegirPestana('cable').ok).toBe(false);
    expect(f.sel.abrirHerramienta('ajustar')).toEqual({ ok: false, motivo: 'Esta pieza no tiene nada que ajustar.' });
    // La rueda no se modela: al elegirla con Modelar abierto, la herramienta se cierra sola.
    f.sel.tocarPieza(f.r);
    expect(f.sel.herramienta).toBeNull();
    const bat = poner(f.modelo, 'bateria', { pieza: f.b2, punto: 'y+' });
    f.sel.tocarPieza(bat);
    const ids = f.sel.acciones().map((a) => a.id);
    expect(ids).not.toContain('ajustar');
    expect(f.sel.pestanas('conectar')).toContain('cable');
    expect(f.sel.abrirHerramienta('conectar', 'cable').ok).toBe(true);
    expect(f.sel.subirNivel()).toBe('herramienta');
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: bat });
  });

  it('el punto elegido vive en la selección: abre Modelar · Puntos y Esc lo sube a su pieza', () => {
    const f = fila();
    f.sel.elegirPunto(f.b1, 'v3');
    expect(f.sel.seleccion).toEqual({ tipo: 'punto', pieza: f.b1, punto: 'v3' });
    expect([f.sel.herramienta, f.sel.pestana]).toEqual(['modelar', 'puntos']);
    expect(f.sel.acciones().filter((a) => a.lugar === 'barra').map((a) => a.id)).toEqual(['quitarPunto', 'sumarPunto', 'mas']);
    // Tocar otra vez su pieza no lo suelta; cambiar de pestaña sí lo sube a la pieza.
    f.sel.tocarPieza(f.b1);
    expect(f.sel.seleccion.tipo).toBe('punto');
    expect(f.sel.subirNivel()).toBe('punto');
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b1 });
    expect([f.sel.herramienta, f.sel.pestana]).toEqual(['modelar', 'forma']);
    // Un punto que no existe sube a su pieza.
    f.sel.elegirPunto(f.b1, 'p9');
    expect(f.sel.seleccion).toEqual({ tipo: 'pieza', pieza: f.b1 });
  });

  it('«se tocan» usa la prueba de caras del taller; la barra ofrece Soldar o Unir', () => {
    const f = fila();
    expect(seTocan(f.modelo.grafo, def, f.b1, f.b2)).toBe(true);
    expect(seTocan(f.modelo.grafo, def, f.b2, f.b3)).toBe(false);
    f.sel.elegir(seleccionDePiezas([f.b1, f.b2]));
    expect(f.sel.acciones()[0]!.id).toBe('soldar');
    expect(f.sel.nombre()).toBe('2 piezas · se tocan');
    f.sel.elegir(seleccionDePiezas([f.b2, f.b3]));
    expect(f.sel.acciones()[0]!.id).toBe('unir');
  });

  it('`Herramienta` sigue exportado hasta el cierre y cada herramienta nueva abre la hoja de antes', () => {
    const h: Herramienta = { tipo: 'forma' };
    expect(h.tipo).toBe('forma');
    expect(herramientaViejaDe('modelar', 'forma')).toBe('forma');
    expect(herramientaViejaDe('modelar', 'puntos')).toBe('esculpir');
    expect(herramientaViejaDe('modelar', 'huecos')).toBe('esculpir');
    expect(herramientaViejaDe('conectar', 'unir')).toBe('unir');
    expect(herramientaViejaDe('conectar', 'soldar')).toBe('soldar');
    expect(herramientaViejaDe('conectar', 'cable')).toBe('cable');
    expect(herramientaViejaDe('ajustar', null)).toBe('ajustar');
    expect(herramientaViejaDe(null, null)).toBeNull();
  });
});
