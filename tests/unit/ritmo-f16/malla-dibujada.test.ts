// F16 · A2 de la puerta: el worker trae la malla de la vista previa ya dibujada, y el cuadro que la recibe solo la pone. Lo que se ve tiene que ser, número por
// número, lo que arma la escena por su cuenta, también al correr el piso y después de pasar de un hilo a otro.
import { LineSegments, Mesh, Scene, type BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import * as cambio from '../../../src/editor/dibujo/cambio';
import type { MarcaPrevia } from '../../../src/editor/dibujo/controlador';
import { atenderPrevia, CalculoPrevia, type MensajePrevia, type Obrero } from '../../../src/editor/dibujo/previa';
import { DibujoCara } from '../../../src/render/dibujo-cara';
import * as dibujada from '../../../src/render/malla-dibujada';
import { grafoDe, montar, pieza } from '../dibujo-f16/ayuda';

const FRENTE = [0, 0, 1] as [number, number, number];

/** Un bloque con varios círculos ya hundidos y otro todavía en contorno; el worker contesta con `contestar`. */
function conDibujos(otros: [number, number][]) {
  const t = montar(grafoDe(pieza('a')));
  const cola: MensajePrevia[] = [];
  const o: Obrero = { onmessage: null, onerror: null, onmessageerror: null, postMessage: (m) => void cola.push(structuredClone(m)), terminate: () => {} };
  t.d.calculo = new CalculoPrevia<MarcaPrevia>(() => o);
  t.abrir('a');
  o.onmessage!({ data: { listo: true } });
  const c = t.cara('a', FRENTE);
  for (const [u, v] of otros) {
    t.arrastrar(c.px([u, v]), c.px([u + 45, v]));
    t.d.ponerHondo(50);
  }
  t.arrastrar(c.px([0, 0]), c.px([70, 0]));
  const atender = atenderPrevia(dibujada.dibujarMalla);
  const contestar = () => o.onmessage!({ data: structuredClone(atender(cola.shift()!)) });
  const ir = (h: number) => {
    const q = c.px([0, 0], h);
    t.d.moverAsa(q.x, q.y);
  };
  const empezar = () => t.d.empezarAsa('hondo', c.px([0, 0]).x, c.px([0, 0]).y);
  return { t, contestar, ir, empezar, cola };
}

/** Una escena con la pieza y sus bordes, como las pone el taller. */
function escena(p: PiezaColocada) {
  const s = new Scene();
  const m = new Mesh();
  m.userData.uid = p.uid;
  const b = new LineSegments();
  s.add(m, b);
  const d = new DibujoCara(s);
  const datos = (g: BufferGeometry, n: string) => Array.from(g.getAttribute(n).array);
  return { d, ver: () => ({ puntos: datos(m.geometry, 'position'), normales: datos(m.geometry, 'normal'), bordes: datos(b.geometry, 'position') }) };
}

const CUATRO: [number, number][] = [[-160, 160], [160, 160], [-160, -160], [160, -160]];

describe('la malla dibujada en el worker', () => {
  it('el primer jalón con cinco dibujos pone lo mismo que arma la escena, también al correr el piso', () => {
    const x = conDibujos(CUATRO);
    x.empezar();
    x.ir(-40);
    x.t.d.cuadro();
    x.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    const [con, sin] = [escena(x.t.p('a')), escena(x.t.p('a'))];
    const v = x.t.d.previaAhora!;
    expect(v.molde).not.toBeNull();
    expect(v.dibujada!.piso!.puntos.length).toBeGreaterThan(0);
    expect(v.dibujada!.piso!.bordes.length).toBeGreaterThan(0);
    const ver = () => {
      const p = x.t.d.previaAhora!;
      con.d.ponerPrevia(p);
      sin.d.ponerPrevia({ ...p, dibujada: null });
      expect(con.ver()).toEqual(sin.ver());
      return con.ver().puntos.join();
    };
    const vistas = new Set([ver()]);
    for (const h of [-60, -120, -25]) {
      x.ir(h);
      expect(x.t.d.cuadro()).toBe(true);
      vistas.add(ver());
    }
    expect(vistas.size).toBe(4);
  });

  it('si el dedo ya iba más adentro cuando llega, se ve la medida del dedo y no la del cálculo', () => {
    const x = conDibujos([]);
    x.empezar();
    (x.ir(-40), x.t.d.cuadro(), x.ir(-90), x.contestar(), x.t.d.cuadro());
    const v = x.t.d.previaAhora!;
    expect([v.molde!.hondoMm, v.hondoMm]).toEqual([40, 90]);
    const e = escena(x.t.p('a'));
    e.d.ponerPrevia(v);
    const cara = Math.max(...e.ver().puntos);
    const zs = new Set(e.ver().puntos.filter((_, i) => i % 3 === 2).map((z) => Math.round((cara - z) * 1000)));
    expect(zs.has(90)).toBe(true);
    expect(zs.has(40)).toBe(false);
    x.t.d.soltarAsa();
    const queda = x.t.p('a').malla as MallaPieza;
    expect(v.pieza.malla!.vertices.map((q) => q.p.join()).sort()).toEqual(queda.vertices.map((q) => q.p.join()).sort());
  });

  it('el cuadro que la recibe no arma nada, y el taller reconstruido a medio jalar la vuelve a poner entera', () => {
    const x = conDibujos(CUATRO);
    x.empezar();
    (x.ir(-40), x.t.d.cuadro(), x.contestar(), x.t.d.cuadro());
    const calco = vi.spyOn(dibujada, 'calcoDe');
    const [una, otra] = [escena(x.t.p('a')), escena(x.t.p('a'))];
    una.d.ponerPrevia(x.t.d.previaAhora);
    x.ir(-110);
    x.t.d.cuadro();
    una.d.ponerPrevia(x.t.d.previaAhora);
    otra.d.ponerPrevia(x.t.d.previaAhora);
    expect(otra.ver()).toEqual(una.ver());
    expect(calco).not.toHaveBeenCalled();
    calco.mockRestore();
  });

  it('con el dedo quieto, o mientras espera la primera malla, el cuadro no recorre la pieza', () => {
    const x = conDibujos(CUATRO);
    x.empezar();
    const leer = vi.spyOn(cambio, 'dibujosDe');
    for (let i = 0; i < 5; i++) expect(x.t.d.cuadro()).toBe(false);
    expect(leer).not.toHaveBeenCalled();
    (x.ir(-40), x.t.d.cuadro());
    leer.mockClear();
    for (let i = 0; i < 5; i++) expect(x.t.d.cuadro()).toBe(false);
    expect(leer).not.toHaveBeenCalled();
    leer.mockRestore();
    x.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.cola.length).toBe(0);
  });
});
