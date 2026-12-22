// F16 · BL-T16-DIBUJAR: del dedo al contorno en mm, desde varios ángulos de la cámara y de la pieza.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PuntoCara } from '../../../src/contratos/rasgos';
import { dibujosDe } from '../../../src/editor/dibujo/cambio';
import { AJUSTES_INICIALES, conTamano, dibujoDeArrastre, dibujoDeTeclado, HERRAMIENTAS_DIBUJO } from '../../../src/editor/dibujo/gestos';
import { grafoDe, montar, pieza } from './ayuda';

const FRENTE: Vec3 = [0, 0, 1];

describe('un arrastre en la cara da la medida en mm, mire desde donde mire', () => {
  const camaras: [string, Vec3][] = [
    ['de costado y arriba', [1.2, 1.1, 1.6]],
    ['de frente', [0, 0.25, 2]],
    ['casi de canto', [1.8, 0.6, 0.75]],
    ['desde abajo', [-0.5, -0.4, 1.5]],
  ];
  it.each(camaras)('círculo de 200 mm · %s', (_n, camara) => {
    const t = montar(grafoDe(pieza('a')), camara);
    expect(t.abrir('a').ok).toBe(true);
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([50, -25]), c.px([150, -25]));
    const e = t.d.estado()!;
    expect(e.etapa).toBe('contorno');
    expect(e.dibujo).toMatchObject({ centroMm: [50, -25], forma: { tipo: 'circulo', radioMm: 100 }, hondoMm: 0 });
    expect(e.medida).toBe('Ø 200 mm');
  });

  it('en una pieza girada y espejada, el contorno queda en la cara que se tocó', () => {
    const t = montar(grafoDe(pieza('a', 'bloque', [0.4, 0.5, -0.2], { rotacion: [15, 40, 5], espejada: true })), [1.6, 1.4, 1.8], [0.4, 0.5, -0.2]);
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.d.elegirHerramienta('rectangulo');
    t.arrastrar(c.px([-100, -50]), c.px([100, 50]));
    const d = t.d.estado()!.dibujo!;
    expect(d.plano.normal).toEqual(c.plano.normal);
    expect(d).toMatchObject({ centroMm: [0, 0], forma: { tipo: 'rectangulo', anchoMm: 200, altoMm: 100 } });
  });

  it('a mano: vuelve al inicio y se cierra; despacio no pierde puntos', () => {
    const t = montar(grafoDe(pieza('a')), [0, 0.25, 1.4]);
    t.abrir('a');
    t.d.elegirHerramienta('mano');
    const c = t.cara('a', FRENTE);
    const qs = Array.from({ length: 121 }, (_, i): PuntoCara => [120 * Math.cos((i * Math.PI) / 60), 80 * Math.sin((i * Math.PI) / 60)]).map((q) => c.px(q));
    t.d.puntero('bajar', t.ev(qs[0]!));
    // De a menos de 1 px por evento.
    for (let i = 1; i < qs.length; i++) for (let k = 1; k <= 10; k++) t.d.puntero('mover', t.ev({ x: qs[i - 1]!.x + ((qs[i]!.x - qs[i - 1]!.x) * k) / 10, y: qs[i - 1]!.y + ((qs[i]!.y - qs[i - 1]!.y) * k) / 10 }));
    t.d.puntero('subir', t.ev(qs.at(-1)!));
    const e = t.d.estado()!;
    expect(e.dibujo?.forma.tipo).toBe('contorno');
    const m = e.medida!.match(/(\d+) × (\d+)/)!;
    expect(Math.abs(Number(m[1]) - 240)).toBeLessThan(12);
    expect(Math.abs(Number(m[2]) - 160)).toBeLessThan(12);
    // Su alisado se puede cambiar después, con el mismo trazo.
    expect(e.alisable).toBe(true);
    expect(t.d.campo('alisado', 0)).toBe(true);
  });

  it('un segundo dedo descarta lo empezado y devuelve la vista', () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    expect(t.d.puntero('bajar', t.ev(c.px([0, 0])))).toBe('si');
    expect(t.d.puntero('mover', t.ev(c.px([80, 0])))).toBe('si');
    expect(t.d.puntero('bajar', t.ev(c.px([0, 100]), 2))).toBe('devolver');
    expect(t.d.estado()!.etapa).toBe('elegir');
  });

  it('fuera de la pieza, el dedo es de la cámara', () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    expect(t.d.puntero('bajar', t.ev({ x: 20, y: 20 }))).toBe('no');
    expect(t.d.puntero('mover', t.ev({ x: 200, y: 200 }))).toBe('no');
  });

  it('un sello va con un toque', () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    t.d.elegirHerramienta('tornillo');
    t.tocar(t.cara('a', [0, 1, 0]).px([100, 50]));
    expect(t.d.estado()!.dibujo).toMatchObject({ centroMm: [100, 50], forma: { tipo: 'sello', sello: 'tornillo' } });
  });
});

describe('jalar el asa', () => {
  it.each([[[1.2, 1.1, 1.6] as Vec3], [[2, 0.7, 0.9] as Vec3]])('hunde y levanta los mm que se jalan (cámara %j)', (camara) => {
    const t = montar(grafoDe(pieza('a')), camara);
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([0, 0]), c.px([100, 0]));
    t.jalar('hondo', c.px([0, 0]), c.px([0, 0], -50));
    expect(t.d.estado()!.vivo!.hondoMm).toBe(50);
    expect(dibujosDe(t.p('a'))).toHaveLength(0);
    t.d.soltarAsa();
    expect(dibujosDe(t.p('a'))[0]!.hondoMm).toBe(50);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Hundir Círculo 1 50 mm');
    // Y hacia afuera, pasando por la cara.
    t.jalar('hondo', c.px([0, 0], -50), c.px([0, 0], 60));
    t.d.soltarAsa();
    expect(dibujosDe(t.p('a'))[0]!.hondoMm).toBe(-60);
  });

  it('con la cara de frente, bajar el dedo hunde y subirlo levanta', () => {
    const t = montar(grafoDe(pieza('a')), [0, 0.25, 2]);
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([0, 0]), c.px([100, 0]));
    const q = c.px([0, 0]);
    t.jalar('hondo', q, { x: q.x, y: q.y + 20 });
    expect(t.d.estado()!.vivo!.hondoMm).toBeGreaterThan(0);
    t.d.cancelarAsa();
    t.jalar('hondo', q, { x: q.x, y: q.y - 20 });
    expect(t.d.estado()!.vivo!.hondoMm).toBeLessThan(0);
  });

  it('se para a 10 mm del fondo y ofrece Atravesar; perder el foco a medias no cambia nada', () => {
    const t = montar(grafoDe(pieza('a')), [2, 0.8, 0.9]);
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([0, 0]), c.px([100, 0]));
    t.jalar('hondo', c.px([0, 0]), c.px([0, 0], -700));
    expect(t.d.estado()!.vivo!.hondoMm).toBe(490);
    expect(t.d.estado()!.nota?.motivo).toBe('pared');
    t.d.soltarPunteros();
    expect(t.d.estado()!.dibujo!.hondoMm).toBe(0);
    expect(t.p('a').malla).toBeUndefined();
  });

  it('mover, agrandar y girar', () => {
    const t = montar(grafoDe(pieza('a')), [0.6, 0.9, 1.7]);
    t.abrir('a');
    t.d.elegirHerramienta('rectangulo');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([-50, -25]), c.px([50, 25]));
    t.d.hundir();
    t.jalar('mover', c.px([0, 0]), c.px([75, 50]));
    t.d.soltarAsa();
    t.jalar('ancho', c.px([125, 50]), c.px([150, 50]));
    t.d.soltarAsa();
    t.jalar('giro', c.px([175, 50]), c.px([75, 150]));
    t.d.soltarAsa();
    expect(dibujosDe(t.p('a'))[0]).toMatchObject({ centroMm: [75, 50], giroGrados: 90, forma: { anchoMm: 150, altoMm: 50 }, hondoMm: 20 });
    expect(t.modelo.historial.siguienteDeshacer).toContain('Girar Rectángulo 1');
  });
});

describe('formas puras', () => {
  it('Intro pone 200 mm, o lo que quepa', () => {
    for (const h of HERRAMIENTAS_DIBUJO) if (h !== 'mano' && h !== 'linea') expect(dibujoDeTeclado(h, 500, AJUSTES_INICIALES), h).not.toBeNull();
    expect(dibujoDeTeclado('circulo', 500, AJUSTES_INICIALES)!.forma).toEqual({ tipo: 'circulo', radioMm: 100 });
    expect((dibujoDeTeclado('circulo', 100, AJUSTES_INICIALES)!.forma as { radioMm: number }).radioMm).toBeLessThanOrEqual(30);
  });
  it('una ranura parada sale girada 90°', () => {
    expect(dibujoDeArrastre('ranura', [0, 0], [50, 200], { imanMm: 25, ladoCaraMm: 500, ajustes: AJUSTES_INICIALES })).toMatchObject({ giroGrados: 90, forma: { largoMm: 200, anchoMm: 50 } });
  });
  it('la esquina cede al achicar', () => {
    expect(conTamano({ tipo: 'esquinaRedonda', anchoMm: 200, altoMm: 100, radioMm: 40 }, 'alto', 50)).toMatchObject({ altoMm: 50, radioMm: 25 });
  });
});
