// F11 · BL-T11-OPS-B: elegir el bucle de aristas (Alt + clic, «Toda la vuelta») y cortar un bucle (Bucle de BL-P9 MO5: Cortes, Dónde %).
import { describe, expect, it } from 'vitest';
import { bucleDeAristas, cortarBucle, MOTIVOS_POLIGONAL, subdividir } from '../../../src/catalogo/malla/operaciones/poligonal';
import { BLOQUE_CON_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { leerIdArista } from '../../../src/contratos/malla';
import { aristaDonde, B, mallaHuecoCilindro, pos, valida, volumen } from './comun';

describe('bucle de aristas (elegir)', () => {
  it('desde una arista de arriba del Bloque: sus 4 aristas de arriba, empezando por la dada', () => {
    const b = bucleDeAristas(B, '2-3');
    expect(b[0]).toBe('2-3');
    expect([...b].sort()).toEqual(['2-3', '2-6', '3-7', '6-7']);
  });
  it('en un Bloque subdividido sigue derecho por los vértices de cuatro caras: las 8 aristas del borde de arriba', () => {
    const m = valida(subdividir(B));
    const a = aristaDonde(m, (p, q) => p[1] === 250 && q[1] === 250 && p[2] === -250 && q[2] === -250);
    const b = bucleDeAristas(m, a);
    expect(b).toHaveLength(8);
    for (const id of b) for (const v of leerIdArista(id)!) expect(pos(m, v)[1]).toBe(250);
  });
  it('el borde de un hueco cilíndrico sigue el filo (24 aristas), no baja por la pared', () => {
    const c = mallaHuecoCilindro();
    const a = aristaDonde(c, (p, q) => p[2] === 250 && q[2] === 250 && Math.hypot(p[0], p[1]) < 85 && Math.hypot(q[0], q[1]) < 85);
    const b = bucleDeAristas(c, a);
    expect(b).toHaveLength(24);
    for (const id of b) for (const v of leerIdArista(id)!) expect(pos(c, v)[2]).toBe(250);
  });
  it('una arista que no existe da vacío', () => {
    expect(bucleDeAristas(B, '0-7')).toEqual([]);
    expect(bucleDeAristas(B, 'x' as never)).toEqual([]);
  });
});

describe('cortar un bucle', () => {
  it('al 50 %: un anillo de 4 puntos en x = 0 alrededor del Bloque, 10 caras, mismo volumen', () => {
    const r = cortarBucle(B, { arista: '2-3' });
    const m = valida(r);
    expect(m.caras).toHaveLength(10);
    expect(r.ok && r.nuevas?.vertices?.map((v) => pos(m, v)[0])).toEqual([0, 0, 0, 0]);
    expect(volumen(m)).toBe(125_000_000);
  });
  it('Dónde 20 %: desde el vértice de id menor (x = −250) a 100 mm', () => {
    const r = cortarBucle(B, { arista: '2-3', dondePct: 20 });
    const m = valida(r);
    expect(r.ok && r.nuevas?.vertices?.map((v) => pos(m, v)[0])).toEqual([-150, -150, -150, -150]);
  });
  it('3 cortes repartidos parejos: 12 puntos, 18 caras', () => {
    const r = cortarBucle(B, { arista: '2-3', cortes: 3 });
    const m = valida(r);
    expect(m.caras).toHaveLength(18);
    expect(new Set(r.ok ? r.nuevas!.vertices!.map((v) => pos(m, v)[0]) : [])).toEqual(new Set([-125, 0, 125]));
  });
  it('en el Bloque con hueco el anillo se corta en las caras que no son de 4 lados y la malla sigue cerrada', () => {
    const m = valida(cortarBucle(BLOQUE_CON_HUECO_EJEMPLO, { arista: '2-3' }));
    expect(volumen(m)).toBe(121_000_000);
  });
  it('pedidos que no valen: cortes, dónde, arista', () => {
    expect(cortarBucle(B, { arista: '2-3', cortes: 0 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.cortes });
    expect(cortarBucle(B, { arista: '2-3', dondePct: 100 })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.donde });
    expect(cortarBucle(B, { arista: '0-7' })).toMatchObject({ ok: false, motivo: MOTIVOS_POLIGONAL.aristaNoExiste });
  });
});
