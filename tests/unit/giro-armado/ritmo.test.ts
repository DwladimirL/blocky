// D-155: lo que tarda un paso de la física con un motor armado de 40 piezas girando, en un vehículo de 100, al manejar y en el banco.
import { beforeAll, describe, expect, it } from 'vitest';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { correr, motorEnLinea } from '../hoja-armado/ayudas';
import { carroGrande, def } from './ayudas';

/** El tope es del encargo; ×3 en el CI, como en `motor-chico/ritmo.test.ts`: ahí la máquina no es la nuestra. */
const MARGEN = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI ? 3 : 1;
const PASO_P90_MS = 1;

beforeAll(async () => {
  await iniciarRapier();
});

describe('el paso de la física, solo con el motor girando', () => {
  it.each([
    ['al manejar', () => carroGrande(), SUELO_CON_RAMPA],
    ['en el banco', () => motorEnLinea(4, 100), BANCO],
  ] as const)('%s: p90 de 1 ms o menos', (nombre, hacer, escenario) => {
    const ms: number[] = [];
    const g = hacer();
    expect(g.piezas).toHaveLength(100);
    const r = correr(g, 20, {
      buscar: def,
      escenario,
      cadaPaso: (s, i) => {
        // El primer segundo es de caer al suelo y de compilar.
        if (i >= 60 && s.motoresArmados[0]!.gira) ms.push(s.telemetria.tiempoPasoMs);
      },
    });
    r.sesion.salir();
    ms.sort((a, b) => a - b);
    const q = (x: number) => ms[Math.floor(x * (ms.length - 1))]!;
    console.log(`[giro-armado] paso ${nombre}: ${ms.length} pasos con el motor girando · mediana ${q(0.5).toFixed(3)} ms · p90 ${q(0.9).toFixed(3)} ms · máx. ${q(1).toFixed(2)} ms`);
    expect(ms.length).toBeGreaterThan(600);
    expect(q(0.9)).toBeLessThanOrEqual(PASO_P90_MS * MARGEN);
  });
});
