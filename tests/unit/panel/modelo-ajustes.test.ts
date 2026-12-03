// BL-T3-PANEL · el material y el motor de una pieza entran solo por comandos de `ModeloVehiculo`, con deshacer y rehacer, y el plano los guarda.
import { describe, expect, it } from 'vitest';
import { CONFIGURACION_MOTOR_BASE } from '../../../src/catalogo';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def, vehiculoConMotor } from './ayudas';

const seis: ConfiguracionMotorCilindros = { ...CONFIGURACION_MOTOR_BASE, cilindros: [...CONFIGURACION_MOTOR_BASE.cilindros, { posicionMm: 500, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 }, { posicionMm: 600, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 }] };

describe('ModeloVehiculo.fijarMaterial y fijarMotor: comandos con deshacer', () => {
  it('fijarMaterial pone el material de la pieza, deja UN paso de deshacer y rehacer lo vuelve a poner', () => {
    const m = new ModeloVehiculo(vehiculoConMotor());
    expect(m.puedeDeshacer()).toBe(false);
    expect(m.fijarMaterial('b1', 'acero')).toBe(true);
    expect(m.vista.piezas.find((p) => p.uid === 'b1')!.material).toBe('acero');
    m.deshacer();
    expect(m.vista.piezas.find((p) => p.uid === 'b1')!.material).toBeUndefined();
    expect(m.puedeDeshacer()).toBe(false);
    m.rehacer();
    expect(m.vista.piezas.find((p) => p.uid === 'b1')!.material).toBe('acero');
  });

  it('fijarMotor guarda la configuración del motor; deshacer la devuelve a la de fábrica (sin el campo)', () => {
    const m = new ModeloVehiculo(vehiculoConMotor());
    expect(m.fijarMotor('m1', seis)).toBe(true);
    expect(m.vista.piezas.find((p) => p.uid === 'm1')!.motor!.cilindros).toHaveLength(6);
    m.deshacer();
    expect(m.vista.piezas.find((p) => p.uid === 'm1')!.motor).toBeUndefined();
    m.rehacer();
    expect(m.vista.piezas.find((p) => p.uid === 'm1')!.motor!.cilindros).toHaveLength(6);
  });

  it('material y motor juntos son un solo paso de deshacer', () => {
    const m = new ModeloVehiculo(vehiculoConMotor());
    m.ajustarPieza('m1', { material: 'acero', motor: { ...seis, material: 'acero' } });
    m.deshacer();
    const p = m.vista.piezas.find((x) => x.uid === 'm1')!;
    expect(p.material).toBeUndefined();
    expect(p.motor).toBeUndefined();
    expect(m.puedeDeshacer()).toBe(false);
  });

  it('un cambio que no cambia nada, o una pieza que no existe, no deja paso de deshacer', () => {
    const m = new ModeloVehiculo(vehiculoConMotor({ material: 'acero' }));
    expect(m.fijarMaterial('m1', 'acero')).toBe(false);
    expect(m.fijarMaterial('no-existe', 'acero')).toBe(false);
    expect(m.fijarMotor('m1', null)).toBe(false);
    expect(m.puedeDeshacer()).toBe(false);
  });

  it('null devuelve la pieza al material de su definición (quita el campo)', () => {
    const m = new ModeloVehiculo(vehiculoConMotor({ material: 'acero' }));
    expect(m.fijarMaterial('m1', null)).toBe(true);
    expect(m.vista.piezas.find((p) => p.uid === 'm1')!.material).toBeUndefined();
  });

  it('el grafo que se lee de fuera no se puede cambiar: el cambio entra solo por el comando', () => {
    const m = new ModeloVehiculo(vehiculoConMotor());
    m.grafo.piezas[0]!.material = 'acero';
    expect(m.vista.piezas[0]!.material).toBeUndefined();
  });

  it('el plano guarda el material y el motor: guardar, leer y volver a leer da lo mismo', () => {
    const m = new ModeloVehiculo(vehiculoConMotor());
    m.ajustarPieza('m1', { material: 'acero', motor: { ...seis, material: 'acero' } });
    m.fijarMaterial('b1', 'fibra');
    const leido = leerGrafo(aTexto(m.grafo), (t) => !!def(t));
    expect(leido.ok).toBe(true);
    if (!leido.ok) return;
    expect(leido.camposDescartados).toBeUndefined();
    const motor = leido.grafo.piezas.find((p) => p.uid === 'm1')!;
    expect(motor.material).toBe('acero');
    expect(motor.motor!.cilindros).toHaveLength(6);
    expect(leido.grafo.piezas.find((p) => p.uid === 'b1')!.material).toBe('fibra');
    // Y cargarlo en un modelo se puede deshacer, como cualquier plano.
    const otro = new ModeloVehiculo();
    otro.reemplazar(leido.grafo);
    expect(otro.vista.piezas.find((p) => p.uid === 'm1')!.motor!.cilindros).toHaveLength(6);
  });
});
