// F6 tanda 3 (D-63): lo que entra al contrato `catalogo` es aditivo. La pieza cilindro declara su diámetro y su punto del pistón; un plano de F6 carga igual.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CATALOGO_BASE } from '../../../src/catalogo/piezas-base';
import { RANGOS_MOTOR } from '../../../src/catalogo/motor';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import { erroresDePieza, validarCatalogo } from '../../../src/contratos/catalogo';
import { primerMotor, VEHICULO_MOTOR_Y_ESCAPE_JSON } from '../../../src/contratos/ejemplos';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { ajusteDeCilindro } from '../../../src/catalogo/motor/armado';

const cilindro = CATALOGO_BASE.piezas.find((p) => p.id === 'cilindro-combustion')!;
const existe = (t: string) => CATALOGO_BASE.piezas.some((p) => p.id === t);

describe('pieza cilindro de combustión', () => {
  it('está en el catálogo, valida y declara diámetro (rango de RANGOS_MOTOR), punto del pistón con corredera y cifras con unidad', () => {
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    expect(cargarCatalogo().obtener('cilindro-combustion')).toBeDefined();
    expect(cilindro.categoria).toBe('cilindro');
    expect(cilindro.cilindro).toEqual({ diametroMm: 80, rangoDiametroMm: RANGOS_MOTOR.diametroMm, puntoPiston: 'piston', ejeLocal: 'y' });
    expect(cilindro.puntosUnion.find((u) => u.id === 'piston')!.tipos).toContain('corredera');
    expect(cilindro.stats.every((s) => s.unidad.trim().length > 0)).toBe(true);
    expect(erroresDePieza(cilindro)).toEqual([]);
  });

  it('el validador rechaza un cilindro mal declarado (sin `cilindro`, punto que no existe o no admite corredera, diámetro fuera de rango)', () => {
    const sin: DefinicionPieza = { ...cilindro, cilindro: undefined };
    expect(erroresDePieza(sin).join(' ')).toMatch(/necesita su `cilindro`/);
    expect(erroresDePieza({ ...cilindro, cilindro: { ...cilindro.cilindro!, puntoPiston: 'nada' } }).join(' ')).toMatch(/no existe/);
    expect(erroresDePieza({ ...cilindro, cilindro: { ...cilindro.cilindro!, puntoPiston: 'base' } }).join(' ')).toMatch(/no admite corredera/);
    expect(erroresDePieza({ ...cilindro, cilindro: { ...cilindro.cilindro!, diametroMm: 300 } }).join(' ')).toMatch(/fuera|no está dentro/);
  });

  it('el ajuste por pieza va en `PiezaColocada.motor` (diámetro y mecánica) y se recorta al rango; sin él, el de fábrica', () => {
    expect(ajusteDeCilindro(cilindro, {})).toMatchObject({ diametroMm: 80, mecanica: { compresion: 10, mezcla: 1, avanceGrados: 15 }, material: 'aluminio' });
    const a = ajusteDeCilindro(cilindro, { motor: { cilindros: [{ posicionMm: 0, anguloBancadaGrados: 0, diametroMm: 500, carreraMm: 80 }], mecanica: { largoBielaMm: 1, compresion: 12, mezcla: 0.9, avanceGrados: 25 } } });
    expect(a.diametroMm).toBe(120);
    expect(a.mecanica).toMatchObject({ compresion: 12, mezcla: 0.9, avanceGrados: 25 });
  });
});

describe('planos', () => {
  it('un plano de F6 carga igual (nada existente cambió)', () => {
    const r = leerGrafo(structuredClone(VEHICULO_MOTOR_Y_ESCAPE_JSON), existe);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.grafo).toEqual(VEHICULO_MOTOR_Y_ESCAPE_JSON.grafo);
  });

  it('«Mi primer motor» se guarda y se abre igual, con el ajuste del cilindro', () => {
    const g = primerMotor({ diametroMm: 90, mecanica: { compresion: 11, mezcla: 0.95, avanceGrados: 20 } });
    const r = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g))), existe);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.grafo).toEqual(g);
  });
});
