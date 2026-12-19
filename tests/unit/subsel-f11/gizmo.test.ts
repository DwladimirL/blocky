// F11 · BL-T11-SUBSEL: mover y girar un subelemento con el gizmo (D-101: 10 mm y 15°; 1 mm y 0,1° con el modo técnico) y con números; ids de vértice
// estables, caras torcidas partidas, malla validada, un paso de deshacer, convexos al soltar con el enganche del taller.
import { describe, expect, it, vi } from 'vitest';
import type { EjeEnPantalla, EjeGizmo } from '../../../src/contratos/seleccion';
import { validarMalla } from '../../../src/contratos/malla';
import { centroSubelemento, lecturaSubelemento, transformarSubelemento, verticesDeSubelemento } from '../../../src/editor/gizmo';
import { asaPorId } from '../../../src/contratos/seleccion';
import { bloqueConMalla, caraDeArriba, def, malla, vertice } from './ayuda';

/** La vista de ¾: +Z a la derecha, +Y arriba, +X hacia el fondo (100 px por m). */
const TRES_CUARTOS: Record<EjeGizmo, EjeEnPantalla> = { x: { pantalla: [30, 40], profundidad: 0.8 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [100, -10], profundidad: -0.2 } };

describe('F11 · gizmo de un subelemento', () => {
  it('el estado: gizmo de punto (flechas y disco), anillos con arista o cara, pivote en su centro, 10 mm y 15° (1 mm y 0,1° técnico)', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    const v = t.gizmo.estado()!;
    expect(v).toMatchObject({ objetivo: 'punto', asas: ['flechaX', 'flechaY', 'flechaZ', 'disco'], pasoM: 0.01, pasoGrados: 15 });
    expect(v.pivote.posicion).toEqual([0.5, 0.5, 0.5]);
    t.sel.elegirSubelemento(t.uid, 'cara', [caraDeArriba(malla(t.modelo, t.uid))]);
    const c = t.gizmo.estado()!;
    expect(c.asas).toEqual(['flechaX', 'flechaY', 'flechaZ', 'anilloX', 'anilloY', 'anilloZ', 'disco']);
    expect(c.pivote.posicion).toEqual([0.25, 0.5, 0.25]);
    const tec = bloqueConMalla({ tecnico: true });
    tec.sel.elegirSubelemento(tec.uid, 'arista', ['3-7']);
    expect(tec.gizmo.estado()).toMatchObject({ pasoM: 0.001, pasoGrados: 0.1 });
  });

  it('arrastrar la flecha Y de la cara de arriba la sube de a 10 mm: un paso de deshacer, ids de vértice iguales, malla válida y sin convexos', () => {
    const t = bloqueConMalla();
    const arriba = caraDeArriba(malla(t.modelo, t.uid));
    t.sel.elegirSubelemento(t.uid, 'cara', [arriba]);
    expect(t.gizmo.empezarArrastre('flechaY')).toBe(true);
    t.gizmo.arrastrar(0.0937);
    const e = t.gizmo.estado()!;
    expect(e.lectura).toBe('Cara de arriba · Y +90 mm');
    expect(e.pivote.posicion[1]).toBeCloseTo(0.59, 6);
    const r = t.gizmo.soltar();
    expect(r).toEqual({ ok: true, aviso: 'Cara de arriba · Y +90 mm' });
    const m = malla(t.modelo, t.uid);
    expect(m.vertices.map((v) => v.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(vertice(m, 7)).toEqual([250, 340, 250]);
    expect(vertice(m, 1)).toEqual([250, -250, -250]);
    expect(m.caras.map((c) => c.id).sort((a, b) => a - b)).toEqual([8, 9, 10, 11, 12, 13]);
    expect(m.convexos).toBeUndefined();
    expect(validarMalla(m).ok).toBe(true);
    expect(t.sel.subelemento?.ids).toEqual([arriba]);
    t.modelo.deshacer();
    expect(vertice(malla(t.modelo, t.uid), 7)).toEqual([250, 250, 250]);
  });

  it('mover un vértice tuerce sus caras: se parten en triángulos, el vértice conserva su id y la malla sigue siendo válida', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    const r = t.gizmo.pulsar('gizmoArriba', TRES_CUARTOS);
    expect(r?.ok).toBe(true);
    const m = malla(t.modelo, t.uid);
    expect(vertice(m, 7)).toEqual([250, 260, 250]);
    // Sube por Y: solo la cara de arriba se tuerce (las de los lados siguen en su plano): 6 − 1 + 2.
    expect(m.caras.length).toBe(7);
    expect(validarMalla(m).ok).toBe(true);
    expect(t.sel.subelemento).toEqual({ tipo: 'subelemento', pieza: t.uid, clase: 'vertice', ids: [7] });
  });

  it('con el modo técnico las flechas mueven 1 mm; R gira una arista 0,1° sobre su centro', () => {
    const t = bloqueConMalla({ tecnico: true });
    t.sel.elegirSubelemento(t.uid, 'cara', [caraDeArriba(malla(t.modelo, t.uid))]);
    t.gizmo.pulsar('gizmoArriba', TRES_CUARTOS);
    expect(vertice(malla(t.modelo, t.uid), 7)).toEqual([250, 251, 250]);
    const g = bloqueConMalla({ tecnico: true });
    g.sel.elegirSubelemento(g.uid, 'arista', ['6-7']);
    g.gizmo.pulsar('rotarZ');
    const a = vertice(malla(g.modelo, g.uid), 7);
    // 0,1° alrededor de Z a 250 mm del centro de la arista: ~0,44 mm, al mm.
    expect(a[0]).toBe(250);
    expect(Math.abs(a[1] - 250)).toBeLessThanOrEqual(1);
  });

  it('girar una cara 15° alrededor de X; un vértice solo no gira; estirar no aplica', () => {
    const t = bloqueConMalla();
    const arriba = caraDeArriba(malla(t.modelo, t.uid));
    t.sel.elegirSubelemento(t.uid, 'cara', [arriba]);
    expect(t.gizmo.empezarArrastre('anilloX')).toBe(true);
    t.gizmo.arrastrar(17);
    expect(t.gizmo.estado()!.lectura).toBe('Cara de arriba · giro alrededor de X: +15°');
    expect(t.gizmo.soltar().ok).toBe(true);
    const m = malla(t.modelo, t.uid);
    expect(vertice(m, 7)[2]).not.toBe(250);
    expect(validarMalla(m).ok).toBe(true);
    const v = bloqueConMalla();
    v.sel.elegirSubelemento(v.uid, 'vertice', [7]);
    expect(v.gizmo.pulsar('rotar')).toEqual({ ok: false, motivo: 'Eso no se puede con lo elegido.' });
    expect(v.gizmo.pulsar('gizmoEstirarAncho' as never, TRES_CUARTOS)?.ok ?? false).toBe(false);
    expect(transformarSubelemento(v.modelo.grafo, def, v.sel.subelemento!, { modo: 'estirar', eje: 'x', cara: 1, deltaM: 0.5 }).motivo).toBe('Vértice: no se estira, se mueve.');
  });

  it('una malla que quedaría inválida no se aplica: nada cambia y dice por qué', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'cara', [caraDeArriba(malla(t.modelo, t.uid))]);
    const antes = JSON.stringify(t.modelo.vista);
    // La cara de arriba baja 600 mm: pasa a través de la de abajo (se da vuelta).
    const r = t.gizmo.moverSubelementoMm([0, -600, 0]);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(t.modelo.vista)).toBe(antes);
  });

  it('con números en mm: mover, llevar el centro a una posición y girar; cada uno un paso de deshacer', () => {
    const t = bloqueConMalla();
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    expect(t.gizmo.moverSubelementoMm([0, 0, 125])).toEqual({ ok: true, aviso: 'Vértice · Z +125 mm' });
    expect(vertice(malla(t.modelo, t.uid), 7)).toEqual([250, 250, 375]);
    expect(t.gizmo.ponerSubelementoEnMm([500, 600, 625]).ok).toBe(true);
    expect(centroSubelemento(t.modelo.grafo, t.sel.subelemento!)).toEqual([0.5, 0.6, 0.625]);
    expect(t.gizmo.moverSubelementoMm([0.2, 0, 0])).toEqual({ ok: false, motivo: 'Es menos de 1 mm: no cambia nada.' });
    const c = bloqueConMalla();
    c.sel.elegirSubelemento(c.uid, 'cara', [caraDeArriba(malla(c.modelo, c.uid))]);
    expect(c.gizmo.girarSubelemento('y', 45)).toEqual({ ok: true, aviso: 'Cara de arriba · giro alrededor de Y: +45°' });
    c.modelo.deshacer();
    expect(vertice(malla(c.modelo, c.uid), 7)).toEqual([250, 250, 250]);
  });

  it('una pieza girada o espejada: el movimiento va en ejes del vehículo', () => {
    const t = bloqueConMalla({ rotacion: [0, 90, 0] });
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    const antes = centroSubelemento(t.modelo.grafo, t.sel.subelemento!)!;
    t.gizmo.moverSubelementoMm([10, 0, 0]);
    const despues = centroSubelemento(t.modelo.grafo, t.sel.subelemento!)!;
    expect(despues[0] - antes[0]).toBeCloseTo(0.01, 6);
    expect(despues[2]).toBeCloseTo(antes[2], 6);
    const e = bloqueConMalla({ espejada: true });
    e.sel.elegirSubelemento(e.uid, 'vertice', [7]);
    const a2 = centroSubelemento(e.modelo.grafo, e.sel.subelemento!)!;
    e.gizmo.moverSubelementoMm([10, 0, 0]);
    expect(centroSubelemento(e.modelo.grafo, e.sel.subelemento!)![0] - a2[0]).toBeCloseTo(0.01, 6);
  });

  it('con el enganche del taller, soltar pasa el grafo a `aplicarMalla` (los convexos se calculan fuera del cuadro)', () => {
    const aplicarMalla = vi.fn();
    const t = bloqueConMalla({ gizmo: { aplicarMalla } });
    t.sel.elegirSubelemento(t.uid, 'vertice', [7]);
    t.gizmo.pulsar('gizmoArriba', TRES_CUARTOS);
    expect(aplicarMalla).toHaveBeenCalledTimes(1);
    const [g, piezas] = aplicarMalla.mock.calls[0]!;
    expect(piezas).toEqual([t.uid]);
    expect(g.piezas[0].malla.vertices.find((v: { id: number }) => v.id === 7).p).toEqual([250, 260, 250]);
    // El modelo no cambió: lo aplica el taller.
    expect(vertice(malla(t.modelo, t.uid), 7)).toEqual([250, 250, 250]);
  });

  it('lo que mueve cada clase y la lectura', () => {
    const t = bloqueConMalla();
    const m = malla(t.modelo, t.uid);
    expect(verticesDeSubelemento(m, { clase: 'arista', ids: ['3-7', '6-7'] })).toEqual([3, 6, 7]);
    expect(verticesDeSubelemento(m, { clase: 'cara', ids: [caraDeArriba(m)] })).toEqual([2, 3, 6, 7]);
    expect(lecturaSubelemento('Arista', asaPorId('disco'), [0.01, -0.02])).toBe('Arista · X +10 · Z −20 mm');
  });
});
