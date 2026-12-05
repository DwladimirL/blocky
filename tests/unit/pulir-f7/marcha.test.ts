// BL-T7-PULIR (absorbido por BL-T7-CIERRE): «Atrasa N s por minuto» con la meta de vuelta del escape (`BancoMotor.md` v3 RJ3) y el contraste de
// `accent-edge` (criterio 11b de F7).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { META_VUELTA_POR_DEFECTO_S, type DefinicionPieza } from '../../../src/contratos/catalogo';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { cambiarAjustePieza, marchaDelEscape, marchaDePieza, TEXTO_MARCHA } from '../../../src/editor/ajuste-pieza';
import { escapeDePieza } from '../../../src/vehiculo/acoples';
import { def } from '../vistas/ayudas';

describe('marcha del escape', () => {
  it('1,20 m y 30 dientes: atrasa 5,4 s por minuto (RJ3 dice 5,5 con la vuelta redondeada a 66,0 s) y en hora con 0,99 m', () => {
    const m = marchaDelEscape({ largoPenduloM: 1.2, dientes: 30 });
    expect(m.segundosPorMinuto).toBeCloseTo(5.39, 2);
    expect(m.texto).toBe('Atrasa 5,4 s por minuto');
    expect(m.queLaMueve).toBe(TEXTO_MARCHA);
    expect(m.pista).toBe('En hora con 0,99 m');
    // Con la vuelta de la lámina (66 s) la fórmula da la cifra de RJ3.
    expect(60 * (1 - 60 / 66)).toBeCloseTo(5.45, 2);
  });

  it('adelanta con un péndulo más corto, y en hora con el largo de la pista', () => {
    const corto = marchaDelEscape({ largoPenduloM: 0.9, dientes: 30 });
    expect(corto.segundosPorMinuto).toBeLessThan(0);
    expect(corto.texto).toMatch(/^Adelanta \d+,\d s por minuto$/);
    expect(marchaDelEscape({ largoPenduloM: 0.994, dientes: 30 }).texto).toBe('En hora');
  });

  it('la meta propia manda; sin meta (plano de F6) vale 60 s', () => {
    expect(META_VUELTA_POR_DEFECTO_S).toBe(60);
    const f6 = marchaDelEscape({ largoPenduloM: 1.2, dientes: 30 });
    const conMeta = marchaDelEscape({ largoPenduloM: 1.2, dientes: 30, metaVueltaS: 60 });
    expect(conMeta).toEqual(f6);
    expect(marchaDelEscape({ largoPenduloM: 1.2, dientes: 30, metaVueltaS: 65.925 }).texto).toBe('En hora');
    expect(marchaDelEscape({ largoPenduloM: 1.2, dientes: 30, metaVueltaS: -1 })).toEqual(f6);
  });

  it('sin largo del rango que lo ponga en hora, dice que cambie los dientes', () => {
    expect(marchaDelEscape({ largoPenduloM: 1, dientes: 15 }).pista).toMatch(/cambia los dientes$/);
  });

  it('un escape de F6 colocado se lee igual y el ajuste guarda la meta', () => {
    const d = def('escape') as DefinicionPieza;
    const p: PiezaColocada = { uid: 'x1', tipo: 'escape', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false, escape: { largoPenduloM: 1.2, dientes: 30 } };
    expect(escapeDePieza(p, d)?.escape).toEqual({ largoPenduloM: 1.2, dientes: 30 });
    expect(marchaDePieza(d, p)?.texto).toBe('Atrasa 5,4 s por minuto');
    const conMeta = { ...p, escape: { largoPenduloM: 1.2, dientes: 30, metaVueltaS: 66 } };
    expect(escapeDePieza(conMeta, d)?.escape.metaVueltaS).toBe(66);
    expect(cambiarAjustePieza(d, conMeta, 'dientes', 31).pieza.escape).toEqual({ largoPenduloM: 1.2, dientes: 31, metaVueltaS: 66 });
  });
});

/** Contraste WCAG entre dos colores #rrggbb. */
function contraste(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

describe('accent-edge (criterio 11b)', () => {
  const css = readFileSync('src/estilo/tokens.css', 'utf8');
  const bloques = css.split('}').filter((b) => b.includes('--accent-edge:'));
  it('da ≥ 3:1 sobre surface-sunken y bg en cada tema', () => {
    expect(bloques.length).toBeGreaterThanOrEqual(2);
    for (const b of bloques) {
      const valor = (t: string) => new RegExp(`--${t}:\\s*(#[0-9a-fA-F]{6})`).exec(b)![1]!;
      expect(contraste(valor('accent-edge'), valor('surface-sunken'))).toBeGreaterThanOrEqual(3);
      expect(contraste(valor('accent-edge'), valor('bg'))).toBeGreaterThanOrEqual(3);
    }
  });
});
