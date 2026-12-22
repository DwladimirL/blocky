// F17 (BL-T17-KIT): las piezas chicas en la física real, con la medida elegida y no con la de fábrica.
import { beforeAll, describe, expect, it } from 'vitest';
import type { FormaCollider } from '../../../src/contratos/catalogo';
import { CATALOGO_F13 } from '../../../src/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { MOTOR_CHICO_EJEMPLO, UIDS_MOTOR_CHICO as U } from '../../../src/contratos/ejemplos/motor-chico';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { escenaMuda } from '../repeticion/ayudas';
import { con, def, pz } from './ayudas';

type Forma = { halfHeight(): number; radius(): number; roundRadius(): number };
const probar = (g: GrafoVehiculo) => new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, {});
const forma = (s: SesionPrueba, cuerpo = 0) => (s.sim as unknown as { cuerpos: { colliders: Forma[] }[] }).cuerpos[cuerpo]!.colliders[0]!;

beforeAll(async () => {
  await iniciarRapier();
});

describe('el choque de los cilindros', () => {
  it('los de las piezas de antes tienen los mismos números: canto de 30 mm', () => {
    let vistos = 0;
    for (const d of CATALOGO_F13.piezas) {
      if (d.collider.tipo !== 'cilindro' || d.segunMedidas || d.categoria.startsWith('rueda') || Math.min(d.collider.radio, d.collider.alto / 2) < 0.03) continue;
      const s = probar(con(pz('p', d.id, [0, 1, 0])));
      const f = forma(s);
      expect(f.roundRadius(), d.id).toBeCloseTo(0.03, 6);
      expect(f.halfHeight(), d.id).toBeCloseTo(d.collider.alto / 2 - 0.03, 6);
      expect(f.radius(), d.id).toBeCloseTo(d.collider.radio - 0.03, 6);
      s.salir();
      vistos++;
    }
    expect(vistos).toBeGreaterThan(5);
  });

  it('uno chico mide lo que su pieza y se apoya en el suelo por su redondo', () => {
    const piston = MOTOR_CHICO_EJEMPLO.piezas.find((p) => p.uid === U.piston)!.tipo;
    const c = def(piston)!.collider as Extract<FormaCollider, { tipo: 'cilindro' }>;
    const s = probar(con(pz('p', piston, [0, 0.2, 0], [0, 0, 90])));
    const f = forma(s);
    expect(f.radius()).toBeGreaterThan(0);
    expect(f.halfHeight()).toBeGreaterThan(0);
    expect(f.radius() + f.roundRadius()).toBeCloseTo(c.radio, 6);
    expect(f.halfHeight() + f.roundRadius()).toBeCloseTo(c.alto / 2, 6);
    const antes = s.sim.poseInterpolada(0, 1)!.posicion.y;
    for (let i = 0; i < 120; i++) s.avanzar(1 / 60);
    const y = s.sim.poseInterpolada(0, 1)!.posicion.y;
    expect(Number.isFinite(y)).toBe(true);
    expect(y).toBeLessThanOrEqual(antes);
    s.salir();
  });
});
