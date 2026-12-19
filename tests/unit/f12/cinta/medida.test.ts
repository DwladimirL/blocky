// F12 (BL-T12-CINTA, D-109): la medida de la cinta en Rapier sin pantalla. Cinta de 4 m a 1 m/s, μ 0,5, cajas de 0,1 a 1 000 kg, 3 s.
// Pasa si cada masa llega a la velocidad de la lona ± 5 % antes de 1,5 s, nunca acelera más de μ·g + 5 %, la diferencia con la lona cambia de signo como mucho
// una vez y el desvío lateral queda bajo 1 cm. Se repite a −1 m/s y con dos cajas apiladas.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { CintasFisica } from '../../../../src/fisica/cinta';
import { PASO_FISICA_S } from '../../../../src/fisica/constantes';

beforeAll(async () => {
  await RAPIER.init();
});

const G = 9.81;
const MU = 0.5;
const LADO_CAJA_M = 0.4;
const ALTO_CINTA_M = 0.2;
const MASAS_KG = [0.1, 1, 10, 100, 1000];

interface Medida {
  llegaS: number | null;
  aceleracionMax: number;
  cambiosDeSigno: number;
  desvioLateralM: number;
  vFinal: number;
  vArribaFinal?: number;
  llegaArribaS?: number | null;
}

function medir(masaKg: number, velocidadMs: number, apiladas = false, tS = 3): Medida {
  const mundo = new RAPIER.World({ x: 0, y: -G, z: 0 });
  mundo.timestep = PASO_FISICA_S;
  const cintas = new CintasFisica(mundo);
  const base = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, ALTO_CINTA_M / 2, 0));
  const col = mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, ALTO_CINTA_M / 2, 2).setFriction(MU), base);
  cintas.agregar('c', col, velocidadMs, MU);
  const zInicio = velocidadMs > 0 ? -1.6 : 1.6;
  const h = LADO_CAJA_M / 2;
  const caja = (y: number) => {
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, y, zInicio));
    mundo.createCollider(RAPIER.ColliderDesc.cuboid(h, h, h).setMass(masaKg).setFriction(MU), b);
    return b;
  };
  const abajo = caja(ALTO_CINTA_M + h);
  const arriba = apiladas ? caja(ALTO_CINTA_M + 3 * h) : null;
  const pasos = Math.round(tS / PASO_FISICA_S);
  let llegaS: number | null = null;
  let llegaArribaS: number | null = null;
  let aceleracionMax = 0;
  let cambiosDeSigno = 0;
  let signo = 0;
  let desvio = 0;
  let vAnterior = 0;
  const llego = (v: number) => Math.abs(v - velocidadMs) <= 0.05 * Math.abs(velocidadMs);
  for (let i = 1; i <= pasos; i++) {
    cintas.antesDelPaso();
    mundo.step();
    const t = i * PASO_FISICA_S;
    // Se mide al final de cada paso: el impulso de la lona ya repartido por el paso.
    const v = abajo.linvel().z;
    aceleracionMax = Math.max(aceleracionMax, Math.abs(v - vAnterior) / PASO_FISICA_S);
    vAnterior = v;
    const d = v - velocidadMs;
    const s = Math.abs(d) <= 1e-3 ? 0 : Math.sign(d);
    if (s !== 0) {
      if (signo !== 0 && s !== signo) cambiosDeSigno++;
      signo = s;
    }
    if (llegaS === null && llego(v)) llegaS = t;
    if (arriba && llegaArribaS === null && llego(arriba.linvel().z)) llegaArribaS = t;
    desvio = Math.max(desvio, Math.abs(abajo.translation().x), arriba ? Math.abs(arriba.translation().x) : 0);
  }
  const r: Medida = { llegaS, aceleracionMax, cambiosDeSigno, desvioLateralM: desvio, vFinal: abajo.linvel().z };
  if (arriba) (r.vArribaFinal = arriba.linvel().z), (r.llegaArribaS = llegaArribaS);
  mundo.free();
  return r;
}

function comprobar(m: Medida, velocidadMs: number): void {
  expect(m.llegaS).not.toBeNull();
  expect(m.llegaS!).toBeLessThan(1.5);
  expect(m.aceleracionMax).toBeLessThanOrEqual(MU * G * 1.05);
  expect(m.cambiosDeSigno).toBeLessThanOrEqual(1);
  expect(m.desvioLateralM).toBeLessThan(0.01);
  expect(Math.abs(m.vFinal - velocidadMs)).toBeLessThanOrEqual(0.05 * Math.abs(velocidadMs));
}

describe('D-109: cinta de 4 m, μ 0,5, 3 s', () => {
  for (const v of [1, -1]) {
    for (const masa of MASAS_KG) {
      it(`caja de ${masa} kg a ${v} m/s llega, no acelera de más, no oscila ni se desvía`, () => {
        comprobar(medir(masa, v), v);
      });
    }
    for (const masa of [1, 100]) {
      it(`dos cajas apiladas de ${masa} kg a ${v} m/s: las dos van con la lona`, () => {
        const m = medir(masa, v, true);
        comprobar(m, v);
        expect(m.llegaArribaS).not.toBeNull();
        expect(m.llegaArribaS!).toBeLessThan(1.5);
        expect(Math.abs(m.vArribaFinal! - v)).toBeLessThanOrEqual(0.05);
      });
    }
  }

  it('el tiempo en llegar es el de μ·g: 1 m/s ÷ (0,5 · 9,81 m/s²) ≈ 0,20 s, igual en 0,1 y 1 000 kg', () => {
    const liviana = medir(0.1, 1);
    const pesada = medir(1000, 1);
    expect(liviana.llegaS!).toBeGreaterThan(0.12);
    expect(Math.abs(liviana.llegaS! - pesada.llegaS!)).toBeLessThan(0.05);
  });
});
