// F11 · BL-T11-OPS-A: tiempo de cada operación con una pieza junto al tope de triángulos de PA-21 (1 536): la malla de relieve de 1 516 triángulos
// (26 × 27 celdas). Las topológicas (extruir, hueco, barrer) sobre el relieve inclinado; las del CSG (booleanas, Atravesar, boceto) sobre la misma con la tapa
// plana, porque sobre el relieve inclinado el paso a malla del núcleo no las acepta (ver la entrega). Imprime la tabla; el tope de la prueba es holgado
// (CI compartido): la cifra que vale es la impresa.
import { describe, expect, it } from 'vitest';
import { operarBooleana } from '../../../src/catalogo/malla/operaciones/booleanas';
import { boceto } from '../../../src/catalogo/malla/operaciones/boceto';
import { barrer, extruir } from '../../../src/catalogo/malla/operaciones/extruir';
import { mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza, ResultadoOperacion } from '../../../src/contratos/malla';
import { validarMalla } from '../../../src/contratos/malla';
import { medirMs, mallaRelieve, triangulos } from './comun';

const LIMITE_MS = 15_000;

describe('tiempos con 1 516 triángulos (tope PA-21 1 536)', () => {
  const relieve = mallaRelieve();
  const plana = mallaRelieve(26, 27, 0);
  const fondo = (m: MallaPieza) => m.caras[m.caras.length - 1]!.id;
  const poste = mallaCaja(100, 1000, 100);
  const triangulo: [number, number][] = [
    [-50, -150],
    [50, -150],
    [0, -50],
  ];
  const casos: [string, MallaPieza, (m: MallaPieza) => ResultadoOperacion][] = [
    ['validarMalla (referencia)', relieve, (m) => ({ ok: validarMalla(m).ok, malla: m }) as ResultadoOperacion],
    ['extruir +100 mm', relieve, (m) => extruir(m, { caras: [fondo(m)], distanciaMm: -0 + 100 })],
    ['hueco ciego 100 mm', relieve, (m) => extruir(m, { caras: [fondo(m)], distanciaMm: -100, margenMm: 100 } as Parameters<typeof extruir>[1])],
    [
      'barrer 2 tramos',
      relieve,
      (m) =>
        barrer(m, {
          caras: [fondo(m)],
          trazoMm: [
            [0, -200, 0],
            [0, -300, 0],
            [50, -400, 0],
          ],
        }),
    ],
    ['restar (poste)', plana, (m) => operarBooleana(m, { tipo: 'restar', otra: poste })],
    ['unir (poste)', plana, (m) => operarBooleana(m, { tipo: 'unir', otra: poste })],
    ['intersecar (poste)', plana, (m) => operarBooleana(m, { tipo: 'intersecar', otra: poste })],
    ['hueco Atravesar', plana, (m) => extruir(m, { caras: [fondo(m)], distanciaMm: -100, margenMm: 100, atravesar: true } as Parameters<typeof extruir>[1])],
    ['boceto cortar', plana, (m) => boceto(m, { vista: 'frente', contornoMm: triangulo, profundidadMm: 100, modo: 'cortar' })],
    ['boceto extruir', plana, (m) => boceto(m, { vista: 'frente', contornoMm: triangulo, profundidadMm: 100, modo: 'extruir' })],
    ['restar sobre relieve inclinado', relieve, (m) => operarBooleana(m, { tipo: 'restar', otra: poste })],
  ];

  it('cada operación termina y da su resultado o su motivo', () => {
    expect(triangulos(relieve)).toBe(1516);
    expect(triangulos(plana)).toBe(1516);
    const filas: string[] = [];
    for (const [nombre, m, op] of casos) {
      const r = op(m);
      const ms = medirMs(() => op(m), 3);
      filas.push(`${nombre.padEnd(32)} ${ms.toFixed(0).padStart(6)} ms  ${r.ok ? `${triangulos(r.malla)} triángulos` : `no: ${r.motivo}`}`);
      expect(ms).toBeLessThan(LIMITE_MS);
      if (nombre !== 'restar sobre relieve inclinado') expect(r.ok, nombre).toBe(true);
    }
    console.log(`\nOPS-A · tiempos (mediana de 3, Node):\n${filas.join('\n')}`);
  });
});
