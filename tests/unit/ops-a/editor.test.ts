// F11 · BL-T11-OPS-A: la entrada del editor (src/editor/malla/booleanas.ts y extruir.ts): vista previa con masa y volumen antes → después, el paso a malla
// con su aviso, Combinar dos piezas colocadas desde sus poses, la selección tras operar (D-101), el modo espejo en la gemela y el tope de triángulos.
import { describe, expect, it } from 'vitest';
import { AVISO_PASO_A_MALLA } from '../../../src/catalogo/malla';
import { BLOQUE_CON_HUECO_EJEMPLO, CARA_ARRIBA_CAJA, mallaCaja } from '../../../src/contratos/ejemplos/malla';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { SeleccionSubelemento } from '../../../src/contratos/seleccion';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { combinarPiezas, MOTIVO_EN_LA_GEMELA, operarConEspejo, seleccionTrasOperacion, vistaPreviaMoldear } from '../../../src/editor/malla/booleanas';
import { barrerPieza, bocetoEnPieza, extruirPieza, huecoEnPieza } from '../../../src/editor/malla/extruir';
import { BLOQUE, pieza, volumenValido } from './comun';

const mover = (m: MallaPieza, d: [number, number, number]): MallaPieza => ({
  ...m,
  vertices: m.vertices.map((v) => ({ id: v.id, p: [v.p[0] + d[0], v.p[1] + d[1], v.p[2] + d[2]] })),
});
const conVertice = (m: MallaPieza, p: [number, number, number]) => m.vertices.some((v) => v.p[0] === p[0] && v.p[1] === p[1] && v.p[2] === p[2]);

describe('vista previa (VistaPreviaMalla)', () => {
  it('el hueco de 100 mm en un Bloque de fábrica: pasa a malla con su aviso, volumen 0,125 → 0,121 m³ y la masa baja en la misma proporción', () => {
    const p = pieza();
    const v = huecoEnPieza(p, BLOQUE, { caras: [CARA_ARRIBA_CAJA], hondoMm: 100, margenMm: 150 });
    expect(v.resultado.ok).toBe(true);
    expect(v.pasoAMalla).toBe(true);
    if (v.resultado.ok) expect(v.resultado.avisos).toContain(AVISO_PASO_A_MALLA);
    expect(v.antes.volumenM3).toBeCloseTo(0.125, 9);
    expect(v.despues!.volumenM3).toBeCloseTo(0.121, 9);
    expect(v.antes.masaKg).not.toBeNull();
    expect(v.despues!.masaKg! / v.antes.masaKg!).toBeCloseTo(0.121 / 0.125, 9);
    expect(v.pieza!.malla).toBeTruthy();
    expect(p.malla).toBeUndefined(); // la de entrada no cambia
  });

  it('si no se aplica: motivo y código, sin «después» ni pieza nueva', () => {
    const v = huecoEnPieza(pieza(), BLOQUE, { caras: [CARA_ARRIBA_CAJA], hondoMm: 600, margenMm: 150 });
    expect(v.resultado).toMatchObject({ ok: false, codigo: 'atravesaria' });
    expect(v.despues).toBeUndefined();
    expect(v.pieza).toBeUndefined();
    expect(v.antes.volumenM3).toBeCloseTo(0.125, 9);
  });

  it('una segunda operación sobre la pieza con malla no repite el aviso; extruir, barrer y boceto suben el volumen', () => {
    const p1 = huecoEnPieza(pieza(), BLOQUE, { caras: [CARA_ARRIBA_CAJA], hondoMm: 100, margenMm: 150 }).pieza!;
    const e = extruirPieza(p1, BLOQUE, { caras: [12], distanciaMm: 50 });
    expect(e.pasoAMalla).toBe(false);
    expect(e.despues!.volumenM3!).toBeGreaterThan(e.antes.volumenM3!);
    const b = barrerPieza(p1, BLOQUE, {
      caras: [12],
      trazoMm: [
        [0, 0, 250],
        [0, 0, 300],
      ],
    });
    expect(b.despues!.volumenM3).toBeCloseTo(0.121 + 0.0125, 9);
    const k = bocetoEnPieza(p1, BLOQUE, {
      vista: 'frente',
      contornoMm: [
        [-50, -50],
        [50, -50],
        [50, 50],
        [-50, 50],
      ],
      profundidadMm: 100,
      modo: 'cortar',
    });
    expect(k.despues!.volumenM3).toBeCloseTo(0.12, 9);
  });

  it('pasar el tope de triángulos (PA-21) no se aplica: «no-cabe» con la cifra', () => {
    const v = extruirPieza(pieza(), BLOQUE, { caras: [CARA_ARRIBA_CAJA], distanciaMm: 100 }, { topeTriangulos: 12 });
    expect(v.resultado).toMatchObject({ ok: false, codigo: 'no-cabe' });
    if (!v.resultado.ok) expect(v.resultado.motivo).toMatch(/20 triángulos, el tope es 12/);
  });

  it('vistaPreviaMoldear de una pieza que funciona (rueda): no pasa a malla, con motivo', () => {
    const v = vistaPreviaMoldear({ ...pieza(), tipo: 'rueda' }, undefined, (m) => ({ ok: true, malla: m }));
    expect(v.resultado.ok).toBe(false);
    expect(v.antes.masaKg).toBeNull();
  });
});

describe('Combinar dos piezas colocadas (criterio 13)', () => {
  const base = pieza({ uid: 'base' });
  it('restar un Bloque vecino que se mete 100 mm: 0,125 → 0,100 m³', () => {
    const otra = pieza({ uid: 'otra', posicion: [0.4, 0.25, 0] });
    const v = combinarPiezas(base, BLOQUE, otra, BLOQUE, 'restar');
    expect(v.despues!.volumenM3).toBeCloseTo(0.1, 9);
    expect(v.despues!.masaKg!).toBeLessThan(v.antes.masaKg!);
  });

  it('la herramienta se lleva desde su pose: giro de 90° en Y manda su +X local a −Z; espejada, a +Z', () => {
    const poste = mover(mallaCaja(100, 600, 100), [200, 0, 0]);
    const girada = pieza({ uid: 'otra', posicion: [0, 0.25, 0], rotacion: [0, 90, 0], malla: poste });
    const v = combinarPiezas(base, BLOQUE, girada, BLOQUE, 'restar');
    expect(v.resultado.ok).toBe(true);
    if (v.resultado.ok) {
      expect(volumenValido(v.resultado.malla)).toBe(120_000_000);
      expect(conVertice(v.resultado.malla, [50, 250, -150])).toBe(true);
    }
    const espejada = combinarPiezas(base, BLOQUE, { ...girada, espejada: true }, BLOQUE, 'restar');
    if (!espejada.resultado.ok) throw new Error(espejada.resultado.motivo);
    expect(volumenValido(espejada.resultado.malla)).toBe(120_000_000);
    expect(conVertice(espejada.resultado.malla, [50, 250, 150])).toBe(true);
  });

  it('unir e intersecar; la misma pieza dos veces no; una placa que parte el Bloque, tampoco', () => {
    const otra = pieza({ uid: 'otra', posicion: [0.4, 0.25, 0] });
    expect(combinarPiezas(base, BLOQUE, otra, BLOQUE, 'unir').despues!.volumenM3).toBeCloseTo(0.225, 9);
    expect(combinarPiezas(base, BLOQUE, otra, BLOQUE, 'intersecar').despues!.volumenM3).toBeCloseTo(0.025, 9);
    expect(combinarPiezas(base, BLOQUE, base, BLOQUE, 'restar').resultado.ok).toBe(false);
    const placa = pieza({ uid: 'p', malla: mallaCaja(600, 600, 100) });
    expect(combinarPiezas(base, BLOQUE, placa, BLOQUE, 'restar').resultado).toMatchObject({ ok: false, codigo: 'parte-en-dos' });
  });
});

describe('la selección tras operar (D-101)', () => {
  it('la cara extruida sigue elegida; la cara de arriba que un hueco pasante parte se limpia; otra pieza no cambia', () => {
    const sel: SeleccionSubelemento = { tipo: 'subelemento', pieza: 'a', clase: 'cara', ids: [CARA_ARRIBA_CAJA] };
    const e = extruirPieza(pieza(), BLOQUE, { caras: [CARA_ARRIBA_CAJA], distanciaMm: 100 });
    expect(seleccionTrasOperacion(sel, 'a', e.pieza!.malla!)).toBe(sel);
    const t = huecoEnPieza(pieza(), BLOQUE, { caras: [CARA_ARRIBA_CAJA], hondoMm: 1, margenMm: 150, atravesar: true });
    expect(seleccionTrasOperacion(sel, 'a', t.pieza!.malla!)).toBeNull();
    expect(seleccionTrasOperacion({ ...sel, clase: 'vertice', ids: [0, 7] }, 'a', t.pieza!.malla!)).not.toBeNull();
    expect(seleccionTrasOperacion(sel, 'b', t.pieza!.malla!)).toBe(sel);
  });
});

describe('modo espejo: la operación se repite en la gemela (operaciones-malla → simetria)', () => {
  const a: PiezaColocada = pieza({ uid: 'a', posicion: [0.5, 0.25, 0], gemela: 'b' });
  const b: PiezaColocada = pieza({ uid: 'b', posicion: [-0.5, 0.25, 0], gemela: 'a', espejada: true });
  const hueco = (p: PiezaColocada) => huecoEnPieza(p, BLOQUE, { caras: [CARA_ARRIBA_CAJA], hondoMm: 100, margenMm: 150 });

  it('encendido: las dos piezas cambian en el mismo paso y con la misma malla (la marca espejada la refleja)', () => {
    const r = operarConEspejo([a, b], 'a', hueco, true);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.piezas.map((p) => p.uid)).toEqual(['a', 'b']);
    expect(r.piezas[1]!.malla).toEqual(r.piezas[0]!.malla);
    expect(r.piezas[1]!.espejada).toBe(true);
  });

  it('apagado, o sin gemela: solo la elegida', () => {
    const r = operarConEspejo([a, b], 'a', hueco, false);
    expect(r.ok && r.piezas.map((p) => p.uid)).toEqual(['a']);
    const sola = operarConEspejo([{ ...a, gemela: undefined }], 'a', hueco, true);
    expect(sola.ok && sola.piezas).toHaveLength(1);
  });

  it('si la gemela no puede, ninguna cambia y el motivo dice que es la del otro lado', () => {
    const bConHueco = { ...b, malla: BLOQUE_CON_HUECO_EJEMPLO };
    const r = operarConEspejo([a, bConHueco], 'a', hueco, true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo.startsWith(MOTIVO_EN_LA_GEMELA)).toBe(true);
  });
});
