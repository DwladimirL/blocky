// BL-T3-PANEL · la masa de un motor de cilindros sigue su configuración y su material (antes era la fija del motor base, sin importar cuántos cilindros).
import { describe, expect, it } from 'vitest';
import { PIEZA_MOTOR_CILINDROS } from '../../../src/catalogo';
import { calcularHoja } from '../../../src/stats/calculo';
import { masaDeMotorKg, masaKg } from '../../../src/vehiculo/geometria';
import { cambiarCilindro, configuracionDe, fijarNumeroDeCilindros } from '../../../src/editor/motor';
import { def, pieza, vehiculoConMotor } from './ayudas';

describe('masaKg de un motor de cilindros', () => {
  it('sin motor ni material elegidos es la masa fija de su definición (nada cambia para un plano de antes)', () => {
    expect(masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros'))).toBe(PIEZA_MOTOR_CILINDROS.masa.modo === 'fija' ? PIEZA_MOTOR_CILINDROS.masa.kg : NaN);
  });

  it('con más cilindros pesa más; con cilindros más chicos, menos', () => {
    const base = configuracionDe(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros'));
    const seis = masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros', { motor: fijarNumeroDeCilindros(base, 6).config }));
    const dos = masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros', { motor: fijarNumeroDeCilindros(base, 2).config }));
    const normal = masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros'));
    expect(seis).toBeGreaterThan(normal);
    expect(dos).toBeLessThan(normal);
    const chico = masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros', { motor: cambiarCilindro(base, 0, 'diametroMm', 50).config }));
    expect(chico).toBeLessThan(normal);
  });

  it('el material de la pieza es el del bloque: acero pesa más que aluminio y fibra menos que acero', () => {
    const m = (material: 'aluminio' | 'acero' | 'fibra') => masaDeMotorKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros', { material }));
    expect(m('acero')).toBeGreaterThan(m('aluminio'));
    expect(m('fibra')).toBeLessThan(m('acero'));
    // Madera no está permitida para el motor: se ignora, igual que en el resto del vehículo.
    expect(masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros', { material: 'madera' }))).toBe(masaKg(PIEZA_MOTOR_CILINDROS, pieza('m1', 'motor-cilindros')));
  });

  it('la hoja de stats del vehículo la usa: cambiar el material del motor cambia la masa del vehículo', () => {
    const antes = calcularHoja(vehiculoConMotor(), def).masa.valor!;
    const despues = calcularHoja(vehiculoConMotor({ material: 'acero' }), def).masa.valor!;
    expect(despues).toBeGreaterThan(antes);
  });
});
