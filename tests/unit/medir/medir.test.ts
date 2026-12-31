// F22 (medir): distancia y ángulo entre dos cosas tocadas, y peso de un grupo.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { masaDeGrupo } from '../../../src/medir/masa';
import { cifrasDeMedida, cifrasDeReferencia, medir } from '../../../src/medir/medir';
import { masaPiezaKg } from '../../../src/fisica/ruedas';
import { tocar } from '../../../src/relaciones/referencia';
import { def, grafo, pieza, ref } from '../relaciones/ayudas';

const g = grafo([pieza('a', 'bloque', [0, 0, 0]), pieza('b', 'bloque', [1, 0.7, 0]), pieza('i', 'bloque', [0, 3, 0], { rotacion: [30, 0, 0] }), pieza('v', 'viga-chica', [0, -2, 0]), pieza('w', 'viga-chica', [0.3, -1.6, 0.5])]);
const r = (uid: string, clase: Parameters<typeof ref>[2], dir?: Vec3, cerca?: Vec3) => ref(g, uid, clase, dir, cerca);

describe('medir', () => {
  it('dos caras paralelas que no están enfrente: de cara a cara, y aparte lo más corto', () => {
    const m = medir(r('a', 'cara', [1, 0, 0]), r('b', 'cara', [-1, 0, 0]));
    expect(m.como).toBe('caras');
    expect(m.distanciaM).toBeCloseTo(0.5, 6);
    expect(m.porEje.map((x) => +x.toFixed(6))).toEqual([0.5, 0, 0]);
    // De la cara x = 0,25 (y hasta 0,25) a la cara x = 0,75 (y desde 0,45).
    expect(m.masCorta.distanciaM).toBeCloseTo(Math.hypot(0.5, 0.2), 6);
    expect(m.anguloGrados).toBeCloseTo(0, 6);
  });
  it('ángulo entre una cara y otra inclinada, y entre un borde y una cara', () => {
    expect(medir(r('a', 'cara', [0, 1, 0]), r('i', 'cara', [0, Math.cos(Math.PI / 6), 0.5])).anguloGrados).toBeCloseTo(30, 4);
    const m = medir(r('i', 'arista', [0, -0.5, Math.cos(Math.PI / 6)], [0.25, 2.7, 0]), r('a', 'cara', [0, 1, 0]));
    expect(m.anguloGrados).toBeCloseTo(30, 4);
    expect(m.como).toBe('recta');
    expect(m.masCorta.distanciaM).toBeCloseTo(3 - 0.25 * Math.cos(Math.PI / 6) - 0.125 - 0.25, 5);
  });
  it('entre dos agujeros, de eje a eje; entre un agujero y una cara de su lado, del eje a la cara', () => {
    const [v, w] = [r('v', 'eje', undefined, [0.075, -2, 0]), r('w', 'eje', undefined, [0.225, -1.6, 0.5])];
    const m = medir(v, w);
    expect(m.como).toBe('ejes');
    expect(m.distanciaM).toBeCloseTo(Math.hypot(0.15, 0.4), 6);
    expect(m.masCorta.distanciaM).toBeCloseTo(m.distanciaM, 6);
    for (const x of [medir(v, r('a', 'cara', [0, -1, 0])), medir(r('a', 'cara', [0, -1, 0]), v)]) {
      expect(x.como).toBe('eje-cara');
      expect(x.distanciaM).toBeCloseTo(1.75, 6);
    }
  });
  it('lo demás, de un toque al otro', () => {
    const a = tocar(g, def, { origen: [0.1, 5, 0.05], dir: [0, -1, 0] }, { ignorar: new Set(['i']) })!;
    const b = tocar(g, def, { origen: [5, 0.6, 0.2], dir: [-1, 0, 0] })!;
    const m = medir(a, b);
    expect(m).toMatchObject({ como: 'recta', anguloGrados: 90 });
    expect(m.distanciaM).toBeCloseTo(Math.hypot(1.15, 0.35, 0.15), 6);
  });
  it('entre dos esquinas, y sin ángulo: sale «—» con su motivo', () => {
    const m = medir(r('a', 'punto', undefined, [0.25, 0.25, 0.25]), r('b', 'punto', undefined, [0.75, 0.45, 0.25]));
    expect(m.masCorta.distanciaM).toBeCloseTo(Math.hypot(0.5, 0.2), 6);
    const cifras = cifrasDeMedida(m);
    expect(cifras.find((c) => c.nombre === 'Ángulo')).toMatchObject({ valor: null, unidad: '°' });
    for (const c of cifras) {
      expect(c.unidad).not.toBe('');
      expect(c.queLaMueve).not.toBe('');
      if (c.valor === null) expect(c.motivo).toBeTruthy();
    }
    expect(cifras[0]!.valor).toBeCloseTo(538.516, 2);
  });
  it('una sola cosa: el diámetro de algo redondo', () => {
    const cifras = cifrasDeReferencia(r('v', 'eje'));
    expect(cifras.map((c) => [c.nombre, +c.valor!.toFixed(3), c.unidad])).toEqual([['Diámetro', 20, 'mm'], ['Largo', 25, 'mm']]);
    expect(cifrasDeReferencia(r('a', 'cara'))[0]!.valor).toBeCloseTo(2500, 6);
    expect(cifrasDeReferencia(r('a', 'punto'))).toEqual([]);
  });
  it('lo que se toca mide 0', () => {
    expect(medir(r('a', 'cara', [0, 1, 0]), r('a', 'arista', [1, 0, 0], [0, 0.25, 0.25])).masCorta.distanciaM).toBeCloseTo(0, 9);
  });
  it('da lo mismo en los dos sentidos', () => {
    const todas = [r('a', 'cara', [1, 0, 0]), r('i', 'cara'), r('v', 'eje'), r('b', 'arista', [0, 0, 1]), r('w', 'punto')];
    for (const x of todas) for (const y of todas) {
      const [m, n] = [medir(x, y), medir(y, x)];
      expect(m.distanciaM).toBeCloseTo(n.distanciaM, 9);
      expect(m.masCorta.distanciaM).toBeCloseTo(n.masCorta.distanciaM, 9);
      expect(Math.hypot(...m.porEje)).toBeCloseTo(m.distanciaM, 9);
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
