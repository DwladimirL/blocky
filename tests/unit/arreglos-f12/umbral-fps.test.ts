// BL-T12-ARREGLOS: «Fluidez baja con sueltos» (A4) relativo a los FPS de base del equipo, no 50 FPS fijos (BL-F12-VIVO, «Para el central»).
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import type { ElementoMundo } from '../../../src/contratos/mundo';
import { CAIDA_FPS_SUELTOS, FPS_BAJO_SUELTOS, ObjetosMundo, umbralFpsSueltos } from '../../../src/fisica/objetos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { BaseFps } from '../../../src/arranque/bucle-juego';

const muchos = (n: number): ElementoMundo[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, tipo: 'suelto', posicion: [(i % 10) * 1.2 - 6, 0.25, Math.floor(i / 10) * 1.2], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.6, masaKg: 1 }) as ElementoMundo);
function mundo(): RAPIER.World {
  const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  w.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.1, 50).setTranslation(0, -0.1, 0));
  return w;
}

describe('umbralFpsSueltos', () => {
  it('sin base, 50 FPS; con base, el menor entre 50 y la base menos 10 %', () => {
    expect(CAIDA_FPS_SUELTOS).toBe(0.1);
    expect(umbralFpsSueltos()).toBe(FPS_BAJO_SUELTOS);
    expect(umbralFpsSueltos(0)).toBe(50);
    expect(umbralFpsSueltos(Number.NaN)).toBe(50);
    expect(umbralFpsSueltos(120)).toBe(50);
    expect(umbralFpsSueltos(43)).toBeCloseTo(38.7, 6);
  });
});

describe('A4 con base (el caso de la revisión: 43 FPS sin sueltos)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('a 42 FPS con 12 sueltos y base 43 no avisa (ya iba así sin ellos); a 32 FPS sí', () => {
    const o = new ObjetosMundo(mundo(), muchos(12));
    for (let i = 0; i < 300; i++) o.informarFps(42, 1 / 42, 43);
    expect(o.eventos).toEqual([]);
    for (let i = 0; i < 100; i++) o.informarFps(32, 1 / 32, 43);
    expect(o.eventos.map((e) => e.tipo)).toEqual(['fps-sueltos']);
  });
});

describe('BaseFps', () => {
  it('toma la base de una prueba sin sueltos tras 2 s; antes, la del taller', () => {
    const b = new BaseFps();
    expect(b.fps).toBe(0);
    b.taller(55);
    expect(b.fps).toBe(55);
    const p1 = {};
    for (let i = 0; i < 60; i++) b.enPrueba(p1, 44, 1 / 60, 0); // 1 s: aún no asienta
    expect(b.fps).toBe(55);
    for (let i = 0; i < 61; i++) b.enPrueba(p1, 43, 1 / 60, 0);
    expect(b.fps).toBe(43);
    // Una prueba con 40 sueltos no cambia la base.
    const p2 = {};
    for (let i = 0; i < 300; i++) b.enPrueba(p2, 30, 1 / 60, 40);
    expect(b.fps).toBe(43);
  });
});
