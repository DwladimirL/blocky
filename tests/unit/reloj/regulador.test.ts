// BL-T6-RELOJ · el escape en la física (D-50, D-64), aislado: un disco que gira sobre Z en una bisagra de Rapier, regulado por `Acoples` con un escape.
// Avanza un diente por período (360° ÷ dientes cada T = 2π·√(L/g)); con más carga de la que sostiene se para, no se pone al día y no se rompe.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { periodoPenduloS } from '../../../src/contratos/catalogo';
import { Acoples, type EntradaEscape } from '../../../src/fisica/acoples';
import { iniciarRapier } from '../actuadores/ayudas';

const DT = 1 / 60;

/** Un mundo sin gravedad con un soporte fijo y un disco de 0,1 m de radio en una bisagra sobre Z, regulado por un escape. */
function banco(escape: { largoPenduloM: number; dientes: number; parMaxNm?: number }) {
  const mundo = new RAPIER.World(new RAPIER.Vector3(0, 0, 0));
  mundo.timestep = DT;
  const soporte = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const disco = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0));
  mundo.createCollider(RAPIER.ColliderDesc.cylinder(0.05, 0.1).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }).setDensity(7850), disco);
  mundo.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), soporte, disco, true);
  const entrada: EntradaEscape = {
    uid: 'x1',
    eje: { cuerpo: disco, otro: soporte, eje: new Vector3(0, 0, 1), ancla: new Vector3(), desliza: false },
    largoPenduloM: escape.largoPenduloM,
    dientes: escape.dientes,
    parMaxNm: escape.parMaxNm ?? 20,
  };
  const acoples = new Acoples([], [entrada]);
  /** Corre `s` segundos con un par de carga en contra del giro (N·m) y una gravedad para el péndulo. */
  const correr = (s: number, cargaNm = 0, g?: number) => {
    for (let i = 0; i < Math.round(s / DT); i++) {
      if (cargaNm) disco.applyTorqueImpulse(new RAPIER.Vector3(0, 0, -cargaNm * DT), true);
      acoples.aplicar(DT, g);
      mundo.step();
    }
    return acoples.estadosEscapes()[0]!;
  };
  return { acoples, correr, liberar: () => mundo.free() };
}

beforeAll(async () => {
  await iniciarRapier();
});

describe('el escape regula su eje (aislado)', () => {
  it('avanza un diente por período: 0,994 m y 30 dientes, una vuelta por minuto; en 10 minutos, 300 dientes', () => {
    const b = banco({ largoPenduloM: 0.994, dientes: 30 });
    const e = b.correr(600);
    const T = periodoPenduloS(0.994);
    const esperado = (600 / T) * ((2 * Math.PI) / 30);
    console.log(`[BL-T6-RELOJ] escape aislado, 600 s: ${(e.pos / (2 * Math.PI)).toFixed(5)} vueltas (teórico ${(esperado / (2 * Math.PI)).toFixed(5)}), T ${T.toFixed(5)} s`);
    expect(Math.abs(e.pos - esperado) / esperado).toBeLessThan(1e-3);
    expect(b.acoples.escapesBanco()).toEqual([{ uid: 'x1', periodoS: T, dientesAvanzados: 299 }]);
    expect(e.parado).toBe(false);
    b.liberar();
  });

  it.each([
    [0.25, 15],
    [0.5, 20],
    [2, 60],
  ])('péndulo de %s m y %s dientes: 360° ÷ dientes cada T', (L, n) => {
    const b = banco({ largoPenduloM: L, dientes: n });
    const T = periodoPenduloS(L);
    const s = 20 * T;
    const e = b.correr(s);
    expect(e.periodoS).toBeCloseTo(T, 12);
    const dientes = e.pos / ((2 * Math.PI) / n);
    expect(Math.abs(dientes - 20)).toBeLessThan(0.02 * 20);
    b.liberar();
  });

  it('un péndulo más largo va más lento: ×4 el largo, la mitad de dientes en el mismo tiempo', () => {
    const corto = banco({ largoPenduloM: 0.25, dientes: 30 });
    const largo = banco({ largoPenduloM: 1, dientes: 30 });
    const a = corto.correr(60).pos;
    const b = largo.correr(60).pos;
    expect(a / b).toBeCloseTo(2, 2);
    corto.liberar();
    largo.liberar();
  });

  it('el período sale de la gravedad del escenario: con la de la Luna (1,62 m/s²), más lento', () => {
    const b = banco({ largoPenduloM: 0.994, dientes: 30 });
    const e = b.correr(60, 0, 1.62);
    expect(e.periodoS).toBeCloseTo(periodoPenduloS(0.994, 1.62), 9);
    expect(e.pos / (2 * Math.PI)).toBeCloseTo(60 / (30 * periodoPenduloS(0.994, 1.62)), 2);
    b.liberar();
  });

  it('con más carga a favor de la que sostiene, las paletas lo frenan: no se adelanta', () => {
    const b = banco({ largoPenduloM: 0.994, dientes: 30, parMaxNm: 2 });
    const e = b.correr(30, -10);
    expect(e.pos / (2 * Math.PI)).toBeCloseTo(30 / 60, 2);
    b.liberar();
  });

  it('con más carga de la que sostiene se para y no se rompe; al quitarla sigue al mismo paso, sin ponerse al día', () => {
    const b = banco({ largoPenduloM: 0.994, dientes: 30, parMaxNm: 2 });
    const libre = b.correr(10, 1).pos;
    expect(libre / (2 * Math.PI)).toBeCloseTo(10 / 60, 2);
    // 5 N·m en contra con un escape de 2 N·m: no avanza, y las paletas no lo dejan retroceder más de una décima de diente; queda marcado como parado.
    const e = b.correr(20, 5);
    expect(e.parado).toBe(true);
    expect(e.pos).toBeLessThanOrEqual(libre + 1e-6);
    expect(libre - e.pos).toBeLessThan(0.1 * ((2 * Math.PI) / 30) + 1e-3);
    expect(Number.isFinite(e.pos)).toBe(true);
    const dientesParado = b.acoples.escapesBanco()[0]!.dientesAvanzados;
    // Sin carga: vuelve a 1 vuelta por minuto desde donde quedó; los 20 s perdidos no se recuperan.
    const antes = b.correr(1).pos;
    const despues = b.correr(30).pos;
    expect((despues - antes) / (2 * Math.PI)).toBeCloseTo(30 / 60, 2);
    expect(b.correr(0).parado).toBe(false);
    // Como mucho medio diente de más (la holgura con la que espera al eje); sin la espera, 20 s serían 10 dientes.
    expect(despues / (2 * Math.PI)).toBeLessThan((10 + 1 + 30) / 60 + 0.5 / 30 + 1e-3);
    expect(b.acoples.escapesBanco()[0]!.dientesAvanzados).toBeLessThanOrEqual(dientesParado + 16);
    b.liberar();
  });
});
