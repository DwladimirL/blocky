// F11 · BL-T11-CAJA: la caja de control en el editor (crear, mover puntos, vista previa sobre copia, cifras, aplicar en un paso de deshacer, cancelar).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { AVISO_PASO_A_MALLA } from '../../../src/catalogo/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import { validarMalla } from '../../../src/contratos/malla';
import type { Union } from '../../../src/contratos/vehiculo';
import {
  AYUDA_CAJA_FUNCIONA,
  LECTURA_CAJA_SE_CRUZA,
  MOTIVOS_CAJA,
  MOTIVO_CAJA_SE_CRUZA,
  PASO_TECLA_CAJA_MM,
  aplicarCaja,
  cambiarPuntosPorEje,
  cancelarCaja,
  cifrasCaja,
  crearCajaControl,
  desplazarPuntoCaja,
  indicePunto,
  lecturaPuntoCaja,
  siguientePuntoCaja,
  vistaPreviaCaja,
  type EstadoCaja,
} from '../../../src/editor/malla/caja';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { RUEDA, def, grafo, pieza } from './comun';

const conBloque = () => grafo([pieza()]);
function crear(g = conBloque(), uids = ['a'], n?: number): EstadoCaja {
  const r = crearCajaControl(g, uids, def, n === undefined ? {} : { puntosPorEje: n });
  if (!r.ok) throw new Error(r.motivo);
  return r.estado;
}
/**
 * Un punto de arriba (la esquina +X +Y +Z de 3 × 3 × 3) subido `mm`. Un Bloque recién pasado a malla tiene solo sus 8 esquinas: los puntos del medio de la
 * caja pesan 0 en las esquinas (Bernstein) y no lo cambian; hace falta un punto de esquina (o afinar antes).
 */
const subirArriba = (e: EstadoCaja, mm = 250) => desplazarPuntoCaja(e, indicePunto(e, 2, 2, 2), [0, mm / 1000, 0]);
const sinConvexos = (m: MallaPieza) => m;

describe('crear la caja', () => {
  it('alrededor de una pieza: 3 × 3 × 3 por defecto, ajustada a su forma; la pieza pasa a malla en la copia', () => {
    const g = conBloque();
    const antes = structuredClone(g);
    const r = crearCajaControl(g, ['a'], def);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.estado.caja.puntosPorEje).toEqual([3, 3, 3]);
    expect(r.estado.caja.puntos).toHaveLength(27);
    expect(r.estado.caja.minM).toEqual([-0.25, 0, -0.25]);
    expect(r.estado.caja.maxM).toEqual([0.25, 0.5, 0.25]);
    expect(r.estado.piezas[0]!.pasoAMalla).toBe(true);
    expect(g).toEqual(antes);
  });
  it('lo unido o varias en una sola caja; la rueda queda adentro y solo se mueve (con su ayuda)', () => {
    const g = grafo([pieza(), pieza({ uid: 'r', tipo: RUEDA.id, posicion: [0.6, 0.25, 0] })]);
    const r = crearCajaControl(g, ['a', 'r'], def);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.estado.piezas.map((p) => [p.enCaja.uid, p.enCaja.funciona])).toEqual([['a', false], ['r', true]]);
    expect(r.estado.caja.maxM[0]).toBeGreaterThan(0.6);
    expect(r.avisos).toEqual([AYUDA_CAJA_FUNCIONA]);
  });
  it('sin nada elegido o solo piezas que funcionan, no hay caja', () => {
    expect(crearCajaControl(conBloque(), [], def)).toEqual({ ok: false, motivo: MOTIVOS_CAJA.nada });
    const g = grafo([pieza({ uid: 'r', tipo: RUEDA.id })]);
    expect(crearCajaControl(g, ['r'], def)).toEqual({ ok: false, motivo: MOTIVOS_CAJA.soloFunciona });
  });
  it('puntos por lado de 2 a 5: cambiar la cantidad vuelve la caja a su forma de partida; fuera de rango se acota', () => {
    let e = subirArriba(crear());
    e = cambiarPuntosPorEje(e, 4);
    expect(e.caja.puntos).toHaveLength(64);
    expect(e.caja.puntos).toEqual(e.inicial.puntos);
    expect(cambiarPuntosPorEje(e, 1).caja.puntosPorEje).toEqual([2, 2, 2]);
    expect(cambiarPuntosPorEje(e, 9).caja.puntosPorEje).toEqual([5, 5, 5]);
    expect(crear(conBloque(), ['a'], 5).caja.puntos).toHaveLength(125);
  });
});

describe('mover puntos y vista previa', () => {
  it('la vista previa se deforma en decimales sin tocar el grafo, y reusa sus búferes', () => {
    const g = conBloque();
    const antes = structuredClone(g);
    const e = subirArriba(crear(g));
    const v1 = vistaPreviaCaja(e);
    expect(v1.plegada).toBe(false);
    const ys = v1.piezas[0]!.verticesMm!.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeGreaterThan(400);
    const v2 = vistaPreviaCaja(subirArriba(e, 10), v1);
    expect(v2.piezas[0]!.verticesMm).toBe(v1.piezas[0]!.verticesMm);
    expect(g).toEqual(antes);
  });
  it('teclado: Tab recorre los puntos dando la vuelta; una flecha mueve 10 mm y la lectura lo dice', () => {
    let e = crear();
    e = siguientePuntoCaja(e);
    expect(e.elegido).toBe(0);
    e = siguientePuntoCaja(e, -1);
    expect(e.elegido).toBe(26);
    e = desplazarPuntoCaja(e, 26, [0, PASO_TECLA_CAJA_MM / 1000, 0]);
    expect(lecturaPuntoCaja(e, 26)).toBe('Punto de la caja · Y +10 mm');
    expect(lecturaPuntoCaja(subirArriba(crear()), indicePunto(e, 2, 2, 2))).toBe('Punto de la caja · Y +250 mm');
  });
  it('un punto pasado al otro lado de su vecino: vista previa plegada y la lectura de CC4', () => {
    const e = desplazarPuntoCaja(crear(), indicePunto(crear(), 1, 1, 1), [0.3, 0, 0]);
    expect(vistaPreviaCaja(e).plegada).toBe(true);
    expect(lecturaPuntoCaja(e, 13)).toBe(LECTURA_CAJA_SE_CRUZA);
  });
  it('un punto del medio no cambia un Bloque de 8 esquinas (pesa 0 en ellas): mismo volumen', () => {
    const e = crear();
    const c = cifrasCaja(desplazarPuntoCaja(e, indicePunto(e, 1, 2, 1), [0, 0.25, 0]));
    expect(c.despues.volumenM3).toBeCloseTo(c.antes.volumenM3!, 9);
  });
  it('cifras: masa y volumen antes → después (subir un punto sube los dos)', () => {
    const c = cifrasCaja(subirArriba(crear()));
    expect(c.motivoSinDato).toBeUndefined();
    expect(c.antes.volumenM3).toBeCloseTo(0.125, 6);
    expect(c.despues.volumenM3!).toBeGreaterThan(c.antes.volumenM3!);
    expect(c.despues.masaKg!).toBeGreaterThan(c.antes.masaKg!);
  });
});

describe('aplicar y cancelar', () => {
  it('aplicar: mallas al mm y válidas, convexos una vez por pieza, aviso de paso a malla; el grafo de entrada no cambia', () => {
    const g = conBloque();
    const antes = structuredClone(g);
    let llamadas = 0;
    const r = aplicarCaja(subirArriba(crear(g)), g, { convexos: (m) => (llamadas++, m) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(llamadas).toBe(1);
    expect(validarMalla(r.grafo.piezas[0]!.malla).ok).toBe(true);
    expect(r.grafo.piezas[0]!.malla!.vertices.every((v) => v.p.every(Number.isInteger))).toBe(true);
    expect(r.pasoAMalla).toEqual(['a']);
    expect(r.avisos).toEqual([AVISO_PASO_A_MALLA]);
    expect(g).toEqual(antes);
  });
  it('aplicar es un solo paso de deshacer (ModeloVehiculo.aplicarCambio)', () => {
    const modelo = new ModeloVehiculo(conBloque());
    const antes = structuredClone(modelo.grafo);
    const r = aplicarCaja(subirArriba(crear(modelo.grafo)), modelo.grafo, { convexos: sinConvexos });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    modelo.aplicarCambio(r.grafo);
    expect(modelo.grafo.piezas[0]!.malla).toBeDefined();
    modelo.deshacer();
    expect(modelo.grafo).toEqual(antes);
    expect(modelo.puedeDeshacer()).toBe(false);
  });
  it('lo que funciona se mueve por su centro sin malla; el ancla de su unión sigue al mismo campo', () => {
    const u: Union = { uid: 'u', tipo: 'bisagra', a: { pieza: 'a', punto: 'libre', normal: [1, 0, 0] }, b: { pieza: 'r', punto: 'eje' }, ancla: [0.25, 0.4, 0], eje: [1, 0, 0] };
    const g = grafo([pieza(), pieza({ uid: 'r', tipo: RUEDA.id, posicion: [0.4, 0.4, 0], rotacion: [0, 0, 90] })], [u]);
    let e = crear(g, ['a', 'r']);
    e = desplazarPuntoCaja(e, indicePunto(e, 2, 2, 1), [0, 0.1, 0]);
    const r = aplicarCaja(e, g, { convexos: sinConvexos });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rueda = r.grafo.piezas[1]!;
    expect(rueda.malla).toBeUndefined();
    expect(rueda.rotacion).toEqual([0, 0, 90]);
    expect(rueda.posicion[1]).toBeGreaterThan(0.4);
    expect(r.grafo.uniones[0]!.ancla![1]).toBeGreaterThan(0.4);
    expect(r.grafo.uniones[0]!.ancla).not.toEqual(u.ancla);
  });
  it('caja plegada que da vuelta la forma: no se aplica, dice por qué y cuál', () => {
    let e = crear(conBloque(), ['a'], 2);
    for (const i of [0, 1]) for (const k of [0, 1]) e = desplazarPuntoCaja(e, indicePunto(e, i, 1, k), [0, -0.7, 0]);
    expect(aplicarCaja(e, conBloque(), { convexos: sinConvexos })).toEqual({ ok: false, motivo: MOTIVO_CAJA_SE_CRUZA, pieza: 'a' });
    expect(cifrasCaja(e).motivoSinDato).toBe(MOTIVO_CAJA_SE_CRUZA);
  });
  it('cancelar vuelve la caja a su partida; aplicar sin mover nada deja el grafo igual y no pasa a malla', () => {
    const g = conBloque();
    const e = cancelarCaja(subirArriba(crear(g)));
    expect(e.caja.puntos).toEqual(e.inicial.puntos);
    const r = aplicarCaja(e, g, { convexos: sinConvexos });
    expect(r).toEqual({ ok: true, grafo: g, pasoAMalla: [], avisos: [] });
  });
});

describe('convexos reales (Rapier)', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });
  it('sin convexos inyectados, aplicar guarda los de mallaConConvexos', () => {
    const g = conBloque();
    const r = aplicarCaja(subirArriba(crear(g)), g);
    expect(r.ok && (r.grafo.piezas[0]!.malla!.convexos?.length ?? 0) > 0).toBe(true);
  });
});

