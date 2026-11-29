// Tiempo de un paso de física con el carro nuevo (4 rayos, suspensión y neumáticos), en ms de reloj de pared en Node.
// Es la medida de «cuánto cuesta la física», no de FPS: los FPS de un dispositivo no se miden aquí.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOMAS_Y_TRAMO } from '../../../src/mundo/escenarios';
import { Banco, carroDeFilas, iniciarRapier } from './ayudas';

function medir(b: Banco, pasos: number, mando: () => { acelerar: number; girar: number }) {
  const tiempos: number[] = [];
  for (let i = 0; i < pasos; i++) {
    const t0 = performance.now();
    b.correr(1, mando());
    tiempos.push(performance.now() - t0);
  }
  tiempos.sort((a, c) => a - c);
  const media = tiempos.reduce((s, x) => s + x, 0) / tiempos.length;
  return { mediaMs: media, p95Ms: tiempos[Math.floor(tiempos.length * 0.95)]!, maxMs: tiempos[tiempos.length - 1]! };
}

describe('tiempo de un paso de física', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('con el carro de 5 filas conduciendo por las lomas, un paso cuesta una fracción del presupuesto de 1/60 s', () => {
    const b = new Banco(carroDeFilas(5), LOMAS_Y_TRAMO);
    b.correr(120, {}); // calentar: el compilador de JS y Rapier se asientan
    const r = medir(b, 900, () => ({ acelerar: b.rapidez < 8 ? 1 : 0.2, girar: Math.sin(b.ultimo.estado.paso / 40) * 0.5 }));
    // eslint-disable-next-line no-console
    console.log(`paso de física (carro de 5 filas, lomas, Node): media ${r.mediaMs.toFixed(3)} ms · p95 ${r.p95Ms.toFixed(3)} ms · máx. ${r.maxMs.toFixed(2)} ms`);
    // El paso fijo es de 16,7 ms: con margen de sobra para CI lentos, la media debe quedar bajo 4 ms.
    expect(r.mediaMs).toBeLessThan(4);
    b.liberar();
  });
});
