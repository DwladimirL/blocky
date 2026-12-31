import { describe, expect, it } from 'vitest';
import { Sonido, type EntornoSonido } from '../../../src/audio/sonido';
import { SeguidorSonido, ENTRE_GOLPES_S } from '../../../src/audio/seguidor';
import { CLAVE_PREFERENCIA, frecuenciaMotorHz } from '../../../src/audio/curvas';
import { ContextoFalso, GainFalso, OscFalso } from './falso-contexto';

function entorno(guardado?: object) {
  const m = new Map<string, string>();
  if (guardado) m.set(CLAVE_PREFERENCIA, JSON.stringify(guardado));
  const creados: ContextoFalso[] = [];
  const e: EntornoSonido = {
    crearContexto: () => {
      const c = new ContextoFalso();
      creados.push(c);
      return c as unknown as AudioContext;
    },
    almacen: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) },
  };
  return { e, m, creados };
}

describe('Sonido: autoplay, silencio y volumen', () => {
  it('por defecto en silencio: ni el primer gesto crea el contexto', () => {
    const { e, creados } = entorno();
    const s = new Sonido(e);
    expect(s.preferencia.silencio).toBe(true);
    s.desbloquear();
    expect(creados.length).toBe(0);
    expect(s.golpe(5000)).toBe(false);
  });
  it('sin silencio guardado, el contexto nace en el primer gesto (no antes) y se reanuda', () => {
    const { e, creados } = entorno({ volumen: 0.5, silencio: false });
    const s = new Sonido(e);
    s.motor(3000, 1, 4);
    expect(creados.length).toBe(0);
    s.desbloquear();
    expect(creados.length).toBe(1);
    expect(creados[0]!.reanudado).toBe(1);
    s.desbloquear();
    expect(creados.length).toBe(1);
  });
  it('el botón (un gesto) enciende, guarda y crea; volver a tocarlo suspende y guarda', () => {
    const { e, m, creados } = entorno();
    const s = new Sonido(e);
    const vistos: boolean[] = [];
    s.alCambiar((p) => vistos.push(p.silencio));
    s.alternarSilencio();
    expect(creados.length).toBe(1);
    expect(JSON.parse(m.get(CLAVE_PREFERENCIA)!).silencio).toBe(false);
    s.alternarSilencio();
    expect(creados[0]!.suspendido).toBe(1);
    expect(JSON.parse(m.get(CLAVE_PREFERENCIA)!).silencio).toBe(true);
    expect(vistos).toEqual([false, true]);
  });
  it('el volumen general va a la ganancia de salida y se guarda acotado', () => {
    const { e, m, creados } = entorno({ volumen: 0.4, silencio: false });
    const s = new Sonido(e);
    s.desbloquear();
    const general = creados[0]!.nodos[0] as GainFalso;
    expect(general.gain.value).toBeCloseTo(0.4, 9);
    expect(general.conectados).toContain(creados[0]!.destination);
    s.fijarVolumen(2);
    expect(general.gain.value).toBe(1);
    expect(JSON.parse(m.get(CLAVE_PREFERENCIA)!).volumen).toBe(1);
  });
  it('el motor pone su diente de sierra en la frecuencia de encendido y se calla sin motor', () => {
    const { e, creados } = entorno({ volumen: 1, silencio: false });
    const s = new Sonido(e);
    s.desbloquear();
    s.motor(3000, 0.5, 4);
    const osc = creados[0]!.osciladores();
    const base = osc.find((o) => o.type === 'sawtooth')!;
    expect(base.frequency.value).toBeCloseTo(frecuenciaMotorHz(3000, 4), 9);
    expect(osc.find((o) => o.type === 'square')!.frequency.value).toBeCloseTo(2 * frecuenciaMotorHz(3000, 4), 9);
    s.motor(null, 0, 4);
    // La salida del motor (primera ganancia tras la general) queda en 0.
    expect((creados[0]!.nodos[1] as GainFalso).gain.value).toBe(0);
  });
  it('un golpe suena solo por encima del mínimo y crea nodos que se paran solos; el clic también', () => {
    const { e, creados } = entorno({ volumen: 1, silencio: false });
    const s = new Sonido(e);
    s.desbloquear();
    const antes = creados[0]!.nodos.length;
    expect(s.golpe(10)).toBe(false);
    expect(creados[0]!.nodos.length).toBe(antes);
    expect(s.golpe(2000)).toBe(true);
    const nuevos = creados[0]!.nodos.slice(antes);
    expect(nuevos.some((n) => n instanceof OscFalso && n.parado)).toBe(true);
    s.clic();
    expect(creados[0]!.nodos.length).toBeGreaterThan(nuevos.length + antes);
  });
});

describe('el viento al manejar', () => {
  const armar = (guardado: object) => {
    const x = entorno(guardado);
    const s = new Sonido(x.e);
    s.desbloquear();
    // Lo que oye el oído: la suma de todas las ganancias, con el motor y la cinta callados.
    const sube = () => {
      const antes = x.creados[0]!.nodos.map((n) => (n instanceof GainFalso ? n.gain.value : 0));
      s.viento(40);
      return x.creados[0]!.nodos.some((n, i) => n instanceof GainFalso && n.gain.value > antes[i]! + 0.01);
    };
    return { ...x, s, sube };
  };
  it('viene apagado, también para quien ya tenía guardado su volumen', () => {
    const { s, sube } = armar({ volumen: 0.5, silencio: false });
    expect(s.preferencia.viento).toBe(false);
    expect(sube()).toBe(false);
  });
  it('al prenderlo se oye y se guarda; al apagarlo calla al momento, sin esperar otro cuadro', () => {
    const { s, sube, m, creados } = armar({ volumen: 0.5, silencio: false });
    const callado = creados[0]!.nodos.map((n) => (n instanceof GainFalso ? n.gain.value : 0));
    s.alternarViento();
    expect(sube()).toBe(true);
    expect(JSON.parse(m.get(CLAVE_PREFERENCIA)!)).toEqual({ volumen: 0.5, silencio: false, viento: true });
    s.alternarViento();
    expect(creados[0]!.nodos.map((n) => (n instanceof GainFalso ? n.gain.value : 0))).toEqual(callado);
    expect(JSON.parse(m.get(CLAVE_PREFERENCIA)!).viento).toBe(false);
  });
});

describe('SeguidorSonido: de la telemetría a las voces', () => {
  function voces() {
    const llamadas = { motor: [] as unknown[][], golpes: [] as number[], viento: [] as number[], cinta: [] as number[], callar: 0 };
    return {
      llamadas,
      v: {
        motor: (...a: unknown[]) => void llamadas.motor.push(a),
        golpe: (i: number) => (llamadas.golpes.push(i), true),
        viento: (x: number) => void llamadas.viento.push(x),
        cinta: (x: number) => void llamadas.cinta.push(x),
        callarTodo: () => void llamadas.callar++,
      },
    };
  }
  const base = { rpmMotor: 2000, acelerador: 0.5, velocidadMs: 10, cintaMs: 0, masaKg: 800, cilindros: 4, dtS: 1 / 60 };

  it('pasa rpm, carga y cilindros al motor; sin rpm (sin motor) lo calla', () => {
    const { v, llamadas } = voces();
    const s = new SeguidorSonido(v);
    s.cuadro({ ...base, acelerador: -0.8 });
    expect(llamadas.motor[0]).toEqual([2000, 0.8, 4]);
    s.cuadro({ ...base, rpmMotor: undefined });
    expect(llamadas.motor[1]).toEqual([null, 0.5, 4]);
  });
  it('un choque suena con su impulso (masa × velocidad perdida) y una vez por choque', () => {
    const { v, llamadas } = voces();
    const s = new SeguidorSonido(v);
    s.cuadro(base);
    expect(s.cuadro({ ...base, velocidadMs: 4 })).toBeCloseTo(800 * 6, 6);
    s.cuadro({ ...base, velocidadMs: 0 });
    expect(llamadas.golpes.length).toBe(1);
    // Pasado el tiempo entre golpes, otro choque vuelve a sonar.
    for (let t = 0; t < ENTRE_GOLPES_S; t += 1 / 60) s.cuadro({ ...base, velocidadMs: 10 });
    s.cuadro({ ...base, velocidadMs: 2 });
    expect(llamadas.golpes.length).toBe(2);
  });
  it('fuera de la prueba calla una vez y olvida la velocidad (volver a probar a 0 no es golpe)', () => {
    const { v, llamadas } = voces();
    const s = new SeguidorSonido(v);
    s.cuadro({ ...base, velocidadMs: 30 });
    s.fuera();
    s.fuera();
    expect(llamadas.callar).toBe(1);
    s.cuadro({ ...base, velocidadMs: 0 });
    expect(llamadas.golpes.length).toBe(0);
  });
  it('viento y cinta siguen la velocidad y la lona', () => {
    const { v, llamadas } = voces();
    new SeguidorSonido(v).cuadro({ ...base, velocidadMs: 30, cintaMs: 1.2 });
    expect(llamadas.viento).toEqual([30]);
    expect(llamadas.cinta).toEqual([1.2]);
  });
});
