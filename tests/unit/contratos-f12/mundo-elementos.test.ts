// F12 · BL-T12-CONTRATOS: tipos de elemento `suelto`, `cinematico` y `cinta` en `mundo.ts`, con `elementoBienFormado` y su motivo (D-107).
import { describe, expect, it } from 'vitest';
import { elementoBienFormado, TIPOS_ELEMENTO_F12 } from '../../../src/contratos/mundo';
import type { ElementoMundo } from '../../../src/contratos/mundo';
import { BANCO_EJEMPLO, ESCENARIO_EJEMPLO, ESCENARIO_VIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CAJA_SUELTA_EJEMPLO, CINTA_MUNDO_EJEMPLO, EMPUJADOR_EJEMPLO } from '../../../src/contratos/ejemplos/f12';
import { BANCO, CARGA, ESCENARIOS, ESCENARIOS_DE_VUELO } from '../../../src/mundo/escenarios';

const motivo = (x: unknown) => {
  const r = elementoBienFormado(x);
  return r.ok ? null : r.motivo;
};

describe('elementos del mundo de F12', () => {
  it('los tres tipos nuevos', () => {
    expect([...TIPOS_ELEMENTO_F12]).toEqual(['suelto', 'cinematico', 'cinta']);
  });
  it('la caja suelta, el empujador y la cinta de ejemplo están bien armados, también tras pasar por JSON', () => {
    for (const e of [CAJA_SUELTA_EJEMPLO, EMPUJADOR_EJEMPLO, CINTA_MUNDO_EJEMPLO]) {
      expect(elementoBienFormado(e)).toEqual({ ok: true });
      expect(elementoBienFormado(JSON.parse(JSON.stringify(e)))).toEqual({ ok: true });
    }
  });
  it('todos los elementos de fábrica de antes de F12 siguen bien formados (aditivo)', () => {
    const escenarios = [...ESCENARIOS, ...ESCENARIOS_DE_VUELO, CARGA, BANCO, ESCENARIO_EJEMPLO, BANCO_EJEMPLO, ESCENARIO_VIA_EJEMPLO];
    for (const esc of escenarios) for (const g of esc.geometria) expect([esc.id, g.id, motivo(g)]).toEqual([esc.id, g.id, null]);
  });
  it('suelto: masa positiva; forma opcional y conocida', () => {
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, masaKg: 0 })).toBe('masa no positiva');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, masaKg: undefined })).toBe('masa no positiva');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, forma: 'esfera' })).toBeNull();
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, forma: undefined })).toBeNull();
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, forma: 'cono' })).toBe('forma desconocida (cono)');
  });
  it('cinematico: recorrido de dos puntos o más, velocidad positiva y vaivén', () => {
    const r = EMPUJADOR_EJEMPLO.recorrido!;
    expect(motivo({ ...EMPUJADOR_EJEMPLO, recorrido: { ...r, puntos: [[0, 0, 0]] } })).toBe('recorrido de menos de dos puntos');
    expect(motivo({ ...EMPUJADOR_EJEMPLO, recorrido: undefined })).toBe('recorrido de menos de dos puntos');
    expect(motivo({ ...EMPUJADOR_EJEMPLO, recorrido: { ...r, puntos: [[0, 0, 0], [1, 'x', 0]] } })).toBe('punto del recorrido no numérico');
    expect(motivo({ ...EMPUJADOR_EJEMPLO, recorrido: { ...r, velocidadMs: 0 } })).toBe('velocidad del recorrido no positiva');
    expect(motivo({ ...EMPUJADOR_EJEMPLO, recorrido: { ...r, vaiven: undefined } })).toBe('recorrido sin vaivén (true o false)');
  });
  it('cinta: velocidad numérica (negativa vale: corre al revés)', () => {
    expect(motivo({ ...CINTA_MUNDO_EJEMPLO, cinta: { velocidadMs: -1 } })).toBeNull();
    expect(motivo({ ...CINTA_MUNDO_EJEMPLO, cinta: { velocidadMs: null } })).toBe('velocidad de la cinta no numérica');
    expect(motivo({ ...CINTA_MUNDO_EJEMPLO, cinta: undefined })).toBe('velocidad de la cinta no numérica');
  });
  it('comunes: id, tipo, medidas, fricción y rebote', () => {
    expect(motivo(null)).toBe('no es un elemento');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, id: '' })).toBe('sin id');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, tipo: 'nube' })).toBe('tipo desconocido (nube)');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, medidas: [0.5, 0, 0.5] })).toBe('medidas no positivas');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, posicion: [0, 0] })).toBe('posición no numérica');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, friccion: -0.1 })).toBe('fricción fuera de 0 a 2');
    expect(motivo({ ...CAJA_SUELTA_EJEMPLO, rebote: 1.2 })).toBe('rebote fuera de 0 a 1');
  });
  it('un campo de F12 en un tipo que no lo usa se ignora', () => {
    const suelo: ElementoMundo = { ...ESCENARIO_EJEMPLO.geometria[0]!, masaKg: -3 };
    expect(motivo(suelo)).toBeNull();
  });
});
