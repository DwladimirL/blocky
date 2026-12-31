import { describe, expect, it } from 'vitest';
import { apagarPaso, CachePasos, cambiarPaso, MOTIVOS_PASO, quitarPaso, insertarPaso, rehacerPasos } from '../../../src/catalogo/malla/pasos';
import { rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PasoPieza, ReferenciaPaso } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import { mallaDe } from '../rasgos-f16/comun';
import { agujero, aristasEn, BLOQUE, carasA, CINCO, estado, huella, listo, refAristas, refCaras, rehecha } from './comun';

const LLENO = volumenMallaMm3(BLOQUE);
const quitado = (l: PasoPieza[]) => LLENO - rehecha(l).volumenMm3;
const circulo = (r: number) => Math.PI * r * r;

describe('un agujero repetido', () => {
  const lista: PasoPieza[] = [agujero('r1', 30, [150, 0]), { id: 'p2', tipo: 'repetir', que: 'r1', patron: CINCO }];
  it('cinco en círculo: al cambiar el radio del primero cambian los cinco', () => {
    expect(quitado(lista) / (5 * circulo(30) * 40)).toBeCloseTo(1, 1);
    const grande = listo(cambiarPaso(lista, 'r1', { forma: { tipo: 'circulo', radioMm: 50 } }));
    expect(quitado(grande) / (5 * circulo(50) * 40)).toBeCloseTo(1, 1);
    expect(lista[0]).toMatchObject({ rasgo: { forma: { radioMm: 30 } } });
  });
  it('también con otro paso entre medio, y saltando copias', () => {
    const cantos: PasoPieza = { id: 'p3', tipo: 'bisel', aristas: refAristas([lista[0]!], (p) => p[0] === 250 && p[2] === 250), anchoMm: 20, segmentos: 1 };
    const l: PasoPieza[] = [lista[0]!, cantos, { ...lista[1]!, saltadas: [2] } as PasoPieza];
    expect(quitado(l) / (4 * circulo(30) * 40 + (20 * 20 * 500) / 2)).toBeCloseTo(1, 1);
    expect(rehecha(l).estados.every((e) => e.estado === 'bien')).toBe(true);
  });
  it('apagar el primero deja perdida la repetición, y dice cuál encender', () => {
    const r = rehecha(listo(apagarPaso(lista, 'r1')));
    expect(r.estados).toEqual([{ id: 'r1', estado: 'apagado' }, { id: 'p2', estado: 'perdido', por: 'r1', motivo: MOTIVOS_PASO.repite }]);
    expect(huellaDeMalla(r.malla)).toBe(huellaDeMalla(BLOQUE));
  });
  it('una copia que cae fuera de la pieza no se hace', () => {
    const r = rehecha([lista[0]!, { id: 'p2', tipo: 'repetir', que: 'r1', patron: { clase: 'fila', direccion: [0, 1, 0], pasoMm: 300, cantidad: 2 } }]);
    expect(estado(r, 'p2')).toEqual({ id: 'p2', estado: 'perdido', motivo: MOTIVOS_PASO.caraCopia });
  });
});

describe('la cara que usa un paso', () => {
  // Un hueco en el centro de la tapa, y en su piso otro de 15 mm, a 10 mm del borde.
  const hueco = agujero('r1', 80, [0, 0], 60);
  const piso = refCaras([hueco], [0, 1, 0], 190);
  const lista: PasoPieza[] = [hueco, { id: 'p2', tipo: 'extruir', caras: piso, distanciaMm: -15, margenMm: 10 }];
  it('sabe qué paso la hizo', () => expect(piso).toMatchObject([{ clase: 'cara', de: 'r1', entera: true }]));
  it('se va con el piso al cambiar el hondo, el radio o el sitio', () => {
    for (const [cambio, hondo, radio] of [[{ hondoMm: 100 }, 100, 80], [{ hondoMm: 20 }, 20, 80], [{ centroMm: [100, 60] as [number, number] }, 60, 80], [{ forma: { tipo: 'circulo' as const, radioMm: 120 } }, 60, 120]] as const) {
      const l = listo(cambiarPaso(lista, 'r1', cambio));
      expect(rehecha(l).estados.map((e) => e.estado)).toEqual(['bien', 'bien']);
      expect(quitado(l) / (circulo(radio) * hondo + circulo(radio - 10) * 15)).toBeCloseTo(1, 1);
    }
  });
  it('sin el paso que la hizo queda perdido, aunque la tapa esté justo encima, y revive cuando vuelve', () => {
    // Otro dibujo después: hereda los ids que tenía el piso.
    const con = [...lista, agujero('r3', 40, [170, 170], 20)];
    const sin = listo(quitarPaso(con, 'r1'));
    const r = rehecha(sin);
    expect(estado(r, 'p2')).toEqual({ id: 'p2', estado: 'perdido', motivo: MOTIVOS_PASO.cara });
    expect(estado(rehecha(listo(apagarPaso(con, 'r1'))), 'p2')).toEqual({ id: 'p2', estado: 'perdido', por: 'r1', motivo: MOTIVOS_PASO.cara });
    expect(huella(listo(insertarPaso(r.lista, hueco, null)))).toBe(huella(con));
  });
  it('un dibujo en el piso de otro: perdido sin él', () => {
    const plano = { ...(hueco as { rasgo: { plano: object } }).rasgo.plano, origenMm: [0, 190, 0] };
    const dentro = { ...agujero('r2', 20, [0, 0], 10) } as PasoPieza & { tipo: 'dibujo' };
    dentro.rasgo = { ...dentro.rasgo, plano: plano as typeof dentro.rasgo.plano };
    const l = [hueco, dentro];
    expect(rehecha(l).estados.map((e) => e.estado)).toEqual(['bien', 'bien']);
    expect(estado(rehecha(listo(apagarPaso(l, 'r1'))), 'r2')).toMatchObject({ estado: 'perdido', por: 'r1' });
  });
  it('un dibujo sobre lo extruido sube con él, con los de su piso', () => {
    const sube: PasoPieza = { id: 'p1', tipo: 'extruir', caras: refCaras([], [0, 1, 0], 250), distanciaMm: 100 };
    const arriba = agujero('r2', 60, [0, 0], 30) as PasoPieza & { tipo: 'dibujo' };
    arriba.rasgo = { ...arriba.rasgo, plano: { ...arriba.rasgo.plano, origenMm: [0, 350, 0] } };
    const r = rehecha([sube, arriba]);
    expect(r.lista[1]).toMatchObject({ caraMalla: expect.any(Number) });
    const alto = rehecha(listo(cambiarPaso(r.lista, 'p1', { distanciaMm: 180 })));
    expect(alto.estados.map((e) => e.estado)).toEqual(['bien', 'bien']);
    expect(carasA(alto.malla, [0, 1, 0], 400).length).toBeGreaterThan(0);
    expect(alto.lista[1]).toMatchObject({ rasgo: { plano: { origenMm: [0, 430, 0] } } });
  });
  it('si dos están igual de cerca no adivina', () => {
    // Dos pisos iguales a los lados; la referencia apunta al medio.
    const l = [agujero('r1', 4, [-6, 0], 20), agujero('r2', 4, [6, 0], 20)];
    const medio = { clase: 'cara' as const, puntoMm: [0, 230, 0] as [number, number, number], direccion: [0, 1, 0] as [number, number, number] };
    expect(estado(rehecha([...l, { id: 'p3', tipo: 'extruir', caras: [medio], distanciaMm: 5 }]), 'p3')).toMatchObject({ estado: 'perdido' });
  });
  it('un borde sigue al paso que lo hizo', () => {
    const l: PasoPieza[] = [{ id: 'p1', tipo: 'extruir', caras: refCaras([], [0, 1, 0], 250), distanciaMm: 100 }];
    const canto: PasoPieza = { id: 'p2', tipo: 'bisel', aristas: refAristas(l, (p) => p[1] === 350 && p[0] === 250), anchoMm: 30, segmentos: 1 };
    const r = rehecha(listo(cambiarPaso([...l, canto], 'p1', { distanciaMm: 40 })));
    expect(r.estados.map((e) => e.estado)).toEqual(['bien', 'bien']);
    expect(aristasEn(r.malla, (p) => p[1] === 260 && p[0] === 250).length).toBe(1);
  });
  it('el sitio de un corte de «Bucle» se cuenta desde la misma punta', () => {
    const [arista] = refAristas([], (p) => p[0] === 250 && p[2] === 250);
    const alReves = { ...arista!, direccion: arista!.direccion!.map((x) => -x) as [number, number, number] };
    const alto = (a: ReferenciaPaso) => rehecha([{ id: 'p1', tipo: 'bucle', arista: a, cortes: 1, dondePct: 20 }]).malla.vertices.slice(-1)[0]!.p[1];
    expect(alto(arista!)).toBe(-alto(alReves));
  });
});

describe('cada clase de paso', () => {
  const RIN: PasoPieza = { id: 'p1', tipo: 'girar', plano: { origenMm: [0, 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] }, perfilMm: [[40, -40], [200, -40], [200, 40], [40, 40]], eje: { puntoMm: [0, 0], direccion: [0, 1] } };
  it('un rin con cinco agujeros y vaciado por detrás', () => {
    const tapa = refCaras([RIN], [0, 1, 0], 40);
    const hoyo: PasoPieza = { id: 'r2', tipo: 'dibujo', rasgo: { id: 'r2', plano: { origenMm: [0, 40, 0], normal: [0, 1, 0], ejeU: [1, 0, 0] }, centroMm: [120, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 20 }, hondoMm: 10, atravesar: true } };
    const l: PasoPieza[] = [RIN, hoyo, { id: 'p3', tipo: 'repetir', que: 'r2', patron: CINCO }];
    expect(tapa[0]).toMatchObject({ de: 'p1' });
    expect(rehecha(l).volumenMm3 / (Math.PI * (200 ** 2 - 40 ** 2) * 80 - 5 * circulo(20) * 80)).toBeCloseTo(1, 1);
    const hueco: PasoPieza = { id: 'p2', tipo: 'vaciar', abiertas: refCaras([RIN], [0, -1, 0], 40), espesorMm: 10 };
    expect(rehecha([RIN, hueco]).volumenMm3).toBeLessThan(rehecha([RIN]).volumenMm3 / 2);
  });
  it('repite un corte, un bisel, una extrusión, un giro y la pieza entera', () => {
    const cruz = { ...CINCO, cantidad: 4 };
    const casos: [PasoPieza, number][] = [
      [{ id: 'p1', tipo: 'corte', puntoMm: [200, 0, 0], normal: [1, 0, 0] }, 400 * 400 * 500],
      [{ id: 'p1', tipo: 'bisel', aristas: refAristas([], (p) => p[0] === 250 && p[2] === 250), anchoMm: 50, segmentos: 1 }, 500 ** 3 - 4 * ((50 * 50) / 2) * 500],
      [{ id: 'p1', tipo: 'extruir', caras: refCaras([], [1, 0, 0], 250), distanciaMm: 60 }, 500 ** 3 + 4 * 500 * 500 * 60],
      [{ ...RIN, plano: { ...(RIN as { plano: object }).plano, origenMm: [150, 250, 0] }, perfilMm: [[0, -50], [30, -50], [30, 10], [0, 10]], como: 'restar' } as PasoPieza, 500 ** 3 - 4 * circulo(30) * 50],
    ];
    for (const [p, volumen] of casos) {
      const r = rehecha([p, { id: 'p2', tipo: 'repetir', que: 'p1', patron: cruz }]);
      expect(r.estados.map((e) => e.estado), p.tipo).toEqual(['bien', 'bien']);
      expect(r.volumenMm3 / volumen, p.tipo).toBeCloseTo(1, 2);
    }
    const doble = rehecha([{ id: 'p1', tipo: 'repetir', patron: { clase: 'fila', direccion: [1, 0, 0], pasoMm: 300, cantidad: 3 } }]);
    expect(doble.volumenMm3).toBeCloseTo(1100 * 500 * 500, -3);
  });
});

describe('cuando no se puede', () => {
  const l: PasoPieza[] = [agujero('r1', 50), { id: 'p2', tipo: 'bisel', aristas: refAristas([], (p) => p[0] === 250 && p[2] === 250), anchoMm: 600, segmentos: 1 }, agujero('r3', 30, [-150, 0])];
  it('no cambia nada y nombra el paso; o lo salta si se le pide', () => {
    expect(rehacerPasos(BLOQUE, l)).toMatchObject({ ok: false, paso: 'p2', motivo: expect.stringContaining('mm') });
    const r = rehecha(l, { alFallar: 'saltar' });
    expect(r.estados.map((e) => e.estado)).toEqual(['bien', 'perdido', 'bien']);
    expect(r.volumenMm3).toBe(rehecha(listo(quitarPaso(l, 'p2'))).volumenMm3);
  });
  it('un dibujo que no cabe se nombra a él', () => {
    expect(rehacerPasos(BLOQUE, [agujero('r1', 50), agujero('r2', 400)])).toMatchObject({ ok: false, paso: 'r2' });
    expect(rehacerPasos(BLOQUE, [agujero('r1', 50), { id: 'p2', tipo: 'repetir', que: 'r1', patron: CINCO }], { topeTriangulos: 40 })).toMatchObject({ ok: false });
  });
  it('un paso mal armado o de más', () => {
    expect(rehacerPasos(BLOQUE, [{ ...agujero('r1', 50), tipo: 'otro' } as never])).toMatchObject({ ok: false, paso: 'r1' });
    expect(rehacerPasos(BLOQUE, [agujero('r1', 50)], { hasta: 'x' })).toMatchObject({ ok: false, paso: 'x' });
  });
});

describe('siempre lo mismo', () => {
  const l: PasoPieza[] = [
    agujero('r1', 30, [150, 0]),
    { id: 'p2', tipo: 'repetir', que: 'r1', patron: CINCO },
    { id: 'p3', tipo: 'bisel', aristas: refAristas([], (p) => p[0] === 250 && p[2] === 250), anchoMm: 20, segmentos: 3 },
    agujero('r4', 40),
  ];
  it('dos corridas, con caché, sin ella, tras JSON y con la lista que devuelve', () => {
    const cache = new CachePasos();
    const a = rehecha(l);
    for (const r of [rehecha(l), rehecha(l, { cache }), rehecha(l, { cache }), rehecha(JSON.parse(JSON.stringify(l))), rehecha(a.lista), rehecha(JSON.parse(JSON.stringify(a.lista)), { cache })]) {
      expect(r.malla).toEqual(a.malla);
      expect(r.estados).toEqual(a.estados);
      expect(r.lista).toEqual(a.lista);
    }
  });
  it('con caché, cambiar el último no rehace los de antes; y no pasa de su tope', () => {
    const cache = new CachePasos();
    const a = rehecha(l, { cache });
    cache.fallos = 0;
    const otra = listo(cambiarPaso(a.lista, 'r4', { hondoMm: 70 }));
    expect(huella(otra, { cache })).toBe(huella(otra));
    expect(cache.fallos).toBe(1);
    const chica = new CachePasos(600, 3);
    for (let k = 1; k < 12; k++) {
      const x = listo(cambiarPaso(a.lista, 'r1', { hondoMm: 10 * k }));
      expect(huella(x, { cache: chica })).toBe(huella(x));
      expect(chica.triangulos).toBeLessThanOrEqual(600);
      expect(chica.cuantas).toBeLessThanOrEqual(3);
    }
  });
  it('hasta un paso', () => {
    const r = rehecha(l, { hasta: 'p3' });
    expect(r.estados.map((e) => e.id)).toEqual(['r1', 'p2', 'p3']);
    expect(huellaDeMalla(r.malla)).toBe(huella(l.slice(0, 3)));
    expect(r.lista).toHaveLength(4);
  });
  it('solo dibujos: la misma malla y los mismos ids que `rehacerRasgos`, en varias piezas', () => {
    for (const tipo of ['bloque', 'cilindro', 'cuna']) {
      let base;
      try {
        base = mallaDe(tipo);
      } catch {
        continue;
      }
      const ps = [agujero('r1', 30, [100, 0], 8), agujero('r2', 45, [-60, 40], 8)];
      const antes = rehacerRasgos(base, ps.map((p) => (p as PasoPieza & { tipo: 'dibujo' }).rasgo));
      const ahora = rehacerPasos(base, ps);
      if (antes.ok) expect(ahora.ok && ahora.malla).toEqual(antes.malla);
    }
  });
});
