// F11 · BL-T11-SUBSEL: V/A/C eligen la clase de subelemento solo con Modelar abierta sobre una malla (`TECLAS_F11`); fuera de ahí siguen su uso de siempre.
import { describe, expect, it } from 'vitest';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const sinMod = { ctrl: false, shift: false };

describe('teclas V/A/C de subelemento (TECLAS_F11)', () => {
  it('con Modelar sobre una malla, V/A/C eligen vértice, arista y cara una vez, sin abrir la Vía ni mover la cámara', () => {
    const e = new EstadoEntrada();
    e.fijarModelarMalla(true);
    for (const [tecla, boton] of [['KeyV', 'subelementoVertice'], ['KeyA', 'subelementoArista'], ['KeyC', 'subelementoCara']] as const) {
      expect(e.procesarTecla(tecla, true, sinMod)).toBe(true);
      const a = e.leer(1);
      expect(a.pulsados[boton]).toBe(true);
      expect(a.pulsados.modoVia).toBe(false);
      expect(a.ejes.camaraX).toBe(0);
      e.procesarTecla(tecla, false, sinMod);
      expect(e.leer(2).pulsados[boton]).toBe(false);
    }
  });

  it('la repetición del teclado no vuelve a elegir la clase', () => {
    const e = new EstadoEntrada();
    e.fijarModelarMalla(true);
    e.procesarTecla('KeyV', true, sinMod);
    e.leer(1);
    e.procesarTecla('KeyV', true, sinMod, true);
    expect(e.leer(2).pulsados.subelementoVertice).toBe(false);
  });

  it('fuera de ese contexto V abre la Vía y A mueve la cámara, como siempre', () => {
    const e = new EstadoEntrada();
    e.procesarTecla('KeyV', true, sinMod);
    expect(e.leer(1).pulsados.modoVia).toBe(true);
    e.procesarTecla('KeyV', false, sinMod);
    e.procesarTecla('KeyA', true, sinMod);
    const a = e.leer(2);
    expect(a.ejes.camaraX).toBe(-1);
    expect(a.pulsados.subelementoArista).toBe(false);
  });

  it('con Ctrl siguen siendo pegar, elegir todo y copiar', () => {
    const e = new EstadoEntrada();
    e.fijarModelarMalla(true);
    e.procesarTecla('KeyV', true, { ctrl: true, shift: false });
    e.procesarTecla('KeyA', true, { ctrl: true, shift: false });
    e.procesarTecla('KeyC', true, { ctrl: true, shift: false });
    const a = e.leer(1);
    expect(a.pulsados.pegar && a.pulsados.elegirTodo && a.pulsados.copiar).toBe(true);
    expect(a.pulsados.subelementoVertice || a.pulsados.subelementoArista || a.pulsados.subelementoCara).toBe(false);
  });

  it('al salir del contexto, una A apretada no queda moviendo la cámara', () => {
    const e = new EstadoEntrada();
    e.fijarModelarMalla(true);
    e.procesarTecla('KeyA', true, sinMod);
    e.leer(1);
    e.fijarModelarMalla(false);
    expect(e.leer(2).ejes.camaraX).toBe(0);
  });
});
