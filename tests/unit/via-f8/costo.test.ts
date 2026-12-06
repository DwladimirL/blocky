// BL-T8-VIA (criterio 15 de F8): el costo de guiar al tren por paso con una vía de 200 tramos. Meta < 0,5 ms por paso para la guía (sin medir en un iPhone:
// esto se mide en la máquina de las pruebas). La guía por paso: seguir cada rueda de tren sobre la vía, su contacto con el riel, y buscar el final hacia adelante y atrás.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PosicionEnVia, TramoVia } from '../../../src/contratos/rieles';
import { avanzarEnVia, muestrearVia, prepararVia, RADIO_MIN_M } from '../../../src/contratos/rieles';
import { centroDeRiel, contactoConRiel, distanciaParaFrenarM, finDentroDe, muestraSuavizada, seguirEnVia } from '../../../src/rieles';
import { encadenar, escenarioCon, iniciarRapier, Tren } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** 200 tramos: rectos y curvas suaves que van a un lado y al otro (una vía larga que no se cierra). */
function via200() {
  const f: TramoVia['forma'][] = [];
  for (let i = 0; i < 100; i++) f.push({ tipo: 'recto', largoM: 2 }, { tipo: 'curva', radioM: RADIO_MIN_M * 3, anguloGrados: i % 2 === 0 ? 15 : -15 });
  return encadenar('larga', f);
}

/** Escribe la cifra medida en la salida de las pruebas (la entrega la anota). */
const anotar = (s: string) => (globalThis as { process?: { stderr: { write(s: string): void } } }).process?.stderr.write(s);

const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('costo de la guía con 200 tramos (criterio 15)', () => {
  it('la guía de un paso (4 ruedas y la búsqueda del final) cuesta menos de 0,5 ms', () => {
    const v = via200();
    expect(v.tramos).toHaveLength(200);
    const prep = prepararVia(v);
    expect(prep.guian.size).toBe(200);
    // Cuatro ruedas a mitad de la vía, una tras otra.
    let base: PosicionEnVia = { tramo: v.tramos[100]!.id, distanciaM: 0.5, sentido: 1 };
    const ruedas = [0, 0, 1, 1].map((dz, i) => ({ pos: avanzarEnVia(prep, base, dz).posicion, lado: (i % 2 === 0 ? 1 : -1) as 1 | -1 }));
    const tiempos: number[] = [];
    for (let k = 0; k < 400; k++) {
      // El tren avanza 0,1 m por paso (6 m/s).
      base = avanzarEnVia(prep, base, 0.1).posicion;
      const t0 = performance.now();
      for (const r of ruedas) {
        const m0 = muestrearVia(prep, r.pos)!;
        const p: Vec3 = [m0.posicion[0] + m0.tangente[0] * 0.1, m0.posicion[1] + 0.3, m0.posicion[2] + m0.tangente[2] * 0.1];
        const s = seguirEnVia(prep, r.pos, p)!;
        r.pos = s.posicion;
        const m = muestraSuavizada(prep, s.posicion, s.muestra);
        contactoConRiel(m, r.lado, [...centroDeRiel(m, r.lado)].map((x, j) => (j === 1 ? x + 0.3 : x)) as Vec3, [0, -1, 0]);
      }
      const frenada = distanciaParaFrenarM(6, 0.35);
      finDentroDe(prep, ruedas[0]!.pos, 1, frenada);
      finDentroDe(prep, ruedas[3]!.pos, -1, 0.5);
      tiempos.push(performance.now() - t0);
    }
    const ms = mediana(tiempos.slice(50));
    anotar(`\n[BL-T8-VIA] guía por paso, 200 tramos: mediana ${ms.toFixed(4)} ms\n`);
    expect(ms).toBeLessThan(0.5);
  });

  it('el paso entero de la física con la locomotora en la vía de 200 tramos (informativo: se anota en la entrega)', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(via200()));
    t.correr(60, { acelerar: 1 });
    const tiempos: number[] = [];
    let t0 = performance.now();
    t.correr(300, { acelerar: 1 }, () => {
      const t1 = performance.now();
      tiempos.push(t1 - t0);
      t0 = t1;
    });
    const fuera = t.estadoTren!.ruedasTren - t.estadoTren!.ruedasEnVia;
    t.liberar();
    anotar(`[BL-T8-VIA] paso entero (física + energía + órdenes), 200 tramos: mediana ${mediana(tiempos).toFixed(3)} ms\n`);
    expect(fuera).toBe(0);
  });
});
