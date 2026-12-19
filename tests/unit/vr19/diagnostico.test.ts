// BL-VR-19 · punto 1 (`Dano.md` DA1): el diagnóstico del taller marca cada unión rota y lo que cuelga de ella, con la cifra del golpe contra lo que aguanta.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { diagnosticoBienFormado } from '../../../src/contratos/diagnostico';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { cifraUnionRota, PISTA_UNION_ROTA, piezasSueltasPorRotas, unionesRotasDelGrafo } from '../../../src/diagnostico/rotas';
import { calcularHojaCarro } from '../../../src/stats/carro';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const conRotas = (...uids: string[]): GrafoVehiculo => {
  const g = structuredClone(CARRO_EJEMPLO);
  for (const u of g.uniones) if (uids.includes(u.uid)) u.rota = true;
  return g;
};

describe('unionesRotasDelGrafo (pura)', () => {
  it('sin uniones rotas, nada', () => {
    expect(unionesRotasDelGrafo(CARRO_EJEMPLO, def)).toEqual([]);
    expect(piezasSueltasPorRotas(CARRO_EJEMPLO, def).size).toBe(0);
  });
  it('la bisagra rota de una rueda: la rueda va suelta y cuelga sola; la cifra de lo que aguanta sale de capacidadDeUnion', () => {
    const [r] = unionesRotasDelGrafo(conRotas('u8'), def);
    expect(r).toMatchObject({ union: 'u8', pieza: 'r1', cuelga: ['r1'], golpeN: null });
    expect(r!.capacidadN === null || r!.capacidadN > 0).toBe(true);
    expect([...piezasSueltasPorRotas(conRotas('u8'), def)]).toEqual(['r1']);
  });
  it('una unión rota que otra sigue sosteniendo (u4, en un anillo de bloques) no deja nada colgando', () => {
    const [r] = unionesRotasDelGrafo(conRotas('u4'), def);
    expect(r!.cuelga).toEqual([]);
    expect(piezasSueltasPorRotas(conRotas('u4'), def).size).toBe(0);
  });
  it('lo que cuelga incluye lo unido del otro lado: el eje de atrás cae con sus dos ruedas (núcleo = el motor, la pieza más pesada)', () => {
    const rotas = unionesRotasDelGrafo(conRotas('u5', 'u7'), def);
    expect(rotas.map((r) => r.pieza)).toEqual(['b5', 'b6']);
    expect(new Set(rotas.flatMap((r) => r.cuelga))).toEqual(new Set(['b5', 'b6', 'r3', 'r4']));
    expect(piezasSueltasPorRotas(conRotas('u5', 'u7'), def)).toEqual(new Set(['b5', 'b6', 'r3', 'r4']));
  });
  it('con el golpe de la prueba, la cifra es «golpe 5 200 N > 4 500 N»', () => {
    expect(cifraUnionRota({ golpeN: 5200, capacidadN: 4500 })).toBe('golpe 5200 N > 4500 N');
    expect(cifraUnionRota({ golpeN: 15200, capacidadN: 14500 })).toBe('golpe 15 200 N > 14 500 N');
    expect(cifraUnionRota({ golpeN: null, capacidadN: 4500 })).toBe('aguanta 4500 N');
    expect(cifraUnionRota({ golpeN: null, capacidadN: null })).toBeNull();
    const [r] = unionesRotasDelGrafo(conRotas('u8'), def, new Map([['u8', 99999]]));
    expect(r!.golpeN).toBe(99999);
  });
});

describe('diagnosticarTaller con uniones rotas', () => {
  it('sin daño, como siempre: sin rotas ni pista', () => {
    const d = diagnosticarTaller(CARRO_EJEMPLO, def, calcularHojaCarro(CARRO_EJEMPLO, def));
    expect(d.rotas).toBeUndefined();
    expect(d.pista).toBeUndefined();
  });
  it('marca en rojo la rueda suelta, dice la pista y la nombra causante; el diagnóstico sigue bien armado', () => {
    const g = conRotas('u8');
    const d = diagnosticarTaller(g, def, calcularHojaCarro(g, def), new Map([['u8', 5200]]));
    expect(d.pista).toBe(PISTA_UNION_ROTA);
    expect(d.rotas?.map((r) => r.union)).toEqual(['u8']);
    const m = d.marcadas.find((x) => x.uid === 'r1')!;
    expect(m.nivel).toBe('rojo');
    expect(m.motivo).toContain('unión rota');
    expect(m.motivo).toContain('golpe 5200 N');
    expect(m.motivo).toContain('Lo rojo es una unión rota: no une en la próxima prueba');
    expect(d.causantes.some((c) => c.uid === 'r1')).toBe(true);
    expect(diagnosticoBienFormado(d)).toBe(true);
  });
  it('lo que cuelga va en rojo con «cuelga de la unión rota de …»', () => {
    const g = conRotas('u5', 'u7');
    const d = diagnosticarTaller(g, def, calcularHojaCarro(g, def));
    const r3 = d.marcadas.find((x) => x.uid === 'r3');
    expect(r3?.nivel).toBe('rojo');
    expect(r3?.motivo).toMatch(/cuelga de la unión rota de .+Lo rojo es una unión rota/);
    expect(diagnosticoBienFormado(d)).toBe(true);
  });
});
