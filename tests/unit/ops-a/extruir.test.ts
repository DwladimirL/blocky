// F11 · BL-T11-OPS-A, criterio 14 y D-97: extruir una cara hacia afuera y hacia adentro (hueco ciego con margen), «atraviesa» con su medida, Atravesar como
// resta del prisma, y barrer una cara por un trazo. Masa y volumen antes y después, ids estables.
import { describe, expect, it } from 'vitest';
import {
  barrer,
  extruir,
  hondoDisponibleMm,
  MOTIVOS_EXTRUIR,
  puntosEncogidos,
  type PedidoExtruirConMargen,
} from '../../../src/catalogo/malla/operaciones/extruir';
import { BLOQUE_CON_HUECO_EJEMPLO, BLOQUE_MALLA_EJEMPLO, CARA_ARRIBA_CAJA, FONDO_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { MOTIVO_ATRAVESARIA, PARED_MIN_HUECO_MM, cajaDeMalla, masaMallaKg, normalDeCara } from '../../../src/contratos/malla';
import { volumenValido } from './comun';

const BLOQUE = BLOQUE_MALLA_EJEMPLO;
const ARRIBA = CARA_ARRIBA_CAJA; // +Y
const ABAJO = 11;
const IZQ = 8; // +X
const MADERA = 600;
const ext = (p: PedidoExtruirConMargen, m = BLOQUE) => extruir(m, p);
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error((r as unknown as { motivo: string }).motivo);
  return r as Extract<T, { ok: true }>;
};

describe('extruir hacia afuera', () => {
  it('la cara de arriba sube 100 mm: 125 → 150 dm³, masa 75 → 90 kg, la cara conserva su id y queda arriba', () => {
    const r = ok(ext({ caras: [ARRIBA], distanciaMm: 100 }));
    expect(volumenValido(r.malla)).toBe(150_000_000);
    expect(masaMallaKg(BLOQUE, MADERA)).toBeCloseTo(75, 6);
    expect(masaMallaKg(r.malla, MADERA)).toBeCloseTo(90, 6);
    expect(cajaDeMalla(r.malla)!.max[1]).toBe(350);
    expect(normalDeCara(r.malla, ARRIBA)).toEqual([0, 1, 0]);
    expect(r.nuevas!.caras![0]).toBe(ARRIBA);
    expect(r.nuevas!.caras).toHaveLength(5); // la tapa y 4 paredes
    for (const v of BLOQUE.vertices) expect(r.malla.vertices.find((x) => x.id === v.id)?.p).toEqual(v.p);
  });

  it('con margen: un tetón de 200 × 200 × 50 mm (125 + 2 = 127 dm³)', () => {
    const r = ok(ext({ caras: [ARRIBA], distanciaMm: 50, margenMm: 150 }));
    expect(volumenValido(r.malla)).toBe(127_000_000);
  });

  it('dos caras vecinas (arriba e izquierda) salen juntas como una región: malla válida y más volumen', () => {
    const r = ok(ext({ caras: [ARRIBA, IZQ], distanciaMm: 100 }));
    expect(volumenValido(r.malla)).toBeGreaterThan(150_000_000);
  });

  it('la medida tiene que ser entera y ≠ 0; la cara tiene que existir', () => {
    expect(ext({ caras: [ARRIBA], distanciaMm: 0 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.distancia });
    expect(ext({ caras: [ARRIBA], distanciaMm: 1.5 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.distancia });
    expect(ext({ caras: [999], distanciaMm: 10 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.caraNoExiste });
    expect(ext({ caras: [], distanciaMm: 10 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.sinCaras });
    expect(ext({ caras: [ARRIBA], distanciaMm: 10, atravesar: true })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.atravesarHaciaAfuera });
  });
});

describe('hueco ciego (pocket, D-97)', () => {
  it('margen 150 y hondo 100 en la cara de arriba: el mismo volumen que el ejemplo del contrato (121 dm³), la cara pasa a ser el fondo', () => {
    const r = ok(ext({ caras: [ARRIBA], distanciaMm: -100, margenMm: 150 }));
    expect(volumenValido(r.malla)).toBe(volumenValido(BLOQUE_CON_HUECO_EJEMPLO));
    expect(volumenValido(r.malla)).toBe(121_000_000);
    expect(r.malla.vertices.find((v) => r.malla.caras.find((c) => c.id === ARRIBA)!.v[0] === v.id)!.p[1]).toBe(150);
    expect(masaMallaKg(r.malla, MADERA)).toBeLessThan(masaMallaKg(BLOQUE, MADERA));
  });

  it('el margen por defecto es 100 mm', () => {
    const r = ok(ext({ caras: [ARRIBA], distanciaMm: -100 }));
    expect(volumenValido(r.malla)).toBe(125_000_000 - 300 * 300 * 100);
  });

  it('hasta 499 mm deja 1 mm de fondo; 500 «atravesaría» con la medida que sí cabe', () => {
    expect(volumenValido(ok(ext({ caras: [ARRIBA], distanciaMm: -499, margenMm: 150 })).malla)).toBe(125_000_000 - 200 * 200 * 499);
    const r = ext({ caras: [ARRIBA], distanciaMm: -500, margenMm: 150 });
    expect(r).toMatchObject({ ok: false, codigo: 'atravesaria' });
    if (!r.ok) {
      expect(r.motivo.startsWith(MOTIVO_ATRAVESARIA)).toBe(true);
      expect(r.motivo).toContain(`hasta 499 mm deja ${PARED_MIN_HUECO_MM} mm`);
    }
  });

  it('mide contra lo que hay enfrente, no contra la caja: desde abajo, el fondo de un hueco de arriba está a 400 mm', () => {
    expect(
      hondoDisponibleMm(
        BLOQUE_CON_HUECO_EJEMPLO,
        ABAJO,
        puntosEncogidos(
          BLOQUE_CON_HUECO_EJEMPLO.caras.find((c) => c.id === ABAJO)!.v.map((i) => BLOQUE_CON_HUECO_EJEMPLO.vertices.find((v) => v.id === i)!.p),
          150,
        )!,
      ),
    ).toBe(400);
    expect(ext({ caras: [ABAJO], distanciaMm: -400, margenMm: 150 }, BLOQUE_CON_HUECO_EJEMPLO)).toMatchObject({ ok: false, codigo: 'atravesaria' });
    expect(volumenValido(ok(ext({ caras: [ABAJO], distanciaMm: -399, margenMm: 150 }, BLOQUE_CON_HUECO_EJEMPLO)).malla)).toBe(121_000_000 - 200 * 200 * 399);
  });

  it('un hueco más hondo en el fondo de otro hueco', () => {
    const r = ok(ext({ caras: [FONDO_HUECO_EJEMPLO], distanciaMm: -100, margenMm: 50 }, BLOQUE_CON_HUECO_EJEMPLO));
    expect(volumenValido(r.malla)).toBe(121_000_000 - 100 * 100 * 100);
  });

  it('margen que no cabe, sin margen o con varias caras que se tocan: no se aplica', () => {
    expect(ext({ caras: [ARRIBA], distanciaMm: -100, margenMm: 250 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.margenNoCabe });
    expect(ext({ caras: [ARRIBA], distanciaMm: -100, margenMm: 0 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.huecoSinMargen });
    expect(ext({ caras: [ARRIBA, IZQ], distanciaMm: -100, margenMm: 50 })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.margenVarias });
  });
});

describe('Atravesar (resta del prisma de la cara, D-97)', () => {
  it('de lado a lado: 125 − 0,2 × 0,2 × 0,5 = 105 dm³', () => {
    const r = ok(ext({ caras: [ARRIBA], distanciaMm: -100, margenMm: 150, atravesar: true }));
    expect(volumenValido(r.malla)).toBe(105_000_000);
    expect(r.malla.caras.find((c) => c.id === 13)).toBeTruthy(); // la cara de atrás no se tocó
  });

  it('dos huecos pasantes que se cruzan (Y y X): 125 − 20 − 20 + 8 = 93 dm³', () => {
    const y = ok(ext({ caras: [ARRIBA], distanciaMm: -100, margenMm: 150, atravesar: true }));
    const x = ok(ext({ caras: [IZQ], distanciaMm: -100, margenMm: 150, atravesar: true }, y.malla));
    expect(volumenValido(x.malla)).toBe(93_000_000);
  });
});

describe('barrer una cara por un trazo', () => {
  it('sube 200 y luego 200 en diagonal: cada tramo suma área × avance por la normal (125 + 50 + 50 = 225 dm³)', () => {
    const r = ok(
      barrer(BLOQUE, {
        caras: [ARRIBA],
        trazoMm: [
          [0, 250, 0],
          [0, 450, 0],
          [0, 650, 200],
        ],
      }),
    );
    expect(volumenValido(r.malla)).toBe(225_000_000);
    expect(cajaDeMalla(r.malla)!.max).toEqual([250, 650, 450]);
    expect(r.nuevas!.caras![0]).toBe(ARRIBA);
  });

  it('el trazo tiene que empezar sobre la cara y alejarse en cada tramo', () => {
    expect(
      barrer(BLOQUE, {
        caras: [ARRIBA],
        trazoMm: [
          [0, 300, 0],
          [0, 450, 0],
        ],
      }),
    ).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.trazoLejos });
    expect(
      barrer(BLOQUE, {
        caras: [ARRIBA],
        trazoMm: [
          [0, 250, 0],
          [0, 450, 0],
          [0, 400, 0],
        ],
      }),
    ).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.trazoVuelve });
    expect(barrer(BLOQUE, { caras: [ARRIBA], trazoMm: [[0, 250, 0]] })).toMatchObject({ ok: false, motivo: MOTIVOS_EXTRUIR.trazoCorto });
  });

  it('un barrido que vuelve a meterse en la pieza se cruza: no se aplica', () => {
    // El fondo de un hueco (y = 150) sube 50 mm y luego se va de lado hacia la pared del hueco, por debajo de la boca (y = 250).
    const r = barrer(BLOQUE_CON_HUECO_EJEMPLO, {
      caras: [FONDO_HUECO_EJEMPLO],
      trazoMm: [
        [0, 150, 0],
        [0, 200, 0],
        [300, 240, 0],
      ],
    });
    expect(r.ok).toBe(false);
  });
});
