// BL-T7-CAPAS: el dibujo de aire y flujo (`src/render/capas-dibujo.ts`): apagar todo deja la escena sin objetos de capa (criterio 7).
import { describe, expect, it } from 'vitest';
import { Matrix4, Scene } from 'three';
import { CAPA_AIRE_QUIETO_EJEMPLO, CAPA_AIRE_RECORTADA_EJEMPLO, CAPA_FLUJO_BATERIA_VACIA_EJEMPLO, CAPA_FLUJO_EJEMPLO, RED_FLUJO_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { curvaCable, DibujoCapas, mitadDe, puntoA } from '../../../src/render/capas-dibujo';
import type { Escena } from '../../../src/render/escena';

function escenaFalsa(): Escena {
  const scene = new Scene();
  return { scene, matrizVehiculo: (m: Matrix4) => m.identity() } as unknown as Escena;
}

describe('dibujo de las capas', () => {
  it('aire: líneas con contorno, centro de presión y flechas; apagar quita todo de la escena', () => {
    const esc = escenaFalsa();
    const d = new DibujoCapas(esc);
    expect(d.objetos).toBe(0);
    d.dibujarAire(CAPA_AIRE_RECORTADA_EJEMPLO, { kmh: 100, centroMasa: [0, 0.3, -0.4], tunel: { min: [-1, 0, -2], max: [1, 1, 1] } });
    expect(esc.scene.children).toContain(d.raiz);
    // 6 líneas × (contorno + color), disco de presión, disco de masa, 2 flechas (con sus hijos) y 2 rieles del túnel.
    expect(d.objetos).toBeGreaterThanOrEqual(6 * 2 + 2 + 2 + 2);
    expect(d.anclas.map((a) => a.id).sort()).toEqual(['arrastre', 'cp', 'sust', 'tunel']);
    d.dibujarAire(null, { kmh: 0, centroMasa: null, tunel: null });
    expect(d.objetos).toBe(0);
    expect(d.raiz.parent).toBeNull();
  });

  it('aire sin centro de presión: ni disco ni flechas', () => {
    const d = new DibujoCapas(escenaFalsa());
    d.dibujarAire(CAPA_AIRE_QUIETO_EJEMPLO, { kmh: 0, centroMasa: null, tunel: null });
    expect(d.objetos).toBe(0);
    expect(d.anclas).toEqual([]);
  });

  it('flujo: un dibujo por cable, una cifra por tramo y por fuente; quieto también se dibuja', () => {
    const esc = escenaFalsa();
    const d = new DibujoCapas(esc);
    d.dibujarFlujo(CAPA_FLUJO_EJEMPLO, RED_FLUJO_EJEMPLO);
    expect(d.anclas.filter((a) => a.id.startsWith('cable:'))).toHaveLength(3);
    expect(d.anclas.filter((a) => a.id.startsWith('fuente:')).map((a) => a.id)).toEqual(['fuente:e1', 'fuente:t1']);
    d.avanzar(0.5, { aire: true, flujo: true });
    d.dibujarFlujo(CAPA_FLUJO_BATERIA_VACIA_EJEMPLO, RED_FLUJO_EJEMPLO);
    expect(d.objetos).toBeGreaterThan(0);
    d.vaciarTodo();
    expect(d.objetos).toBe(0);
    expect(esc.scene.children).not.toContain(d.raiz);
  });

  it('la curva del cable es la de la escena: empieza en la fuente, termina en el consumidor y sube por el medio', () => {
    const c = curvaCable([0, 0, 0], [2, 0, 0]);
    expect(c[0]).toEqual([0, 0, 0]);
    expect(c[c.length - 1]).toEqual([2, 0, 0]);
    const m = mitadDe(c);
    expect(m[0]).toBeCloseTo(1, 6);
    expect(m[1]).toBeCloseTo(0.175, 3);
    expect(puntoA(c, 0)).toEqual([0, 0, 0]);
  });
});
