// F16 · BL-T16-CONTRATOS: `rasgos.ts` (D-142, D-143): las formas, la huella y el validador con datos buenos, rotos y de mala fe.
import { describe, expect, it } from 'vitest';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO, CARRO_F16_EJEMPLO, FORMAS_EJEMPLO, MALLA_PLANA_EJEMPLO, PIEZA_B1_DIBUJADA_CON_BASE_EJEMPLO, PIEZA_B1_DIBUJADA_EJEMPLO, RASGO_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { cruceDeContorno, huellaDeMalla, MAX_PUNTOS_TRAZO, MAX_RASGOS_POR_PIEZA, nombreDeRasgo, problemaDeContornoCara, problemaDeForma, problemaDeRasgo, problemaDeRasgos, TIPOS_FORMA_RASGO, type PuntoCara, type Rasgo } from '../../../src/contratos/rasgos';
import { descartarF16MalArmado, motivoRasgosDescartados, type GrafoVehiculo, type ResultadoLectura } from '../../../src/contratos/vehiculo';

const malla = BLOQUE_CON_HUECO_EJEMPLO;
const buenos = PIEZA_B1_DIBUJADA_EJEMPLO.rasgos!;
const conRasgo = (cambio: object) => ({ ...buenos, lista: [{ ...RASGO_HUECO_EJEMPLO, ...cambio }] });
const circulo = (n: number): PuntoCara[] => Array.from({ length: n }, (_, i) => [50 * Math.cos((2 * Math.PI * i) / n), 50 * Math.sin((2 * Math.PI * i) / n)]);

describe('datos buenos', () => {
  it('las piezas de ejemplo valen, con y sin forma de partida', () => {
    expect(problemaDeRasgos(buenos, malla)).toBeNull();
    expect(problemaDeRasgos(PIEZA_B1_DIBUJADA_CON_BASE_EJEMPLO.rasgos, malla)).toBeNull();
  });
  it('hay un ejemplo de cada forma y todos valen, al hundir, al levantar y en una cara inclinada', () => {
    expect(new Set(FORMAS_EJEMPLO.map((f) => f.tipo))).toEqual(new Set(TIPOS_FORMA_RASGO));
    const r = Math.SQRT1_2;
    for (const forma of FORMAS_EJEMPLO) {
      expect(problemaDeRasgo({ ...RASGO_HUECO_EJEMPLO, forma })).toBeNull();
      expect(problemaDeRasgo({ ...RASGO_HUECO_EJEMPLO, forma, hondoMm: -8.5, giroGrados: -33.3, plano: { origenMm: [10.25, 0, 3.5], normal: [r, r, 0], ejeU: [0, 0, 1] } })).toBeNull();
    }
    expect(problemaDeRasgo({ ...RASGO_HUECO_EJEMPLO, atravesar: true })).toBeNull();
  });
  it('un contorno de 64 puntos, y uno cóncavo', () => {
    expect(problemaDeContornoCara(circulo(MAX_PUNTOS_TRAZO))).toBeNull();
    expect(problemaDeContornoCara([[0, 0], [100, 0], [100, 100], [50, 20], [0, 100]])).toBeNull();
  });
});

describe('datos rotos o de mala fe: un motivo, sin lanzar', () => {
  const R = RASGO_HUECO_EJEMPLO;
  const ROTOS: [string, unknown, RegExp][] = [
    ['no es un objeto', 'rasgos', /mal armados/],
    ['nulo', null, /mal armados/],
    ['lista que no es lista', { ...buenos, lista: { length: 1 } }, /mal armados/],
    ['sin huella', { lista: buenos.lista }, /mal armados/],
    ['lista vacía', { ...buenos, lista: [] }, /ningún dibujo/],
    ['demasiados', { ...buenos, lista: Array.from({ length: MAX_RASGOS_POR_PIEZA + 1 }, (_, i) => ({ ...R, id: `r${i}` })) }, /más de 64/],
    ['ids repetidos', { ...buenos, lista: [R, R] }, /dibujo 2 repite/],
    ['un rasgo nulo', { ...buenos, lista: [null] }, /dibujo 1/],
    ['id con marcas', conRasgo({ id: '<img>' }), /id/],
    ['sin plano', conRasgo({ plano: undefined }), /en qué cara/],
    ['normal no unitaria', conRasgo({ plano: { ...R.plano, normal: [0, 5, 0] } }), /en qué cara/],
    ['ejes no perpendiculares', conRasgo({ plano: { ...R.plano, ejeU: [0, 1, 0] } }), /en qué cara/],
    ['origen lejísimos', conRasgo({ plano: { ...R.plano, origenMm: [0, 1e8, 0] } }), /en qué cara/],
    ['centro sin número', conRasgo({ centroMm: [0, null] }), /en qué punto/],
    ['giro de 720°', conRasgo({ giroGrados: 720 }), /giro/],
    ['hondo 0', conRasgo({ hondoMm: 0 }), /hondo/],
    ['hondo NaN', conRasgo({ hondoMm: NaN }), /hondo/],
    ['atravesar al levantar', conRasgo({ hondoMm: -20, atravesar: true }), /atraviesa/],
    ['atravesar que no es true', conRasgo({ atravesar: 1 }), /atraviesa/],
    ['forma de otro tipo', conRasgo({ forma: { tipo: 'estrella', radioMm: 5 } }), /tipo que el juego no tiene/],
    ['base rota', { ...buenos, base: { version: 1 } }, /forma de partida/],
    ['otra huella', { ...buenos, huella: 'f'.repeat(16) }, /cambió después/],
  ];
  it.each(ROTOS)('%s', (_n, x, motivo) => {
    expect(problemaDeRasgos(x, malla)).toMatch(motivo);
  });
  it.each([
    ['radio 0', { tipo: 'circulo', radioMm: 0 }],
    ['ancho negativo', { tipo: 'rectangulo', anchoMm: -10, altoMm: 10 }],
    ['esquinas más grandes que medio lado', { tipo: 'esquinaRedonda', anchoMm: 100, altoMm: 40, radioMm: 21 }],
    ['ranura más ancha que larga', { tipo: 'ranura', largoMm: 40, anchoMm: 40 }],
    ['trazo de un punto', { tipo: 'trazo', puntosMm: [[0, 0]], anchoMm: 5 }],
    ['trazo sin ancho', { tipo: 'trazo', puntosMm: [[0, 0], [9, 0]] }],
    ['sello desconocido', { tipo: 'sello', sello: 'logo', altoMm: 50 }],
    ['rejilla sin ancho', { tipo: 'sello', sello: 'rejilla', altoMm: 50, barras: 3 }],
    ['rejilla de medio barrote', { tipo: 'sello', sello: 'rejilla', anchoMm: 50, altoMm: 50, barras: 2.5 }],
    ['rejilla de mil barras', { tipo: 'sello', sello: 'rejilla', anchoMm: 50, altoMm: 50, barras: 1000 }],
    ['letra de dos', { tipo: 'sello', sello: 'letra', letra: 'AB', altoMm: 50 }],
    ['letra con marcas', { tipo: 'sello', sello: 'letra', letra: '<', altoMm: 50 }],
  ])('forma: %s', (_n, forma) => {
    expect(problemaDeForma(forma)).toBeTruthy();
  });
  it('contornos: pocos o muchos puntos, repetidos, sin área, cruzados o que se tocan', () => {
    expect(problemaDeContornoCara([[0, 0], [9, 0]])).toMatch(/3 puntos/);
    expect(problemaDeContornoCara(circulo(MAX_PUNTOS_TRAZO + 1))).toMatch(/más de 64/);
    expect(problemaDeContornoCara([[0, 0], [9, 0], [9, 0], [9, 9]])).toMatch(/mismo lugar/);
    expect(problemaDeContornoCara([[0, 0], [9, 0], [9, 9], [0, 0]])).toMatch(/primer punto/);
    expect(problemaDeContornoCara([[0, 0], [50, 0], [99, 0]])).toMatch(/área/);
    expect(problemaDeContornoCara([[0, 0], [100, 100], [100, 0], [0, 60]])).toMatch(/cruza/);
    expect(problemaDeContornoCara([[0, 0], [100, 0], [100, 100], [50, 0], [0, 100]])).toMatch(/cruza/);
  });
  it('dice dónde se cruza un contorno', () => {
    expect(cruceDeContorno([[0, 0], [100, 100], [100, 0], [0, 100]])).toEqual([50, 50]);
    expect(cruceDeContorno([[0, 0], [100, 0], [100, 100], [50, 0], [0, 100]])).toEqual([50, 0]);
    expect(cruceDeContorno([[0, 0], [100, 0], [100, 50], [80, 0], [30, 0], [0, 50]])).not.toBeNull();
    expect(cruceDeContorno(circulo(20))).toBeNull();
  });
  it('sin la malla que produjeron, o con una mal armada, no valen', () => {
    expect(problemaDeRasgos(buenos, undefined)).toMatch(/no trae la forma/);
    expect(problemaDeRasgos(buenos, { version: 1, vertices: 'x' })).toMatch(/no trae la forma/);
    expect(problemaDeRasgos(buenos, BLOQUE_MALLA_EJEMPLO)).toMatch(/cambió después/);
  });
});

describe('huella', () => {
  it('es estable, igual en una copia, y no mira los convexos', () => {
    const h = huellaDeMalla(malla);
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(huellaDeMalla(structuredClone(malla))).toBe(h);
    expect(huellaDeMalla({ ...malla, convexos: [] } as never)).toBe(h);
    // Fija el resultado: si cambia la cuenta, los dibujos de los planos guardados dejarían de poder cambiarse.
    expect(huellaDeMalla(BLOQUE_MALLA_EJEMPLO)).toBe('7079931c658c223d');
  });
  it('cambia al mover un vértice 1 mm, en cualquier eje, y al cambiar una cara', () => {
    const vistas = new Set([huellaDeMalla(malla), huellaDeMalla(MALLA_PLANA_EJEMPLO)]);
    for (let i = 0; i < malla.vertices.length; i++) {
      for (let k = 0; k < 3; k++) {
        const m = structuredClone(malla);
        m.vertices[i]!.p[k]! += 1;
        vistas.add(huellaDeMalla(m));
      }
    }
    vistas.add(huellaDeMalla({ ...malla, caras: malla.caras.slice(1) }));
    expect(vistas.size).toBe(2 + malla.vertices.length * 3 + 1);
  });
});

describe('al leer un vehículo', () => {
  const lectura = (grafo: GrafoVehiculo): ResultadoLectura => ({ ok: true, grafo, faltantes: [], migrado: false, soloLectura: false });
  it('sin nada roto devuelve el mismo resultado', () => {
    const r = lectura(CARRO_F16_EJEMPLO);
    expect(descartarF16MalArmado(r)).toBe(r);
    expect(motivoRasgosDescartados(r)).toBe('');
  });
  it('un dibujo roto se descarta con su motivo y la pieza conserva su malla; un `conector` roto se quita y la unión sigue', () => {
    const g = structuredClone(CARRO_F16_EJEMPLO);
    g.piezas.find((p) => p.uid === 'b1')!.rasgos!.lista[0]!.hondoMm = 0;
    g.uniones.find((u) => u.uid === 'u1')!.conector!.a.clase = 'eje';
    const antes = structuredClone(g);
    const r = descartarF16MalArmado(lectura(g));
    if (!r.ok) throw new Error('no leyó');
    expect(g).toEqual(antes);
    expect(r.rasgosDescartados).toEqual([{ pieza: 'b1', motivo: 'el dibujo 1 necesita un hondo de 1 mm o más' }]);
    expect(r.conectoresDescartados).toEqual(['u1']);
    const b1 = r.grafo.piezas.find((p) => p.uid === 'b1')!;
    expect(b1.malla).toEqual(malla);
    expect('rasgos' in b1).toBe(false);
    const { conector: _c, ...u1 } = antes.uniones.find((u) => u.uid === 'u1')!;
    expect(r.grafo.uniones.find((u) => u.uid === 'u1')).toEqual(u1);
    expect(motivoRasgosDescartados(r)).toBe('Los dibujos de una pieza ya no se pueden cambiar (el dibujo 1 necesita un hondo de 1 mm o más): la pieza conserva su forma.');
  });
});

describe('nombres', () => {
  it('la forma y su lugar entre las iguales', () => {
    const lista: Rasgo[] = FORMAS_EJEMPLO.map((forma, i) => ({ ...RASGO_HUECO_EJEMPLO, id: `r${i}`, forma }));
    lista.push({ ...lista[0]!, id: 'otro' });
    expect(nombreDeRasgo(lista, 'r0')).toBe('Círculo 1');
    expect(nombreDeRasgo(lista, 'otro')).toBe('Círculo 2');
    expect(nombreDeRasgo(lista, 'r8')).toBe('Letra 1');
    expect(nombreDeRasgo(lista, 'nada')).toBe('Dibujo');
  });
});
