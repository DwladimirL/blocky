// F23 · BL-T20-CONTRATOS (D-199, D-200): qué cotas y qué pasos valen, y cómo se leen los dibujos de F16 como pasos.
import { describe, expect, it } from 'vitest';
import { CARRO_F16_EJEMPLO, DIBUJO_CON_COTAS_EJEMPLO, PASOS_DE_CADA_TIPO_EJEMPLO, PASOS_HUECO_EJEMPLO, BLOQUE_CON_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { MAX_PASOS_POR_PIEZA, pasosConCotasQueValen, pasosDePieza, problemaDePaso, problemaDePasos, TIPOS_PASO, type PasoPieza } from '../../../src/contratos/pasos';
import { cotasAlDia, cotasQueValen, hayParte, MAX_COTAS_POR_RASGO, problemaDeCotaLeida, TIPOS_COTA, type Rasgo } from '../../../src/contratos/rasgos';

const LISTA = DIBUJO_CON_COTAS_EJEMPLO;
const POR_ID = new Map(LISTA.map((r) => [r.id, r]));
const R2 = LISTA[1]!;
const a = { rasgo: 'r2', parte: 'centro' };
const b = { rasgo: 'r3', parte: 'centro' };

describe('las cotas de un dibujo', () => {
  it('las del ejemplo valen todas, y la lista sale la misma', () => {
    const r = cotasQueValen(LISTA);
    expect([r.lista === LISTA, r.motivos]).toEqual([true, []]);
    expect(cotasAlDia(LISTA)).toBe(LISTA);
    expect(TIPOS_COTA).toHaveLength(9);
  });
  it.each<[string, unknown, RegExp]>([
    ['sin id', { tipo: 'largo', a }, /id/],
    ['de otro tipo', { id: 'x', tipo: 'curva', a }, /tipo/],
    ['guardada en otro rasgo', { id: 'x', tipo: 'igual', a: b, b: a }, /que la guarda/],
    ['sin segunda parte', { id: 'x', tipo: 'alineado', a, eje: 'v' }, /segunda parte/],
    ['con una parte de más', { id: 'x', tipo: 'igual', a, b, c: { parte: 'centro' } }, /tres partes/],
    ['con un lado que un círculo no tiene', { id: 'x', tipo: 'largo', a: { rasgo: 'r2', parte: 'lado' }, valor: 9 }, /no tiene/],
    ['con un rasgo que no está', { id: 'x', tipo: 'igual', a, b: { rasgo: 'zz', parte: 'centro' } }, /no está/],
    ['con un lado de la cara por número', { id: 'x', tipo: 'distancia', a, b: { parte: 'lado', indice: 2 }, valor: 9 }, /de la cara/],
    ['consigo misma', { id: 'x', tipo: 'igual', a, b: { ...a, indice: 0 } }, /consigo misma/],
    ['de 0 mm', { id: 'x', tipo: 'distancia', a, b, valor: 0 }, /mayor que 0/],
    ['de NaN', { id: 'x', tipo: 'radio', a: { rasgo: 'r2', parte: 'borde' }, valor: Number.NaN }, /1 mm o más/],
    ['con un ángulo de 200', { id: 'x', tipo: 'angulo', a, b, valor: 200 }, /0° a 180°/],
    ['con medida sin usarla', { id: 'x', tipo: 'igual', a, b, valor: 5 }, /no la usa/],
    ['en espejo sin eje', { id: 'x', tipo: 'espejo', a, b }, /a lo largo/],
  ])('una %s no vale', (_que, x, motivo) => expect(problemaDeCotaLeida(x, R2, POR_ID)).toMatch(motivo));
  it('las partes de cada forma', () => {
    expect([1, 3].map((i) => hayParte({ tipo: 'ranura', largoMm: 90, anchoMm: 20 }, 'borde', i))).toEqual([true, true]);
    expect(hayParte({ tipo: 'ranura', largoMm: 90, anchoMm: 20 }, 'borde')).toBe(false);
    const trazo = { tipo: 'trazo' as const, puntosMm: [[0, 0], [9, 0], [9, 9]] as [number, number][], anchoMm: 2 };
    expect([hayParte(trazo, 'esquina', 2), hayParte(trazo, 'lado', 2)]).toEqual([true, false]);
  });
  it('quitar un rasgo quita las que lo nombraban; llevarlo a otra cara, también', () => {
    const ids = (l: readonly Rasgo[]) => l.flatMap((r) => r.cotas ?? []).map((c) => c.id);
    expect(ids(cotasAlDia(LISTA.slice(0, 2)))).toEqual(['k1', 'k2', 'k3', 'k6']);
    const otra = { ...LISTA[2]!, plano: { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] } } as Rasgo;
    expect(ids(cotasAlDia([LISTA[0]!, R2, otra]))).toEqual(['k1', 'k2', 'k3', 'k6']);
  });
  it('un id repetido se quita aunque sea de otro rasgo, y pasar del tope corta', () => {
    const k = LISTA[0]!.cotas![0]!;
    expect(cotasQueValen([LISTA[0]!, { ...R2, cotas: [{ ...R2.cotas![0]!, id: k.id }] }]).motivos).toEqual(['su id está repetido']);
    const muchas = Array.from({ length: 5000 }, (_, i) => ({ ...k, id: `q${i}` }));
    expect(cotasQueValen([{ ...LISTA[0]!, cotas: muchas }]).lista[0]!.cotas).toHaveLength(MAX_COTAS_POR_RASGO);
  });
});

describe('los pasos de una pieza', () => {
  it('hay un ejemplo bueno de cada tipo', () => {
    PASOS_DE_CADA_TIPO_EJEMPLO.forEach((p, i, l) => expect(problemaDePaso(p, l.slice(0, i)), p.id).toBeNull());
    expect(new Set(PASOS_DE_CADA_TIPO_EJEMPLO.map((p) => p.tipo))).toEqual(new Set(TIPOS_PASO));
    expect(problemaDePasos(PASOS_HUECO_EJEMPLO, BLOQUE_CON_HUECO_EJEMPLO)).toBeNull();
    expect(pasosConCotasQueValen(PASOS_DE_CADA_TIPO_EJEMPLO).lista).toBe(PASOS_DE_CADA_TIPO_EJEMPLO);
  });
  const de = (id: string) => PASOS_DE_CADA_TIPO_EJEMPLO.find((p) => p.id === id) as unknown as Record<string, unknown>;
  const antes = PASOS_DE_CADA_TIPO_EJEMPLO.slice(0, 5);
  it.each<[string, object, RegExp]>([
    ['id repetido', { ...de('p4'), id: 'p1' }, /repite el id/],
    ['apagado: 1', { ...de('p4'), apagado: 1 }, /apagado/],
    ['un dibujo con otro id', { ...de('r3'), id: 'q' }, /id de su dibujo/],
    ['extruir 0', { ...de('p4'), distanciaMm: 0 }, /distancia/],
    ['atravesar hacia afuera', { ...de('p4'), distanciaMm: 5 }, /al hundir/],
    ['extruir sin cara', { ...de('p4'), caras: [] }, /en qué cara/],
    ['bisel en una cara', { ...de('p5'), aristas: (de('p4') as { caras: unknown }).caras }, /en qué borde/],
    ['bisel de 40 tramos', { ...de('p5'), segmentos: 40 }, /tramos/],
    ['corte sin dirección', { ...de('p6'), normal: [0, 0, 0] }, /por dónde/],
    ['bucle de 10', { ...de('p7'), cortes: 10 }, /cortes/],
    ['girar sin decir cómo, después de otro', { ...de('p1'), id: 'q' }, /suma o quita/],
    ['girar 400°', { ...de('p1'), id: 'q', como: 'unir', grados: 400 }, /360°/],
    ['repetir uno que no va antes', { ...de('p3'), que: 'p8' }, /no va antes/],
    ['repetir una repetición', { ...de('p3'), que: 'p2' }, /otra repetición/],
    ['65 copias', { ...de('p3'), patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm: 1, cantidad: 65 } }, /más de 64/],
    ['saltar la original', { ...de('p3'), saltadas: [0] }, /salta/],
    ['un `de` que no es un id', { ...de('p4'), caras: [{ clase: 'cara', puntoMm: [0, 0, 0], direccion: [0, 1, 0], de: '<b>' }] }, /en qué cara/],
    ['una arista entera', { ...de('p5'), aristas: [{ clase: 'arista', puntoMm: [0, 0, 0], direccion: [0, 1, 0], entera: true }] }, /en qué borde/],
    ['pared de 1 mm', { ...de('p8'), espesorMm: 1 }, /2 mm/],
  ])('%s no vale', (_que, x, motivo) => expect(problemaDePaso(x, antes)).toMatch(motivo));
  it('demasiados pasos no valen', () => {
    const lista = Array.from({ length: MAX_PASOS_POR_PIEZA + 1 }, (_, i) => ({ ...de('p6'), id: `c${i}` }));
    expect(problemaDePasos({ ...PASOS_HUECO_EJEMPLO, lista }, BLOQUE_CON_HUECO_EJEMPLO)).toMatch(/más de 64/);
  });
  it('los dibujos de F16 se leen como pasos con su mismo id; con otra malla, null', () => {
    const p = CARRO_F16_EJEMPLO.piezas.find((x) => x.uid === 'b1')!;
    expect(pasosDePieza(p)).toEqual({ lista: [{ id: 'r1', tipo: 'dibujo', rasgo: p.rasgos!.lista[0]! } satisfies PasoPieza], huella: p.rasgos!.huella });
    expect(pasosDePieza({ ...p, rasgos: { ...p.rasgos!, huella: 'otra' } })).toBeNull();
    expect(pasosDePieza({ malla: BLOQUE_CON_HUECO_EJEMPLO, pasos: PASOS_HUECO_EJEMPLO })).toBe(PASOS_HUECO_EJEMPLO);
    expect(pasosDePieza({})).toBeNull();
  });
});
