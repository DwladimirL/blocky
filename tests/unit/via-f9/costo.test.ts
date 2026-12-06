// BL-T9-VIA (criterio 12 de F9, blando): el costo de la guía por paso con 200 tramos no sube más de 5 % sobre F8. La guía por segmento solo suma, por paso,
// una búsqueda en `rangosGuia` cuando la vía la tiene; sin trazos que fallen no suma nada. Aquí: la misma medida de BL-T8-VIA (cuatro ruedas y la búsqueda
// del final) con su meta de F8 (< 0,5 ms) y la misma medida en una vía de 200 tramos con trazos que guían en parte. La comparación F8 contra F9 en el mismo
// proceso (intercalada, 30 rondas) se anota en la entrega: no se fija aquí porque depende de la máquina.
import { describe, expect, it } from 'vitest';
import type { PosicionEnVia, TramoVia } from '../../../src/contratos/rieles';
import type { Vec3 } from '../../../src/contratos/comunes';
import { avanzarEnVia, muestrearVia, prepararVia, RADIO_MIN_M, unirTramo } from '../../../src/contratos/rieles';
import type { Via } from '../../../src/contratos/rieles';
import { centroDeRiel, contactoConRiel, distanciaParaFrenarM, finDentroDe, muestraSuavizada, seguirEnVia } from '../../../src/rieles';

const anotar = (s: string) => (globalThis as { process?: { stderr: { write(s: string): void } } }).process?.stderr.write(s);
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** 200 tramos encadenados; con `trazos`, uno de cada diez es un trazo libre de 5 puntos que no guía en su segmento del medio. */
function via200(trazos: boolean): Via {
  let via: Via = { id: 'larga', nombre: 'larga', tramos: [] };
  for (let i = 0; i < 200; i++) {
    const forma: TramoVia['forma'] =
      trazos && i % 10 === 5
        ? { tipo: 'libre', puntos: [[0, 0, 0], [0, 0, 8], [1, 0, 10], [1, 0, 18], [1, 0, 26]] }
        : i % 2 === 0
          ? { tipo: 'recto', largoM: 2 }
          : { tipo: 'curva', radioM: RADIO_MIN_M * 3, anguloGrados: i % 4 === 1 ? 15 : -15 };
    via = unirTramo(via, { id: `t${i}`, forma, posicion: [0, 0, 0], rumboGrados: 0 }, i === 0 ? undefined : { tramo: `t${i - 1}`, lado: 'fin' });
  }
  return via;
}

function medir(via: Via, desde: string): number {
  const prep = prepararVia(via);
  let base: PosicionEnVia = { tramo: desde, distanciaM: 0.5, sentido: 1 };
  const ruedas = [0, 0, 1, 1].map((dz, i) => ({ pos: avanzarEnVia(prep, base, dz).posicion, lado: (i % 2 === 0 ? 1 : -1) as 1 | -1 }));
  const tiempos: number[] = [];
  for (let k = 0; k < 400; k++) {
    base = avanzarEnVia(prep, base, 0.005).posicion;
    const t0 = performance.now();
    for (const r of ruedas) {
      const m0 = muestrearVia(prep, r.pos)!;
      const p: Vec3 = [m0.posicion[0] + m0.tangente[0] * 0.005, m0.posicion[1] + 0.3, m0.posicion[2] + m0.tangente[2] * 0.005];
      const s = seguirEnVia(prep, r.pos, p)!;
      r.pos = s.posicion;
      const m = muestraSuavizada(prep, s.posicion, s.muestra);
      contactoConRiel(m, r.lado, centroDeRiel(m, r.lado), [0, -1, 0]);
    }
    finDentroDe(prep, ruedas[0]!.pos, 1, distanciaParaFrenarM(6, 0.35));
    finDentroDe(prep, ruedas[3]!.pos, -1, 0.5);
    tiempos.push(performance.now() - t0);
  }
  return mediana(tiempos.slice(50));
}

describe('costo de la guía con 200 tramos (criterio 12)', () => {
  it('sin trazos que fallen y con 20 trazos que guían en parte, la guía de un paso cuesta menos de 0,5 ms (la meta de F8)', () => {
    const sin = via200(false);
    const con = via200(true);
    expect(prepararVia(con).rangosGuia?.size).toBe(20);
    const a = medir(sin, 't100');
    // Las ruedas en el trazo t105, dentro de su primer rango que guía.
    const b = medir(con, 't105');
    anotar(`\n[BL-T9-VIA] guía por paso, 200 tramos: ${a.toFixed(4)} ms sin trazos que fallen · ${b.toFixed(4)} ms en un trazo que guía en parte\n`);
    expect(a).toBeLessThan(0.5);
    expect(b).toBeLessThan(0.5);
  });
});
