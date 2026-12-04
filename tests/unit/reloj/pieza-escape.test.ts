// BL-T6-RELOJ · la pieza de escape (D-64, respuesta 2a): un engranaje de 8 con rueda de escape y péndulo, ajustable por pieza dentro de RANGOS_ESCAPE.
import { describe, expect, it } from 'vitest';
import { erroresDeEscape, erroresDePieza, MAX_STATS_POR_PIEZA, periodoPenduloS, RANGOS_ESCAPE, validarCatalogo } from '../../../src/contratos/catalogo';
import { escapeBienFormado, type PiezaColocada } from '../../../src/contratos/vehiculo';
import { CATALOGO_BASE } from '../../../src/catalogo';
import { escapeDePieza } from '../../../src/vehiculo/acoples';
import { def } from '../actuadores/ayudas';

const pieza = (escape?: PiezaColocada['escape'], rotacion: [number, number, number] = [0, 0, 0]): PiezaColocada => ({ uid: 'x1', tipo: 'escape', posicion: [0, 1, 0], rotacion, enGrilla: false, ...(escape ? { escape } : {}) });

describe('la pieza «escape» del catálogo', () => {
  const d = def('escape')!;

  it('está en el catálogo, que sigue validando, y es un engranaje de 8 que engrana con los de BL-MEC', () => {
    expect(d).toBeDefined();
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    expect(erroresDePieza(d)).toEqual([]);
    expect(d.acople?.clase).toBe('engranaje');
    expect(d.acople?.dientes).toBe(8);
    expect(d.collider).toEqual(def('engranaje-8')!.collider);
  });

  it('trae un escape de fábrica dentro de RANGOS_ESCAPE: péndulo de 0,994 m (2,000 s) y rueda de 30 dientes (una vuelta por minuto)', () => {
    const e = d.acople!.escape!;
    expect(erroresDeEscape(e)).toEqual([]);
    expect(escapeBienFormado(e, RANGOS_ESCAPE)).toBe(true);
    expect(e).toEqual({ largoPenduloM: 0.994, dientes: 30 });
    expect(periodoPenduloS(e.largoPenduloM)).toBeCloseTo(2, 3);
    expect(periodoPenduloS(e.largoPenduloM) * e.dientes).toBeCloseTo(60, 2);
  });

  it('masa en kg (engranaje más la lenteja del péndulo) y cifras con unidad: período en s, dientes y par que sostiene en N·m', () => {
    expect(d.masa.modo).toBe('fija');
    if (d.masa.modo === 'fija') expect(d.masa.kg).toBeCloseTo((def('engranaje-8')!.masa as { kg: number }).kg + 1, 2);
    expect(d.stats.length).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
    const porClave = Object.fromEntries(d.stats.map((s) => [s.clave, s]));
    expect(porClave.periodo).toMatchObject({ valor: 2, unidad: 's' });
    expect(porClave.dientesEscape).toMatchObject({ valor: 30, unidad: 'dientes' });
    expect(porClave.parMax).toMatchObject({ valor: d.acople!.parMaxNm, unidad: 'N·m' });
    expect(d.descripcion).toMatch(/Péndulo más largo: va más lento/);
  });
});

describe('escapeDePieza: el escape con el que corre cada pieza (puro)', () => {
  const d = def('escape')!;

  it('sin ajuste, el de fábrica; con ajuste, el de la pieza', () => {
    expect(escapeDePieza(pieza(), d)!.escape).toEqual({ largoPenduloM: 0.994, dientes: 30 });
    const e = escapeDePieza(pieza({ largoPenduloM: 0.25, dientes: 20 }), d)!;
    expect(e.escape).toEqual({ largoPenduloM: 0.25, dientes: 20 });
    expect(e.aviso).toBeUndefined();
    expect(e.periodoS).toBeCloseTo(periodoPenduloS(0.25), 9);
    expect(e.gradosPorS).toBeCloseTo(360 / (20 * periodoPenduloS(0.25)), 9);
  });

  it('un péndulo más largo sube el período (×4 el largo, ×2 el período); más dientes alargan la vuelta del eje', () => {
    const corto = escapeDePieza(pieza({ largoPenduloM: 0.25, dientes: 30 }), d)!;
    const largo = escapeDePieza(pieza({ largoPenduloM: 1, dientes: 30 }), d)!;
    expect(largo.periodoS / corto.periodoS).toBeCloseTo(2, 9);
    const mas = escapeDePieza(pieza({ largoPenduloM: 1, dientes: 60 }), d)!;
    expect(mas.cifras[1]!.valor! / largo.cifras[1]!.valor!).toBeCloseTo(2, 9);
  });

  it('cada cifra lleva unidad y dice qué la sube o la baja', () => {
    const { cifras } = escapeDePieza(pieza(), d)!;
    expect(cifras.map((c) => c.unidad)).toEqual(['s', 's']);
    for (const c of cifras) {
      expect(c.valor).not.toBeNull();
      expect(c.queLaMueve).toMatch(/Sube con/);
    }
    expect(cifras[0]!.valor).toBeCloseTo(2, 3);
    expect(cifras[1]!.valor).toBeCloseTo(60, 1);
  });

  it('fuera de RANGOS_ESCAPE, lo recorta y avisa qué recortó', () => {
    const e = escapeDePieza(pieza({ largoPenduloM: 5, dientes: 7 }), d)!;
    expect(e.escape).toEqual({ largoPenduloM: RANGOS_ESCAPE.largoPenduloM[1], dientes: RANGOS_ESCAPE.dientes[0] });
    expect(e.aviso).toMatch(/péndulo de 5 m → 2 m/);
    expect(e.aviso).toMatch(/7 dientes → 15/);
  });

  it('el eje de la pieza es su Z local girado con la pieza; una pieza sin escape da null', () => {
    expect(escapeDePieza(pieza(undefined, [0, 90, 0]), d)!.ejePieza.x).toBeCloseTo(1, 6);
    expect(escapeDePieza({ ...pieza(), tipo: 'engranaje-8' }, def('engranaje-8')!)).toBeNull();
  });
});
