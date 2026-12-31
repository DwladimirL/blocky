import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { convexosDeVaciado, espesorMaximo, MOTIVOS_VACIAR, vaciar } from '../../../src/catalogo/malla/operaciones/vaciar';
import { biselar, subdividir } from '../../../src/catalogo/malla/operaciones/poligonal';
import { extruir } from '../../../src/catalogo/malla/operaciones/extruir';
import { TOPE_CONVEXOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { cortarPorPlano } from '../../../src/catalogo/malla/operaciones/plano';
import { dot, unitario } from '../../../src/catalogo/malla/rasgos/cara';
import { BLOQUE_CON_HUECO_EJEMPLO, mallaCaja } from '../../../src/contratos/ejemplos/malla';
import { normalDeCara, volumenMallaMm3, type MallaPieza } from '../../../src/contratos/malla';
import { moldearPieza } from '../../../src/editor/malla';
import { CATALOGO, azar, cunaDe, pieza } from '../rasgos-f16/comun';
import { CILINDRO, RIN, carasEn, girado, sale, volumenCerca } from './comun';

const [IZQ, DER, ARRIBA, ABAJO, ADELANTE] = [8, 9, 10, 11, 12];
const CAJA = mallaCaja(500, 500, 500);
const PI = Math.PI;
const vacia = (m: MallaPieza, abiertas: number[], espesorMm: number) => sale(vaciar(m, { abiertas, espesorMm }));

describe('vaciar', () => {
  it('una caja con 1, 2, 3, 4 y 5 caras abiertas da el volumen exacto de sus paredes', () => {
    const v = (...ab: number[]) => volumenMallaMm3(vacia(CAJA, ab, 20));
    expect(v(ARRIBA)).toBe(125e6 - 460 * 460 * 480);
    expect(v(ARRIBA, IZQ)).toBe(125e6 - 480 * 480 * 460);
    expect(v(ARRIBA, ABAJO)).toBe(125e6 - 460 * 460 * 500);
    expect(v(ARRIBA, IZQ, ADELANTE)).toBe(125e6 - 480 ** 3);
    expect(v(ARRIBA, IZQ, DER, ADELANTE)).toBe(125e6 - 480 * 480 * 500);
    expect(v(ARRIBA, IZQ, DER, ADELANTE, 13)).toBe(500 * 500 * 20);
  });

  it('las caras que siguen conservan su id y su forma; la entrada no cambia', () => {
    const antes = structuredClone(CAJA);
    const m = vacia(CAJA, [ARRIBA], 20);
    for (const id of [IZQ, DER, ABAJO, ADELANTE, 13]) expect(m.caras.find((c) => c.id === id)).toEqual(CAJA.caras.find((c) => c.id === id));
    expect(m.caras.some((c) => c.id === ARRIBA)).toBe(false);
    expect(Math.min(...m.caras.filter((c) => !CAJA.caras.some((x) => x.id === c.id)).map((c) => c.id))).toBeGreaterThanOrEqual(CAJA.siguienteId);
    expect(CAJA).toEqual(antes);
    expect(vaciar(CAJA, JSON.parse('{"abiertas":[10],"espesorMm":20}'))).toEqual(vaciar(CAJA, { abiertas: [ARRIBA], espesorMm: 20 }));
  });

  it('un vaso, un cono, un rin y una pieza en L', () => {
    const vaso = girado(CILINDRO);
    volumenCerca(vacia(vaso, carasEn(vaso, 1, 150), 10), PI * (1e4 * 150 - 90 ** 2 * 140), 2);
    const cono = girado([[0, 0], [100, 0], [0, 150]]);
    expect(volumenMallaMm3(vacia(cono, carasEn(cono, 1, 0), 5))).toBeLessThan(volumenMallaMm3(cono) / 2);
    const rin = girado(RIN);
    expect(volumenMallaMm3(vacia(rin, carasEn(rin, 1, 80).slice(0, 1), 5))).toBeLessThan(volumenMallaMm3(rin) / 2);
    const L = extruir(CAJA, { caras: [IZQ], distanciaMm: 300, margenMm: 100 });
    // La caja y el brazo de 300³ comparten el hueco: 460 × 480 × 460 más 260 × 260 × 300 del brazo.
    expect(volumenMallaMm3(vacia(sale(L), [ABAJO], 20))).toBe(152e6 - 460 * 480 * 460 - 260 * 260 * 300);
  });

  it('una pieza con un hueco: la pared lo rodea', () => {
    const m = vacia(BLOQUE_CON_HUECO_EJEMPLO, [ABAJO], 20);
    // Por dentro, el bloque de 460 × 480 × 460 menos el hueco de 200 × 100 × 200 con su pared alrededor.
    expect(volumenMallaMm3(m)).toBe(volumenMallaMm3(BLOQUE_CON_HUECO_EJEMPLO) - (460 * 480 * 460 - 240 * 100 * 240));
  });

  it('caras inclinadas', () => {
    for (const [grados, rumbo] of [[10, 0], [15, 0], [30, 37], [45, 70], [50, 200]] as const) {
      const { malla } = cunaDe(grados, rumbo);
      const m = vacia(malla, carasEn(malla, 1, -250), 20);
      expect(volumenMallaMm3(m)).toBeLessThan(volumenMallaMm3(malla) / 2);
    }
  });

  it('piezas cortadas al azar: el hueco mide lo que tiene que medir, contado punto por punto', () => {
    const al = azar(5);
    let salen = 0;
    for (let i = 0; i < 30; i++) {
      let m = mallaCaja(500, 400, 600);
      for (let k = 0; k <= i % 4; k++) {
        const n = unitario([al() - 0.5, al() - 0.5, al() - 0.5]);
        const r = cortarPorPlano(m, { puntoMm: [n[0] * 180, n[1] * 180, n[2] * 180], normal: n });
        if (r.ok) m = r.malla;
      }
      const t = 5 + Math.floor(al() * 40);
      const abierta = m.caras[Math.floor(al() * m.caras.length)]!.id;
      const r = vaciar(m, { abiertas: [abierta], espesorMm: t });
      if (!r.ok) {
        expect(r.motivo).toMatch(/no cabe/);
        continue;
      }
      salen++;
      const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
      const planos = m.caras.map((c) => {
        const n = normalDeCara(m, c.id)!;
        return { n, d: dot(n, pos.get(c.v[0]!)!), pared: c.id === abierta ? 0 : t };
      });
      let solidos = 0;
      const N = 20000;
      for (let j = 0; j < N; j++) {
        const q: [number, number, number] = [(al() - 0.5) * 500, (al() - 0.5) * 400, (al() - 0.5) * 600];
        const h = planos.map((x) => dot(x.n, q) - x.d);
        if (h.every((x) => x <= 0) && h.some((x, k) => x > -planos[k]!.pared)) solidos++;
      }
      expect(Math.abs(volumenMallaMm3(sale(r)) - (solidos / N) * 120e6) / volumenMallaMm3(m)).toBeLessThan(0.02);
    }
    expect(salen).toBeGreaterThan(25);
  });

  it('un redondeo más chico que la pared desaparece por dentro', () => {
    const r = sale(biselar(CAJA, { aristas: ['0-1', '1-3', '2-3', '0-2'], anchoMm: 60, segmentos: 6 }));
    for (const t of [5, 30, 59, 80, 200]) {
      const h = 500 - 2 * t;
      const m = vacia(r, [ADELANTE], t);
      if (t >= 80) volumenCerca(m, volumenMallaMm3(r) - h * h * (500 - t), 0.01);
    }
  });

  it('una cara plana partida en varias se abre entera', () => {
    const partida = sale(subdividir(CAJA, { caras: [ARRIBA] }));
    const una = carasEn(partida, 1, 250).slice(0, 1);
    expect(volumenMallaMm3(vacia(partida, una, 20))).toBe(125e6 - 460 * 460 * 480);
  });

  it('dice por qué no, y hasta dónde sí', () => {
    const m = (abiertas: number[], espesorMm: number, malla = CAJA) => {
      const r = vaciar(malla, { abiertas, espesorMm });
      return r.ok ? null : r.motivo;
    };
    expect(m([], 20)).toBe(MOTIVOS_VACIAR.sinCaras);
    expect(m([99], 20)).toBe(MOTIVOS_VACIAR.cara);
    expect(m([8, 9, 10, 11, 12, 13], 20)).toBe(MOTIVOS_VACIAR.todas);
    expect(m([ARRIBA], 1)).toBe(MOTIVOS_VACIAR.espesor);
    expect(m([ARRIBA], 20.5)).toBe(MOTIVOS_VACIAR.espesor);
    expect(m([ARRIBA], 300)).toBe(`${MOTIVOS_VACIAR.noCabe}: hasta 249 mm sí`);
    expect(espesorMaximo(CAJA, [ARRIBA])).toBe(249);
    // Entre la pared del hueco y la de afuera hay 150 mm: no caben dos paredes de más de 75.
    const max = espesorMaximo(BLOQUE_CON_HUECO_EJEMPLO, [ABAJO])!;
    expect(max).toBeLessThanOrEqual(75);
    expect(max).toBeGreaterThan(70);
    expect(vaciar(BLOQUE_CON_HUECO_EJEMPLO, { abiertas: [ABAJO], espesorMm: max }).ok).toBe(true);
  });

  it('avisa del tope de triángulos antes de hacerla', () => {
    const esfera = girado(Array.from({ length: 33 }, (_, i): [number, number] => [300 * Math.sin((PI * i) / 32), -300 * Math.cos((PI * i) / 32)]));
    expect(vaciar(esfera, { abiertas: [esfera.caras[0]!.id], espesorMm: 10 })).toMatchObject({ ok: false, codigo: 'no-cabe', problema: 'tope' });
  });

  it('entra por la puerta de las operaciones del editor y la masa baja', () => {
    const r = moldearPieza(pieza('bloque'), CATALOGO.obtener('bloque'), (m) => vaciar(m, { abiertas: [ARRIBA], espesorMm: 20 }));
    if (!r.ok) throw new Error(r.motivo);
    expect(volumenMallaMm3(r.pieza.malla!)).toBe(23_432_000);
  });
});

describe('el choque de una pieza vaciada', () => {
  beforeAll(() => RAPIER.init());
  /** Hasta dónde baja un rayo desde arriba (y = 1 m), en mm. */
  function piso(convexos: number[][][], x: number, z: number): number {
    const mundo = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const ps of convexos) mundo.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(ps.flat().map((q) => q / 1000)))!);
    mundo.step();
    const t = mundo.castRay(new RAPIER.Ray({ x: x / 1000, y: 1, z: z / 1000 }, { x: 0, y: -1, z: 0 }), 5, true);
    mundo.free();
    return t ? 1000 - t.timeOfImpact * 1000 : -Infinity;
  }
  it('la caja abierta arriba tiene el fondo abajo y las paredes en su sitio', () => {
    const pedido = { abiertas: [ARRIBA], espesorMm: 20 };
    const c = convexosDeVaciado(CAJA, pedido, vacia(CAJA, [ARRIBA], 20))!;
    expect(c).toHaveLength(5);
    expect(piso(c, 0, 0)).toBeCloseTo(-230, 1);
    expect(piso(c, 225, 225)).toBeCloseTo(-230, 1);
    expect(piso(c, 240, 0)).toBeCloseTo(250, 1);
  });
  it('un vaso y una caja redondeada caben en el tope y siguen huecos', () => {
    const vaso = girado(CILINDRO);
    const pv = { abiertas: carasEn(vaso, 1, 150), espesorMm: 5 };
    const cv = convexosDeVaciado(vaso, pv, vacia(vaso, pv.abiertas, 5))!;
    expect(cv.length).toBeLessThanOrEqual(TOPE_CONVEXOS_MALLA);
    expect(piso(cv, 0, 0)).toBeCloseTo(5, 0);
    expect(piso(cv, 70, 0)).toBeLessThan(10);
    const red = sale(biselar(CAJA, { aristas: ['0-2', '1-3', '4-6', '5-7'], anchoMm: 60, segmentos: 6 }));
    for (const t of [30, 80]) {
      const p = { abiertas: carasEn(red, 1, 250), espesorMm: t };
      const c = convexosDeVaciado(red, p, vacia(red, p.abiertas, t))!;
      expect(c.length).toBeLessThanOrEqual(TOPE_CONVEXOS_MALLA);
      expect(piso(c, 0, 0)).toBeCloseTo(-250 + t, 0);
    }
  });
});
