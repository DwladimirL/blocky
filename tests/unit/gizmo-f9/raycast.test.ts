// BL-T9-GIZMO: qué asa hay bajo el puntero, la proyección de los ejes para las flechas y de arrastre a metros y grados.
import { describe, expect, it } from 'vitest';
import { ejesDeTeclado } from '../../../src/contratos/seleccion';
import { asaEnPunto, avanceEnEje, disponerGizmo, enPasos, giroEnAnillo, TOQUE_ASA_PX } from '../../../src/render/gizmo';
import { ejes, estado, VISOR_IPAD } from './comun';

const c = { x: 512, y: 683 };

describe('asa bajo el puntero', () => {
  const d = disponerGizmo(estado('G1'), ejes(VISOR_IPAD, 225, 30), c, 128, null);
  it('cada asa visible se agarra en su centro y hasta 22 px; fuera de las asas, nada (la cámara orbita)', () => {
    for (const a of d.asas.filter((x) => x.visible)) {
      expect(asaEnPunto(d, a.x, a.y)).toBe(a.id);
      expect(asaEnPunto(d, a.x + TOQUE_ASA_PX / 2 - 0.5, a.y)).toBe(a.id);
    }
    expect(asaEnPunto(d, c.x + 300, c.y + 300)).toBeNull();
    expect(asaEnPunto(null, c.x, c.y)).toBeNull();
  });
  it('mientras se arrastra un asa, las demás no se tocan; las escondidas tampoco', () => {
    const activa = disponerGizmo(estado('G1', { activa: 'flechaX', modo: 'mover' }), ejes(VISOR_IPAD, 225, 30), c, 128, null);
    expect(asaEnPunto(activa, c.x, c.y)).toBeNull(); // el disco está apagado
    const fx = activa.asas.find((a) => a.id === 'flechaX')!;
    expect(asaEnPunto(activa, fx.x, fx.y)).toBe('flechaX');
    const arriba = disponerGizmo(estado('G1'), ejes(VISOR_IPAD, 0, 89.5), c, 128, null);
    const fy = arriba.asas.find((a) => a.id === 'flechaY')!;
    expect(fy.visible).toBe(false);
    expect(asaEnPunto(arriba, fy.x, fy.y)).not.toBe('flechaY');
  });
});

describe('ejes en pantalla (EjeEnPantalla) para ejesDeTeclado', () => {
  it('mirando de frente (cámara en +Z mirando a −Z): X a la izquierda de la pantalla, Y arriba, Z hacia la cámara', () => {
    const e = ejes(VISOR_IPAD, 0, 0);
    expect(e.x.pantalla[0]).toBeGreaterThan(0); // la cámara mira hacia −Z, así +X queda a la derecha de la pantalla
    expect(e.y.pantalla[1]).toBeGreaterThan(0);
    expect(Math.hypot(...e.z.pantalla)).toBeLessThan(1e-6 + Math.hypot(...e.x.pantalla) * 0.05);
    expect(e.z.profundidad).toBeLessThan(0);
    const t = ejesDeTeclado(e);
    expect(t.derecha).toEqual({ eje: 'x', signo: 1 });
    expect(t.arriba).toEqual({ eje: 'y', signo: 1 });
    expect(t.lejos).toEqual({ eje: 'z', signo: -1 });
  });
  it('desde un lado (cámara en +X): derecha es −Z… o +Z según el lado; arriba sigue siendo Y', () => {
    const e = ejes(VISOR_IPAD, 90, 0);
    const t = ejesDeTeclado(e);
    expect(t.derecha.eje).toBe('z');
    expect(t.arriba).toEqual({ eje: 'y', signo: 1 });
    expect(t.lejos.eje).toBe('x');
    expect(t.lejos.signo).toBe(-1);
  });
});

describe('de arrastre a metros y grados', () => {
  it('avanceEnEje: arrastrar la longitud en px de un metro del eje da 1 m; de través, 0', () => {
    const e = { pantalla: [100, 0] as [number, number], profundidad: 0 };
    expect(avanceEnEje(e, 100, 0)).toBeCloseTo(1);
    expect(avanceEnEje(e, 0, 50)).toBeCloseTo(0);
    const y = { pantalla: [0, 80] as [number, number], profundidad: 0 };
    expect(avanceEnEje(y, 0, -40)).toBeCloseTo(0.5); // la y del documento crece hacia abajo
    expect(avanceEnEje({ pantalla: [0, 0], profundidad: 1 }, 10, 10)).toBe(0);
  });
  it('giroEnAnillo: un cuarto de vuelta antihorario en pantalla con el eje hacia la cámara es +90°', () => {
    const haciaCamara = { pantalla: [0, 0] as [number, number], profundidad: -1 };
    const centro = { x: 0, y: 0 };
    expect(giroEnAnillo(haciaCamara, centro, { x: 10, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(90);
    expect(giroEnAnillo({ ...haciaCamara, profundidad: 1 }, centro, { x: 10, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(-90);
  });
  it('enPasos lleva al paso más cercano (0,5 m, 15°)', () => {
    expect(enPasos(0.74, 0.5)).toBe(0.5);
    expect(enPasos(0.76, 0.5)).toBe(1);
    expect(enPasos(-22, 15)).toBe(-15);
    expect(enPasos(0.1, 0.5)).toBe(0);
  });
});
