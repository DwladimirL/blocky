// F10 · BL-T10-CONTRATOS: la unión en un punto libre (D-90) en `vehiculo.ts`: validadores y lectura del plano.
import { describe, expect, it } from 'vitest';
import type { Union } from '../../../src/contratos/vehiculo';
import { camposUnionBienFormados, esUnionEnPuntoLibre, normalExtremoBienFormada, PUNTO_LIBRE, unionBienFormada, unionLibreBienFormada } from '../../../src/contratos/vehiculo';
import { CARRO_CHASIS_ESCULPIDO_F10, CARRO_EJEMPLO, CARRO_EJEMPLO_JSON, UNION_FIJA_LIBRE_F10, UNION_LIBRE_SIN_ANCLA_F10, UNION_RUEDA_LIBRE_F10 } from '../../../src/contratos/ejemplos';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

const existe = () => true;
const libre = (extra: Partial<Union> = {}): Union => ({ ...UNION_FIJA_LIBRE_F10, ...extra });

describe('unión en un punto libre (D-90)', () => {
  it('las uniones de antes valen igual', () => {
    for (const u of CARRO_EJEMPLO.uniones) {
      expect(esUnionEnPuntoLibre(u)).toBe(false);
      expect(unionLibreBienFormada(u)).toBe(true);
      expect(unionBienFormada(u)).toBe(true);
    }
  });

  it('una fija con ancla y extremo libre vale; también una bisagra (rueda sobre cara esculpida)', () => {
    expect(PUNTO_LIBRE).toBe('libre');
    expect(unionBienFormada(UNION_FIJA_LIBRE_F10)).toBe(true);
    expect(unionBienFormada(UNION_RUEDA_LIBRE_F10)).toBe(true);
    expect(camposUnionBienFormados({ tipo: 'fija', ancla: [0, 0, 0] })).toBe(true);
  });

  it('sin ancla, con ancla rota o en un acople, no vale', () => {
    expect(unionLibreBienFormada(UNION_LIBRE_SIN_ANCLA_F10)).toBe(false);
    expect(unionLibreBienFormada(libre({ ancla: [0, Number.NaN, 0] }))).toBe(false);
    expect(unionLibreBienFormada(libre({ tipo: 'engranaje' }))).toBe(false);
    expect(unionBienFormada(libre({ recorrido: [-0.1, 0.1] }))).toBe(false); // recorrido solo en corredera (BL-MEC)
  });

  it('la normal solo va en un extremo libre y es unitaria', () => {
    expect(normalExtremoBienFormada({ pieza: 'b1', punto: 'x+' })).toBe(true);
    expect(normalExtremoBienFormada({ pieza: 'b1', punto: PUNTO_LIBRE, normal: [0, 1, 0] })).toBe(true);
    expect(normalExtremoBienFormada({ pieza: 'b1', punto: 'x+', normal: [0, 1, 0] })).toBe(false);
    expect(normalExtremoBienFormada({ pieza: 'b1', punto: PUNTO_LIBRE, normal: [0, 2, 0] })).toBe(false);
    expect(unionLibreBienFormada(libre({ b: { pieza: 'f1', punto: 'y-', normal: [0, -1, 0] } }))).toBe(false);
  });

  it('el plano con uniones libres hace ida y vuelta', () => {
    const r = leerGrafo(aTexto(CARRO_CHASIS_ESCULPIDO_F10), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(CARRO_CHASIS_ESCULPIDO_F10);
    expect(r.unionesDescartadas).toBeUndefined();
  });

  it('al leer, una unión libre mal armada se quita entera y una normal rota se quita sola', () => {
    const malo = structuredClone(CARRO_CHASIS_ESCULPIDO_F10);
    malo.uniones.push(UNION_LIBRE_SIN_ANCLA_F10);
    malo.uniones.find((u) => u.uid === 'u20')!.a.normal = [5, 0, 0];
    const r = leerGrafo(aTexto(malo), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.unionesDescartadas).toEqual(['u21']);
    const u20 = r.grafo.uniones.find((u) => u.uid === 'u20')!;
    expect(u20.a.normal).toBeUndefined();
    expect(u20.ancla).toEqual(UNION_FIJA_LIBRE_F10.ancla);
  });

  it('un plano de antes carga igual, sin listas nuevas', () => {
    const r = leerGrafo(CARRO_EJEMPLO_JSON, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(CARRO_EJEMPLO);
    expect(r.unionesDescartadas).toBeUndefined();
    expect(r.camposDescartados).toBeUndefined();
  });
});
