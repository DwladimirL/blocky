// Criterio 16 de F6 (blando): tiempo por paso del banco con el motor de 4 cilindros animado (física + dinamómetro + poses + el motor en corte) y con el reloj, en Node.
// Meta sin medir en el aparato: menos de 1 ms por paso. Aquí solo se comprueba un tope holgado (Node en CI varía) y se imprimen las cifras para la entrega.
import { beforeAll, describe, expect, it } from 'vitest';
import { Color } from 'three';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { primerReloj } from '../../../src/editor/ejemplos-mecanismos';
import { motorEnBanco } from '../../../src/editor/motor';
import { MotorCorte } from '../../../src/render/motor-corte';
import { BancoMotor, DT, def, iniciarRapier } from './ayudas';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { BANCO } from '../../../src/mundo/escenarios';
import { accionesVacias } from '../../../src/contratos/entrada';
import { generarOrdenes } from '../../../src/manejo/ordenes';

beforeAll(async () => {
  await iniciarRapier();
});

const PASOS = 600;

describe('costo por paso en el banco (criterio 16)', () => {
  it('motor de 4 cilindros animado con el dinamómetro barriendo', () => {
    const b = new BancoMotor(motorEnBanco());
    const col = new Color('#fff');
    const corte = new MotorCorte(MOTOR_4_CON_MECANICA_EJEMPLO, { piston: col, biela: col, ciguenal: col, munon: col, chispa: col, detonaLeve: col, detonaFuerte: col });
    b.mando.fijarFreno('barrido');
    b.correr(60, 0);
    const t0 = performance.now();
    for (let i = 0; i < PASOS; i++) {
      b.correr(1, 0);
      const m = b.sim.motoresBanco()[0]!;
      corte.actualizar({ anguloGrados: b.mando.dibujar(m.anguloGrados, m.rpm, DT), seccion: 'todo', cilindro: 0, detonacion: 'ninguna' });
    }
    const ms = (performance.now() - t0) / PASOS;
    console.log(`criterio 16 · motor 4 cil. animado + dinamómetro: ${ms.toFixed(3)} ms por paso (${PASOS} pasos, Node)`);
    expect(ms).toBeLessThan(20);
  });

  it('«Mi primer reloj» en el banco', () => {
    const g = primerReloj(def);
    const sim = new SimulacionVehiculo(g, def, BANCO);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    const reparto = { fracciones: {}, faltanteW: 0 } as unknown as Parameters<SimulacionVehiculo['avanzar']>[1];
    for (let i = 0; i < 60; i++) sim.avanzar(generarOrdenes(a, g, def, i), reparto);
    const t0 = performance.now();
    let r = sim.avanzar(generarOrdenes(a, g, def, 0), reparto);
    for (let i = 0; i < PASOS; i++) r = sim.avanzar(generarOrdenes(a, g, def, i), reparto);
    const ms = (performance.now() - t0) / PASOS;
    console.log(`criterio 16 · reloj en el banco: ${ms.toFixed(3)} ms por paso (${PASOS} pasos, Node); período ${r.telemetria.escapesBanco?.[0]?.periodoS.toFixed(3)} s`);
    expect(r.telemetria.escapesBanco?.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(20);
  });
});
