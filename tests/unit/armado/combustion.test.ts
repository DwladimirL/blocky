// F6 tanda 3 (D-63): la combustión sobre el pistón según el ángulo del cigüeñal (encendido con su avance), el arranque, el combustible y dónde está activa.
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { brazoPistonM, CombustionArmada, parMedioPorNewton, perfilPresion, PICO_PRESION_GRADOS, RPM_ARRANQUE } from '../../../src/fisica/combustion';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { def } from './ayudas';

const r = 0.05;
const L = 0.2;

describe('perfil de la combustión', () => {
  it('enciende con el avance antes del punto muerto superior, llega al máximo a 12° y baja con la expansión; nada fuera del tiempo de explosión', () => {
    expect(perfilPresion(-20, 15, 10, r, L)).toBe(0);
    expect(perfilPresion(-15, 15, 10, r, L)).toBe(0);
    expect(perfilPresion(-5, 15, 10, r, L)).toBeGreaterThan(0);
    expect(perfilPresion(PICO_PRESION_GRADOS, 15, 10, r, L)).toBeCloseTo(1, 6);
    expect(perfilPresion(90, 15, 10, r, L)).toBeLessThan(perfilPresion(40, 15, 10, r, L));
    expect(perfilPresion(200, 15, 10, r, L)).toBe(0);
    expect(perfilPresion(400, 15, 10, r, L)).toBe(0); // la vuelta de admisión y escape
    // Con más avance enciende antes.
    expect(perfilPresion(-25, 30, 10, r, L)).toBeGreaterThan(0);
  });

  it('el brazo de la biela-manivela es 0 en los puntos muertos y ≈ r a media carrera', () => {
    expect(brazoPistonM(r, L, 0)).toBeCloseTo(0, 9);
    expect(brazoPistonM(r, L, Math.PI)).toBeCloseTo(0, 9);
    expect(brazoPistonM(r, L, Math.PI / 2)).toBeCloseTo(r, 6);
    expect(parMedioPorNewton(15, 10, r, L)).toBeGreaterThan(0);
  });
});

/** Un paso suelto, con el cigüeñal a `grados` y girando a `rpm`. */
function unPaso(c: CombustionArmada, grados: number, rpm: number, acelerador = 1) {
  const n = new Vector3(1, 0, 0);
  const quieto = { posicion: new Vector3(), rotacion: new Quaternion(), velAngular: new Vector3() };
  const q = new Quaternion().setFromAxisAngle(n, (grados * Math.PI) / 180);
  return c.paso(1 / 60, (p) => (p === 'c1' ? { posicion: new Vector3(), rotacion: q, velAngular: n.clone().multiplyScalar((rpm * 2 * Math.PI) / 60) } : quieto), () => acelerador);
}

describe('CombustionArmada', () => {
  const g = primerMotor();
  const motores = motoresArmados(g, def);

  it('girando despacio empuja el pistón hacia el cigüeñal en el tiempo de explosión, con la reacción en la bancada', () => {
    const c = new CombustionArmada(g, def, motores);
    unPaso(c, 0, 150); // arranca el ciclo en el punto muerto superior
    const e = unPaso(c, 30, 150);
    const piston = e.find((x) => x.pieza === 'p1')!;
    expect(piston.fuerza![1]).toBeLessThan(0); // hacia abajo: hacia el cigüeñal
    const bancada = e.find((x) => x.pieza === 'b1' && x.fuerza)!;
    expect(bancada.fuerza![1]).toBeCloseTo(-piston.fuerza![1], 6);
  });

  it('girando rápido (más de 20° por paso) el empuje va como par medio sobre el cigüeñal', () => {
    const c = new CombustionArmada(g, def, motores);
    const e = unPaso(c, 0, 250);
    const par = e.find((x) => x.pieza === 'c1' && x.par)!;
    expect(par.par![0]).toBeGreaterThan(0);
    expect(c.lecturas()[0]!.parNm).toBeGreaterThan(0);
  });

  it('el motor de arranque empuja hasta RPM_ARRANQUE; desde el tope se corta el encendido', () => {
    const c = new CombustionArmada(g, def, motores, { activa: true, rpmTope: 300 });
    unPaso(c, 0, 0);
    expect(c.lecturas()[0]!.arranque).toBe(true);
    unPaso(c, 0, RPM_ARRANQUE + 50);
    expect(c.lecturas()[0]!.arranque).toBe(false);
    expect(unPaso(c, 0, 350)).toEqual([]);
  });

  it('sin acelerador o sin combustible no empuja; gasta el tanque mientras gira', () => {
    const c = new CombustionArmada(g, def, motores);
    expect(unPaso(c, 0, 250, 0)).toEqual([]);
    const sin = primerMotor({ sinTanque: true });
    const cs = new CombustionArmada(sin, def, motoresArmados(sin, def));
    expect(unPaso(cs, 0, 250)).toEqual([]);
    const antes = c.lecturas()[0]!.litros;
    for (let i = 0; i < 60; i++) unPaso(c, i * 6, 250);
    expect(c.lecturas()[0]!.litros).toBeLessThan(antes);
  });

  it('inactiva (fuera del banco sin «Mecanismos en vivo», D-47) no hace nada: en el vehículo el motor cuenta solo con sus cifras', () => {
    const c = new CombustionArmada(g, def, motores, { activa: false });
    expect(unPaso(c, 30, 150)).toEqual([]);
    expect(c.lecturas()).toEqual([]);
    expect(motores[0]!.configuracion.cilindros).toHaveLength(1);
  });
});
