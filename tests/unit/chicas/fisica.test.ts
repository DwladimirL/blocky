// F17 (BL-T17-KIT): las piezas chicas en la física real, con la medida elegida y no con la de fábrica.
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FormaCollider } from '../../../src/contratos/catalogo';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { MOTOR_CHICO_EJEMPLO, UIDS_MOTOR_CHICO as U } from '../../../src/contratos/ejemplos/motor-chico';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { escenaMuda } from '../repeticion/ayudas';
import { con, def, pz } from './ayudas';

type Forma = { halfHeight(): number; radius(): number; roundRadius(): number };
/** Una prueba en marcha con las manos fuera de los mandos. */
const probar = (g: GrafoVehiculo) => {
  const s = new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, {});
  s.fijarAcciones(accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 0));
  return s;
};
/** La altura sobre el suelo de un punto del vehículo (en su marco de armado). */
const alto = (s: SesionPrueba, punto: [number, number, number]) => {
  const p = s.sim.poseInterpolada(0, 1)!;
  return new Vector3(...punto).applyQuaternion(p.rotacion).add(p.posicion).y;
};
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
    const antes = alto(s, [0, 0.2, 0]);
    for (let i = 0; i < 180; i++) s.avanzar(1 / 60);
    // Acostado o de canto, según ruede: su centro queda a su radio o a medio alto, nunca dentro del suelo.
    const y = alto(s, [0, 0.2, 0]);
    expect(y).toBeLessThan(antes - 0.02);
    expect(Math.min(Math.abs(y - c.radio), Math.abs(y - c.alto / 2))).toBeLessThan(0.004);
    s.salir();
  });
});

describe('una viga con la medida elegida', () => {
  it.each([[50, 0.169], [200, 0.675], [400, 1.35]])('de %i mm mide y pesa eso en la física, cae y queda apoyada en su cara', (largo, kg) => {
    const s = probar(con(pz('v', 'viga-chica', [0, 0.6, 0], [0, 0, 0], { medidas: { largo } })));
    const c = (s.sim as unknown as { cuerpos: { colliders: { halfExtents(): { x: number } }[]; cuerpo: { mass(): number } }[] }).cuerpos[0]!;
    expect(c.colliders[0]!.halfExtents().x * 2).toBeCloseTo(largo / 1000, 3);
    expect(c.cuerpo.mass()).toBeCloseTo(kg, 2);
    const antes = alto(s, [0, 0.6, 0]);
    for (let i = 0; i < 180; i++) s.avanzar(1 / 60);
    const y = alto(s, [0, 0.6, 0]);
    expect(y).toBeLessThan(antes - 0.02);
    // Sobre el canto de 50 mm o volcada sobre la cara de 25.
    expect(Math.min(Math.abs(y - 0.025), Math.abs(y - 0.0125))).toBeLessThan(0.004);
    s.salir();
  });

  it('parada sobre su punta, choca con el suelo a la mitad del largo elegido, no del de fábrica', () => {
    const chocaA = (medidas?: { largo: number }) => {
      const s = probar(con(pz('v', 'viga-chica', [0, 1, 0], [0, 0, 90], medidas ? { medidas } : {})));
      let bajo = Infinity;
      // Medio segundo: llega al suelo y todavía no se vuelca.
      for (let i = 0; i < 30; i++) {
        s.avanzar(1 / 60);
        bajo = Math.min(bajo, alto(s, [0, 1, 0]));
      }
      s.salir();
      return bajo;
    };
    expect(Math.abs(chocaA({ largo: 400 }) - 0.2)).toBeLessThan(0.01);
    expect(Math.abs(chocaA({ largo: 100 }) - 0.05)).toBeLessThan(0.01);
    expect(Math.abs(chocaA() - 0.1)).toBeLessThan(0.01);
  });
});
