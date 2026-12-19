// BL-MJ-22: las mismas teclas en taller, vía y escenario (Ctrl o Cmd + Z, Ctrl + Y, Ctrl + Mayús + Z) y el HTML de la lista del historial visible.
import { describe, expect, it } from 'vitest';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { htmlListaHistorial, BOTONES_HISTORIAL } from '../../../src/ui/historial';
import { Historial } from '../../../src/historial/historial';

describe('mismas teclas en los tres modos', () => {
  for (const [modo, via] of [
    ['taller', false],
    ['vía y escenario (modo Vía del taller)', true],
  ] as const) {
    it(`${modo}: Ctrl/Cmd + Z deshace; Ctrl + Y y Ctrl + Mayús + Z rehacen`, () => {
      const e = new EstadoEntrada();
      e.cambiarPerfil({ modo: 'taller' } as never);
      e.fijarModoVia(via);
      const casos: [string, { ctrl: boolean; shift: boolean }, 'deshacer' | 'rehacer'][] = [
        ['KeyZ', { ctrl: true, shift: false }, 'deshacer'],
        ['KeyY', { ctrl: true, shift: false }, 'rehacer'],
        ['KeyZ', { ctrl: true, shift: true }, 'rehacer'],
      ];
      let t = 1;
      for (const [c, mod, b] of casos) {
        e.procesarTecla(c, true, mod);
        e.procesarTecla(c, false, mod);
        const a = e.leer(t++);
        expect(a.pulsados[b]).toBe(true);
      }
    });
  }
});

describe('lista del historial visible', () => {
  it('el más nuevo arriba, el de ahora marcado, los deshechos como «deshecho»; texto escapado', () => {
    const h = new Historial(0, { documento: 'via' });
    h.registrar(1, 'Colocar recto 2 m');
    h.registrar(2, 'Borrar <tramo>');
    h.deshacer();
    const html = htmlListaHistorial('via', h.pasos());
    expect(html).toContain('Historial · Vía');
    expect(html).toContain('2 pasos');
    const filas = [...html.matchAll(/data-indice="(\d)"/g)].map((m) => Number(m[1]));
    expect(filas).toEqual([2, 1, 0]);
    expect(html).toMatch(/data-indice="1"[^>]*data-estado="ahora"[^>]*aria-selected="true"/);
    expect(html).toMatch(/data-indice="2"[^>]*data-estado="deshecho"/);
    expect(html).toContain('Borrar &lt;tramo&gt;');
    expect(html).toContain('role="listbox"');
  });

  it('cada ↶ ↷ de taller, vía y escenario abre su documento', () => {
    expect(BOTONES_HISTORIAL.deshacer).toBe('vehiculo');
    expect(BOTONES_HISTORIAL['via-deshacer']).toBe('via');
    expect(BOTONES_HISTORIAL['esc-rehacer']).toBe('escenario');
  });
});
