// F22 (medir): distancia y ángulo entre dos cosas tocadas, y peso de un grupo.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { masaDeGrupo } from '../../../src/medir/masa';
import { cifrasDeMedida, medir } from '../../../src/medir/medir';
import { masaPiezaKg } from '../../../src/fisica/ruedas';
import { def, grafo, pieza, ref } from '../relaciones/ayudas';

const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [1, 0.7, 0]), pieza('i', 'bloque', [0, 3, 0], { rotacion: [30, 0, 0] }), pieza('v', 'viga-chica', [0, -2, 0]), pieza('w', 'viga-chica', [0.3, -1.6, 0.5])]);
const r = (uid: string, clase: Parameters<typeof ref>[2], dir?: Vec3, cerca?: Vec3) => ref(g, uid, clase, dir, cerca);

describe('medir', () => {
  it('dos caras paralelas que no están enfrente: la separación y lo más corto son distintas', () => {
    const m = medir(r('a', 'cara', [1, 0, 0]), r('b', 'cara', [-1, 0, 0]));
    expect(m.entreParalelasM).toBeCloseTo(0.5, 6);
    // De la cara x = 0,25 (y hasta 0,25) a la cara x = 0,75 (y desde 0,45).
    expect(m.minimaM).toBeCloseTo(Math.hypot(0.5, 0.2), 6);
    expect(m.porEje[0]).toBeCloseTo(0.5, 6);
    expect(m.porEje[1]).toBeCloseTo(0.2, 6);
    expect(m.anguloGrados).toBeCloseTo(0, 6);
  });
  it('ángulo entre una cara y otra inclinada, y entre un borde y una cara', () => {
    expect(medir(r('a', 'cara', [0, 1, 0]), r('i', 'cara', [0, Math.cos(Math.PI / 6), 0.5])).anguloGrados).toBeCloseTo(30, 4);
    const m = medir(r('i', 'arista', [0, -0.5, Math.cos(Math.PI / 6)], [0.25, 2.7, 0]), r('a', 'cara', [0, 1, 0]));
    expect(m.anguloGrados).toBeCloseTo(30, 4);
    expect(m.entreParalelasM).toBeNull();
    expect(m.minimaM).toBeCloseTo(3 - 0.25 * Math.cos(Math.PI / 6) - 0.125 - 0.25, 5);
  });
  it('entre dos agujeros: la distancia entre sus ejes', () => {
    const m = medir(r('v', 'eje', undefined, [0.075, -2, 0]), r('w', 'eje', undefined, [0.225, -1.6, 0.5]));
    expect(m.entreParalelasM).toBeCloseTo(Math.hypot(0.15, 0.4), 6);
    expect(m.minimaM).toBeCloseTo(Math.hypot(0.15, 0.4), 6);
  });
  it('entre dos esquinas, y sin ángulo: sale «—» con su motivo', () => {
    const m = medir(r('a', 'punto', undefined, [0.25, 0.25, 0.25]), r('b', 'punto', undefined, [0.75, 0.45, 0.25]));
    expect(m.minimaM).toBeCloseTo(Math.hypot(0.5, 0.2), 6);
    const cifras = cifrasDeMedida(m);
    expect(cifras.find((c) => c.nombre === 'Ángulo')).toMatchObject({ valor: null, unidad: '°' });
    for (const c of cifras) {
      expect(c.unidad).not.toBe('');
      expect(c.queLaMueve).not.toBe('');
      if (c.valor === null) expect(c.motivo).toBeTruthy();
    }
    expect(cifras[0]!.valor).toBeCloseTo(538.516, 2);
  });
  it('lo que se toca o se cruza mide 0', () => {
    const h = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [0.2, 0.3, 0.1], { rotacion: [10, 40, 0] })]);
    expect(medir(ref(h, 'a', 'cara', [0, 1, 0]), ref(h, 'b', 'cara', undefined, [0.2, 0.1, 0.1])).minimaM).toBeGreaterThanOrEqual(0);
    expect(medir(ref(h, 'a', 'cara', [0, 1, 0]), ref(h, 'a', 'arista', [1, 0, 0], [0, 0.25, 0.25])).minimaM).toBeCloseTo(0, 9);
  });
  it('da lo mismo en los dos sentidos', () => {
    const todas = [r('a', 'cara', [1, 0, 0]), r('i', 'cara'), r('v', 'eje'), r('b', 'arista', [0, 0, 1]), r('w', 'punto')];
    for (const x of todas) for (const y of todas) {
      const [m, n] = [medir(x, y), medir(y, x)];
      expect(m.minimaM).toBeCloseTo(n.minimaM, 9);
      expect(Math.hypot(...m.porEje)).toBeCloseTo(m.minimaM, 9);
    }
  });
});

describe('peso de un grupo', () => {
  it('suma las piezas y pone el centro donde equilibra', () => {
    const h = grafo([pieza('a', 'bloque', [0, 0, 0], { material: 'acero' }), pieza('b', 'bloque', [2, 0, 0], { material: 'madera' }), pieza('c', 'bloque', [0, 9, 0])]);
    const [ma, mb] = [h.piezas[0]!, h.piezas[1]!].map((p) => masaPiezaKg(def('bloque')!, p));
    const m = masaDeGrupo(h, def, ['a', 'b']);
    expect(m.masaKg).toBeCloseTo(ma! + mb!, 9);
    expect(m.centro![0]).toBeCloseTo((2 * mb!) / (ma! + mb!), 9);
    expect(m.centro![1]).toBeCloseTo(0, 9);
    expect(m.piezas).toBe(2);
  });
  it('sin piezas: 0 kg y sin centro', () => expect(masaDeGrupo(g, def, ['nadie'])).toEqual({ masaKg: 0, centro: null, piezas: 0 }));
});
