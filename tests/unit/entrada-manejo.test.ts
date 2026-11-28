import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../src/catalogo';
import { ACELERAR_Y_GIRAR, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ORDENES_EJEMPLO } from '../../src/contratos/ejemplos';
import { EJES } from '../../src/contratos/entrada';
import { EstadoEntrada } from '../../src/entrada/entrada';
import { generarOrdenes, puedeManejarse } from '../../src/manejo/ordenes';

const def = cargarCatalogo(CATALOGO_EJEMPLO).obtener;

describe('AccionesEntrada (entrada-controles)', () => {
  it('teclado WASD/flechas → ejes de -1 a 1, con el perfil activo', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyW', true);
    e.procesarTecla('ArrowUp', true);
    e.procesarTecla('KeyD', true);
    const a = e.leer(1);
    expect(a.ejes.acelerar).toBe(1);
    expect(a.ejes.girar).toBe(1);
    expect(a.perfil.modo).toBe('manejo');
    for (const k of EJES) expect(Math.abs(a.ejes[k])).toBeLessThanOrEqual(1);
  });

  it('el joystick táctil fija ejes; al soltar o perder el foco, todo vuelve a 0', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.fijarEje('acelerar', 2);
    e.botonTactil('frenar', true);
    let a = e.leer(1);
    expect(a.ejes.acelerar).toBe(1);
    expect(a.botones.frenar).toBe(true);
    expect(a.fuente).toBe('toque');
    e.procesarTecla('KeyW', true);
    e.soltarTodo();
    a = e.leer(2);
    expect(a.ejes.acelerar).toBe(0);
    expect(a.botones.frenar).toBe(false);
  });

  it('botones del taller: Ctrl+Z deshace, Enter coloca, una sola vez por pulsación', () => {
    const e = new EstadoEntrada();
    e.procesarTecla('KeyZ', true, { ctrl: true, shift: false });
    e.procesarTecla('Enter', true);
    let a = e.leer(1);
    expect(a.pulsados.deshacer).toBe(true);
    expect(a.pulsados.colocar).toBe(true);
    a = e.leer(2);
    expect(a.pulsados.colocar).toBe(false);
    expect(a.botones.colocar).toBe(true);
  });
});

describe('OrdenesPiezas (manejo-vehiculo)', () => {
  it('acelerar a fondo → orden al motor con su demanda en W, y órdenes a las ruedas', () => {
    const o = generarOrdenes(ACELERAR_Y_GIRAR, CARRO_EJEMPLO, def, 3);
    const motor = o.ordenes.find((x) => x.pieza === 'm1')!;
    expect(motor).toMatchObject({ tipo: 'acelerar', intensidad: 1, demandaW: 8000 });
    expect(o.ordenes.filter((x) => x.tipo === 'girar')).toHaveLength(4);
    expect(o.demandaTotalW).toBe(8000);
    expect(ORDENES_EJEMPLO.ordenes[0]!.demandaW).toBe(motor.demandaW);
  });

  it('un vehículo sin motor ni control no entra en modo manejo', () => {
    expect(puedeManejarse(CARRO_EJEMPLO, def).ok).toBe(true);
    const r = puedeManejarse({ ...structuredClone(CARRO_EJEMPLO), controles: [] }, def);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('no tiene motor ni control');
  });
});
