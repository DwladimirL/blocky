// F11 · BL-T11-OPS-B: biselar (chaflán, 1 tramo) y redondear (2 o más) aristas, con el ancho en mm; ids estables, masa/volumen y «no cabe» con su cifra.
import { describe, expect, it } from 'vitest';
import { biselar, bucleDeAristas, MOTIVOS_POLIGONAL, SEGMENTOS_MAX_BISEL } from '../../../src/catalogo/malla/operaciones/poligonal';
import { BLOQUE_CON_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { aristas, aristaDonde, B, mallaHuecoCilindro, valida, volumen } from './comun';

const V0 = 125_000_000;

describe('biselar', () => {
  it('chaflán de 50 mm en una arista del Bloque: quita 50 × 50 / 2 × 500 mm³ y suma una cara', () => {
    const r = biselar(B, { aristas: ['2-3'], anchoMm: 50, segmentos: 1 });
    const m = valida(r);
    expect(volumen(m)).toBe(V0 - 625_000);
    expect(m.caras).toHaveLength(7);
    expect(r.ok && r.nuevas?.caras).toHaveLength(1);
  });
  it('ids estables (D-101): las seis caras siguen con su id, lo nuevo sale de siguienteId y los vértices de la arista desaparecen', () => {
    const r = biselar(B, { aristas: ['2-3'], anchoMm: 50, segmentos: 1 });
    const m = valida(r);
    for (const id of [8, 9, 10, 11, 12, 13]) expect(m.caras.some((c) => c.id === id)).toBe(true);
    for (const id of [0, 1, 4, 5, 6, 7]) expect(m.vertices.some((v) => v.id === id)).toBe(true);
    expect(m.vertices.some((v) => v.id === 2 || v.id === 3)).toBe(false);
    expect(r.ok && [...(r.nuevas?.vertices ?? []), ...(r.nuevas?.caras ?? [])].every((id) => id >= B.siguienteId)).toBe(true);
    expect(m.siguienteId).toBeGreaterThan(B.siguienteId);
    expect(B.caras).toHaveLength(6); // la entrada no cambia
  });
  it('redondeo de 8 tramos: un cuarto de círculo de 50 mm (quita entre el área exacta y el chaflán)', () => {
    const m = valida(biselar(B, { aristas: ['2-3'], anchoMm: 50, segmentos: 8 }));
    const quitado = V0 - volumen(m);
    const exacto = 50 * 50 * (1 - Math.PI / 4) * 500; // 268 250 mm³
    expect(quitado).toBeGreaterThan(exacto - 2000);
    expect(quitado).toBeLessThan(625_000);
    expect(m.caras).toHaveLength(6 + 8);
    expect(m.vertices.every((v) => v.p.every(Number.isInteger))).toBe(true);
  });
  it('las cuatro aristas de arriba (toda la vuelta): inglete en las esquinas, volumen exacto', () => {
    const vuelta = bucleDeAristas(B, '2-3');
    const m = valida(biselar(B, { aristas: vuelta, anchoMm: 50, segmentos: 1 }));
    // 4 prismas de 625 000 menos los 4 solapes de esquina (pirámides de 50³/3).
    expect(volumen(m)).toBeCloseTo(V0 - (4 * 625_000 - (4 * 50 ** 3) / 3), 3);
    expect(m.caras).toHaveLength(10);
  });
  it('las cuatro de arriba redondeadas (6 tramos) y las 12 aristas (1 y 4 tramos, con tapa en cada esquina) quedan válidas', () => {
    valida(biselar(B, { aristas: bucleDeAristas(B, '2-3'), anchoMm: 50, segmentos: 6 }));
    const todas = valida(biselar(B, { aristas: aristas(B), anchoMm: 50, segmentos: 1 }));
    expect(todas.caras).toHaveLength(6 + 12 + 8);
    valida(biselar(B, { aristas: aristas(B), anchoMm: 50, segmentos: 4 }));
  });
  it('tarea I: bisel de 50 mm en las 4 aristas de arriba de un Bloque con hueco ciego', () => {
    const m = valida(biselar(BLOQUE_CON_HUECO_EJEMPLO, { aristas: bucleDeAristas(BLOQUE_CON_HUECO_EJEMPLO, '2-3'), anchoMm: 50, segmentos: 1 }));
    expect(volumen(m)).toBeCloseTo(121_000_000 - (4 * 625_000 - (4 * 50 ** 3) / 3), 3);
  });
  it('el borde de un hueco cilíndrico (toda la vuelta, 24 aristas): chaflán y redondeo de 3 mm válidos', () => {
    const c = mallaHuecoCilindro();
    const borde = aristaDonde(c, (p, q) => p[2] === 250 && q[2] === 250 && Math.abs(Math.hypot(p[0], p[1]) - 80) < 2 && Math.abs(Math.hypot(q[0], q[1]) - 80) < 2);
    const vuelta = bucleDeAristas(c, borde);
    expect(vuelta).toHaveLength(24);
    const m1 = valida(biselar(c, { aristas: vuelta, anchoMm: 3, segmentos: 1 }));
    expect(volumen(m1)).toBeLessThan(volumen(c));
    valida(biselar(c, { aristas: vuelta, anchoMm: 3, segmentos: 3 }));
  });
  it('no cabe (BL-P9 MO4): 300 mm en las 4 de arriba dice hasta cuánto llega, con código no-cabe', () => {
    const r = biselar(B, { aristas: bucleDeAristas(B, '2-3'), anchoMm: 300, segmentos: 1 });
    expect(r).toMatchObject({ ok: false, codigo: 'no-cabe', motivo: 'No cabe: 300 mm. El bisel llega hasta 249 mm' });
    valida(biselar(B, { aristas: bucleDeAristas(B, '2-3'), anchoMm: 249, segmentos: 1 }));
  });
  it('pedidos que no valen: sin aristas, arista que no existe, ancho 0, tramos fuera de 1–12', () => {
    expect(biselar(B, { aristas: [], anchoMm: 50, segmentos: 1 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.sinAristas });
    expect(biselar(B, { aristas: ['0-7'], anchoMm: 50, segmentos: 1 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.aristaNoExiste });
    expect(biselar(B, { aristas: ['2-3'], anchoMm: 0, segmentos: 1 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.ancho });
    expect(biselar(B, { aristas: ['2-3'], anchoMm: 50, segmentos: SEGMENTOS_MAX_BISEL + 1 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.segmentos });
  });
});
