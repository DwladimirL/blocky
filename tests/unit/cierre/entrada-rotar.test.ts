// Cierre T1 (D-25): acciones abstractas rotarX, rotarY y rotarZ, con tecla y con toque.
import { describe, expect, it } from 'vitest';
import { BOTONES, accionesVacias } from '../../../src/contratos/entrada';
import { EstadoEntrada } from '../../../src/entrada/entrada';

describe('acciones de giro por eje', () => {
  it('el contrato las lista junto a las anteriores', () => {
    for (const b of ['rotar', 'rotarX', 'rotarY', 'rotarZ', 'siguientePunto', 'anteriorPunto'] as const) expect(BOTONES).toContain(b);
    const v = accionesVacias({ modo: 'taller', vehiculo: 'tierra' });
    expect(v.botones.rotarX).toBe(false);
    expect(v.pulsados.rotarZ).toBe(false);
  });

  it('en el taller, las teclas X, Y y Z pulsan su acción una sola vez; R sigue siendo «rotar»', () => {
    const e = new EstadoEntrada();
    for (const [codigo, accion] of [['KeyX', 'rotarX'], ['KeyY', 'rotarY'], ['KeyZ', 'rotarZ'], ['KeyR', 'rotar']] as const) {
      expect(e.procesarTecla(codigo, true)).toBe(true);
      const a = e.leer(1);
      expect(a.pulsados[accion]).toBe(true);
      expect(a.fuente).toBe('teclado');
      expect(e.leer(2).pulsados[accion]).toBe(false); // mantenida no repite
      e.procesarTecla(codigo, false);
      e.leer(3);
    }
  });

  it('Ctrl+Z sigue deshaciendo y no gira; Ctrl+X no gira', () => {
    const e = new EstadoEntrada();
    expect(e.procesarTecla('KeyZ', true, { ctrl: true, shift: false })).toBe(true);
    const a = e.leer(1);
    expect(a.pulsados.deshacer).toBe(true);
    expect(a.pulsados.rotarZ).toBe(false);
    expect(e.procesarTecla('KeyX', true, { ctrl: true, shift: false })).toBe(false);
    expect(e.leer(2).pulsados.rotarX).toBe(false);
  });

  it('al manejar, esas teclas no hacen nada', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    // F17 (BL-T17-VISTA): X es ahora «Ver por dentro» en la prueba; sigue sin girar nada.
    expect(e.procesarTecla('KeyX', true)).toBe(true);
    expect(e.leer(1).pulsados.rotarX).toBe(false);
  });

  it('el botón en pantalla da la misma acción, una vez, con fuente «toque»; perder el foco suelta la tecla', () => {
    const e = new EstadoEntrada();
    e.pulsarUnaVez('rotarY');
    const a = e.leer(1);
    expect(a.pulsados.rotarY).toBe(true);
    expect(a.fuente).toBe('toque');
    expect(e.leer(2).pulsados.rotarY).toBe(false);
    e.procesarTecla('KeyZ', true);
    e.soltarTodo();
    expect(e.leer(3).botones.rotarZ).toBe(false);
  });
});
