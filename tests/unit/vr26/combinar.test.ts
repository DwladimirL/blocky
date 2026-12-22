// BL-VR-26: Combinar sobre caras inclinadas (sus vértices en mm enteros no quedan en un plano exacto) y sobre piezas con dibujos.
import { describe, expect, it } from 'vitest';
import { operarBooleana } from '../../../src/catalogo/malla/operaciones/booleanas';
import { rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { validarMalla, volumenMallaMm3, type MallaPieza } from '../../../src/contratos/malla';
import { BLOQUE, azar, cunaDe, rasgo } from '../rasgos-f16/comun';

/** Medio bloque corrido para que asome por arriba de la pieza. */
const OTRA: MallaPieza = {
  ...BLOQUE,
  vertices: BLOQUE.vertices.map((v) => ({ ...v, p: v.p.map((x, i) => Math.round(x / 2 + [43, 200, 31][i]!)) as [number, number, number] })),
};
const TIPOS = ['unir', 'restar', 'intersecar'] as const;

/** Combina de las tres maneras; las que salen deben ser mallas válidas y cuadrar entre sí: lo restado más lo compartido es la pieza. */
function combinar(m: MallaPieza): number {
  const r = TIPOS.map((tipo) => operarBooleana(m, { tipo, otra: OTRA }));
  for (const x of r) {
    if (x.ok) expect(validarMalla(x.malla).ok).toBe(true);
    else expect(x.motivo.length).toBeGreaterThan(10);
  }
  const [unir, restar, comun] = r.map((x) => (x.ok ? volumenMallaMm3(x.malla) : null));
  const pieza = volumenMallaMm3(m);
  if (restar != null && comun != null) expect(Math.abs(restar + comun - pieza) / pieza).toBeLessThan(0.005);
  if (unir != null && comun != null) expect(Math.abs(unir + comun - pieza - volumenMallaMm3(OTRA)) / pieza).toBeLessThan(0.005);
  return r.filter((x) => x.ok).length;
}
const conRectangulos = (m: MallaPieza, cara: Parameters<typeof rasgo>[0], n: number, semilla: number): MallaPieza => {
  const al = azar(semilla);
  const l = Array.from({ length: n }, (_, k) => rasgo(cara, `r${k}`, { tipo: 'rectangulo', anchoMm: 60, altoMm: 50 }, 20 + 10 * k, [(al() - 0.5) * 250, (al() - 0.5) * 250]));
  const r = rehacerRasgos(m, l);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
};

describe('Combinar (BL-VR-26)', () => {
  it('sale en una pieza de cara inclinada, también con la cara girada', () => {
    for (const [grados, rumbo] of [[15, 0], [30, 0], [30, 37], [45, 20]] as const) expect(combinar(cunaDe(grados, rumbo).malla), `${grados}° ${rumbo}°`).toBe(3);
  });
  it('sale con tres dibujos en una cara derecha', () => {
    for (let s = 0; s < 4; s++) expect(combinar(conRectangulos(BLOQUE, cunaDe(0).cara, 3, s))).toBe(3);
  });
  it('sale casi siempre con un dibujo en una cara inclinada, y si no, dice por qué', () => {
    const { malla, cara } = cunaDe(30, 37);
    let salen = 0;
    for (let s = 0; s < 6; s++) salen += combinar(conRectangulos(malla, cara, 1, s));
    expect(salen).toBeGreaterThanOrEqual(16);
  });
  it('el mismo pedido da siempre la misma malla', () => {
    const { malla, cara } = cunaDe(30, 37);
    const m = conRectangulos(malla, cara, 1, 1);
    expect(operarBooleana(m, { tipo: 'unir', otra: OTRA })).toEqual(operarBooleana(m, { tipo: 'unir', otra: OTRA }));
  });
});
