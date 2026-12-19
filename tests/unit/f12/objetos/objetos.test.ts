// F12 (BL-T12-OBJETOS): objetos sueltos y empujador cinemático en un mundo de Rapier sin pantalla, como el que crea la prueba (D-108: sin `simulacion.ts`).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ElementoMundo } from '../../../../src/contratos/mundo';
import { PASO_FISICA_S } from '../../../../src/fisica/constantes';
import { ObjetosMundo, periodoRecorridoS, puntoEnRecorrido } from '../../../../src/fisica/objetos';

beforeAll(async () => {
  await RAPIER.init();
});

/** Un mundo con un suelo plano de 40 × 40 m cuya cara de arriba está en y = 0 (como el suelo de la prueba). */
function mundoConSuelo(): RAPIER.World {
  const w = new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0));
  w.timestep = PASO_FISICA_S;
  w.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(0.8));
  return w;
}

const caja = (id: string, posicion: [number, number, number], extra: Partial<ElementoMundo> = {}): ElementoMundo => ({
  id, tipo: 'suelto', posicion, medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.6, masaKg: 10, ...extra,
});

function correr(w: RAPIER.World, o: ObjetosMundo, pasos: number): void {
  for (let i = 0; i < pasos; i++) {
    o.antesDelPaso(PASO_FISICA_S);
    w.step();
    o.despuesDelPaso();
  }
}

describe('objeto suelto', () => {
  it('una caja suelta cae desde 2 m y se queda quieta apoyada en el suelo', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [caja('c1', [0, 2, 0])]);
    correr(w, o, 60 * 4);
    const c = o.cuerpoDe('c1')!;
    expect(c.translation().y).toBeCloseTo(0.25, 2);
    const v = c.linvel();
    expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.01);
    expect(c.mass()).toBeCloseTo(10, 5);
  });

  it('esfera y cilindro también caen y se apoyan a su medida', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [
      caja('bola', [2, 2, 0], { forma: 'esfera', medidas: [0.4, 0.4, 0.4] }),
      caja('lata', [-2, 2, 0], { forma: 'cilindro', medidas: [0.8, 0.3, 0.8] }),
    ]);
    correr(w, o, 60 * 4);
    expect(o.cuerpoDe('bola')!.translation().y).toBeCloseTo(0.2, 2);
    expect(o.cuerpoDe('lata')!.translation().y).toBeCloseTo(0.15, 2); // ancho y bajo: cae de pie
  });

  it('con rebote 0,8 sube después del primer golpe; con rebote 0 no', () => {
    const alturaTrasGolpe = (rebote: number) => {
      const w = mundoConSuelo();
      const o = new ObjetosMundo(w, [caja('b', [0, 2, 0], { forma: 'esfera', medidas: [0.4, 0.4, 0.4], rebote })]);
      let tocó = false, max = 0;
      for (let i = 0; i < 180; i++) {
        correr(w, o, 1);
        const c = o.cuerpoDe('b')!;
        if (!tocó && c.linvel().y > 0) tocó = true;
        if (tocó) max = Math.max(max, c.translation().y);
      }
      return max;
    };
    expect(alturaTrasGolpe(0.8)).toBeGreaterThan(0.8);
    expect(alturaTrasGolpe(0)).toBeLessThan(0.3);
  });

  it('trabaja sobre una copia: los elementos de entrada no cambian (D-11)', () => {
    const w = mundoConSuelo();
    const entrada = [caja('c1', [0, 2, 0])];
    const antes = structuredClone(entrada);
    const o = new ObjetosMundo(w, entrada);
    correr(w, o, 60);
    expect(entrada).toEqual(antes);
  });

  it('el suelo, las rampas y lo mal armado no crean cuerpos; lo mal armado deja aviso con motivo', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [
      { id: 's', tipo: 'suelo', posicion: [0, 0, 0], medidas: [1, 1, 1], rotacion: [0, 0, 0], friccion: 1 },
      caja('sinmasa', [0, 2, 0], { masaKg: 0 }),
    ]);
    expect(o.enPrueba).toBe(0);
    expect(o.avisos).toEqual([expect.objectContaining({ id: 'sinmasa', motivo: 'mal-armado', texto: expect.stringContaining('masa no positiva') })]);
  });

  it('si aparece dentro de otro sube hasta quedar libre, con aviso en m', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [caja('a', [0, 0.25, 0]), caja('b', [0, 0.25, 0])]);
    expect(o.enPrueba).toBe(2);
    expect(o.cuerpoDe('b')!.translation().y).toBeGreaterThanOrEqual(0.75 - 0.011);
    expect(o.avisos[0]).toMatchObject({ id: 'b', motivo: 'subido' });
    expect(o.avisos[0]!.texto).toMatch(/subió \d+,\d m/);
  });

  it('si no hay sitio libre en 5 m, no aparece y avisa', () => {
    const w = mundoConSuelo();
    w.createCollider(RAPIER.ColliderDesc.cuboid(1, 10, 1).setTranslation(0, 5, 0));
    const o = new ObjetosMundo(w, [caja('dentro', [0, 1, 0])]);
    expect(o.enPrueba).toBe(0);
    expect(o.avisos[0]).toMatchObject({ id: 'dentro', motivo: 'no-aparece' });
  });

  it('lo que cae fuera del mundo se quita con aviso y vuelve a su lugar al reiniciar', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [caja('lejos', [30, 2, 0]), caja('aqui', [0, 2, 0])], { limites: { radioM: 25, alturaMinM: -5 } });
    correr(w, o, 120);
    expect(o.cuerpoDe('lejos')).toBeUndefined();
    expect(o.avisos.map((a) => a.motivo)).toContain('cayo-fuera');
    expect(o.enPrueba).toBe(1);
    o.cuerpoDe('aqui')!.setTranslation({ x: 3, y: 0.25, z: 3 }, true);
    o.reiniciar();
    expect(o.enPrueba).toBe(2);
    expect(o.avisos).toEqual([]);
    const t = o.cuerpoDe('aqui')!.translation();
    expect([t.x, t.y, t.z]).toEqual([0, 2, 0]);
  });
});

describe('empujador cinemático', () => {
  const empujador = (vaiven: boolean): ElementoMundo => ({
    id: 'emp', tipo: 'cinematico', posicion: [0, 0.5, -3], medidas: [2, 1, 0.4], rotacion: [0, 0, 0], friccion: 0.5,
    recorrido: { puntos: [[0, 0.5, -3], [0, 0.5, 3]], velocidadMs: 1, vaiven },
  });

  it('sigue su recorrido a su velocidad y empuja una caja suelta', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [empujador(true), caja('c', [0, 0.25, 0])]);
    correr(w, o, 60 * 2);
    const z = o.cuerpoDe('emp')!.translation().z;
    expect(z).toBeCloseTo(-1, 2); // 2 s a 1 m/s desde z = −3
    correr(w, o, 60 * 3); // el empujador llega a z = 2: su cara de adelante (2,2 m) pasó la caja
    expect(o.cuerpoDe('c')!.translation().z).toBeGreaterThan(2.2);
  });

  it('con vaivén vuelve al punto de partida en 2 × largo / velocidad (± 5 %)', () => {
    const w = mundoConSuelo();
    const e = empujador(true);
    const o = new ObjetosMundo(w, [e]);
    const esperado = periodoRecorridoS(e.recorrido!);
    expect(esperado).toBeCloseTo(12, 9);
    let lejos = false, vuelta = NaN;
    for (let i = 1; i <= 60 * 20 && Number.isNaN(vuelta); i++) {
      correr(w, o, 1);
      const z = o.cuerpoDe('emp')!.translation().z;
      if (z > 0) lejos = true;
      if (lejos && z <= -3 + 1e-6) vuelta = i * PASO_FISICA_S;
    }
    expect(Math.abs(vuelta - esperado) / esperado).toBeLessThan(0.05);
  });

  it('sin vaivén recorre el bucle cerrado: vuelve del último al primero por la recta', () => {
    const r = { puntos: [[0, 0, 0], [4, 0, 0], [4, 0, 3]] as [number, number, number][], velocidadMs: 2, vaiven: false };
    expect(periodoRecorridoS(r)).toBeCloseTo(12 / 2, 9); // 4 + 3 + 5 m
    expect(puntoEnRecorrido(r, 1)).toEqual([2, 0, 0]);
    expect(puntoEnRecorrido(r, 4.5)[0]).toBeCloseTo(2.4, 9); // 9 m: 2 m dentro de la recta de vuelta (4,0,3) → (0,0,0)
    expect(puntoEnRecorrido(r, 6)).toEqual([0, 0, 0]);
  });

  it('un cinemático no cae ni se lo lleva el suelo', () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [empujador(false)]);
    correr(w, o, 30);
    expect(o.cuerpoDe('emp')!.translation().y).toBeCloseTo(0.5, 6);
    expect(o.poses()[0]).toMatchObject({ id: 'emp', tipo: 'cinematico' });
  });
});
