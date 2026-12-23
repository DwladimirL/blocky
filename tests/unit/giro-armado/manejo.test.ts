// D-150 al manejar: el ángulo de un motor armado a mano sale de las rpm de la telemetría, con camino a las ruedas o sin él, y no suma cuerpos ni uniones a la física.
// Lo que pasa cuando se le suelta una pieza (D-116).
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { planTren } from '../../../src/fisica/tren-motriz';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { carroArmado, carroSinMotor, conMotor, conTanqueDe, correr, PASO_S, vehiculoGrande } from '../hoja-armado/ayudas';
import { escenaMuda } from '../repeticion/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';
import { carroChico, carroConCamino, def, golpear } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Cuerpos, uniones y formas de colisión que crea la física para manejar `g`. */
function enLaFisica(g: GrafoVehiculo): number[] {
  const s = new SimulacionVehiculo(g, def, SUELO_CON_RAMPA);
  const { mundo } = s as unknown as { mundo: Record<'bodies' | 'impulseJoints' | 'colliders', { len: () => number }> };
  const r = [mundo.bodies.len(), mundo.impulseJoints.len(), mundo.colliders.len()];
  s.liberar();
  return r;
}

describe('el ángulo y las rpm', () => {
  it.each([
    ['sin camino', () => carroChico(), 2],
    ['«Mi primer motor», sin camino', () => carroArmado(), 10],
    ['con caja y ejes a las ruedas', () => carroConCamino(), 10],
  ] as const)('%s: en 30 s, a lo más 1° de diferencia por vuelta con la telemetría', (nombre, hacer, vueltas) => {
    const g = hacer();
    const antes = JSON.stringify(g);
    let suma: number | null = null;
    let inicio = 0;
    let peor = 0;
    const r = correr(g, 30, {
      buscar: def,
      // El acelerador va y viene: el giro cambia todo el tiempo.
      cadaPaso: (s, i) => {
        const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
        a.ejes.acelerar = i % 400 < 300 ? 1 : 0;
        s.fijarAcciones(a);
        const m = s.motoresArmados[0]!;
        // Por debajo de 1 rpm el motor se da por parado.
        if (s.telemetria.rpmMotor! >= 1) expect(m.rpm).toBeCloseTo(s.telemetria.rpmMotor!, 6);
        if (suma === null) [suma, inicio] = [0, m.anguloGrados];
        else suma += s.telemetria.rpmMotor! * 6 * PASO_S;
        peor = Math.max(peor, Math.abs(m.anguloGrados - inicio - suma) / Math.max(1, Math.abs(suma) / 360));
      },
    });
    const m = r.sesion.motoresArmados[0]!;
    console.log(`[giro-armado] manejo, ${nombre}: ${(suma! / 360).toFixed(0)} vueltas · ${m.rpm.toFixed(0)} rpm a ${r.kmh.toFixed(1)} km/h · peor diferencia ${peor.toExponential(1)}° por vuelta`);
    expect(suma! / 360).toBeGreaterThan(vueltas);
    expect(peor).toBeLessThanOrEqual(1);
    expect(m).toMatchObject({ porFormula: true, tope: null, roto: false });
    expect(JSON.stringify(g)).toBe(antes);
    r.sesion.salir();
  });

  it('con camino gira lo que las ruedas por lo que multiplica la caja', () => {
    const g = carroConCamino();
    const [m] = planTren(g, def).motores;
    expect(m!.ramas.map((x) => x.rueda).sort()).toEqual(['r3', 'r4']);
    expect(m!.ramas[0]!.ganancia).toBeGreaterThan(1);
    const r = correr(g, 6, { buscar: def });
    const ruedas = (r.sesion.sim as unknown as { ruedas: { uid: string; omega: number }[] }).ruedas.filter((x) => ['r3', 'r4'].includes(x.uid));
    const media = ruedas.reduce((s, x) => s + Math.abs(x.omega), 0) / 2;
    expect(r.sesion.motoresArmados[0]!.rpm).toBeCloseTo(((media * 60) / (2 * Math.PI)) * m!.ramas[0]!.ganancia, 0);
    r.sesion.salir();
  });

  it('parado, 0 rpm y quieto; sin combustible, igual, y con el tanque que se vacía se para aunque el carro siga rodando', () => {
    const frenar = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    frenar.botones.frenar = true;
    const parado = correr(carroChico(), 4, { buscar: def, cadaPaso: (s) => s.fijarAcciones(frenar) });
    expect(parado.sesion.motoresArmados[0]).toMatchObject({ rpm: 0, gira: false });
    parado.sesion.salir();

    for (const caso of ['sin-tanque', 'sin-cable'] as const) {
      const r = correr(carroArmado(caso), 3, { buscar: def });
      const inicio = r.sesion.motoresArmados[0]!;
      expect(inicio).toMatchObject({ rpm: 0, gira: false });
      expect(r.sesion.telemetria.rpmMotor).toBe(0);
      r.sesion.salir();
    }

    let giro = 0;
    const seco = correr(carroArmado(), 12, { buscar: conTanqueDe(0.005), cadaPaso: (s) => (giro = Math.max(giro, s.motoresArmados[0]!.rpm)) });
    expect(giro).toBeGreaterThan(20);
    expect(seco.sesion.balanceCombustible.litrosTotal).toBeCloseTo(0, 9);
    expect(seco.sesion.motoresArmados[0]).toMatchObject({ rpm: 0, gira: false });
    seco.sesion.salir();
  });
});

it('no suma nada a la física: los mismos cuerpos, uniones y formas de colisión que antes de D-150', () => {
  // Medidos en cc23b7e, antes de este cambio.
  expect(enLaFisica(carroArmado())).toEqual([5, 0, 22]);
  expect(enLaFisica(carroChico())).toEqual([5, 0, 21]);
  // Las cuatro ruedas, cada una en su cuerpo: antes los uid repetidos de la ayuda las dejaban pegadas al chasis.
  expect(enLaFisica(vehiculoGrande())).toEqual([5, 0, 104]);
});

describe('una pieza que se suelta', () => {
  // Uno a cada lado, sin tocarse: lo que se suelta de uno no golpea al otro.
  const dosMotores = () => conMotor(conMotor(carroSinMotor(), conVolante(motorAMano()), 'a', [1, 0.5, 0]), motorAMano(), 'z', [-1, 0.5, 0]);
  const sesion = (g: GrafoVehiculo) => {
    const s = new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    return s;
  };
  const avanzar = (s: SesionPrueba, pasos: number) => {
    for (let i = 0; i < pasos; i++) s.avanzar(PASO_S);
  };
  const estado = (s: SesionPrueba, uid: string) => s.motoresArmados.find((m) => m.uid === uid)!;

  it.each(['ac1', 'ad1', 'ap1', 'am1', 'ak1'])('%s: ese motor se para, queda en su última pose y ya no gasta; el otro sigue', (uid) => {
    const s = sesion(dosMotores());
    avanzar(s, 120);
    expect(estado(s, 'am1').gira).toBe(true);
    golpear(s, uid);
    avanzar(s, 1);
    expect(s.sim.cortesDeLaPrueba.length).toBeGreaterThan(0);
    const roto = estado(s, 'am1');
    expect(roto).toMatchObject({ roto: true, rpm: 0, gira: false });
    const [otro, litros] = [estado(s, 'zm1').anguloGrados, { ...s.balanceCombustible.litros }];
    avanzar(s, 120);
    expect(estado(s, 'am1')).toEqual(roto);
    expect(estado(s, 'zm1')).toMatchObject({ roto: false, gira: true });
    expect(estado(s, 'zm1').anguloGrados).toBeGreaterThan(otro + 20);
    expect(s.balanceCombustible.litros.at1).toBe(litros.at1);
    expect(s.balanceCombustible.litros.zt1!).toBeLessThan(litros.zt1!);
    s.salir();
  });

  it('el volante: el motor sigue', () => {
    const s = sesion(dosMotores());
    avanzar(s, 120);
    golpear(s, 'av1');
    avanzar(s, 60);
    expect(s.sim.cortesDeLaPrueba.flatMap((c) => c.cuelga)).toContain('av1');
    expect(estado(s, 'am1')).toMatchObject({ roto: false, gira: true });
    s.salir();
  });

  it('con el único motor roto el carro ya no empuja; Reiniciar lo deja sano', () => {
    const s = sesion(carroChico());
    avanzar(s, 60);
    golpear(s, 'ad1');
    avanzar(s, 30);
    const v = s.telemetria.velocidadKmh;
    avanzar(s, 240);
    expect(s.telemetria.velocidadKmh).toBeLessThan(v + 0.5);
    expect(s.telemetria.rpmMotor).toBe(0);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    s.fijarAcciones(a);
    const b = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    b.ejes.acelerar = 1;
    s.fijarAcciones(b);
    avanzar(s, 120);
    expect(s.motoresArmados[0]).toMatchObject({ roto: false, gira: true });
    s.salir();
  });
});
