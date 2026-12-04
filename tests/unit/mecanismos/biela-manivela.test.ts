// BL-MEC · parte 1: una biela-manivela armada con piezas sueltas se mueve en el banco como dice la fórmula; fuera del banco queda rígida (D-47), salvo con el ajuste «Mecanismos en vivo».
import { beforeAll, describe, expect, it } from 'vitest';
import { BANCO } from '../../../src/mundo/escenarios';
import { iniciarRapier, Mesa, suelo } from '../actuadores/ayudas';
import { bielaManivela, desplazamientoTeorico } from './ayudas';
import { mecanismosEnVivo } from '../../../src/rendimiento/ajustes';

const R = 0.2;
const L = 0.7;

describe('biela-manivela armada con «Unir»', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('en el banco la manivela gira sin tope y el pistón sigue la fórmula; la carrera sale 2 × radio', () => {
    const g = bielaManivela({ radioM: R, largoBielaM: L, rpm: 15 });
    const antes = JSON.stringify(g);
    const m = new Mesa(g, BANCO);
    m.correr(30); // asienta en la mesa sin girar
    const y0 = m.cuerpoDe('p1').posicion[1]! - m.cuerpoDe('b1').posicion[1]!;
    const a0 = m.actuador('m1').posicion;
    let errorMax = 0;
    let min = Infinity;
    let max = -Infinity;
    // 15 rpm = 4 s por vuelta: 6 s son vuelta y media.
    m.correr(360, { m1: 0 }, 0, (_, i) => {
      if (i < 30) return;
      const theta = ((m.actuador('m1').posicion - a0) * Math.PI) / 180;
      const d = m.cuerpoDe('p1').posicion[1]! - m.cuerpoDe('b1').posicion[1]! - y0;
      errorMax = Math.max(errorMax, Math.abs(d - desplazamientoTeorico(R, L, theta)));
      min = Math.min(min, d);
      max = Math.max(max, d);
    });
    const vueltas = Math.abs(m.actuador('m1').posicion - a0) / 360;
    console.log(`[BL-MEC] vueltas ${vueltas.toFixed(2)} · carrera medida ${(max - min).toFixed(4)} m (teórica ${2 * R} m) · error máx contra la fórmula ${(errorMax * 1000).toFixed(1)} mm`);
    expect(vueltas).toBeGreaterThan(1.2);
    expect(max - min).toBeGreaterThan(2 * R - 0.02);
    expect(max - min).toBeLessThan(2 * R + 0.02);
    expect(errorMax).toBeLessThan(0.02);
    expect(JSON.stringify(g)).toBe(antes); // D-11: probar no toca el grafo
    m.liberar();
  });

  it('apagada, la manivela se para y sostiene donde quedó', () => {
    const m = new Mesa(bielaManivela(), BANCO);
    m.correr(120, { m1: 0 });
    m.correr(30);
    const a = m.actuador('m1').posicion;
    m.correr(120);
    expect(Math.abs(m.actuador('m1').posicion - a)).toBeLessThan(3);
    m.liberar();
  });

  it('fuera del banco el mecanismo queda rígido: el pistón no se mueve respecto de la bancada', () => {
    const m = new Mesa(bielaManivela(), suelo());
    m.correr(30);
    const y0 = m.cuerpoDe('p1').posicion[1]! - m.cuerpoDe('b1').posicion[1]!;
    m.correr(240, { m1: 0 });
    const y1 = m.cuerpoDe('p1').posicion[1]! - m.cuerpoDe('b1').posicion[1]!;
    expect(Math.abs(y1 - y0)).toBeLessThan(0.01);
    expect(m.sim.cuerpoDe('p1')).toBe(m.sim.cuerpoDe('b1'));
    m.liberar();
  });

  it('con «Mecanismos en vivo» (ajuste de rendimiento) se mueve también fuera del banco', () => {
    const m = new Mesa(bielaManivela(), suelo(), { mecanismosEnVivo: true });
    expect(m.sim.cuerpoDe('p1')).not.toBe(m.sim.cuerpoDe('b1'));
    m.correr(30);
    const a0 = m.actuador('m1').posicion;
    m.correr(240, { m1: 0 });
    expect(Math.abs(m.actuador('m1').posicion - a0)).toBeGreaterThan(180);
    m.liberar();
  });

  it('el ajuste vale apagado sin navegador (Node)', () => {
    expect(mecanismosEnVivo()).toBe(false);
  });
});
