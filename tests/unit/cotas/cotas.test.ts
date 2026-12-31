// BL-T23-COTAS-LOGICA · criterio 5 de F23: cada medida y cada relación en su caso simple, contra la solución a mano; lo que choca, lo que se repite y lo que no cabe.
import { describe, expect, it } from 'vitest';
import { acomodar, cambiarMedida, estadoDeDibujo, medidaDe, partesDe, ponerCota, problemaDeCota, quitarCota } from '../../../src/catalogo/malla/cotas';
import type { FormaRasgo, PuntoCara, Rasgo } from '../../../src/contratos/rasgos';
import { cotasAlDia, hayParte, problemaDeRasgo } from '../../../src/contratos/rasgos';
import { ABAJO, bien, borde, caja, centro, cerca, circulo, con, cota, de, DER, dibujo, esquina, IZQ, lado, miden, PLANO, rasgo } from './comun';

const forma = <T extends FormaRasgo['tipo']>(r: Rasgo, t: T) => {
  expect(r.forma.tipo).toBe(t);
  return r.forma as Extract<FormaRasgo, { tipo: T }>;
};
const L: PuntoCara[] = [[-60, -40], [60, -40], [60, 0], [0, 0], [0, 40], [-60, 40]];

describe('cada medida, contra la cuenta a mano', () => {
  it('largo: el rectángulo cambia de ancho sobre su centro', () => {
    const r = bien(ponerCota(dibujo(caja('a', 100, 60, [10, 20])), cota({ tipo: 'largo', a: lado('a', 0), valor: 140 })));
    expect(forma(de(r.rasgos, 'a'), 'rectangulo')).toEqual({ tipo: 'rectangulo', anchoMm: 140, altoMm: 60 });
    cerca(de(r.rasgos, 'a').centroMm, [10, 20]);
  });
  it('largo en el redondeado, la ranura y lo dibujado a mano', () => {
    const d = dibujo(rasgo('a', { tipo: 'esquinaRedonda', anchoMm: 100, altoMm: 60, radioMm: 15 }), rasgo('b', { tipo: 'ranura', largoMm: 80, anchoMm: 20 }), rasgo('m', { tipo: 'contorno', puntosMm: L }));
    expect(forma(de(con(d, { tipo: 'largo', a: lado('a', 1), valor: 90 }).rasgos, 'a'), 'esquinaRedonda')).toMatchObject({ anchoMm: 100, altoMm: 90, radioMm: 15 });
    expect(forma(de(con(d, { tipo: 'largo', a: lado('b', 0), valor: 120 }).rasgos, 'b'), 'ranura')).toMatchObject({ largoMm: 120, anchoMm: 20 });
    const m = con(d, { tipo: 'largo', a: lado('m', 0), valor: 150 });
    miden(m);
    // Los puntos que no nombra se quedan donde estaban.
    const p = de(m.rasgos, 'm');
    forma(p, 'contorno').puntosMm.slice(2).forEach((q, i) => cerca([q[0] + p.centroMm[0], q[1] + p.centroMm[1]], L[i + 2]!, 1));
  });
  it('radio: círculo, esquina redonda y punta de ranura', () => {
    const d = dibujo(circulo('a', 30), rasgo('b', { tipo: 'esquinaRedonda', anchoMm: 100, altoMm: 60, radioMm: 15 }), rasgo('c', { tipo: 'ranura', largoMm: 80, anchoMm: 20 }));
    expect(forma(de(con(d, { tipo: 'radio', a: borde('a'), valor: 42.5 }).rasgos, 'a'), 'circulo').radioMm).toBe(42.5);
    expect(forma(de(con(d, { tipo: 'radio', a: borde('b', 2), valor: 20 }).rasgos, 'b'), 'esquinaRedonda')).toMatchObject({ anchoMm: 100, altoMm: 60, radioMm: 20 });
    expect(forma(de(con(d, { tipo: 'radio', a: borde('c', 1), valor: 15 }).rasgos, 'c'), 'ranura').anchoMm).toBe(30);
  });
  it('distancia entre dos puntos: derecha y a lo largo de un eje; se mueve el que la guarda', () => {
    const d = dibujo(circulo('a', 10, [30, 40]), circulo('b', 10, [0, 0]));
    expect(medidaDe(d, { tipo: 'distancia', a: centro('a'), b: centro('b') })).toBe(50);
    const r = con(d, { tipo: 'distancia', a: centro('a'), b: centro('b'), valor: 100 });
    cerca(de(r.rasgos, 'a').centroMm, [60, 80]);
    expect(de(r.rasgos, 'b')).toBe(d.rasgos[1]);
    cerca(de(con(d, { tipo: 'distancia', a: centro('a'), b: centro('b'), eje: 'u', valor: 100 }).rasgos, 'a').centroMm, [100, 40]);
  });
  it('distancia a un lado: de la forma o de la cara, sin cambiar de lado', () => {
    const d = dibujo(circulo('a', 10, [-200, 0]));
    cerca(de(con(d, { tipo: 'distancia', a: centro('a'), b: IZQ, valor: 80 }).rasgos, 'a').centroMm, [-170, 0]);
    const e = dibujo(caja('a', 60, 40, [100, 10]));
    cerca(de(con(e, { tipo: 'distancia', a: lado('a', 1), b: DER, valor: 30 }).rasgos, 'a').centroMm, [190, 10]);
  });
  it('distancia de cero a algo: dos centros juntos se separan a lo largo de u', () => {
    const r = con(dibujo(circulo('a', 10), circulo('b', 20)), { tipo: 'distancia', a: centro('a'), b: centro('b'), valor: 50 });
    miden(r);
  });
  it('ángulo: entre dos rectángulos gira el que lo guarda; dentro de uno a mano, abre la esquina', () => {
    const r = con(dibujo(caja('a', 100, 40, [0, 80]), caja('b', 100, 40)), { tipo: 'angulo', a: lado('a', 0), b: lado('b', 0), valor: 30 });
    expect(Math.abs(de(r.rasgos, 'a').giroGrados)).toBeCloseTo(30, 3);
    expect(de(r.rasgos, 'b').giroGrados).toBe(0);
    const d = dibujo(rasgo('m', { tipo: 'contorno', puntosMm: [[-50, -30], [50, -30], [0, 40]] }));
    const antes = medidaDe(d, { tipo: 'angulo', a: lado('m', 0), b: lado('m', 1) })!;
    expect(antes).toBeCloseTo((Math.atan2(70, 50) * 180) / Math.PI, 3);
    for (const valor of [90, 120, 35]) miden(con(d, { tipo: 'angulo', a: lado('m', 0), b: lado('m', 1), valor }));
  });
});

describe('cada relación, contra la cuenta a mano', () => {
  it('centrado: en otro centro, en la mitad de un lado y a medio camino de dos cosas', () => {
    const d = dibujo(circulo('a', 10, [70, 30]), caja('b', 100, 60, [20, -10]), circulo('c', 8, [-80, 50]));
    const en = (c: Parameters<typeof con>[1]) => de(con(d, c).rasgos, 'a').centroMm;
    cerca(en({ tipo: 'centrado', a: centro('a'), b: centro() }), [0, 0]);
    cerca(en({ tipo: 'centrado', a: centro('a'), b: centro('b') }), [20, -10]);
    cerca(en({ tipo: 'centrado', a: centro('a'), b: lado('b', 2) }), [20, 20]);
    cerca(en({ tipo: 'centrado', a: centro('a'), b: centro('b'), c: centro('c') }), [-30, 20]);
    cerca(en({ tipo: 'centrado', a: centro('a'), b: lado('b', 1), c: DER }), [160, 30]);
  });
  it('igual: el que la guarda toma la medida del otro', () => {
    expect(forma(de(con(dibujo(circulo('a', 10), circulo('b', 25, [80, 0])), { tipo: 'igual', a: borde('a'), b: borde('b') }).rasgos, 'a'), 'circulo').radioMm).toBeCloseTo(25, 4);
    expect(forma(de(con(dibujo(caja('a', 60, 40), caja('b', 90, 30, [0, 90])), { tipo: 'igual', a: lado('a', 1), b: lado('b', 0) }).rasgos, 'a'), 'rectangulo')).toMatchObject({ anchoMm: 60, altoMm: 90 });
  });
  it('alineado: dos puntos a la misma altura, un punto sobre un lado y dos lados en la misma recta', () => {
    const d = dibujo(circulo('a', 10, [70, 30]), caja('b', 100, 60, [20, -10]), caja('e', 40, 40, [150, 45]));
    cerca(de(con(d, { tipo: 'alineado', a: centro('a'), b: centro('b') }).rasgos, 'a').centroMm, [70, -10]);
    cerca(de(con(d, { tipo: 'alineado', a: centro('a'), b: centro('b'), eje: 'v' }).rasgos, 'a').centroMm, [20, 30]);
    cerca(de(con(d, { tipo: 'alineado', a: centro('a'), b: lado('b', 2) }).rasgos, 'a').centroMm, [70, 20]);
    cerca(de(con(d, { tipo: 'alineado', a: lado('e', 2), b: lado('b', 2) }).rasgos, 'e').centroMm, [150, 0]);
  });
  it('tangente: a un lado, por fuera de otro círculo y por dentro', () => {
    const d = dibujo(circulo('a', 20, [0, 45]), caja('b', 200, 40));
    cerca(de(con(d, { tipo: 'tangente', a: borde('a'), b: lado('b', 2) }).rasgos, 'a').centroMm, [0, 40]);
    cerca(de(con(dibujo(circulo('a', 20, [90, 0]), circulo('b', 50)), { tipo: 'tangente', a: borde('a'), b: borde('b') }).rasgos, 'a').centroMm, [70, 0]);
    cerca(de(con(dibujo(circulo('a', 20, [25, 0]), circulo('b', 50)), { tipo: 'tangente', a: borde('a'), b: borde('b') }).rasgos, 'a').centroMm, [30, 0]);
  });
  it('en espejo: a los dos lados del centro de la cara o de otra forma', () => {
    const d = dibujo(circulo('a', 10, [-70, 30]), circulo('b', 10, [100, 10]), circulo('c', 5, [40, 0]));
    cerca(de(con(d, { tipo: 'espejo', a: centro('a'), b: centro('b'), eje: 'u' }).rasgos, 'a').centroMm, [-100, 10]);
    cerca(de(con(d, { tipo: 'espejo', a: centro('a'), b: centro('b'), c: centro('c'), eje: 'u' }).rasgos, 'a').centroMm, [-20, 10]);
  });
  it('dibujos del mismo plano con otros ejes y otro origen se entienden', () => {
    const otro = { origenMm: [100, 250, 0] as [number, number, number], normal: [0, 1, 0] as [number, number, number], ejeU: [0, 0, -1] as [number, number, number] };
    const d = dibujo(circulo('a', 10, [0, 0]), { ...circulo('b', 10, [30, 0]), plano: otro });
    // b está en (100, 0, −30) de la pieza; en el plano de a, v va hacia −z.
    cerca(de(con(d, { tipo: 'centrado', a: centro('a'), b: centro('b') }).rasgos, 'a').centroMm, [100, 30]);
    cerca(de(con(d, { tipo: 'centrado', a: centro('b'), b: centro('a') }).rasgos, 'b').centroMm, [0, 100]);
  });
});

/** Un rectángulo con dos agujeros iguales, a la misma altura y en espejo respecto de su centro. */
const placa = () =>
  con(
    dibujo(caja('r', 300, 120), circulo('a', 20, [-90, 3]), circulo('b', 24, [100, -4])),
    { tipo: 'igual', a: borde('a'), b: borde('b') },
    { tipo: 'espejo', a: centro('a'), b: centro('b'), c: centro('r'), eje: 'u' },
    { tipo: 'alineado', a: centro('a'), b: centro('r') },
    { tipo: 'distancia', a: centro('a'), b: lado('r', 3) },
  );

describe('lo que choca, lo que se repite y lo que no cabe', () => {
  it('una placa con dos agujeros iguales, alineados y centrados se estira sin romper nada', () => {
    const d = placa();
    const orilla = medidaDe(d, { tipo: 'distancia', a: centro('a'), b: lado('r', 3) })!;
    const r = con(d, { tipo: 'largo', a: lado('r', 0), valor: 440 });
    const [p, a, b] = [de(r.rasgos, 'r'), de(r.rasgos, 'a'), de(r.rasgos, 'b')];
    miden(r);
    expect(a.forma).toEqual(b.forma);
    expect(a.centroMm[0] - (p.centroMm[0] - 220)).toBeCloseTo(orilla, 2);
    cerca([a.centroMm[0] + b.centroMm[0], a.centroMm[1]], [2 * p.centroMm[0], b.centroMm[1]]);
    expect(estadoDeDibujo(r)).toMatchObject({ falla: null, repetidas: [] });
    // El lector de planos del contrato las deja todas.
    expect(cotasAlDia(r.rasgos as Rasgo[])).toBe(r.rasgos);
  });
  it('dos que se contradicen: nombra la segunda, dice con cuál y no cambia nada', () => {
    const d = con(dibujo(circulo('a', 30), circulo('b', 30, [100, 0])), { tipo: 'radio', a: borde('a'), valor: 30 }, { tipo: 'igual', a: borde('b'), b: borde('a') });
    const [r1, ig] = d.rasgos.flatMap((r) => r.cotas ?? []);
    const antes = JSON.stringify(d);
    const r = ponerCota(d, cota({ tipo: 'radio', a: borde('b'), valor: 40 }, 'nueva'));
    expect(r).toMatchObject({ ok: false, choca: 'nueva', clase: 'choca' });
    expect(new Set(r.ok ? [] : r.con)).toEqual(new Set([r1!.id, ig!.id]));
    expect(JSON.stringify(d)).toBe(antes);
  });
  it('un choque que solo se ve al resolver: un triángulo con un lado más largo que los otros dos', () => {
    const d = con(
      dibujo(rasgo('m', { tipo: 'contorno', puntosMm: [[-50, -30], [50, -30], [0, 40]] })),
      { tipo: 'largo', a: lado('m', 0), valor: 100 },
      { tipo: 'largo', a: lado('m', 1), valor: 80 },
    );
    const r = ponerCota(d, cota({ tipo: 'largo', a: lado('m', 2), valor: 300 }, 'larga'));
    expect(r).toMatchObject({ ok: false, choca: 'larga' });
    if (!r.ok) expect(r.con).toHaveLength(2);
  });
  it('una medida que ya sale de las otras queda solo para leer, sigue al dibujo y no estorba', () => {
    const d = con(dibujo(caja('r', 100, 60, [-150, 0])), { tipo: 'largo', a: lado('r', 0), valor: 100 }, { tipo: 'distancia', a: lado('r', 3), b: IZQ, valor: 50 });
    const [largo, dist] = de(d.rasgos, 'r').cotas!;
    const r = bien(ponerCota(d, cota({ tipo: 'distancia', a: lado('r', 1), b: IZQ, valor: 150 }, 'lee')));
    expect(new Set(r.repite)).toEqual(new Set([largo!.id, dist!.id]));
    expect(de(r.rasgos, 'r').cotas![2]).toMatchObject({ id: 'lee', soloLee: true, valor: 150 });
    const s = bien(cambiarMedida({ ...d, rasgos: r.rasgos }, largo!.id, 130));
    expect(de(s.rasgos, 'r').cotas![2]).toMatchObject({ soloLee: true, valor: 180 });
    expect(cambiarMedida({ ...d, rasgos: s.rasgos }, 'lee', 200)).toMatchObject({ ok: false, choca: 'lee' });
  });
  it('una relación repetida se avisa y se guarda igual', () => {
    const d = con(dibujo(circulo('a', 30), circulo('b', 30, [100, 0]), circulo('c', 30, [-100, 0])), { tipo: 'igual', a: borde('a'), b: borde('b') }, { tipo: 'igual', a: borde('b'), b: borde('c') });
    const r = bien(ponerCota(d, cota({ tipo: 'igual', a: borde('c'), b: borde('a') }, 'otra')));
    expect(r.repite).toHaveLength(2);
    expect(estadoDeDibujo({ ...d, rasgos: r.rasgos }).repetidas).toHaveLength(1);
    miden(con({ ...d, rasgos: r.rasgos }, { tipo: 'radio', a: borde('c'), valor: 44 }));
  });
  it('medidas de cero, negativas o que dejan una forma sin ellas, rechazadas', () => {
    const d = dibujo(caja('r', 100, 60), rasgo('n', { tipo: 'ranura', largoMm: 80, anchoMm: 20 }, [0, 80]));
    for (const valor of [0, -5, NaN, 0.5]) expect(ponerCota(d, cota({ tipo: 'largo', a: lado('r', 0), valor }))).toMatchObject({ ok: false, clase: 'mal-puesta' });
    expect(ponerCota(d, cota({ tipo: 'distancia', a: centro('r'), b: IZQ, valor: 0 }))).toMatchObject({ ok: false, clase: 'mal-puesta' });
    // El derecho a 200 mm de la izquierda de la cara y el izquierdo a 230: el ancho sería −30.
    const e = con(d, { tipo: 'distancia', a: lado('r', 1), b: IZQ, valor: 200 });
    expect(ponerCota(e, cota({ tipo: 'distancia', a: lado('r', 3), b: IZQ, valor: 230 }))).toMatchObject({ ok: false, clase: 'sin-medida' });
    const f = con(d, { tipo: 'largo', a: lado('n', 1), valor: 20 });
    expect(ponerCota(f, cota({ tipo: 'largo', a: lado('n', 0), valor: 10 }))).toMatchObject({ ok: false, clase: 'sin-medida' });
  });
  it('lo mal escrito dice por qué', () => {
    const d = dibujo(caja('r', 100, 60), circulo('a', 20), rasgo('s', { tipo: 'sello', sello: 'tornillo', altoMm: 30 }), { ...circulo('z', 20), plano: { ...PLANO, normal: [0, -1, 0] } });
    const mal = (c: Parameters<typeof cota>[0]) => problemaDeCota(cota(c), d);
    expect(mal({ tipo: 'radio', a: borde('r'), valor: 5 })).toContain('no tiene');
    expect(mal({ tipo: 'largo', a: lado('s', 0), valor: 5 })).toContain('no tiene');
    expect(mal({ tipo: 'igual', a: lado('r', 0), b: borde('a') })).toContain('no se puede');
    expect(mal({ tipo: 'centrado', a: centro('r'), b: centro('r') })).toContain('dos veces');
    expect(mal({ tipo: 'centrado', a: centro('r'), b: centro('z') })).toContain('caras distintas');
    expect(mal({ tipo: 'centrado', a: centro('r'), b: centro('x') })).toContain('ya no está');
    expect(problemaDeCota(cota({ tipo: 'centrado', a: centro('r'), b: centro() }), { rasgos: d.rasgos })).toContain('la cara');
  });
});

describe('qué queda libre', () => {
  it('cuenta las medidas libres y dice qué se puede jalar', () => {
    let d = dibujo(caja('r', 100, 60, [-150, 0]));
    expect(estadoDeDibujo(d)).toMatchObject({ libertad: 4 });
    expect(estadoDeDibujo(d).sueltas).toHaveLength(9);
    d = con(d, { tipo: 'largo', a: lado('r', 0) }, { tipo: 'distancia', a: lado('r', 3), b: IZQ });
    const e = estadoDeDibujo(d);
    expect(e.libertad).toBe(2);
    // El ancho y su sitio en u ya están: solo se jalan los lados de arriba y de abajo (y el centro y las esquinas, en v).
    expect(e.sueltas.filter((p) => p.parte === 'lado').map((p) => p.indice)).toEqual([0, 2]);
    d = con(d, { tipo: 'largo', a: lado('r', 1) });
    const ultima = bien(ponerCota(d, cota({ tipo: 'distancia', a: lado('r', 0), b: ABAJO, valor: 40 })));
    expect(ultima.libertad).toBe(0);
    expect(estadoDeDibujo({ ...d, rasgos: ultima.rasgos })).toEqual({ libertad: 0, sueltas: [], repetidas: [], falla: null });
  });
  it('las partes que se ofrecen son las del contrato', () => {
    for (const r of [caja('a', 50, 40), circulo('b', 9), rasgo('c', { tipo: 'ranura', largoMm: 50, anchoMm: 9 }), rasgo('d', { tipo: 'contorno', puntosMm: L }), rasgo('e', { tipo: 'trazo', puntosMm: L, anchoMm: 5 })])
      for (const p of partesDe(r)) expect(hayParte(r.forma, p.parte, p.indice ?? 0)).toBe(true);
    expect(partesDe(rasgo('e', { tipo: 'trazo', puntosMm: L, anchoMm: 5 })).filter((p) => p.parte === 'lado')).toHaveLength(5);
  });
});

describe('acomodar lo que cambió por otro camino', () => {
  it('sin cotas, o si ya cumple, sale lo mismo', () => {
    const sin = dibujo(caja('r', 100.3, 60, [1 / 3, 0], 17), circulo('a', 20, [9, 9]));
    const r = acomodar(sin);
    expect(r.ok && r.rasgos.every((x, i) => x === sin.rasgos[i])).toBe(true);
    const d = placa();
    const s = acomodar(d);
    expect(s.ok && s.rasgos.every((x, i) => x === d.rasgos[i])).toBe(true);
  });
  it('deja quieto el que se cambió, y los demás se acomodan', () => {
    const d = placa();
    const rasgos = d.rasgos.map((r) => (r.id === 'r' ? { ...r, forma: { tipo: 'rectangulo' as const, anchoMm: 200, altoMm: 90 }, centroMm: [40, 10] as PuntoCara } : r));
    const r = acomodar({ ...d, rasgos }, ['r']);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.rasgos[0]).toBe(rasgos[0]);
    miden({ ...d, rasgos: r.rasgos });
    expect(r.rasgos.every((x) => problemaDeRasgo(x) === null)).toBe(true);
  });
  it('si la cara creció, el dibujo sigue a su lado; si se achicó de más, dice cuál no cabe', () => {
    const d = con(dibujo(caja('r', 100, 60, [150, 0])), { tipo: 'distancia', a: lado('r', 1), b: DER, valor: 50 }, { tipo: 'distancia', a: lado('r', 3), b: IZQ, valor: 350 });
    const cara = (m: number) => ({ plano: PLANO, contornoMm: [[[-m, -150], [m, -150], [m, 150], [-m, 150]] as PuntoCara[]] });
    const r = acomodar({ rasgos: d.rasgos, cara: cara(300) });
    if (!r.ok) throw new Error(r.motivo);
    expect(forma(r.rasgos[0]!, 'rectangulo').anchoMm).toBeCloseTo(200, 3);
    expect(r.rasgos[0]!.cotas![0]!.b!.enMm).toEqual([300, 0]);
    const [, segunda] = d.rasgos[0]!.cotas!;
    expect(acomodar({ rasgos: d.rasgos, cara: cara(190) })).toMatchObject({ ok: false, choca: segunda!.id, clase: 'sin-medida' });
    expect(estadoDeDibujo({ rasgos: d.rasgos, cara: cara(190) }).falla?.choca).toBe(segunda!.id);
  });
  it('quitar una cota no mueve nada y no deja listas vacías', () => {
    const d = con(dibujo(caja('r', 100, 60)), { tipo: 'largo', a: lado('r', 0) });
    expect(quitarCota(d.rasgos, de(d.rasgos, 'r').cotas![0]!.id)[0]).toEqual(caja('r', 100, 60));
  });
  it('dos esquinas a la misma altura no giran un rectángulo derecho', () => {
    const r = con(dibujo(caja('r', 100, 60)), { tipo: 'largo', a: lado('r', 0) }, { tipo: 'distancia', a: esquina('r', 0), b: IZQ });
    expect(ponerCota(r, cota({ tipo: 'distancia', a: esquina('r', 1), b: IZQ, valor: 290 }))).toMatchObject({ ok: false, clase: 'choca' });
  });
});
