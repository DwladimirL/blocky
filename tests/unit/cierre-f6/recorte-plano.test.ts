// BL-T6-CIERRE (criterio 4 de F6, BL-F6-VIVO hallazgo 4): un plano con la mecánica fuera de rango se recorta al abrirlo y dice qué cambió.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { RANGOS_MECANICA } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { primerMotor } from '../../../src/contratos/ejemplos/motor-armado';
import { motorEnBanco, recortarMecanicaDeGrafo } from '../../../src/editor/motor';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const catalogo = cargarCatalogo();
const def = catalogo.obtener;
const ida = (g: ReturnType<typeof motorEnBanco>) => {
  const r = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g))), (t) => !!def(t));
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
};

describe('recorte de la mecánica al abrir un plano', () => {
  it('compresión 16:1 en un motor de cilindros queda en el máximo y se avisa; el resto no cambia', () => {
    const g = ida(motorEnBanco({ ...MOTOR_4_CON_MECANICA_EJEMPLO, mecanica: { ...MOTOR_4_CON_MECANICA_EJEMPLO.mecanica!, compresion: 16 } }));
    const motor = g.piezas.find((p) => p.motor?.mecanica)!;
    expect(motor.motor!.mecanica!.compresion).toBe(16);
    const r = recortarMecanicaDeGrafo(g, def);
    const despues = r.grafo.piezas.find((p) => p.uid === motor.uid)!;
    expect(despues.motor!.mecanica!.compresion).toBe(RANGOS_MECANICA.compresion[1]);
    expect(despues.motor!.mecanica!.avanceGrados).toBe(motor.motor!.mecanica!.avanceGrados);
    expect(r.recortes.get(motor.uid)).toMatch(/compresión 16:1 queda en 14:1/i);
    // El grafo de entrada no se toca (D-11 del lado del plano).
    expect(motor.motor!.mecanica!.compresion).toBe(16);
  });

  it('un plano en rango no cambia (el mismo objeto) y no avisa', () => {
    const g = ida(motorEnBanco());
    const r = recortarMecanicaDeGrafo(g, def);
    expect(r.grafo).toBe(g);
    expect(r.recortes.size).toBe(0);
  });

  it('el cilindro armado a mano también se recorta (compresión y avance)', () => {
    const g = primerMotor({ mecanica: { compresion: 20, mezcla: 1, avanceGrados: 60 } });
    const r = recortarMecanicaDeGrafo(g, def);
    const k1 = r.grafo.piezas.find((p) => p.uid === 'k1')!;
    expect(k1.motor!.mecanica!.compresion).toBe(RANGOS_MECANICA.compresion[1]);
    expect(k1.motor!.mecanica!.avanceGrados).toBe(RANGOS_MECANICA.avanceGrados[1]);
    expect(r.recortes.get('k1')).toMatch(/compresión/i);
  });
});
