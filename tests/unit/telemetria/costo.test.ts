// BL-MJ-9: cuánto suma el registro por cuadro (meta < 0,2 ms). Se mide el caso caro: búfer lleno (pisa lo viejo) y una muestra en cada cuadro;
// a 60 cuadros por segundo solo uno de cada 6 guarda muestra, así que el costo real por cuadro es menor que el medido aquí.
import { describe, expect, it } from 'vitest';
import { RegistroTelemetria } from '../../../src/telemetria/muestras';
import { registrarTelemetria } from '../../../src/telemetria/registro';
import type { Contexto } from '../../../src/arranque/contexto';
import { PruebaFalsa } from './falsa';

function medirMs(n: number, cuadro: (i: number) => void): number {
  for (let i = 0; i < 2000; i++) cuadro(i); // calentar el JIT
  const t0 = performance.now();
  for (let i = 0; i < n; i++) cuadro(i);
  return (performance.now() - t0) / n;
}

describe('costo del registro por cuadro', () => {
  it('muestrear con el búfer lleno, una muestra en cada cuadro, cuesta menos de 0,2 ms', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    p.telemetria.rpmMotor = 2000;
    p.avanzar(301, (q) => r.cuadro(q));
    expect(r.bufer.largo).toBe(3000);
    const ms = medirMs(20000, () => {
      p.tiempoS += 0.1; // fuerza una muestra en cada llamada
      p.telemetria.velocidadKmh = p.tiempoS;
      r.cuadro(p);
    });
    console.log(`BL-MJ-9 costo: muestra con búfer lleno = ${(ms * 1000).toFixed(2)} µs por cuadro`);
    expect(ms).toBeLessThan(0.2);
  });

  it('un cuadro sin muestra (5 de cada 6 a 60 FPS) cuesta todavía menos', () => {
    const r = new RegistroTelemetria();
    const p = PruebaFalsa.electrico();
    r.cuadro(p);
    const ms = medirMs(100000, () => r.cuadro(p));
    console.log(`BL-MJ-9 costo: cuadro sin muestra = ${(ms * 1000).toFixed(3)} µs`);
    expect(ms).toBeLessThan(0.02);
  });

  it('la función que llama el bucle (sin DOM) muestrea la prueba del contexto y cuesta menos de 0,2 ms; fuera de la prueba no muestrea', () => {
    const p = PruebaFalsa.electrico();
    const ctx = { prueba: p } as unknown as Contexto;
    const r = new RegistroTelemetria();
    const cuadro = registrarTelemetria(ctx, r);
    const ms = medirMs(20000, (i) => {
      p.tiempoS += 1 / 60;
      cuadro(i * 16.7);
    });
    console.log(`BL-MJ-9 costo: cuadro del bucle a 60 FPS = ${(ms * 1000).toFixed(2)} µs`);
    expect(ms).toBeLessThan(0.2);
    expect(r.bufer.largo).toBeGreaterThan(0);
    (ctx as { prueba: unknown }).prueba = null;
    const antes = r.bufer.largo;
    cuadro(0);
    expect(r.bufer.largo).toBe(antes);
  });
});
