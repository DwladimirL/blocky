// F2 · cohete: lo que tarda el paso de física con el cohete subiendo (en ms). No es una prueba de velocidad del CI, que cambia de una máquina a otra:
// el límite es holgado (la mitad del presupuesto de un paso a 60 Hz) y el número se imprime para la entrega.
import { beforeAll, describe, expect, it } from 'vitest';
import { PASO_FISICA_S } from '../../../src/fisica/constantes';
import { Banco, cohete, iniciarRapier } from './ayudas';

describe('rendimiento del paso de física con el cohete', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('un paso completo (empuje, aire por pieza, Rapier y telemetría) con el cohete subiendo cabe en la mitad del presupuesto de 16,7 ms', () => {
    const b = new Banco(cohete());
    b.correr(60, { empuje: 1 }, false); // calentar: el primer paso carga el WebAssembly y el JIT
    b.correr(60 * 30, { empuje: 1, cabeceo: 0 }, true);
    const t = [...b.tiemposMs].sort((x, y) => x - y);
    const media = t.reduce((s, x) => s + x, 0) / t.length;
    const p95 = t[Math.floor(t.length * 0.95)]!;
    console.log(`paso de física con el cohete subiendo (${t.length} pasos, 30 s de vuelo): media ${media.toFixed(3)} ms · p95 ${p95.toFixed(3)} ms · máx ${t[t.length - 1]!.toFixed(3)} ms · presupuesto ${(PASO_FISICA_S * 1000).toFixed(1)} ms`);
    expect(media).toBeLessThan(PASO_FISICA_S * 1000 * 0.5);
    expect(b.ultimo.telemetria.altitudM).toBeGreaterThan(100);
    b.liberar();
  });
});
