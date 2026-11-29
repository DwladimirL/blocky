// Nodo `esculpido-piezas` (D-29): la resta de sólidos (CSG), el volumen, la validez de la forma, los puntos de unión y los colliders.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { areaPoligono, poligono, radioEquivalente, restar, solidoCaja, solidoCilindro, triangulos, volumenPoligonos } from '../../../src/catalogo/parametricas/csg';
import {
  conPuntoMovido,
  conPuntoSumado,
  construirEsculpido,
  enHueco,
  esculpidoInicial,
  FISICA_USA_CONVEXOS_ESCULPIDOS,
  huecoPorDefecto,
  parametrosHorneados,
  sinPunto,
  TOPE_CONVEXOS,
  textoChoque,
  topologiaDe,
} from '../../../src/catalogo/parametricas/esculpido';
import { volumenForma } from '../../../src/catalogo/parametricas/forma';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { Esculpido, Hueco } from '../../../src/contratos/vehiculo';

const bloque = cargarCatalogo().obtener('bloque')!;
const A = 0.5;
const V_CAJA = A ** 3;

const con = (huecos: Hueco[], movidos: Record<string, Vec3> = {}): Esculpido => {
  let e = esculpidoInicial(bloque);
  for (const [id, p] of Object.entries(movidos)) e = conPuntoMovido(e, id, p);
  return { ...e, huecos };
};
const caja = (id: string, posicion: Vec3, medidas: Vec3): Hueco => ({ id, tipo: 'caja', posicion, medidas });

describe('esculpido-piezas · resta de sólidos (CSG) contra su fórmula', () => {
  it('una caja sola: volumen = a·b·c y las seis caras', () => {
    const c = solidoCaja([0, 0, 0], [0.5, 0.5, 0.5]);
    expect(c).toHaveLength(6);
    expect(volumenPoligonos(c)).toBeCloseTo(V_CAJA, 12);
    expect(c.reduce((s, p) => s + areaPoligono(p), 0)).toBeCloseTo(6 * 0.25, 12);
  });

  it('caja − caja contenida (hueco cerrado por dentro): V = 0,125 − 0,2³', () => {
    const r = restar(solidoCaja([0, 0, 0], [0.5, 0.5, 0.5]), solidoCaja([0, 0, 0], [0.2, 0.2, 0.2]));
    expect(volumenPoligonos(r)).toBeCloseTo(0.125 - 0.008, 9);
  });

  it('caja − caja que la atraviesa: V = 0,125 − 0,2·0,2·0,5', () => {
    const r = restar(solidoCaja([0, 0, 0], [0.5, 0.5, 0.5]), solidoCaja([0, 0, 0], [0.2, 0.2, 0.6]));
    expect(volumenPoligonos(r)).toBeCloseTo(0.125 - 0.2 * 0.2 * 0.5, 9);
  });

  it('caja − cilindro que la atraviesa: V = 0,125 − π·r²·largo, exacto (el prisma de 24 lados tiene la misma área que el círculo)', () => {
    const r = 0.1;
    const res = restar(solidoCaja([0, 0, 0], [0.5, 0.5, 0.5]), solidoCilindro([0, 0, 0], r, 0.6, 'z'));
    expect(volumenPoligonos(res)).toBeCloseTo(V_CAJA - Math.PI * r * r * 0.5, 9);
    // El radio equivalente es un poco mayor que el del círculo.
    expect(radioEquivalente(r)).toBeGreaterThan(r);
  });

  it('el cilindro sirve en los tres ejes y su volumen no depende del eje', () => {
    const vol = (eje: 'x' | 'y' | 'z') => volumenPoligonos(restar(solidoCaja([0, 0, 0], [0.5, 0.5, 0.5]), solidoCilindro([0, 0, 0], 0.08, 0.6, eje)));
    expect(vol('x')).toBeCloseTo(vol('y'), 9);
    expect(vol('y')).toBeCloseTo(vol('z'), 9);
  });

  it('un polígono degenerado (casi sin área) no se arma, y los triángulos salen en abanico', () => {
    expect(poligono([[0, 0, 0], [1, 0, 0], [2, 0, 0]])).toBeNull();
    const ps = solidoCaja([0, 0, 0], [1, 1, 1]);
    expect(triangulos(ps)).toHaveLength(12);
  });
});

describe('esculpido-piezas · la forma de fábrica y los puntos de control', () => {
  it('sin tocar nada, la pieza esculpida es el bloque: mismo volumen, 8 esquinas, 6 caras de 4 puntos', () => {
    const e = esculpidoInicial(bloque);
    expect(e.puntos).toHaveLength(8);
    const p = construirEsculpido(bloque, e);
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(V_CAJA, 9);
    expect(p.envolvente.map((x) => +x.toFixed(6))).toEqual([A, A, A]);
    const t = topologiaDe(e);
    expect(t.caras).toHaveLength(6);
    expect(t.caras.every((c) => c.ids.length === 4)).toBe(true);
    expect(t.aristas).toHaveLength(12);
  });

  it('el tronco de pirámide horneado (escala y ahusado) tiene el mismo volumen que la fórmula paramétrica', () => {
    const par = { escala: [2, 1, 1.5] as [number, number, number], ahusado: 0.4, densidadKgM3: 300 };
    const e = esculpidoInicial(bloque, par);
    expect(construirEsculpido(bloque, e).volumenM3).toBeCloseTo(volumenForma(bloque, par), 9);
    // La escala y el ahusado quedan horneados; la densidad se queda.
    expect(parametrosHorneados(bloque, par)).toEqual({ escala: [1, 1, 1], ahusado: 0, densidadKgM3: 300 });
  });

  it('subir una esquina de arriba (v7) un paso h suma a²·h/4 al volumen; meter una de abajo hacia adentro lo baja', () => {
    const h = 0.125;
    const sube = construirEsculpido(bloque, con([], { v7: [0.25, 0.25 + h, 0.25] }));
    expect(sube.valido).toBe(true);
    expect(sube.volumenM3).toBeCloseTo(V_CAJA + (A * A * h) / 4, 9);
    const baja = construirEsculpido(bloque, con([], { v0: [-0.125, -0.25, -0.25] }));
    expect(baja.valido).toBe(true);
    expect(baja.volumenM3).toBeLessThan(V_CAJA);
  });

  it('sumar un punto en el medio de una arista no cambia la forma; levantarlo sí', () => {
    const e = esculpidoInicial(bloque);
    const sumado = conPuntoSumado(e, ['v4', 'v5'])!;
    expect(sumado.id).toBe('p1');
    expect(sumado.esculpido.puntos).toHaveLength(9);
    expect(sumado.esculpido.puntos[8]!.arista).toEqual(['v4', 'v5']);
    // El punto entra en las dos caras que comparten la arista (5 puntos en cada una).
    const caras5 = topologiaDe(sumado.esculpido).caras.filter((c) => c.ids.length === 5);
    expect(caras5).toHaveLength(2);
    expect(construirEsculpido(bloque, sumado.esculpido).volumenM3).toBeCloseTo(V_CAJA, 9);
    const p = sumado.esculpido.puntos[8]!;
    const arriba = conPuntoMovido(sumado.esculpido, 'p1', [p.posicion[0], p.posicion[1] + 0.125, p.posicion[2]]);
    expect(construirEsculpido(bloque, arriba).volumenM3).toBeGreaterThan(V_CAJA);
    // Una arista que no existe no suma nada.
    expect(conPuntoSumado(e, ['v0', 'v7'])).toBeNull();
  });

  it('quitar un punto sumado vuelve a la forma anterior; las esquinas no se quitan', () => {
    const e = esculpidoInicial(bloque);
    const s = conPuntoSumado(e, ['v0', 'v1'])!;
    expect(sinPunto(s.esculpido, 'p1')?.puntos).toHaveLength(8);
    expect(sinPunto(e, 'v3')).toBeNull();
  });

  it('una cara que da la vuelta se rechaza con el motivo (nunca una malla rota)', () => {
    const p = construirEsculpido(bloque, con([], { v7: [0.25, -0.4, 0.25], v6: [-0.25, -0.4, 0.25], v5: [0.25, -0.4, -0.25], v4: [-0.25, -0.4, -0.25] }));
    expect(p.valido).toBe(false);
    expect(p.motivo).toBeTruthy();
    expect(p.triangulos).toHaveLength(0);
  });
});

describe('esculpido-piezas · huecos', () => {
  it('un hueco de cilindro por defecto quita π·r²·largo de la pieza (la masa baja con ese volumen × densidad)', () => {
    const h = huecoPorDefecto('cilindro', 'h1', [A, A, A], 'z');
    if (h.tipo !== 'cilindro') throw new Error('debía ser cilindro');
    const p = construirEsculpido(bloque, con([h]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(V_CAJA - Math.PI * h.radio ** 2 * A, 9);
    expect(p.volumenM3 * 200).toBeLessThan(V_CAJA * 200);
  });

  it('un hueco de caja por defecto quita su volumen dentro de la pieza', () => {
    const h = huecoPorDefecto('caja', 'h1', [A, A, A], 'x');
    if (h.tipo !== 'caja') throw new Error('debía ser caja');
    const p = construirEsculpido(bloque, con([h]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(V_CAJA - h.medidas[1] * h.medidas[2] * A, 9);
  });

  it('un hueco que parte la pieza en dos se rechaza', () => {
    const p = construirEsculpido(bloque, con([caja('h1', [0, 0, 0], [0.6, 0.1, 0.6])]));
    expect(p.valido).toBe(false);
    expect(p.motivo).toMatch(/dos|parte/i);
  });

  it('un hueco que se come casi toda la pieza se rechaza', () => {
    const p = construirEsculpido(bloque, con([caja('h1', [0, 0, 0], [0.7, 0.7, 0.7])]));
    expect(p.valido).toBe(false);
    expect(p.motivo).toBeTruthy();
  });

  it('con más de 4 huecos o más de 24 puntos se rechaza', () => {
    const cinco = [1, 2, 3, 4, 5].map((i) => caja(`h${i}`, [0, 0, 0], [0.05, 0.05, 0.05]));
    expect(construirEsculpido(bloque, con(cinco)).valido).toBe(false);
  });

  it('enHueco: caja y cilindro, con margen', () => {
    const c = caja('h', [0, 0, 0], [0.2, 0.2, 0.2]);
    expect(enHueco(c, [0.09, 0, 0])).toBe(true);
    expect(enHueco(c, [0.11, 0, 0])).toBe(false);
    expect(enHueco(c, [0.11, 0, 0], 0.02)).toBe(true);
    const cil: Hueco = { id: 'h', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.1, largo: 0.4, eje: 'y' };
    expect(enHueco(cil, [0.05, 0.19, 0.05])).toBe(true);
    expect(enHueco(cil, [0.05, 0.21, 0.05])).toBe(false);
    expect(enHueco(cil, [0.09, 0, 0.09])).toBe(false);
  });
});

describe('esculpido-piezas · puntos de unión sobre su cara', () => {
  const punto = (e: Esculpido, id: string) => construirEsculpido(bloque, e).puntosUnion.find((u) => u.id === id);

  it('de fábrica, los seis puntos están en el centro de cada cara', () => {
    const p = construirEsculpido(bloque, esculpidoInicial(bloque));
    expect(p.puntosUnion.map((u) => u.id).sort()).toEqual(['x+', 'x-', 'y+', 'y-', 'z+', 'z-']);
    expect(punto(esculpidoInicial(bloque), 'y+')!.posicion.map((x) => +x.toFixed(6))).toEqual([0, 0.25, 0]);
  });

  it('al subir una esquina, el punto de la cara de arriba sigue al centro de su cara', () => {
    const e = con([], { v7: [0.25, 0.375, 0.25] });
    const y = punto(e, 'y+')!;
    expect(y.posicion[1]).toBeCloseTo((3 * 0.25 + 0.375) / 4, 3);
    expect(y.normal[1]).toBeGreaterThan(0.9);
    // Las caras de abajo no se movieron.
    expect(punto(e, 'y-')!.posicion[1]).toBeCloseTo(-0.25, 6);
  });

  it('si el hueco cae justo en el centro de la cara, el punto se corre a un lugar libre', () => {
    const h: Hueco = { id: 'h1', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.08, largo: 0.54, eje: 'y' };
    const e = con([h]);
    const p = punto(e, 'y+')!;
    expect(p).toBeDefined();
    expect(enHueco(h, [p.posicion[0], 0, p.posicion[2]], 0)).toBe(false);
  });

  it('una cara que casi no queda libre (< 15 %) pierde su punto y se avisa', () => {
    const e = con([caja('h1', [0, 0.25, 0], [0.48, 0.2, 0.48])]);
    const p = construirEsculpido(bloque, e);
    expect(p.valido).toBe(true);
    expect(p.perdidos).toContain('y+');
    expect(p.puntosUnion.some((u) => u.id === 'y+')).toBe(false);
    expect(p.carasLibres['y+']).toBeLessThan(0.15);
    // Las otras caras siguen ofreciendo su punto.
    expect(p.puntosUnion.some((u) => u.id === 'y-')).toBe(true);
  });
});

describe('esculpido-piezas · colliders convexos', () => {
  it('la forma de fábrica: un solo convexo, el mismo cubo, choque exacto', () => {
    const c = construirEsculpido(bloque, esculpidoInicial(bloque)).colliders();
    expect(c.modo).toBe('convexos');
    expect(c.convexos).toHaveLength(1);
    expect(c.aproximado).toBe(false);
    expect(c.aviso).toBeNull();
  });

  it('con un hueco que atraviesa: varios convexos que juntos tienen el volumen de la pieza (el cilindro cuenta como cuadrado de igual área)', () => {
    const h = huecoPorDefecto('cilindro', 'h1', [A, A, A], 'z');
    const p = construirEsculpido(bloque, con([h]));
    const c = p.colliders();
    expect(c.modo).toBe('convexos');
    expect(c.convexos.length).toBeGreaterThan(1);
    expect(c.convexos.length).toBeLessThanOrEqual(TOPE_CONVEXOS);
    expect(c.aproximado).toBe(true);
    expect(c.aviso).toMatch(/aproximado/);
    // Partes en cajas alineadas: volumen = caja de cada parte.
    const suma = c.convexos.reduce((s, x) => {
      const mn = [Infinity, Infinity, Infinity];
      const mx = [-Infinity, -Infinity, -Infinity];
      for (const v of x.vertices) for (let i = 0; i < 3; i++) (mn[i] = Math.min(mn[i]!, v[i]!), (mx[i] = Math.max(mx[i]!, v[i]!)));
      return s + (mx[0]! - mn[0]!) * (mx[1]! - mn[1]!) * (mx[2]! - mn[2]!);
    }, 0);
    expect(suma).toBeCloseTo(p.volumenM3, 5);
  });

  it('si hacen falta más de TOPE_CONVEXOS convexos, el choque cae a la caja que envuelve y lo dice', () => {
    const huecos = [
      caja('h1', [-0.1, -0.1, 0], [0.06, 0.06, 0.6]),
      caja('h2', [0.1, 0.1, 0], [0.06, 0.06, 0.6]),
      caja('h3', [0, 0, -0.1], [0.6, 0.06, 0.06]),
      caja('h4', [0, 0.1, 0.1], [0.06, 0.6, 0.06]),
    ];
    const p = construirEsculpido(bloque, con(huecos));
    expect(p.valido).toBe(true);
    const c = p.colliders();
    expect(c.modo).toBe('envolvente');
    expect(c.convexos).toHaveLength(1);
    expect(c.aproximado).toBe(true);
    expect(c.aviso).toMatch(/aproximado|envuelve/);
  });

  it('lo que el panel dice del choque sigue lo que hace la física hoy', () => {
    const c = construirEsculpido(bloque, con([huecoPorDefecto('cilindro', 'h1', [A, A, A])])).colliders();
    const t = textoChoque(c);
    expect(t).toMatch(/aproximado/);
    if (!FISICA_USA_CONVEXOS_ESCULPIDOS) expect(t).toMatch(/caja que envuelve/);
  });
});
