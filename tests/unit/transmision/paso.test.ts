// El paso de la transmisión armada (F19, D-172, D-176): contra las fórmulas de F21 y contra `TrenDosRuedas`, sin la física.
import { describe, expect, it } from 'vitest';
import type { TipoDiferencial } from '../../../src/contratos/transmision';
import { NEUTRO, PASOS_TRANSMISION, REVERSA } from '../../../src/contratos/transmision';
import { camino, diametroConvertidorMm, parEmbragueNm } from '../../../src/taller-motores/transmision';
import { semiejesNmRad, TrenDosRuedas } from '../../../src/taller-motores/tren-motriz';
import { arbolesDeGiro, medidasDeTransmision, TransmisionArmada } from '../../../src/transmision';
import { carro, convertidor, def, DT, manejar, MOTOR_GASOLINA, transmisionDe, U, type Ajustes } from './ayudas';

const RPM = 30 / Math.PI;
const configDe = (a: Ajustes = {}) => medidasDeTransmision(arbolesDeGiro(carro(a), def)[0]!, carro(a), def).get(U.caja)!;

/** El suelo pasa siempre a la misma velocidad, como en un banco de rodillos. */
function enRodillos(t: TransmisionArmada, velMs: number, segundos: number, o: { gas?: number; marcha: number; agarre?: number; inerciaKgM2?: number }) {
  let r!: ReturnType<TransmisionArmada['paso']>;
  for (let i = 0; i < segundos / DT; i++)
    r = t.paso({ dtS: DT, gas: o.gas ?? 1, marcha: { modo: 'manual', pedida: o.marcha }, ruedas: t.arbol.ruedas.map((pieza) => ({ pieza, sueloMs: velMs, radioM: 0.3, inerciaKgM2: o.inerciaKgM2 ?? 0.9, cargaN: 1e5, agarreMu: o.agarre ?? 1, frenoNm: 0 })) });
  return r;
}

describe('la fuerza en marcha estable', () => {
  for (const [nombre, motor] of [['eléctrico', undefined], ['de gasolina', MOTOR_GASOLINA]] as const)
    it(`con motor ${nombre}, par y vueltas son los de \`camino\` en todas las marchas, a ±2 %`, () => {
      const base = transmisionDe(carro(), motor);
      const c = configDe();
      for (let m = 1; m <= base.marchas.length; m++) {
        const t = transmisionDe(carro(), motor);
        const rel = c.marchas[m - 1]! * c.relacionFinal;
        const rpm = 0.7 * t.giro.motor.rpmCorte;
        // Entra con el motor cerca de esas vueltas: el suelo ya va a su velocidad.
        const r = enRodillos(t, (rpm / RPM / rel) * 0.3, 4, { marcha: m });
        const debe = camino(c, t.parMotorNm, t.giro.rpm, m);
        const par = r.ruedas.reduce((s, x) => s + x.parNm, 0);
        expect(t.marchaPuesta).toBe(m);
        expect(Math.abs(par / debe.parRuedasNm - 1), `par en ${m}`).toBeLessThan(0.02);
        for (const x of r.ruedas) expect(Math.abs(x.rpm / debe.rpmRuedas - 1), `vueltas en ${m}`).toBeLessThan(0.02);
        expect(Math.abs(r.telemetria.rpmCardan! / debe.rpmCardan - 1)).toBeLessThan(0.02);
      }
    });

  it('acelerando, lo que falta en las ruedas es lo que se lleva girar el motor y las llantas', () => {
    const t = transmisionDe(carro(), MOTOR_GASOLINA);
    const c = configDe();
    const rel = c.marchas[1]! * c.relacionFinal;
    let antes = 0;
    let peor = 0;
    let vistas = 0;
    manejar(t, 6, {
      mu: 3,
      marcha: () => 2,
      cada: (p, _v, s) => {
        const w = t.giro.w;
        const acelera = (w - antes) / DT;
        antes = w;
        if (s < 3 || t.giro.rpm > 0.9 * t.giro.motor.rpmCorte) return;
        const debe = camino(c, t.parMotorNm - t.giro.motor.inerciaKgM2 * acelera, t.giro.rpm, 2).parRuedasNm - (2 * 0.9 * acelera) / rel;
        peor = Math.max(peor, Math.abs(p.ruedas.reduce((x, r) => x + r.parNm, 0) / debe - 1));
        vistas++;
      },
    });
    expect(vistas).toBeGreaterThan(30);
    expect(peor).toBeLessThan(0.02);
  });

  it('da lo mismo que `TrenDosRuedas` de F21 con los tres diferenciales', () => {
    for (const diferencial of ['abierto', 'autoblocante', 'bloqueado'] as TipoDiferencial[]) {
      const c = configDe({ diferencial: { diferencial } });
      const t = transmisionDe(carro({ diferencial: { diferencial } }));
      const suelo = [3.1, 3.4];
      const carga = [900, 2600];
      const { motor } = t.giro;
      const f21 = new TrenDosRuedas();
      f21.configurar(c, [{ radioM: 0.3, inerciaKgM2: 0.9 }, { radioM: 0.3, inerciaKgM2: 0.9 }], semiejesNmRad(350, 0.3));
      f21.ruedas.forEach((x, i) => x.rodar(suelo[i]!));
      const agarre = { relacion: c.marchas[1]! * c.relacionFinal, capacidadNm: parEmbragueNm(c), convertidorMm: null };
      let w = f21.corona * agarre.relacion;
      const dt = DT / PASOS_TRANSMISION;
      let r!: ReturnType<TransmisionArmada['paso']>;
      const suma = [0, 0];
      for (let i = 0; i < 240; i++) {
        r = t.paso({ dtS: DT, gas: 0.6, marcha: { modo: 'manual', pedida: 2 }, ruedas: t.arbol.ruedas.map((pieza, k) => ({ pieza, sueloMs: suelo[k]!, radioM: 0.3, inerciaKgM2: 0.9, cargaN: carga[k]!, agarreMu: 1, frenoNm: 0 })) });
        suma.fill(0);
        for (let j = 0; j < PASOS_TRANSMISION; j++) {
          const par = motor.parNm(w * RPM, 0.6);
          w += ((par - f21.paso(dt, w, par, motor.inerciaKgM2, agarre, [0, 1].map((k) => ({ velMs: suelo[k]!, topeN: carga[k]! })) as [{ velMs: number; topeN: number }, { velMs: number; topeN: number }])) / motor.inerciaKgM2) * dt;
          f21.ruedas.forEach((x, k) => (suma[k]! += x.fuerzaN / PASOS_TRANSMISION));
        }
      }
      r.ruedas.forEach((x, k) => {
        expect(Math.abs(x.rpm / (f21.ruedas[k]!.giro * RPM) - 1), `vueltas, ${diferencial} ${k}`).toBeLessThan(0.01);
        expect(Math.abs(x.parNm - suma[k]! * 0.3), `par, ${diferencial} ${k}`).toBeLessThan(0.01 * Math.max(20, Math.abs(suma[k]! * 0.3)));
      });
    }
  });
});

/** El del ejemplo va a la medida de su motor eléctrico; este, a la del de gasolina. */
const CONVERTIDOR = { acople: 'convertidor', convertidorDiametroMm: Math.round(diametroConvertidorMm(150, 2000) / 5) * 5 } as const;

describe('neutro, reversa y acople', () => {
  it('en neutro no pasa fuerza y el motor sube solo hasta su corte', () => {
    const t = transmisionDe(carro(), MOTOR_GASOLINA);
    const r = enRodillos(t, 0, 2, { marcha: NEUTRO });
    for (const x of r.ruedas) expect(Math.abs(x.parNm)).toBeLessThan(1e-6);
    expect(t.giro.rpm).toBeGreaterThan(0.95 * t.giro.motor.rpmCorte);
    expect(t.giro.rpm).toBeLessThanOrEqual(t.giro.motor.rpmCorte * 1.02);
  });

  it('en reversa el vehículo va hacia atrás, y no entra si todavía corre hacia adelante', () => {
    const t = transmisionDe(carro(), MOTOR_GASOLINA);
    expect(manejar(t, 4, { marcha: () => REVERSA }).velMs).toBeLessThan(-1.5);
    const otra = transmisionDe(carro(), MOTOR_GASOLINA);
    manejar(otra, 5, {});
    expect(otra.marchaPuesta).toBeGreaterThan(1);
    const v = manejar(otra, 0.5, { velMs: 12, mando: () => 0, marcha: () => REVERSA });
    expect(v.paso.telemetria.puesta).not.toBe(REVERSA);
  });

  it('arrancar desde parado no apaga el motor: ni con embrague, ni con convertidor, ni en cuesta', () => {
    for (const acople of ['embrague', 'convertidor'] as const)
      for (const cuesta of [0, 14]) {
        const t = transmisionDe(carro({ acople: { acople } }), MOTOR_GASOLINA);
        let menos = Infinity;
        const { velMs } = manejar(t, 6, { cuesta, cada: () => (menos = Math.min(menos, t.giro.rpm)) });
        expect(menos, `${acople} a ${cuesta}°`).toBeGreaterThan(0.6 * t.giro.motor.ralentiRpm);
        expect(velMs, `${acople} a ${cuesta}°`).toBeGreaterThan(2);
      }
  });

  it('sin gas y parado, el vehículo no se va solo', () => {
    for (const acople of ['embrague', 'convertidor'] as const) {
      const t = transmisionDe(carro({ acople: { acople } }), MOTOR_GASOLINA);
      expect(Math.abs(manejar(t, 4, { mando: () => 0, marcha: () => 1 }).velMs)).toBeLessThan(0.05);
    }
  });

  it('el convertidor con las ruedas quietas multiplica el par como en `convertidor`, a ±5 %', () => {
    const a: Ajustes = { acople: CONVERTIDOR };
    const c = configDe(a);
    const t = transmisionDe(carro(a), MOTOR_GASOLINA);
    // Llantas pesadas: la de F21 agarra corriendo un poco, menos cuanto más pesa, y aquí tiene que estar quieta.
    const r = enRodillos(t, 0, 3, { marcha: 1, inerciaKgM2: 60 });
    const debe = convertidor(c.convertidorDiametroMm, t.giro.rpm, 0);
    const enRuedas = camino(c, debe.parTurbinaNm, t.giro.rpm, 1).parRuedasNm;
    expect(Math.abs(t.parMotorNm / debe.parBombaNm - 1)).toBeLessThan(0.05);
    expect(Math.abs(r.ruedas.reduce((s, x) => s + x.parNm, 0) / enRuedas - 1)).toBeLessThan(0.05);
    expect(debe.parTurbinaNm / debe.parBombaNm).toBeGreaterThan(1.8);
    expect(r.telemetria.patina).toBeGreaterThan(0.9);
  });

  it('el convertidor se traba al rodar solo si tiene bloqueo', () => {
    const patina = (convertidorBloqueo: boolean) => {
      const a: Ajustes = { acople: { ...CONVERTIDOR, convertidorBloqueo } };
      const t = transmisionDe(carro(a), MOTOR_GASOLINA);
      const c = configDe(a);
      return enRodillos(t, ((0.6 * t.giro.motor.rpmCorte) / RPM / (c.marchas[2]! * c.relacionFinal)) * 0.3, 4, { marcha: 3 }).telemetria.patina;
    };
    expect(patina(true)).toBe(0);
    expect(patina(false)).toBeGreaterThan(0.02);
  });
});

describe('los diferenciales en curva', () => {
  const enCurva = (diferencial: TipoDiferencial) => {
    const t = transmisionDe(carro({ diferencial: { diferencial } }));
    const { paso } = manejar(t, 3, { curva: 0.1, marcha: () => 2, velMs: 4, mando: () => 0.2 });
    const [x, y] = paso.ruedas;
    return { giros: Math.abs(x!.rpm - y!.rpm) / Math.max(x!.rpm, y!.rpm), pares: Math.abs(x!.parNm - y!.parNm) };
  };
  it('el abierto deja girar distinto a cada rueda y les da lo mismo; el bloqueado las lleva iguales', () => {
    const abierto = enCurva('abierto');
    const bloqueado = enCurva('bloqueado');
    expect(abierto.giros).toBeGreaterThan(0.15);
    expect(abierto.pares).toBeLessThan(5);
    expect(bloqueado.giros).toBeLessThan(0.01);
    expect(bloqueado.pares).toBeGreaterThan(50);
  });

  it('una rueda sin agarre: el abierto pierde la fuerza, el autoblocante pasa una parte y el bloqueado casi toda', () => {
    const empuja = (diferencial: TipoDiferencial) => {
      const t = transmisionDe(carro({ diferencial: { diferencial } }));
      return manejar(t, 3, { masaKg: 3000, mu: 2, carga: [0, 1], marcha: () => 1 }).velMs;
    };
    const [abierto, auto, bloqueado] = (['abierto', 'autoblocante', 'bloqueado'] as const).map(empuja);
    expect(abierto!).toBeLessThan(0.3);
    expect(auto!).toBeGreaterThan(2 * abierto! + 0.3);
    expect(bloqueado!).toBeGreaterThan(auto!);
  });
});
