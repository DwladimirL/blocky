// BL-T9-GIZMO: el gesto sobre las asas (toque corto, arrastre, cámara) y el arrastre que se cancela al salir del marco o perder el foco.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IdAsa } from '../../../src/contratos/seleccion';
import { TOQUE_CORTO_MS, TOQUE_CORTO_PX } from '../../../src/contratos/seleccion';
import { conectarGestoGizmo, esToqueCorto, EstadoEntrada, GestoGizmo, type EventoGestoGizmo } from '../../../src/entrada/entrada';

function armar(asaEn: (x: number, y: number) => IdAsa | null = (x) => (x < 50 ? 'flechaZ' : null)) {
  let t = 0;
  const eventos: EventoGestoGizmo[] = [];
  const g = new GestoGizmo(asaEn, (e) => eventos.push(e), () => t);
  return { g, eventos, avanzar: (ms: number) => (t += ms) };
}

describe('toque corto', () => {
  it('menos de 8 px y menos de 300 ms', () => {
    expect(esToqueCorto(TOQUE_CORTO_PX - 1, TOQUE_CORTO_MS - 1)).toBe(true);
    expect(esToqueCorto(TOQUE_CORTO_PX, 10)).toBe(false);
    expect(esToqueCorto(1, TOQUE_CORTO_MS)).toBe(false);
  });
});

describe('gesto del gizmo', () => {
  it('un puntero sobre un asa es del gizmo; fuera de las asas sigue a la cámara (false); el botón derecho no agarra', () => {
    const { g, eventos } = armar();
    expect(g.bajar(1, 200, 10)).toBe(false);
    expect(g.bajar(2, 10, 10, 2)).toBe(false);
    expect(eventos).toEqual([]);
    expect(g.bajar(3, 10, 10, 0, 'toque')).toBe(true);
    expect(eventos[0]).toEqual({ tipo: 'empezar', asa: 'flechaZ', x: 10, y: 10, fuente: 'toque' });
    expect(g.asaActiva).toBe('flechaZ');
  });
  it('toque corto sobre un asa: «toque», sin arrastre', () => {
    const { g, eventos, avanzar } = armar();
    g.bajar(1, 10, 10);
    g.mover(1, 13, 12);
    avanzar(100);
    g.subir(1, 13, 12);
    expect(eventos.map((e) => e.tipo)).toEqual(['empezar', 'toque']);
    expect(g.asaActiva).toBeNull();
  });
  it('arrastrar: «mover» desde los 8 px con el recorrido, y «soltar» al subir', () => {
    const { g, eventos, avanzar } = armar();
    g.bajar(1, 10, 10);
    g.mover(1, 14, 10);
    g.mover(1, 40, 10);
    avanzar(500);
    g.subir(1, 60, 10);
    expect(eventos.map((e) => e.tipo)).toEqual(['empezar', 'mover', 'soltar']);
    expect(eventos[1]).toMatchObject({ dx: 30, dy: 0 });
    expect(eventos[2]).toMatchObject({ tipo: 'soltar', dx: 50 });
  });
  it('un segundo dedo durante el arrastre se traga (no orbita a medias) y no cambia el asa', () => {
    const { g, eventos } = armar();
    g.bajar(1, 10, 10);
    expect(g.bajar(2, 300, 300)).toBe(true);
    expect(g.mover(2, 320, 300)).toBe(true);
    expect(g.subir(2, 320, 300)).toBe(true);
    expect(g.asaActiva).toBe('flechaZ');
    expect(eventos.map((e) => e.tipo)).toEqual(['empezar']);
  });
  it('el dedo que sale del marco cancela el arrastre', () => {
    const { g, eventos } = armar();
    g.bajar(1, 10, 10);
    g.mover(1, 30, 10);
    g.mover(1, -5, 10, false);
    expect(eventos.at(-1)).toEqual({ tipo: 'cancelar', asa: 'flechaZ', motivo: 'fuera' });
    expect(g.asaActiva).toBeNull();
    expect(g.subir(1, -5, 10)).toBe(false);
  });
  it('cancelar sin arrastre no avisa nada', () => {
    const { g, eventos } = armar();
    g.cancelar('foco');
    expect(eventos).toEqual([]);
  });
});

describe('conectarGestoGizmo en el navegador (ventana y lienzo de prueba)', () => {
  type Falso = EventTarget & { getBoundingClientRect(): { left: number; top: number; right: number; bottom: number }; setPointerCapture(id: number): void };
  let ventana: Falso;
  let doc: EventTarget & { visibilityState: string };
  const g0 = globalThis as unknown as { document?: unknown };
  let antes: unknown;
  beforeEach(() => {
    ventana = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 400 }), setPointerCapture: () => {} });
    doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    antes = g0.document;
    g0.document = doc;
  });
  afterEach(() => {
    g0.document = antes;
  });
  const puntero = (tipo: string, x: number, y: number, id = 1) => {
    const e = new Event(tipo, { cancelable: true });
    Object.assign(e, { clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' });
    return e;
  };

  it('un asa agarrada no deja pasar el evento a la órbita (stopPropagation + preventDefault)', () => {
    const { g } = armar();
    const soltar = conectarGestoGizmo(g, ventana as unknown as HTMLElement, ventana as unknown as Window);
    const e = puntero('pointerdown', 10, 10);
    ventana.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(g.asaActiva).toBe('flechaZ');
    const fuera = puntero('pointerdown', 200, 10, 2);
    soltar();
    const g2 = armar().g;
    const s2 = conectarGestoGizmo(g2, ventana as unknown as HTMLElement, ventana as unknown as Window);
    ventana.dispatchEvent(fuera);
    expect(fuera.defaultPrevented).toBe(false);
    s2();
  });
  it('la pestaña que pierde el foco o se oculta cancela el arrastre, y la entrada vuelve los ejes a 0', () => {
    for (const como of ['blur', 'visibilitychange', 'pointercancel', 'fuera'] as const) {
      const { g, eventos } = armar();
      const soltar = conectarGestoGizmo(g, ventana as unknown as HTMLElement, ventana as unknown as Window);
      ventana.dispatchEvent(puntero('pointerdown', 10, 10));
      ventana.dispatchEvent(puntero('pointermove', 30, 10));
      if (como === 'blur') ventana.dispatchEvent(new Event('blur'));
      else if (como === 'visibilitychange') {
        doc.visibilityState = 'hidden';
        doc.dispatchEvent(new Event('visibilitychange'));
        doc.visibilityState = 'visible';
      } else if (como === 'pointercancel') ventana.dispatchEvent(puntero('pointercancel', 30, 10));
      else ventana.dispatchEvent(puntero('pointermove', 500, 10));
      const ultimo = eventos.at(-1)!;
      expect(ultimo.tipo, como).toBe('cancelar');
      expect((ultimo as { motivo: string }).motivo).toBe(como === 'pointercancel' ? 'puntero' : como === 'fuera' ? 'fuera' : 'foco');
      expect(g.asaActiva).toBeNull();
      soltar();
    }
    const e = new EstadoEntrada();
    e.alPulsarBoton = null;
    e.fijarEje('camaraX', 1);
    e.soltarTodo();
    expect(e.leer(1).ejes.camaraX).toBe(0);
  });
});
