// F13 · BL-T13-CONTRATOS: `PiezaColocada.dano?` y `Union.rota?` (D-121), `DefinicionPieza.helice?` (D-122), bandera `f13` (D-117) y `Telemetria.potenciaMotorKW?`.
import { describe, expect, it } from 'vitest';
import { BANDERA_F12, BANDERA_F13, banderaEncendida } from '../../../src/contratos/banderas';
import { erroresDeHelice, erroresDePieza, validarCatalogo } from '../../../src/contratos/catalogo';
import type { Telemetria } from '../../../src/contratos/fisica';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { danoPiezaBienFormado, descartarDanoMalArmado, unionesSinRomper, VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { CATALOGO_F13_EJEMPLO, CARRO_DANADO_EJEMPLO, HELICE_PIEZA_EJEMPLO, PLANO_F13_DANADO_EJEMPLO, PLANO_F13_DANO_ROTO_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import { TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';

const existe = (t: string) => CATALOGO_F13_EJEMPLO.piezas.some((d) => d.id === t);
const abrir = (p: PlanoGuardado) => descartarDanoMalArmado(leerVehiculoDePlano(JSON.parse(JSON.stringify(p)) as PlanoGuardado, existe));

describe('daño en el grafo (D-121)', () => {
  it('danoPiezaBienFormado', () => {
    expect(danoPiezaBienFormado({ abolladura: 0.6, punto: [0.1, 0, 0.2] })).toBe(true);
    expect(danoPiezaBienFormado({ abolladura: 1, punto: [0, 0, 0] })).toBe(true);
    expect(danoPiezaBienFormado({ abolladura: 0, punto: [0, 0, 0] })).toBe(false);
    expect(danoPiezaBienFormado({ abolladura: 1.5, punto: [0, 0, 0] })).toBe(false);
    expect(danoPiezaBienFormado({ abolladura: 0.5 })).toBe(false);
    expect(danoPiezaBienFormado(null)).toBe(false);
  });
  it('un plano dañado se guarda y se abre tal cual, sin subir VERSION_GRAFO', () => {
    expect(VERSION_GRAFO).toBe(1);
    const r = abrir(PLANO_F13_DANADO_EJEMPLO);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo).toEqual(CARRO_DANADO_EJEMPLO);
    expect('danosDescartados' in r).toBe(false);
  });
  it('el daño mal armado se quita y va a danosDescartados; la pieza y la unión siguen', () => {
    const r = abrir(PLANO_F13_DANO_ROTO_EJEMPLO);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.danosDescartados).toEqual(['r1', 'u8']);
    const r1 = r.grafo.piezas.find((p) => p.uid === 'r1')!;
    expect('dano' in r1).toBe(false);
    const u8 = r.grafo.uniones.find((u) => u.uid === 'u8')!;
    expect('rota' in u8).toBe(false);
  });
  it('es pura: no cambia la entrada', () => {
    const base = leerVehiculoDePlano(JSON.parse(JSON.stringify(PLANO_F13_DANO_ROTO_EJEMPLO)) as PlanoGuardado, existe);
    const copia = structuredClone(base);
    descartarDanoMalArmado(base);
    expect(base).toEqual(copia);
  });
  it('unionesSinRomper deja fuera las rotas (no unen en la prueba siguiente)', () => {
    const unidas = unionesSinRomper(CARRO_DANADO_EJEMPLO.uniones);
    expect(unidas).toHaveLength(CARRO_DANADO_EJEMPLO.uniones.length - 1);
    expect(unidas.some((u) => u.uid === 'u8')).toBe(false);
  });
});

describe('hélice en el catálogo (D-122)', () => {
  it('la hélice de ejemplo es válida y el catálogo con ella también', () => {
    expect(erroresDePieza(HELICE_PIEZA_EJEMPLO)).toEqual([]);
    expect(validarCatalogo(CATALOGO_F13_EJEMPLO).ok).toBe(true);
  });
  it('diámetro y paso fuera de rango dan error', () => {
    expect(erroresDeHelice({ diametroM: 0, pasoM: 0.3 })).toHaveLength(1);
    expect(erroresDeHelice({ diametroM: 6, pasoM: 0.3 })).toHaveLength(1);
    expect(erroresDeHelice({ diametroM: 0.4, pasoM: -1 })).toHaveLength(1);
    expect(erroresDeHelice({ diametroM: Number.NaN, pasoM: 11 })).toHaveLength(2);
    expect(erroresDePieza({ ...HELICE_PIEZA_EJEMPLO, helice: { diametroM: 0.4, pasoM: 0 } })).toHaveLength(1);
  });
});

describe('bandera f13 (D-117) y telemetría', () => {
  it('BANDERA_F13 se lee como f12', () => {
    expect(BANDERA_F13).toBe('f13');
    expect(banderaEncendida('?f13', BANDERA_F13)).toBe(true);
    expect(banderaEncendida('?f12&f13=1', BANDERA_F13)).toBe(true);
    expect(banderaEncendida('?f13=0', BANDERA_F13)).toBe(false);
    expect(banderaEncendida('', BANDERA_F13)).toBe(false);
    expect(banderaEncendida('?f13', BANDERA_F12)).toBe(false);
  });
  it('potenciaMotorKW es aditiva: una telemetría de antes sigue valiendo', () => {
    const t: Telemetria = { ...TELEMETRIA_EJEMPLO, potenciaMotorKW: 12.5 };
    expect(t.potenciaMotorKW).toBe(12.5);
    expect(TELEMETRIA_EJEMPLO.potenciaMotorKW).toBeUndefined();
  });
});
