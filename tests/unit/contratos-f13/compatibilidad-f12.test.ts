// F13 · BL-T13-CONTRATOS: lo de F12 carga igual con los contratos de F13 (criterio 3): un plano, un escenario armado y un mundo.
import { describe, expect, it } from 'vitest';
import { leerEscenarioArmado } from '../../../src/contratos/escenario-armado';
import { elementoBienFormado } from '../../../src/contratos/mundo';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { descartarDanoMalArmado } from '../../../src/contratos/vehiculo';
import { CATALOGO_F12_EJEMPLO, ESCENARIO_ARMADO_EJEMPLO, PLANO_F12_EJEMPLO } from '../../../src/contratos/ejemplos/f12';
import { PLANO_EJEMPLO, PLANO_F10_EJEMPLO, ESCENARIO_EJEMPLO, BANCO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { PLANO_F11_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { AGUA_MAR_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import { leerGrafo } from '../../../src/vehiculo/serializacion';
import { BANCO, CARGA, ESCENARIOS, ESCENARIOS_DE_VUELO } from '../../../src/mundo/escenarios';

const existe = (t: string) => CATALOGO_F12_EJEMPLO.piezas.some((d) => d.id === t);
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('compatibilidad con F12 y antes', () => {
  it('planos de F12, F11, F10 y de antes: la lectura del daño no cambia nada', () => {
    for (const plano of [PLANO_F12_EJEMPLO, PLANO_F11_EJEMPLO, PLANO_F10_EJEMPLO, PLANO_EJEMPLO] as PlanoGuardado[]) {
      const sin = leerVehiculoDePlano(json(plano), existe);
      expect(sin.ok).toBe(true);
      expect(descartarDanoMalArmado(sin)).toBe(sin);
      const g = leerGrafo(json(plano.vehiculo), existe);
      expect(g.ok).toBe(true);
      expect(descartarDanoMalArmado(g)).toBe(g);
    }
  });
  it('el escenario armado de F12 se lee igual', () => {
    const r = leerEscenarioArmado(json(ESCENARIO_ARMADO_EJEMPLO));
    expect(r).toMatchObject({ ok: true, descartados: [] });
    if (r.ok) expect(r.escenario).toEqual(ESCENARIO_ARMADO_EJEMPLO);
  });
  it('el agua no se arma en «Mis escenarios» (D-119): un escenario con agua la descarta con motivo', () => {
    const r = leerEscenarioArmado(json({ ...ESCENARIO_ARMADO_EJEMPLO, elementos: [...ESCENARIO_ARMADO_EJEMPLO.elementos, AGUA_MAR_EJEMPLO] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.descartados).toHaveLength(1);
      expect(r.descartados[0]!.id).toBe('agua-mar');
      expect(r.escenario.elementos).toEqual(ESCENARIO_ARMADO_EJEMPLO.elementos);
    }
  });
  it('los mundos de fábrica y de ejemplo siguen válidos elemento por elemento', () => {
    for (const e of [...ESCENARIOS, ...ESCENARIOS_DE_VUELO, CARGA, BANCO, ESCENARIO_EJEMPLO, BANCO_EJEMPLO]) {
      for (const g of e.geometria) expect([e.id, g.id, elementoBienFormado(g)]).toEqual([e.id, g.id, { ok: true }]);
    }
  });
});
