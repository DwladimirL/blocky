// BL-T11-T3-CIERRE (criterio 18 de F11): una pieza con malla pesa su malla (masa en la hoja, la de `cifrasDeMallaPieza`), su volumen y su envolvente salen de
// la malla, y un plano sin malla da exactamente lo mismo que antes del cierre (huella tomada en develop e81fe69).
import { beforeAll, describe, expect, it } from 'vitest';
import { aMalla, cifrasDeMallaPieza } from '../../../src/catalogo/malla';
import { admiteMaterial } from '../../../src/catalogo/materiales';
import { esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { Esculpido, GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { calcularHoja } from '../../../src/stats/calculo';
import { cajaOrientada, cajaPieza, colliderEscalado, envolventeDeMalla, masaKg, volumenM3 } from '../../../src/vehiculo/geometria';
import ANTES from './huella-antes.json';
import { CAT, carroConEsculpida, huella, UNION_X1 } from './huella';

const BLOQUE = CAT.obtener('bloque')!;
const HUECO: Esculpido = { ...esculpidoInicial(BLOQUE), huecos: [{ id: 'h1', tipo: 'caja', posicion: [0, 0, 0], medidas: [0.2, 0.2, 0.54] }] };
const base = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'm', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

function mallaDe(e?: Esculpido): MallaPieza {
  const r = aMalla(base(e ? { esculpido: e } : {}), BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
}

/** La malla corrida en X (como tras extruir una cara hacia un lado): ya no está centrada en el origen de la pieza. */
const corrida = (m: MallaPieza, dxMm: number): MallaPieza => ({ ...m, vertices: m.vertices.map((v) => ({ ...v, p: [v.p[0] + dxMm, v.p[1], v.p[2]] })) });

beforeAll(async () => {
  await iniciarRapier();
});

describe('masa y volumen desde la malla', () => {
  it('la masa de la pieza es la de su malla (cifrasDeMallaPieza) y baja con el hueco', () => {
    const p = base({ malla: mallaDe(HUECO) });
    const cifras = cifrasDeMallaPieza(p, BLOQUE)!.cifras;
    expect(masaKg(BLOQUE, p)).toBeCloseTo(cifras.masaKg!, 6);
    expect(volumenM3(BLOQUE, p)).toBeCloseTo(cifras.volumenM3!, 9);
    // 0,125 m³ − 0,2 × 0,2 × 0,5 m³ = 0,105 m³.
    expect(volumenM3(BLOQUE, p)).toBeCloseTo(0.105, 6);
    expect(masaKg(BLOQUE, p)).toBeLessThan(masaKg(BLOQUE, base()));
    expect(masaKg(BLOQUE, p) / masaKg(BLOQUE, base())).toBeCloseTo(0.105 / 0.125, 6);
  });

  it('con material, la masa es el volumen de la malla por la densidad del material', () => {
    if (!admiteMaterial(BLOQUE, 'acero')) return;
    const p = base({ malla: mallaDe(HUECO), material: 'acero' });
    expect(masaKg(BLOQUE, p)).toBeCloseTo(cifrasDeMallaPieza(p, BLOQUE)!.cifras.masaKg!, 6);
  });

  it('la masa de la hoja (calcularHoja) cuenta la malla', () => {
    const conMalla: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, base({ uid: 'x1', posicion: [0, 1.5, 0], malla: mallaDe(HUECO) })], uniones: [...CARRO_EJEMPLO.uniones, UNION_X1] };
    const sinMalla: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, base({ uid: 'x1', posicion: [0, 1.5, 0] })], uniones: [...CARRO_EJEMPLO.uniones, UNION_X1] };
    const def = CAT.obtener;
    const diferencia = calcularHoja(sinMalla, def).masa.valor! - calcularHoja(conMalla, def).masa.valor!;
    const masaHueco = masaKg(BLOQUE, base()) * (0.02 / 0.125);
    expect(diferencia).toBeCloseTo(masaHueco, 5);
  });
});

describe('envolvente desde la malla', () => {
  it('la caja sigue a la malla aunque no esté centrada, y una espejada la refleja en X', () => {
    const m = corrida(mallaDe(), 100);
    expect(envolventeDeMalla({ malla: m })).toEqual({ centro: [0.1, 0, 0], medidas: [0.5, 0.5, 0.5] });
    expect(colliderEscalado(BLOQUE, base({ malla: m }))).toEqual({ tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
    const c = cajaPieza(BLOQUE, base({ malla: m }));
    expect([c.min.x, c.max.x]).toEqual([-0.15, 0.35].map((x) => expect.closeTo(x, 9)));
    const e = cajaPieza(BLOQUE, base({ malla: m, espejada: true }));
    expect([e.min.x, e.max.x]).toEqual([-0.35, 0.15].map((x) => expect.closeTo(x, 9)));
    // Girada 90° en Y: el corrimiento en X local va a −Z del vehículo.
    const o = cajaOrientada(BLOQUE, base({ malla: m, rotacion: [0, 90, 0] }));
    expect(o.centro.z).toBeCloseTo(-0.1, 9);
    expect(o.centro.x).toBeCloseTo(0, 9);
  });
});

describe('un plano sin malla da lo mismo que antes', () => {
  it('carro de ejemplo y carro con una esculpida: masa, volumen, cajas, hoja y 60 pasos de física iguales a develop', () => {
    const ahora = JSON.parse(JSON.stringify({ carro: huella(CARRO_EJEMPLO), esculpida: huella(carroConEsculpida()) })) as typeof ANTES;
    expect(ahora.carro).toEqual(ANTES.carro);
    // La esculpida va suelta y ya no pesa en el carro ni lo frena (D-165): tras un segundo a fondo, los cuerpos quedan a milímetros de donde quedaban.
    const { cuerpos, ...resto } = ahora.esculpida;
    const { cuerpos: antes, ...restoAntes } = ANTES.esculpida;
    expect(resto).toEqual(restoAntes);
    expect(cuerpos.map((c) => c.piezas)).toEqual(antes.map((c) => c.piezas));
    cuerpos.forEach((c, i) => c.pos.forEach((x, k) => expect(Math.abs(x - antes[i]!.pos[k]!), `cuerpo ${i}, eje ${k}`).toBeLessThan(0.01)));
  });
});
