// «Manejar» (F21): cuánto se dibuja según lo que aguanta la máquina. Se simula una tarjeta con un costo por punto y una pantalla de 60 cuadros por segundo.
import { describe, expect, it } from 'vitest';
import { PARTE, Ritmo } from '../../../src/taller-motores/manejar/ritmo';

/** `cuesta`: milisegundos con todo, por nivel, de mejor a peor; la mitad va por puntos y la otra no. */
function maquina(cuesta: readonly number[], nivel = 0) {
  const r = new Ritmo();
  r.empieza(0);
  const cambios: string[] = [];
  const partes: number[] = [];
  return {
    r, cambios, partes,
    get nivel() {
      return nivel;
    },
    /** `pesa`: cuánto más cuesta este rato. */
    anda(s: number, pesa = 1) {
      let tarde = 0;
      for (let t = 0; t < s; ) {
        const ms = cuesta[nivel]! * pesa * (0.5 + 0.5 * r.parte ** 2);
        // La pantalla enseña de a cuadros enteros de 16,7 ms.
        const dt = (Math.ceil(ms / 16.667 - 0.02) * 16.667) / 1000;
        t += dt;
        tarde += dt > 0.02 ? dt : 0;
        const q = r.avanzar(dt, nivel < cuesta.length - 1, nivel > 0);
        if (q) {
          nivel += q === 'baja-nivel' ? 1 : -1;
          cambios.push(q);
        }
        partes.push(r.parte);
      }
      return tarde;
    },
  };
}

describe('el ritmo del dibujo', () => {
  it('si alcanza, no toca nada', () => {
    const m = maquina([12, 9]);
    m.anda(60);
    expect([m.nivel, m.r.parte, m.cambios.length]).toEqual([0, PARTE.entera, 0]);
  });
  it('si se atrasa un poco, baja los puntos y no la calidad, y luego casi no pierde cuadros', () => {
    const m = maquina([19, 12, 9]);
    m.anda(5);
    expect(m.nivel).toBe(0);
    expect(m.r.parte).toBeLessThan(0.9);
    // Cada vez que prueba con más se atrasa un momento, y cada vez se atreve menos.
    expect(m.anda(120)).toBeLessThan(6);
    expect(m.nivel).toBe(0);
  });
  it('un rato pesado pasa y recupera los puntos enteros', () => {
    const m = maquina([13, 9]);
    m.anda(6, 1.5);
    expect(m.r.parte).toBeLessThan(0.9);
    m.anda(60);
    expect(m.r.parte).toBe(PARTE.entera);
    expect(m.cambios).toEqual([]);
  });
  it('si ni con menos puntos alcanza, baja de calidad; y vuelve a subir si luego va sobrada, pocas veces', () => {
    const m = maquina([26, 15]);
    m.anda(20, 1.6);
    expect(m.nivel).toBe(1);
    m.anda(400, 0.55);
    expect(m.nivel).toBe(0);
    const otra = maquina([40, 15]);
    otra.anda(900);
    // Una máquina que nunca va a poder no se pasa la vida probando.
    expect(otra.cambios.length).toBeLessThanOrEqual(5);
    expect(otra.nivel).toBe(1);
  });
  it('con el ahorro de batería, a 30 cuadros clavados, no le quita calidad a una máquina que va sobrada', () => {
    const anda = (cuestaMs: number) => {
      const r = new Ritmo();
      r.empieza(0, cuestaMs);
      for (let i = 0; i < 900; i++) r.avanzar(1 / 30, true, false);
      return r.parte;
    };
    expect(anda(9)).toBe(PARTE.entera);
    expect(anda(30)).toBeLessThan(PARTE.entera);
  });
  it('un tirón largo, como volver a la pestaña, no cuenta', () => {
    const r = new Ritmo();
    r.empieza(0);
    for (let i = 0; i < 50; i++) {
      expect(r.avanzar(1.2, true, true)).toBeNull();
      for (let j = 0; j < 30; j++) r.avanzar(1 / 60, true, false);
    }
    expect(r.parte).toBe(PARTE.entera);
    // Pero si todos son así, no es un tirón.
    for (let i = 0; i < 8; i++) r.avanzar(0.2, true, true);
    expect(r.parte).toBeLessThan(PARTE.entera);
  });
});

it('andando no sube de nivel de calidad, que cuesta un tirón: espera a que el carro pare', () => {
  const r = new Ritmo();
  r.empieza(0, 30);
  let sube = 0;
  for (let t = 0; t < 60; t += 1 / 60) if (r.avanzar(1 / 60, true, true, false)) sube++;
  expect(sube).toBe(0);
  expect(r.avanzar(1 / 60, true, true, true) ?? Array.from({ length: 60 }, () => r.avanzar(1 / 60, true, true, true)).find(Boolean)).toBe('sube-nivel');
});
