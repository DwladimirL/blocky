// BL-T6-CIERRE: el cilindro armado a mano (D-63) recibe el acelerador por defecto, como un motor, y la lógica puede mandarle «acelerar».
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { BloqueLogica } from '../../../src/contratos/logica';
import { ordenesQueAcepta, validarLogica } from '../../../src/contratos/logica';
import { primerMotor } from '../../../src/contratos/ejemplos/motor-armado';
import { candidataEnSuelo, grafoCon } from '../../../src/editor/candidata';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { def, logicaDe } from './ayudas';

const bl = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = []): BloqueLogica => ({ id, tipo, parametros, entradas }) as BloqueLogica;

describe('el cilindro de combustión con acelerador por defecto', () => {
  it('colocado a mano, recibe el control de acelerar', () => {
    const c = candidataEnSuelo(grafoVacio(), def, 'cilindro-combustion', new Vector3(0, 0, 0));
    expect(c).not.toBeNull();
    const g = grafoCon(grafoVacio(), c!);
    const uid = g.piezas[0]!.uid;
    expect(g.controles.filter((x) => x.pieza === uid).map((x) => x.accion)).toEqual(['acelerar']);
    expect(ordenesQueAcepta(def('cilindro-combustion')!)).toEqual(['acelerar']);
  });

  it('la lógica puede mandarle «acelerar» sin problemas, y no otra orden', () => {
    const g = primerMotor();
    const SIEMPRE = [bl('uno', 'numero', { valor: 1, unidad: '' }), bl('si', 'comparar', { operador: '>=' }, ['uno', 'uno'])];
    const bien = validarLogica(logicaDe([...SIEMPRE, bl('acelera', 'mandar-pieza', { pieza: 'k1', orden: 'acelerar', intensidad: 0.5 }, ['si'])]), g, def);
    expect(bien.filter((p) => p.bloque === 'acelera')).toEqual([]);
    const mal = validarLogica(logicaDe([...SIEMPRE, bl('gira', 'mandar-pieza', { pieza: 'k1', orden: 'girar', intensidad: 0.5 }, ['si'])]), g, def);
    expect(mal.some((p) => p.bloque === 'gira' && p.campo === 'pieza')).toBe(true);
  });
});
