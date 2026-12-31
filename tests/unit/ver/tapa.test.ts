// BL-T20-VER (D-189, D-190): mallas cerradas, el plano, el reparto por color, la tapa y lo que se toca, con la escena de verdad sin GPU.
import { BoxGeometry, type BufferGeometry, CylinderGeometry, type Group, type Material, type Mesh, PlaneGeometry, SphereGeometry, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { PlanoCorte } from '../../../src/contratos/vista-piezas';
import { Escena } from '../../../src/render/escena';
import { EstadoVer, mallaCerrada, planoDe, repartirPorColor, triangulosDe, VistaDelTaller } from '../../../src/render/ver';
import { recorridoDe, textoFaltan } from '../../../src/ui/ver';
import { def, lienzoFalso } from '../giro-armado/ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

const CORTE: PlanoCorte = { eje: 'x', sitioM: 0.1, lado: -1, tapa: true, elegidoEntero: false };
const pieza = (tipo: string, uid: string, x: number) => ({ uid, tipo, posicion: [x, 0.5, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true });
/** Tres bloques en fila sobre X, a 1 m. */
const fila = (): GrafoVehiculo => ({ ...structuredClone(CARRO_EJEMPLO), piezas: ['a', 'b', 'c'].map((u, i) => pieza('bloque', u, i)), uniones: [], cables: [] });

function taller(g = fila(), elegidas: string[] = []) {
  const e = new Escena(lienzoFalso());
  e.construirTaller(g, def, {});
  const estado = new EstadoVer();
  estado.alDia(g.piezas.map((p) => p.uid));
  const dibujo = new VistaDelTaller(e, estado, () => elegidas, '#9aa5b1');
  estado.alCambiar(() => dibujo.aplicar());
  const mallas = (e as unknown as { mallas: Map<string, Mesh> }).mallas;
  const tapa = () => e.scene.children.find((o) => o.name === 'bl-tapa-corte') as Group | undefined;
  /** Lo que elige un toque en el centro, mirando la fila desde +X. */
  const toca = () => {
    const c = e.camaraTaller;
    c.position.set(12, 0.5, 0);
    c.lookAt(0, 0.5, 0);
    c.updateMatrixWorld(true);
    e.scene.updateMatrixWorld(true);
    return e.raycastPiezas(640, 400)?.pieza ?? null;
  };
  return { e, g, estado, dibujo, mallas, tapa, toca };
}

describe('malla cerrada', () => {
  const cerrada = (g: BufferGeometry) => mallaCerrada(triangulosDe(g));
  it('un sólido se cierra; un plano, un tubo sin tapas o una caja sin una cara, no', () => {
    expect(cerrada(new BoxGeometry(1, 2, 3))).toBe(true);
    expect(cerrada(new SphereGeometry(0.5, 16, 12))).toBe(true);
    expect(cerrada(new CylinderGeometry(0.2, 0.2, 1, 20))).toBe(true);
    expect(cerrada(new PlaneGeometry(1, 1))).toBe(false);
    expect(cerrada(new CylinderGeometry(0.2, 0.2, 1, 20, 1, true))).toBe(false);
    const tri = triangulosDe(new BoxGeometry(1, 1, 1));
    expect(mallaCerrada(tri.slice(9))).toBe(false);
    expect(mallaCerrada(new Float32Array())).toBe(false);
  });

  it('una cara al revés no se cierra; un vértice de más en una arista, sí', () => {
    const tri = triangulosDe(new BoxGeometry(1, 1, 1));
    const volteada = tri.slice();
    volteada.set(tri.slice(3, 6), 6);
    volteada.set(tri.slice(6, 9), 3);
    expect(mallaCerrada(volteada)).toBe(false);
    // Un triángulo partido por el medio de un lado: el vecino sigue entero.
    const [a, b, c] = [tri.slice(0, 3), tri.slice(3, 6), tri.slice(6, 9)];
    const m = a.map((x, i) => (x + b[i]!) / 2);
    expect(mallaCerrada(new Float32Array([...a, ...m, ...c, ...m, ...b, ...c, ...tri.slice(9)]))).toBe(true);
  });

  it('las piezas del catálogo salen cerradas: todas llevan tapa', () => {
    const piezas = CATALOGO_F13.piezas.map((d, i) => pieza(d.id, `p${i}`, i));
    const { mallas } = taller({ ...fila(), piezas });
    const abiertas = piezas.filter((p) => !mallaCerrada(triangulosDe(mallas.get(p.uid)!.geometry))).map((p) => p.tipo);
    expect(abiertas).toEqual([]);
  });
});

describe('el corte', () => {
  it('deja a la vista el lado pedido y no coincide con la cuadrícula', () => {
    const p = planoDe({ eje: 'z', sitioM: 0.5, lado: 1 });
    expect(p.distanceToPoint(new Vector3(9, 9, 0.6))).toBeGreaterThan(0);
    expect(p.distanceToPoint(new Vector3(9, 9, 0.4))).toBeLessThan(0);
    expect(p.distanceToPoint(new Vector3(0, 0, 0.5))).not.toBe(0);
    expect(planoDe({ eje: 'z', sitioM: 0.5, lado: -1 }).distanceToPoint(new Vector3(0, 0, 0.4))).toBeGreaterThan(0);
  });

  it('seis colores con tapa propia y el resto en una neutra', () => {
    const piezas = [0, 0, 1, 2, 3, 4, 5, 6, 7, 7].map((color, id) => ({ color, id }));
    const g = repartirPorColor(piezas);
    expect(g).toHaveLength(7);
    expect(g.slice(0, 2).map((x) => x.color)).toEqual([0, 7]);
    expect(g[6]!.color).toBeNull();
    expect(g.flatMap((x) => x.piezas)).toHaveLength(10);
    expect(repartirPorColor(piezas.slice(0, 3)).map((x) => x.color)).toEqual([0, 1]);
  });

  it('pone tres llamadas por color, deslizar no las rehace y quitarlo no deja nada', () => {
    const { e, estado, dibujo, tapa, mallas } = taller();
    const antes = e.scene.children.length;
    estado.fijarCorte(CORTE);
    const hijos = [...tapa()!.children];
    expect(hijos).toHaveLength(3);
    estado.fijarCorte({ ...CORTE, sitioM: 1 });
    expect(tapa()!.children).toEqual(hijos);
    expect(hijos[2]!.position.x).toBeCloseTo(1, 2);
    expect(dibujo.caja.min.x).toBeCloseTo(-0.25);
    expect(dibujo.caja.max.x).toBeCloseTo(2.25);
    estado.fijarCorte(null);
    expect(e.scene.children).toHaveLength(antes);
    expect((mallas.get('a')!.material as Material).clippingPlanes).toBeNull();
  });

  it('una pieza abierta se corta sin tapa y se ve por dentro; al quitar el corte vuelve a como era', () => {
    const { estado, dibujo, mallas } = taller();
    const m = mallas.get('b')!;
    m.geometry = new CylinderGeometry(0.2, 0.2, 0.5, 12, 1, true);
    const lado = (m.material as Material).side;
    estado.fijarCorte(CORTE);
    expect(dibujo.tapa.sinTapa).toEqual(['b']);
    expect((m.material as Material).side).not.toBe(lado);
    estado.fijarCorte(null);
    expect((m.material as Material).side).toBe(lado);
  });

  it('lo transparente, en líneas, oculto y «Elegido entero» van sin tapa', () => {
    const { estado, tapa } = taller(fila(), ['c']);
    estado.fijarModo(['a'], 'transparente');
    estado.fijarModo(['b'], 'lineas');
    estado.fijarCorte({ ...CORTE, elegidoEntero: true });
    expect(tapa()).toBeUndefined();
    estado.fijarCorte(CORTE);
    expect(tapa()!.children).toHaveLength(3);
  });

  it('al rehacer el taller (elegir otra pieza) la tapa sigue', () => {
    const { e, g, estado, tapa } = taller();
    estado.fijarCorte(CORTE);
    e.construirTaller(g, def, { seleccion: ['a'] });
    // Lo elegido va en su color: otra tapa.
    expect(tapa()!.children).toHaveLength(6);
  });
});

describe('lo que se ve', () => {
  it('ni lo oculto ni lo que quitó el corte se puede elegir con la caja', () => {
    const { estado, dibujo } = taller();
    estado.fijarModo(['a'], 'oculta');
    // Se ve lo de x menor que 1: b queda a medias y c se fue entera.
    estado.fijarCorte({ ...CORTE, sitioM: 1 });
    expect(['a', 'b', 'c'].map((u) => dibujo.seVe(u))).toEqual([false, true, false]);
  });

  it('el toque atraviesa lo transparente, lo oculto y lo que quitó el corte', () => {
    const { estado, toca } = taller();
    expect(toca()).toBe('c');
    estado.fijarModo(['c'], 'transparente');
    expect(toca()).toBe('b');
    estado.fijarModo(['b'], 'oculta');
    expect(toca()).toBe('a');
    estado.fijarModo(['a'], 'transparente');
    // Sin nada macizo detrás, elige lo transparente.
    expect(toca()).toBe('c');
    estado.mostrarTodo();
    estado.fijarCorte({ ...CORTE, sitioM: 1 });
    expect(toca()).toBe('b');
    estado.fijarCorte({ ...CORTE, sitioM: 0.5 });
    expect(toca()).toBe('a');
  });

  it('el recorrido de la barra pasa un poco las puntas, y la placa dice qué falta', () => {
    expect(recorridoDe(-0.9, 0.9)).toEqual({ min: -0.91, max: 0.91 });
    expect(textoFaltan(23, 'Motor V8')).toBe('Solo Motor V8 · 23 sin mostrar');
    expect(textoFaltan(2, null)).toBe('2 sin mostrar');
  });
});
