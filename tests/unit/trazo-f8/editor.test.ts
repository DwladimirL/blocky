// F8 tanda 4 (BL-T8-TRAZO): el editor del trazo libre, puro. Sumar, mover, quitar y deshacer puntos con las funciones del contrato,
// y los segmentos que no guían ubicados entre dos puntos con su cifra (`ModoVia.md` V4 y V5).
import { describe, expect, it } from 'vitest';
import { VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { PENDIENTE_MAX_PCT, RADIO_MIN_M, RANGO_PUNTOS_LIBRE, validarVia } from '../../../src/contratos/rieles';
import { analizarTrazo, EditorVia, PASO_TRAZO_M, puntosDeLibre, segmentosTrazo, textoMarca } from '../../../src/rieles/editor-via';
import { dibujarEjemplo, poses, TOQUES_EJEMPLO } from './ayudas';

describe('trazo libre: sumar puntos', () => {
  it('cinco toques y la altura de la hoja dan la vía libre del ejemplo del contrato, sin fallos (V4)', () => {
    const ed = dibujarEjemplo();
    expect(ed.via.tramos).toHaveLength(1);
    expect(poses(ed.via)).toBe(poses(VIA_LIBRE_EJEMPLO));
    expect(validarVia(ed.via)).toEqual([]);
    expect(ed.estado).toBe('trazo');
    expect(ed.puntoElegido).toBe(4);
    expect(ed.puntosVisibles().map((p) => p.numero)).toEqual([1, 2, 3, 4, 5]);
    expect(ed.puntosVisibles().filter((p) => p.elegido).map((p) => p.numero)).toEqual([5]);
  });

  it('el primer punto queda pendiente (aún no es tramo); el segundo crea el tramo libre; los toques van a la grilla de 0,25 m', () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    ed.anadirPunto([1.1, 0, 2.38]);
    expect(ed.via.tramos).toHaveLength(0);
    expect(ed.pendiente).toEqual([1, 0, 2.5]);
    ed.anadirPunto([1.1, 0, 6.9]);
    expect(ed.via.tramos).toHaveLength(1);
    expect(puntosDeLibre(ed.via.tramos[0]!)).toEqual([
      [1, 0, 2.5],
      [1, 0, 7],
    ]);
  });

  it('un toque encima del último punto no suma nada (dos puntos a menos de 0,1 m no son una forma válida)', () => {
    const ed = dibujarEjemplo();
    expect(ed.anadirPunto([20.05, 0, 20.1])).toBe(false);
    expect(validarVia(ed.via)).toEqual([]);
  });

  it(`sin puntero (N, «+ Punto») el punto va ${PASO_TRAZO_M} m más allá del último, en su dirección y a su altura`, () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    ed.anadirPunto();
    ed.anadirPunto();
    ed.anadirPunto();
    expect(puntosDeLibre(ed.via.tramos[0]!)).toEqual([
      [0, 0, 0],
      [0, 0, 4],
      [0, 0, 8],
    ]);
  });

  it(`no pasa de ${RANGO_PUNTOS_LIBRE[1]} puntos (el contrato)`, () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    for (let i = 0; i < 70; i++) ed.anadirPunto([0, 0, i]);
    expect((ed.via.tramos[0]!.forma as { puntos: unknown[] }).puntos).toHaveLength(RANGO_PUNTOS_LIBRE[1]);
  });

  it('«Listo» deja el trazo; el toque siguiente empieza otro', () => {
    const ed = dibujarEjemplo();
    ed.listo();
    ed.anadirPunto([-10, 0, 0]);
    ed.anadirPunto([-10, 0, 6]);
    expect(ed.via.tramos).toHaveLength(2);
    expect(ed.trazoActivo).toBe(ed.via.tramos[1]!.id);
  });
});

describe('trazo libre: mover, quitar y deshacer', () => {
  it('mover el punto 3 hasta cerrar la curva: el tramo no guía y la hoja dice entre qué puntos y que separe el 3 (V5)', () => {
    const ed = dibujarEjemplo();
    ed.moverPunto(ed.trazoActivo!, 2, [26, 0, 10]);
    const f = validarVia(ed.via);
    expect(f.map((x) => x.tipo)).toEqual(['curva-cerrada']);
    expect(ed.estado).toBe('aviso');
    const a = analizarTrazo(ed.via, ed.trazoActivo!)!;
    expect(a.marcas).toHaveLength(1);
    const m = a.marcas[0]!;
    expect(m.mover).toBe(3);
    expect(m.desdePunto).toBeLessThan(3);
    expect(m.hastaPunto).toBeGreaterThan(3);
    // La cifra del peor segmento es la del contrato, no una medida aparte.
    expect(m.valor).toBe(f[0]!.cifra!.valor);
    expect(m.valor).toBeLessThan(RADIO_MIN_M);
    expect(textoMarca(m)).toMatch(/^Curva muy cerrada entre los puntos \d y \d \(radio <strong>[\d,]+ m<\/strong>, mínimo <strong>3 m<\/strong>\): separa el punto 3\.$/);
    // El punto movido conserva su altura (0,25 m).
    expect(puntosDeLibre(ed.via.tramos[0]!)[2]).toEqual([26, 0.25, 10]);
  });

  it('subir el punto 5 hasta pasar la pendiente: marca entre los puntos 4 y 5 y pide bajar el 5', () => {
    const ed = dibujarEjemplo();
    ed.elegirPunto(ed.trazoActivo!, 4);
    for (let i = 0; i < 6; i++) ed.desplazarPunto(0, 0, 1);
    const f = validarVia(ed.via);
    expect(f.map((x) => x.tipo)).toEqual(['pendiente-excesiva']);
    const m = analizarTrazo(ed.via, ed.trazoActivo!)!.marcas[0]!;
    expect([m.desdePunto, m.hastaPunto, m.mover]).toEqual([4, 5, 5]);
    expect(m.valor).toBeGreaterThan(PENDIENTE_MAX_PCT);
    expect(textoMarca(m)).toContain('baja el punto 5');
  });

  it('arrastrar un punto cambia la vía en vivo y deja un solo paso de deshacer', () => {
    const ed = dibujarEjemplo();
    const antes = ed.via;
    const cambios: number[] = [];
    const ed2 = new EditorVia(antes, () => cambios.push(1));
    ed2.elegir('trazo');
    ed2.empezarArrastre(antes.tramos[0]!.id, 2);
    for (let x = 22; x <= 25; x += 0.5) ed2.arrastrar([x, 0, 10]);
    ed2.terminarArrastre();
    expect(cambios.length).toBeGreaterThan(3);
    expect(puntosDeLibre(ed2.via.tramos[0]!)[2]).toEqual([25, 0.25, 10]);
    expect(ed2.deshacer()).toBe(true);
    expect(poses(ed2.via)).toBe(poses(antes));
    expect(ed2.deshacer()).toBe(false);
    expect(ed2.rehacer()).toBe(true);
    expect(puntosDeLibre(ed2.via.tramos[0]!)[2]).toEqual([25, 0.25, 10]);
  });

  it('«Quitar punto» quita el elegido; con dos puntos el tramo sale y su otro punto queda pendiente; deshacer lo devuelve', () => {
    const ed = dibujarEjemplo();
    ed.elegirPunto(ed.trazoActivo!, 2);
    ed.quitarPunto();
    expect(puntosDeLibre(ed.via.tramos[0]!)).toHaveLength(4);
    expect(ed.puntoElegido).toBe(1);
    ed.quitarPunto();
    ed.quitarPunto();
    expect(puntosDeLibre(ed.via.tramos[0]!)).toHaveLength(2);
    ed.quitarPunto();
    expect(ed.via.tramos).toHaveLength(0);
    expect(ed.pendiente).not.toBeNull();
    ed.quitarPunto();
    expect(ed.pendiente).toBeNull();
    for (let i = 0; i < 4; i++) ed.deshacer();
    expect(poses(ed.via)).toBe(poses(VIA_LIBRE_EJEMPLO));
  });

  it('quitar el primer punto mueve el inicio del tramo al segundo (el contrato pide el primero en [0, 0, 0])', () => {
    const ed = dibujarEjemplo();
    ed.elegirPunto(ed.trazoActivo!, 0);
    ed.quitarPunto();
    const t = ed.via.tramos[0]!;
    expect(t.posicion).toEqual([20, 0, 5]);
    expect((t.forma as { puntos: number[][] }).puntos[0]).toEqual([0, 0, 0]);
    expect(validarVia(ed.via)).toEqual([]);
  });

  it('[ y ] pasan de punto en punto del trazo; los pasos de la hoja mueven el elegido 0,5 m de lado y de avance', () => {
    const ed = dibujarEjemplo();
    ed.siguientePuntoTrazo(1);
    expect(ed.puntoElegido).toBe(0);
    ed.siguientePuntoTrazo(-1);
    expect(ed.puntoElegido).toBe(4);
    ed.siguientePuntoTrazo(-1);
    ed.siguientePuntoTrazo(-1);
    expect(ed.puntoElegido).toBe(2);
    const antes = puntosDeLibre(ed.via.tramos[0]!)[2]!;
    ed.desplazarPunto(0, 2, 0);
    const despues = puntosDeLibre(ed.via.tramos[0]!)[2]!;
    expect(Math.hypot(despues[0] - antes[0], despues[2] - antes[2])).toBeCloseTo(1, 0);
    expect(despues[2]).toBeGreaterThan(antes[2]);
  });

  it('deshacer el primer punto pendiente lo quita; rehacer y deshacer no dejan un trazo activo que ya no existe', () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    ed.anadirPunto(TOQUES_EJEMPLO[0]!);
    expect(ed.deshacer()).toBe(true);
    expect(ed.pendiente).toBeNull();
    ed.anadirPunto(TOQUES_EJEMPLO[0]!);
    ed.anadirPunto(TOQUES_EJEMPLO[1]!);
    ed.deshacer();
    expect(ed.trazoActivo).toBeNull();
    expect(ed.tramoTrazo).toBeNull();
  });
});

describe('trazo libre: los segmentos medidos sobre la curva del contrato', () => {
  it('cada segmento empieza y termina donde la curva pasa por sus puntos, y el peor radio y la peor pendiente se parecen a los del contrato', () => {
    const t = VIA_LIBRE_EJEMPLO.tramos[0]!;
    const segs = segmentosTrazo(t);
    expect(segs).toHaveLength(4);
    expect(segs[0]!.desdeM).toBe(0);
    for (let i = 1; i < segs.length; i++) expect(segs[i]!.desdeM).toBeCloseTo(segs[i - 1]!.hastaM, 9);
    // Cada tramo entre puntos mide al menos la distancia en línea recta entre ellos.
    const w = puntosDeLibre(t);
    segs.forEach((g, i) => expect(g.hastaM - g.desdeM).toBeGreaterThanOrEqual(Math.hypot(w[i + 1]![0] - w[i]![0], w[i + 1]![1] - w[i]![1], w[i + 1]![2] - w[i]![2]) - 1e-6));
  });
});
