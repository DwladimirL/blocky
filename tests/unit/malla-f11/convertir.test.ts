// F11 · BL-T11-MALLA, criterio 12: una pieza de fábrica, esculpida o cortada pasa a malla en mm enteros que pasa `validarMalla`; si no, motivo y la pieza igual.
import { describe, expect, it } from 'vitest';
import { AVISO_PASO_A_MALLA, aMalla, mallaDeTriangulos, MOTIVOS_A_MALLA } from '../../../src/catalogo/malla';
import { construirEsculpido, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { Vec3 } from '../../../src/contratos/comunes';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { mallaBienFormada, MM_POR_M, nombreDeCara, validarMalla, volumenMallaM3 } from '../../../src/contratos/malla';
import { BLOQUE, CATALOGO, def, ESCULPIDOS, pieza } from './comun';

const esEnteroMm = (p: number[]) => p.every((x) => Number.isSafeInteger(x));

describe('pasar a malla: piezas de fábrica', () => {
  it('el Bloque da exactamente la malla del contrato (mismos ids, caras y orden)', () => {
    const r = aMalla(pieza(), BLOQUE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.malla).toEqual(BLOQUE_MALLA_EJEMPLO);
    expect(r.pasoAMalla).toBe(true);
    expect(r.avisos).toEqual([AVISO_PASO_A_MALLA]);
    expect(nombreDeCara(r.malla, 10)).toBe('Cara de arriba');
  });
  it('toda pieza esculpible del catálogo pasa, con el volumen de su forma y caras de 4 lados', () => {
    const esculpibles = CATALOGO.datos.piezas.filter((d) => d.categoria === 'estructura' && d.masa.modo === 'parametrica' && d.collider.tipo === 'caja');
    expect(esculpibles.length).toBeGreaterThanOrEqual(4);
    for (const d of esculpibles) {
      const r = aMalla(pieza({ tipo: d.id }), d);
      expect(r.ok, d.id).toBe(true);
      if (!r.ok) continue;
      expect(validarMalla(r.malla).ok).toBe(true);
      expect(r.malla.caras).toHaveLength(6);
      const esperado = construirEsculpido(d, esculpidoInicial(d)).volumenM3;
      expect(Math.abs(volumenMallaM3(r.malla) - esperado) / esperado, d.id).toBeLessThan(0.01);
    }
  });
  it('la escala de los parámetros entra horneada en los milímetros', () => {
    const r = aMalla(pieza({ parametros: { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 2700 } }), BLOQUE);
    expect(r.ok && r.malla.vertices.map((v) => v.p[0])).toEqual([-500, 500, -500, 500, -500, 500, -500, 500]);
  });
});

describe('pasar a malla: esculpidas y cortadas', () => {
  for (const [nombre, hacer] of Object.entries(ESCULPIDOS)) {
    it(`${nombre}: malla válida en mm enteros, mismo volumen (±0,5 %) y la pieza no cambia`, () => {
      const esculpido = hacer();
      const p = pieza({ esculpido });
      const antes = structuredClone(p);
      const r = aMalla(p, BLOQUE);
      expect(p).toEqual(antes);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(validarMalla(r.malla).ok).toBe(true);
      expect(r.malla.vertices.every((v) => esEnteroMm(v.p))).toBe(true);
      const e = construirEsculpido(BLOQUE, esculpido);
      expect(Math.abs(volumenMallaM3(r.malla) - e.volumenM3) / e.volumenM3).toBeLessThan(0.005);
    });
  }
  it('el hueco ciego da el mismo volumen que el ejemplo del contrato (121 L)', () => {
    const r = aMalla(pieza({ esculpido: { ...esculpidoInicial(BLOQUE), huecos: [{ id: 'h', tipo: 'caja', posicion: [0, 0.2, 0], medidas: [0.2, 0.1, 0.2] }] } }), BLOQUE);
    expect(r.ok && volumenMallaM3(r.malla)).toBeCloseTo(volumenMallaM3(BLOQUE_CON_HUECO_EJEMPLO), 9);
  });
  it('el corte recto queda como una caja de 8 vértices (sin vértices sobrantes en las aristas)', () => {
    const r = aMalla(pieza({ esculpido: ESCULPIDOS.cortada!() }), BLOQUE);
    expect(r.ok && [r.malla.vertices.length, r.malla.caras.length]).toEqual([8, 6]);
  });
});

describe('cuando no pasa: motivo y la pieza queda igual', () => {
  it('una pieza que funciona (rueda, motor) no pasa', () => {
    for (const cat of ['rueda', 'motor'] as const) {
      const d = CATALOGO.datos.piezas.find((x) => x.categoria === cat)!;
      const p = pieza({ tipo: d.id });
      const r = aMalla(p, d);
      expect(r).toEqual({ ok: false, motivo: MOTIVOS_A_MALLA.funciona });
      expect(p.malla).toBeUndefined();
    }
  });
  it('sin definición, motivo', () => {
    expect(aMalla(pieza({ tipo: 'nada' }), undefined)).toEqual({ ok: false, motivo: MOTIVOS_A_MALLA.sinDefinicion });
  });
  it('por encima del tope de triángulos: no-cabe con la cifra', () => {
    const r = aMalla(pieza({ esculpido: ESCULPIDOS.huecoCilindro!() }), BLOQUE, { topeTriangulos: 50 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.codigo).toBe('no-cabe');
    expect(r.motivo).toMatch(/el tope es 50/);
  });
  it('una pieza que ya tiene malla la devuelve tal cual, sin volver a avisar', () => {
    const r = aMalla(pieza({ malla: BLOQUE_CON_HUECO_EJEMPLO }), BLOQUE);
    expect(r).toEqual({ ok: true, malla: BLOQUE_CON_HUECO_EJEMPLO });
  });
});

describe('de triángulos a malla', () => {
  const cubo = (): [Vec3, Vec3, Vec3][] => {
    const r = aMalla(pieza(), BLOQUE);
    if (!r.ok) throw new Error();
    const pos = new Map(r.malla.vertices.map((v) => [v.id, v.p.map((x) => x / MM_POR_M) as Vec3]));
    return r.malla.caras.flatMap((c) => [
      [pos.get(c.v[0]!)!, pos.get(c.v[1]!)!, pos.get(c.v[2]!)!],
      [pos.get(c.v[0]!)!, pos.get(c.v[2]!)!, pos.get(c.v[3]!)!],
    ]) as [Vec3, Vec3, Vec3][];
  };
  it('arregla una unión en T: una cara partida en dos al lado de una entera', () => {
    const tris = cubo();
    // La cara +X ([0.25, y, z]) partida: su triángulo de abajo pasa a tener un vértice en la mitad de la arista de abajo (y = −0,25, z = 0).
    const i = tris.findIndex((t) => t.every((p) => p[0] === 0.25));
    const [a, b, c] = tris[i]!;
    const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    tris.splice(i, 1, [a, m, c], [m, b, c]);
    const r = mallaDeTriangulos(tris);
    expect(r.ok).toBe(true);
    expect(r.ok && r.malla.caras).toHaveLength(6);
    expect(r.ok && volumenMallaM3(r.malla)).toBeCloseTo(0.125, 9);
  });
  it('una sopa abierta no pasa: motivo de malla abierta', () => {
    const r = mallaDeTriangulos(cubo().slice(1));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problema).toBe('abierta');
  });
  it('sin triángulos con área: motivo', () => {
    expect(mallaDeTriangulos([[[0, 0, 0], [0, 0, 0], [1, 0, 0]]])).toEqual({ ok: false, motivo: MOTIVOS_A_MALLA.sinTriangulos });
  });
  it('lo que sale cabe en el plano (`mallaBienFormada`)', () => {
    for (const hacer of Object.values(ESCULPIDOS)) {
      const r = aMalla(pieza({ esculpido: hacer() }), BLOQUE);
      expect(r.ok && mallaBienFormada(r.malla)).toBe(true);
    }
  });
  it('usa una pieza de verdad del catálogo (no el de ejemplo)', () => {
    expect(def('bloque').collider).toEqual({ tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
  });
});
