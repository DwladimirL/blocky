// F19 (BL-T19-PIEZAS, `Transmision.md`): la forma de cada pieza (una malla, dentro de su caja, distinta de las demás), las dos mitades de una rota y cuántas llamadas suma.
import { BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { DibujoTransmision, geometriaDeTransmision, partida } from '../../../src/render/transmision';
import { medidasLocales, colliderEscalado } from '../../../src/vehiculo/geometria';
import { completo, def, pieza } from './ayudas';

const g = completo();
const TIPOS = ['acople', 'caja-marchas', 'cardan', 'diferencial'];
const forma = (p: PiezaColocada) => geometriaDeTransmision(def(p.tipo), p)!;
const caras = (x: BufferGeometry) => x.getAttribute('position').count / 3;

describe('las formas', () => {
  it('cada una cabe en su caja de choque, en una sola malla, y no pasa de 1 500 triángulos', () => {
    const cuantos = TIPOS.map((t) => {
      const p = pieza(g, t);
      const x = forma(p);
      x.computeBoundingBox();
      const caja = medidasLocales(colliderEscalado(def(t)!, p));
      const mide = x.boundingBox!.getSize(new Vector3()).toArray();
      mide.forEach((m, i) => expect([t, i, m <= caja[i]! + 0.011]).toEqual([t, i, true]));
      return [t, caras(x)];
    });
    console.info('[BL-T19-PIEZAS] triángulos:', cuantos.map(([t, n]) => `${t} ${n}`).join(' · '));
    expect(cuantos.every(([, n]) => (n as number) <= 1500)).toBe(true);
  });

  it('el convertidor no se ve como el embrague, y la caja tiene una costilla por marcha', () => {
    const a = pieza(g, 'acople');
    expect(caras(forma({ ...a, transmision: { acople: 'convertidor' } }))).not.toBe(caras(forma(a)));
    const c = pieza(g, 'caja-marchas');
    expect(caras(forma(c)) - caras(forma({ ...c, transmision: { marchas: [3, 2, 1] } }))).toBe(2 * 12);
  });

  it('una pieza que no es de la transmisión no tiene forma suya', () => {
    expect(geometriaDeTransmision(def('bloque'), pieza(g, 'bloque'))).toBeNull();
  });
});

describe('rota', () => {
  it('quedan dos mitades, separadas, con la misma superficie', () => {
    const x = forma(pieza(g, 'cardan'));
    const antes = x.getAttribute('position').array as Float32Array;
    const r = partida(antes, 3);
    const area = (v: ArrayLike<number>) => {
      let s = 0;
      for (let i = 0; i < v.length; i += 9) {
        const [a, b, c] = [0, 3, 6].map((k) => new Vector3(v[i + k], v[i + k + 1], v[i + k + 2])) as [Vector3, Vector3, Vector3];
        s += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      return s;
    };
    expect(area(r) / area(antes)).toBeCloseTo(1, 4);
    const zs = Array.from({ length: r.length / 3 }, (_, i) => r[i * 3 + 2]!);
    // Ninguna cara cruza el corte.
    expect(zs.filter((z) => Math.abs(z) < 0.02)).toEqual([]);
    expect(partida([0, 0, -1, 0, 0, 1], 2)).toHaveLength(12);
  });
});

describe('cuántas llamadas suma', () => {
  it('en el taller, los semiejes juntos son una; ver una pieza a través, dos más; sin transmisión, ninguna', () => {
    const d = new DibujoTransmision();
    d.enTaller({ ...g, piezas: g.piezas.filter((p) => !TIPOS.includes(p.tipo)), uniones: [], giros: [] }, def);
    expect(d.llamadas).toBe(0);
    d.enTaller(g, def);
    expect(d.llamadas).toBe(1);
    d.verAtraves(g, [pieza(g, 'cardan').uid], def);
    expect(d.llamadas).toBe(3);
    d.verAtraves(g, [], def);
    expect(d.llamadas).toBe(1);
  });
});
