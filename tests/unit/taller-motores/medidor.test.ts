// Taller de motores (F21): el medidor de cortes.
import { describe, expect, it } from 'vitest';
import { DURA_MS, Medidor, decirInforme, resumir, type Muestra } from '../../../src/taller-motores/medidor';

/** Cuadros parejos de 8 ms, menos los que se digan. */
function cuadros(n: number, largos: Record<number, [number, number]> = {}): Muestra[] {
  let t = 0;
  return Array.from({ length: n }, (_, i) => {
    const entre = largos[i]?.[0] ?? 8;
    t += entre;
    return { t, entre, cuentas: largos[i + 1]?.[1] ?? 2 };
  });
}

describe('medidor de cortes', () => {
  it('sin cuadros largos no inventa cortes, tampoco a 30 por segundo', () => {
    expect(resumir(cuadros(500), []).cortes).toEqual([]);
    expect(resumir(cuadros(100).map((m) => ({ ...m, entre: 33 })), []).cortes).toEqual([]);
  });
  it('cuenta cada corte, con lo que acababa de pasar y cuánto fue de cuentas', () => {
    const m = cuadros(500, { 200: [90, 5], 400: [60, 50] });
    const r = resumir(m, [{ t: m[199]!.t - 20, que: 'meter primera' }]);
    expect(r.mediana).toBe(8);
    expect(r.cortes.map((c) => [c.ms, c.cuentas, c.tras])).toEqual([[90, 5, 'meter primera'], [60, 50, null]]);
  });
  it('distingue si se paró todo el navegador o solo el dibujo', () => {
    const m = cuadros(500, { 200: [600, 2], 400: [80, 3] });
    const paros = [{ t: m[200]!.t - 4, ms: 590 }];
    const r = resumir(m, [], paros);
    expect(r.cortes.map((c) => c.todo)).toEqual([true, false]);
    expect(decirInforme(r, 0, 'equipo')).toMatch(/600 ms: se congeló el navegador entero[\s\S]*80 ms: 3 ms de cuentas[\s\S]*En 1 se paró también/);
    expect(resumir(m, []).cortes[0]!.todo).toBeNull();
  });
  it('mide veinte segundos y da el texto una sola vez', () => {
    const x = new Medidor();
    x.empezar(0, 3);
    let sale: string | null = null;
    let veces = 0;
    for (let t = 10; t <= DURA_MS + 100; t += 10) {
      const r = x.cuadro({ t, entre: t === 5000 ? 70 : 10, cuentas: 2 }, () => 4, () => 'equipo');
      if (r) [sale, veces] = [r, veces + 1];
    }
    expect(veces).toBe(1);
    expect(x.activo).toBe(false);
    expect(sale).toContain('100 cuadros por segundo');
    expect(sale).toContain('1 corte de la imagen');
    expect(sale).toContain('1 corte del sonido');
  });
});
