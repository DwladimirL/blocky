// F11 · BL-T11-CONTRATOS: el contrato `malla.ts` (D-95, D-97, D-99, D-100): forma, validación, volumen y masa, vecindad, grilla espacial y firmas de las familias.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import {
  AFINAR_HASTA_ARISTA_SOBRE_RADIO,
  aristasDeMalla,
  cajaControlBienFormada,
  cajaControlInicial,
  cajaDeMalla,
  choqueDeMalla,
  cifrasDeMalla,
  codigoDeProblema,
  nombreDeCara,
  normalDeCara,
  tieneMalla,
  grillaEspacial,
  idArista,
  indicePuntoCaja,
  leerIdArista,
  masaMallaKg,
  mallaBienFormada,
  MOTIVO_ATRAVESARIA,
  MOTIVOS_MALLA,
  pincelPideAfinar,
  PUNTOS_CAJA_MAX,
  PUNTOS_CAJA_MIN,
  redondearMm,
  resultadoOperacionBienFormado,
  TIPOS_BOOLEANA,
  TIPOS_PINCEL,
  triangulosDeMalla,
  validarMalla,
  vecindadDeMalla,
  VERSION_MALLA,
  volumenMallaM3,
  volumenMallaMm3,
} from '../../../src/contratos/malla';
import type { MallaPieza, OperacionBooleana, OperacionExtruir, ResultadoOperacion, TerminarTrazo } from '../../../src/contratos/malla';
import {
  BLOQUE_CON_HUECO_EJEMPLO,
  BLOQUE_MALLA_EJEMPLO,
  CARA_ARRIBA_CAJA,
  FONDO_HUECO_EJEMPLO,
  MALLA_ABIERTA_EJEMPLO,
  MALLA_PLANA_EJEMPLO,
  mallaCaja,
} from '../../../src/contratos/ejemplos/malla';

/** La caja con cada cara partida en dos triángulos (siempre planas, para probar cruces moviendo un vértice). */
function cajaTriangulada(): MallaPieza {
  let id = 20;
  const caras = BLOQUE_MALLA_EJEMPLO.caras.flatMap((c) => [
    { id: id++, v: [c.v[0]!, c.v[1]!, c.v[2]!] },
    { id: id++, v: [c.v[0]!, c.v[2]!, c.v[3]!] },
  ]);
  return { version: VERSION_MALLA, vertices: structuredClone(BLOQUE_MALLA_EJEMPLO.vertices), caras, siguienteId: id };
}

describe('ids de arista', () => {
  it('el menor primero, y se leen de vuelta', () => {
    expect(idArista(7, 3)).toBe('3-7');
    expect(idArista(3, 7)).toBe('3-7');
    expect(leerIdArista('3-7')).toEqual([3, 7]);
    expect(leerIdArista('7-3')).toBeNull();
    expect(leerIdArista('a-b')).toBeNull();
    expect(leerIdArista('3')).toBeNull();
  });
});

describe('mallaBienFormada', () => {
  it('acepta los ejemplos (también la abierta: la forma no mira si cierra)', () => {
    for (const m of [BLOQUE_MALLA_EJEMPLO, BLOQUE_CON_HUECO_EJEMPLO, MALLA_ABIERTA_EJEMPLO, MALLA_PLANA_EJEMPLO]) expect(mallaBienFormada(m)).toBe(true);
  });
  it('rechaza mm con decimales, ids repetidos, caras con vértices que no existen y siguienteId bajo', () => {
    const m = structuredClone(BLOQUE_MALLA_EJEMPLO);
    expect(mallaBienFormada({ ...m, vertices: m.vertices.map((v, i) => (i === 0 ? { ...v, p: [0.5, 0, 0] } : v)) })).toBe(false);
    expect(mallaBienFormada({ ...m, caras: [...m.caras, { id: 0, v: [1, 2, 3] }] })).toBe(false);
    expect(mallaBienFormada({ ...m, caras: [...m.caras, { id: 99, v: [1, 2, 98] }] })).toBe(false);
    expect(mallaBienFormada({ ...m, caras: [...m.caras, { id: 99, v: [1, 2, 2] }] })).toBe(false);
    expect(mallaBienFormada({ ...m, siguienteId: 13 })).toBe(false);
    expect(mallaBienFormada({ ...m, version: 2 })).toBe(false);
    expect(mallaBienFormada({ ...m, vertices: m.vertices.map((v, i) => (i === 0 ? { ...v, p: [200_000, 0, 0] } : v)) })).toBe(false);
    expect(mallaBienFormada({ ...m, choqueAproximado: false })).toBe(false);
    expect(mallaBienFormada({ ...m, convexos: [[[0, 0, 0]]] })).toBe(false);
    expect(mallaBienFormada(null)).toBe(false);
  });
});

describe('validarMalla (criterio 12)', () => {
  it('el Bloque como malla vale: 0,125 m³ y 12 triángulos', () => {
    expect(validarMalla(BLOQUE_MALLA_EJEMPLO)).toEqual({ ok: true, volumenMm3: 125_000_000, triangulos: 12 });
  });
  it('el Bloque con hueco ciego vale: 121 000 000 mm³ (le faltan 200 × 200 × 100)', () => {
    const r = validarMalla(BLOQUE_CON_HUECO_EJEMPLO);
    expect(r.ok && r.volumenMm3).toBe(121_000_000);
  });
  it('abierta, de volumen cero, invertida, partida, no variedad, no plana, cruzada y fuera del tope: cada una con su motivo', () => {
    expect(validarMalla(MALLA_ABIERTA_EJEMPLO)).toEqual({ ok: false, problema: 'abierta', motivo: MOTIVOS_MALLA.abierta });
    expect(validarMalla(MALLA_PLANA_EJEMPLO)).toMatchObject({ ok: false, problema: 'volumenCero' });

    const invertida = { ...BLOQUE_MALLA_EJEMPLO, caras: BLOQUE_MALLA_EJEMPLO.caras.map((c) => ({ ...c, v: [...c.v].reverse() })) };
    expect(validarMalla(invertida)).toMatchObject({ ok: false, problema: 'invertida' });

    const otra = mallaCaja(100, 100, 100);
    const dos: MallaPieza = {
      version: VERSION_MALLA,
      vertices: [...BLOQUE_MALLA_EJEMPLO.vertices, ...otra.vertices.map((v) => ({ id: v.id + 100, p: [v.p[0] + 1000, v.p[1], v.p[2]] as [number, number, number] }))],
      caras: [...BLOQUE_MALLA_EJEMPLO.caras, ...otra.caras.map((c) => ({ id: c.id + 100, v: c.v.map((i) => i + 100) }))],
      siguienteId: 200,
    };
    const partida = validarMalla(dos);
    expect(partida).toMatchObject({ ok: false, problema: 'partida' });
    expect(!partida.ok && partida.motivo).toContain('(2)');

    const volteada = { ...BLOQUE_MALLA_EJEMPLO, caras: BLOQUE_MALLA_EJEMPLO.caras.map((c) => (c.id === CARA_ARRIBA_CAJA ? { ...c, v: [...c.v].reverse() } : c)) };
    expect(validarMalla(volteada)).toMatchObject({ ok: false, problema: 'noVariedad' });

    const torcida = { ...BLOQUE_MALLA_EJEMPLO, vertices: BLOQUE_MALLA_EJEMPLO.vertices.map((v) => (v.id === 7 ? { id: 7, p: [250, 300, 250] as [number, number, number] } : v)) };
    expect(validarMalla(torcida)).toMatchObject({ ok: false, problema: 'noPlana' });

    const t = cajaTriangulada();
    expect(validarMalla(t)).toMatchObject({ ok: true, volumenMm3: 125_000_000 });
    const cruzada = { ...t, vertices: t.vertices.map((v) => (v.id === 7 ? { id: 7, p: [0, 0, -400] as [number, number, number] } : v)) };
    expect(validarMalla(cruzada)).toEqual({ ok: false, problema: 'cruzada', motivo: MOTIVOS_MALLA.cruzada });

    const tope = validarMalla(BLOQUE_MALLA_EJEMPLO, { topeTriangulos: 10 });
    expect(tope).toMatchObject({ ok: false, problema: 'tope' });
    expect(!tope.ok && tope.motivo).toContain('12 triángulos, el tope es 10');
    expect(validarMalla(BLOQUE_MALLA_EJEMPLO, { topeTriangulos: 12 }).ok).toBe(true);

    const suelto = { ...BLOQUE_MALLA_EJEMPLO, vertices: [...BLOQUE_MALLA_EJEMPLO.vertices, { id: 14, p: [0, 0, 0] as [number, number, number] }], siguienteId: 15 };
    expect(validarMalla(suelto)).toMatchObject({ ok: false, problema: 'forma' });
    expect(validarMalla({ algo: 1 })).toMatchObject({ ok: false, problema: 'forma' });
  });
  it('es pura: no cambia la malla', () => {
    const antes = structuredClone(BLOQUE_CON_HUECO_EJEMPLO);
    validarMalla(BLOQUE_CON_HUECO_EJEMPLO);
    expect(BLOQUE_CON_HUECO_EJEMPLO).toEqual(antes);
  });
});

describe('volumen, masa y caja', () => {
  it('el Bloque de 0,5 m con densidad 200 kg/m³ pesa 25 kg', () => {
    expect(volumenMallaM3(BLOQUE_MALLA_EJEMPLO)).toBeCloseTo(0.125, 12);
    expect(masaMallaKg(BLOQUE_MALLA_EJEMPLO, 200)).toBeCloseTo(25, 9);
    expect(masaMallaKg(BLOQUE_CON_HUECO_EJEMPLO, 200)).toBeCloseTo(24.2, 9);
    expect(triangulosDeMalla(BLOQUE_CON_HUECO_EJEMPLO)).toBe(28);
  });
  it('el volumen no depende de cómo se parten las caras', () => {
    expect(volumenMallaMm3(cajaTriangulada())).toBe(volumenMallaMm3(BLOQUE_MALLA_EJEMPLO));
  });
  it('cajaDeMalla da los extremos en mm', () => {
    expect(cajaDeMalla(BLOQUE_MALLA_EJEMPLO)).toEqual({ min: [-250, -250, -250], max: [250, 250, 250] });
    expect(cajaDeMalla({ vertices: [] })).toBeNull();
  });
  it('redondearMm al milímetro entero, sin −0', () => {
    expect(redondearMm([1.4, -0.4, 2.5])).toEqual([1, 0, 3]);
    expect(Object.is(redondearMm([-0.2, 0, 0])[0], 0)).toBe(true);
  });
});

describe('vecindad (hallazgo 1 de BL-ARQ11)', () => {
  const v = vecindadDeMalla(BLOQUE_MALLA_EJEMPLO);
  it('cada esquina de la caja toca tres vértices y tres caras', () => {
    expect(v.vecinosDeVertice.get(0)).toEqual([1, 2, 4]);
    expect(v.carasDeVertice.get(0)).toHaveLength(3);
  });
  it('doce aristas, cada una con dos caras, y cuatro aristas por cara', () => {
    expect(aristasDeMalla(BLOQUE_MALLA_EJEMPLO)).toHaveLength(12);
    expect([...v.carasDeArista.values()].every((c) => c.length === 2)).toBe(true);
    expect(v.aristasDeCara.get(CARA_ARRIBA_CAJA)).toHaveLength(4);
  });
  it('en el hueco, el fondo comparte aristas con sus cuatro paredes', () => {
    const h = vecindadDeMalla(BLOQUE_CON_HUECO_EJEMPLO);
    const paredes = new Set(h.aristasDeCara.get(FONDO_HUECO_EJEMPLO)!.flatMap((a) => h.carasDeArista.get(a)!).filter((c) => c !== FONDO_HUECO_EJEMPLO));
    expect([...paredes].sort()).toEqual([26, 27, 28, 29]);
  });
});

describe('grilla espacial (D-100)', () => {
  it('encuentra lo mismo que recorrer todos los vértices', () => {
    const m = BLOQUE_CON_HUECO_EJEMPLO;
    const g = grillaEspacial(m, 60);
    const centros: Vec3[] = [
      [0, 250, 0],
      [-250, -250, -250],
      [100.5, 150.2, -99.9],
      [0, 0, 0],
    ];
    for (const c of centros)
      for (const r of [0, 10, 150, 400, 1000]) {
        const fuerza = m.vertices.filter((v) => Math.hypot(v.p[0] - c[0], v.p[1] - c[1], v.p[2] - c[2]) <= r).map((v) => v.id).sort((a, b) => a - b);
        expect(g.buscar(c, r)).toEqual(fuerza);
      }
  });
  it('vale con decimales (copia de trabajo del pincel) y no guarda la entrada', () => {
    const vs = [{ id: 1, p: [0.4, 0, 0] as Vec3 }];
    const g = grillaEspacial({ vertices: vs });
    vs[0]!.p[0] = 999;
    expect(g.buscar([0, 0, 0], 0.5)).toEqual([1]);
    expect(g.buscar([0, 0, 0], -1)).toEqual([]);
  });
});

describe('resultado y firmas de las familias (solo tipos)', () => {
  it('resultadoOperacionBienFormado', () => {
    expect(resultadoOperacionBienFormado({ ok: true, malla: BLOQUE_MALLA_EJEMPLO })).toBe(true);
    expect(resultadoOperacionBienFormado({ ok: false, motivo: MOTIVO_ATRAVESARIA })).toBe(true);
    expect(resultadoOperacionBienFormado({ ok: false, motivo: ' ' })).toBe(false);
    expect(resultadoOperacionBienFormado({ ok: true, malla: { version: 1 } })).toBe(false);
  });
  it('las firmas se pueden implementar con lo que da el contrato', () => {
    const extruir: OperacionExtruir = (m, p) => (p.distanciaMm < 0 && !p.atravesar ? { ok: false, motivo: MOTIVO_ATRAVESARIA } : { ok: true, malla: m, nuevas: { caras: p.caras } });
    const booleana: OperacionBooleana = (m, p) => (TIPOS_BOOLEANA.includes(p.tipo) ? { ok: true, malla: m } : { ok: false, motivo: 'no' });
    const soltar: TerminarTrazo = (m, copia) => {
      const malla = { ...m, vertices: m.vertices.map((v) => ({ id: v.id, p: copia.movidos.has(v.id) ? redondearMm(copia.movidos.get(v.id)!) : v.p })) };
      const r = validarMalla(malla);
      return r.ok ? { ok: true, malla } : { ok: false, motivo: r.motivo, problema: r.problema };
    };
    const r: ResultadoOperacion = extruir(BLOQUE_MALLA_EJEMPLO, { caras: [CARA_ARRIBA_CAJA], distanciaMm: -600 });
    expect(r).toEqual({ ok: false, motivo: MOTIVO_ATRAVESARIA });
    expect(booleana(BLOQUE_MALLA_EJEMPLO, { tipo: 'restar', otra: BLOQUE_CON_HUECO_EJEMPLO }).ok).toBe(true);
    const movidos = new Map([[7, [250.4, 249.6, 250.2] as Vec3]]);
    expect(soltar(BLOQUE_MALLA_EJEMPLO, { pieza: 'b1', movidos, antes: new Map([[7, [250, 250, 250]]]) }).ok).toBe(true);
    expect(TIPOS_PINCEL).toEqual(['empujar', 'tirar', 'suavizar', 'aplanar']);
  });
});

describe('caja de control (D-99)', () => {
  it('3 × 3 × 3 por defecto, repartida entre min y max, X el índice más rápido', () => {
    const c = cajaControlInicial([-1, 0, -2], [1, 2, 2]);
    expect(c.puntosPorEje).toEqual([3, 3, 3]);
    expect(c.puntos).toHaveLength(27);
    expect(c.puntos[0]).toEqual([-1, 0, -2]);
    expect(c.puntos[indicePuntoCaja(1, 0, 0, c.puntosPorEje)]).toEqual([0, 0, -2]);
    expect(c.puntos[indicePuntoCaja(2, 2, 2, c.puntosPorEje)]).toEqual([1, 2, 2]);
    expect(cajaControlBienFormada(c)).toBe(true);
  });
  it('acota los puntos por eje a 2–5 y rechaza cajas mal armadas', () => {
    expect(cajaControlInicial([0, 0, 0], [1, 1, 1], [1, 7, 4]).puntosPorEje).toEqual([PUNTOS_CAJA_MIN, PUNTOS_CAJA_MAX, 4]);
    const c = cajaControlInicial([0, 0, 0], [1, 1, 1]);
    expect(cajaControlBienFormada({ ...c, puntos: c.puntos.slice(1) })).toBe(false);
    expect(cajaControlBienFormada({ ...c, minM: [2, 0, 0] })).toBe(false);
    expect(cajaControlBienFormada({ ...c, puntosPorEje: [6, 3, 3] })).toBe(false);
  });
});

describe('pincel (D-100)', () => {
  it('ofrece Afinar si la arista pasa de medio radio; afina hasta un tercio', () => {
    expect(pincelPideAfinar(60, 100)).toBe(true);
    expect(pincelPideAfinar(50, 100)).toBe(false);
    expect(pincelPideAfinar(60, 0)).toBe(false);
    expect(AFINAR_HASTA_ARISTA_SOBRE_RADIO).toBeCloseTo(1 / 3);
  });
});

describe('lo que pide el diseño de BL-P9 (Malla.md, Seleccion.md v4)', () => {
  it('normal y nombre legible de cada cara', () => {
    expect(normalDeCara(BLOQUE_MALLA_EJEMPLO, CARA_ARRIBA_CAJA)).toEqual([0, 1, 0]);
    expect(nombreDeCara(BLOQUE_MALLA_EJEMPLO, CARA_ARRIBA_CAJA)).toBe('Cara de arriba');
    expect(BLOQUE_MALLA_EJEMPLO.caras.map((c) => nombreDeCara(BLOQUE_MALLA_EJEMPLO, c.id))).toEqual([
      'Cara izquierda',
      'Cara derecha',
      'Cara de arriba',
      'Cara de abajo',
      'Cara de adelante',
      'Cara de atrás',
    ]);
    expect(nombreDeCara(BLOQUE_CON_HUECO_EJEMPLO, 26)).toBe('Cara de adelante');
    expect(normalDeCara(BLOQUE_MALLA_EJEMPLO, 999)).toBeNull();
    expect(nombreDeCara(BLOQUE_MALLA_EJEMPLO, 999)).toBe('Cara');
  });
  it('cifras de la malla: masa, volumen, triángulos, tope y choque; sin dato con motivo, nunca 0', () => {
    expect(cifrasDeMalla(BLOQUE_MALLA_EJEMPLO, 200)).toEqual({ masaKg: 25, volumenM3: 0.125, triangulos: 12, topeTriangulos: null, choque: 'sin-dato', piezasChoque: 0 });
    const abierta = cifrasDeMalla(MALLA_ABIERTA_EJEMPLO, 200, 5000);
    expect(abierta).toMatchObject({ masaKg: null, volumenM3: null, topeTriangulos: 5000, motivoSinDato: MOTIVOS_MALLA.abierta });
    const conv = [[[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]] as [number, number, number][][];
    expect(choqueDeMalla({ convexos: conv })).toBe('exacto');
    expect(choqueDeMalla({ convexos: conv, choqueAproximado: true })).toBe('aproximado');
    expect(choqueDeMalla({})).toBe('sin-dato');
  });
  it('códigos de «no se aplica» para la vista previa', () => {
    expect(codigoDeProblema('partida')).toBe('parte-en-dos');
    expect(codigoDeProblema('tope')).toBe('no-cabe');
    expect(codigoDeProblema('abierta')).toBe('malla-abierta');
    expect(codigoDeProblema('cruzada')).toBe('caras-cruzadas');
    expect(codigoDeProblema('forma')).toBeNull();
  });
  it('tieneMalla', () => {
    expect(tieneMalla({ malla: BLOQUE_MALLA_EJEMPLO })).toBe(true);
    expect(tieneMalla({})).toBe(false);
  });
});
