// Taller de motores (F21): lo que se siente al meter primera, cambiar y soltar el gas.
import { describe, expect, it } from 'vitest';
import { Marcha, type Suceso } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, type ConfigMotor } from '../../../src/taller-motores/modelo';

const fabrica = (id: string) => DE_FABRICA.find((f) => f.id === id)!.config;
/** Lo deja andando en ralentí. */
function andando(c: ConfigMotor): Marcha {
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 300; i++) m.avanzar(0.01);
  m.sacarSucesos();
  return m;
}
/** Avanza y devuelve cada milisegundo, con los sucesos. */
function graba(m: Marcha, s: number) {
  const v: { rpm: number; eje: number; nm: number; g: number; kmh: number; sucesos: Suceso[] }[] = [];
  for (let i = 0; i < s * 1000; i++) {
    m.avanzar(0.0010001);
    v.push({ rpm: m.rpm, eje: m.rpmCaja, nm: m.tren.parEjeNm, g: m.tren.empujeG, kmh: m.velMs * 3.6, sucesos: m.sacarSucesos() });
  }
  return v;
}

describe('meter primera', () => {
  it('los engranes paran, entra la marcha y el motor ni se apaga ni salta', () => {
    const m = andando(motorBase());
    m.freno = 1;
    m.pedirMarcha(1);
    const v = graba(m, 1);
    expect(v.flatMap((x) => x.sucesos).slice(0, 2)).toEqual(['mete', 'engrana']);
    const rpm = v.map((x) => x.rpm);
    expect(Math.min(...rpm)).toBeGreaterThan(m.resultado.rpmRalenti * 0.85);
    expect(Math.max(...rpm)).toBeLessThan(m.resultado.rpmRalenti * 1.15);
    expect(v.at(-1)!.eje).toBeLessThan(5);
    expect(v.at(-1)!.kmh).toBe(0);
  });
  it('la caja automática camina sola al soltar el freno, y con el freno se queda', () => {
    const m = andando(motorBase());
    m.pedirMarcha(1);
    expect(graba(m, 6).at(-1)!.kmh).toBeGreaterThan(3);
    m.freno = 0.5;
    expect(graba(m, 2).at(-1)!.kmh).toBe(0);
  });
  it('con el motor gritando en punto muerto, el embrague agarra de a poco y, en el camino, las llantas patinan', () => {
    const m = andando(motorBase());
    m.enCamino = true;
    m.gas = 1;
    graba(m, 1.5);
    m.pedirMarcha(1);
    let patina = 0;
    for (let i = 0; i < 100; i++) {
      m.avanzar(0.01);
      patina += m.patina ? 1 : 0;
    }
    expect(patina).toBeGreaterThan(20);
    expect(m.trenRoto).toBeNull();
  });
});

describe('el motor solo en su banco', () => {
  it.each(DE_FABRICA.map((f) => [f.id, f.config] as const))('%s: con marcha y a fondo, nada resbala y las vueltas siguen a las ruedas', (_, c) => {
    const m = andando(c);
    m.pedirMarcha(1);
    m.gas = 1;
    let [patina, seVa, baja] = [0, 0, 0];
    for (let i = 0; i < 6000; i++) {
      m.avanzar(0.0010001);
      patina += m.patina || m.tren.deslizaMs !== 0 ? 1 : 0;
      baja += m.sacarSucesos().includes('cambio-baja') ? 1 : 0;
      // Con el embrague cerrado, el motor va a la par de las ruedas.
      if (c.acople === 'embrague' && m.marcha && !m.cambiando && !m.resbala && m.embrague > 0.99 && Math.abs(m.rpm / Math.max(1, m.rpmRueda(m.marcha)) - 1) > 0.12) seVa++;
    }
    expect(patina).toBe(0);
    expect(baja).toBe(0);
    expect(seVa).toBeLessThan(400);
    expect(m.trenRoto).toBeNull();
  });

  it('la salida a fondo sí pisa el suelo con sus llantas, y al terminar vuelve a los rodillos sin tirón', () => {
    const m = andando({ ...fabrica('v8-compresor'), agarre: 0.7 });
    m.salidaAFondo();
    m.gas = 1;
    expect(graba(m, 1).length).toBe(1000);
    expect(m.tren.enRodillos).toBe(false);
    let patina = 0;
    for (let i = 0; i < 2000; i++) {
      m.avanzar(0.0010001);
      patina += m.tren.deslizaMs > 0.5 ? 1 : 0;
    }
    expect(patina).toBeGreaterThan(500);
    m.gas = 0;
    m.terminarPrueba();
    const v = graba(m, 1);
    expect(m.tren.enRodillos).toBe(true);
    expect(Math.max(...v.map((x) => Math.abs(x.g)))).toBeLessThan(0.9);
  });
});

describe('soltar el gas', () => {
  const rodando = () => {
    const m = andando(motorBase());
    m.automatica = false;
    m.pedirMarcha(1);
    m.gas = 0.5;
    graba(m, 1.6);
    m.gas = 1;
    graba(m, 0.4);
    return m;
  };
  it('el par baja en unas décimas y no de golpe', () => {
    const m = rodando();
    const antes = m.par;
    m.gas = 0;
    const v: number[] = [];
    for (let i = 0; i < 300; i++) {
      m.avanzar(0.0010001);
      v.push(m.par);
    }
    const mitad = v.findIndex((x) => x < antes / 2);
    expect(mitad).toBeGreaterThan(15);
    expect(v.findIndex((x) => x < 0)).toBeLessThan(250);
  });
  it('los ejes se destuercen, los dientes chocan del otro lado y el carro cabecea antes de frenar parejo', () => {
    const m = rodando();
    m.gas = 0;
    const v = graba(m, 2);
    expect(v.some((x) => x.sucesos.includes('holgura'))).toBe(true);
    // Va y viene: al menos un vaivén alrededor de lo que frena al final.
    const fin = v.slice(-300).reduce((a, x) => a + x.nm, 0) / 300;
    expect(fin).toBeLessThan(-10);
    expect(Math.min(...v.map((x) => x.nm))).toBeLessThan(fin * 1.3);
    const ultimo = v.slice(-300).map((x) => x.nm);
    expect(Math.max(...ultimo) - Math.min(...ultimo)).toBeLessThan(Math.abs(fin) * 0.3);
  });
  it('la caja automática se queda en la marcha y deja que el motor frene', () => {
    const m = andando(motorBase());
    m.pedirMarcha(1);
    m.gas = 1;
    while (m.marcha < 2) m.avanzar(0.01);
    graba(m, 0.5);
    m.gas = 0;
    expect(graba(m, 1.5).flatMap((x) => x.sucesos)).not.toContain('cambio-sube');
  });
  it('en punto muerto baja con su inercia y se asienta en ralentí', () => {
    const m = andando(motorBase());
    m.gas = 1;
    graba(m, 1.5);
    m.gas = 0;
    const v = graba(m, 6);
    const llega = v.findIndex((x) => x.rpm < m.resultado.rpmRalenti * 1.3) / 1000;
    expect(llega).toBeGreaterThan(1.2);
    expect(llega).toBeLessThan(4);
    expect(v.at(-1)!.rpm).toBeGreaterThan(m.resultado.rpmRalenti * 0.93);
    expect(v.at(-1)!.rpm).toBeLessThan(m.resultado.rpmRalenti * 1.07);
  });
});

describe('cambiar', () => {
  it('al subir, el embrague baja las vueltas hasta las de la marcha nueva y el motor empuja un poco más al agarrar', () => {
    const m = andando(motorBase());
    m.salidaAFondo();
    while (m.marcha < 3) {
      m.avanzar(0.01);
      m.sacarSucesos();
    }
    graba(m, 0.4);
    m.prueba!.activa = false;
    m.gas = 1;
    m.automatica = false;
    const antes = graba(m, 0.2).at(-1)!;
    expect(m.subir()).toBe(true);
    const v = graba(m, 0.6);
    expect(v.at(-1)!.rpm).toBeLessThan(antes.rpm * 0.95);
    expect(Math.abs(v.at(-1)!.rpm - v.at(-1)!.eje)).toBeLessThan(5);
    expect(Math.min(...v.map((x) => x.g))).toBeLessThan(antes.g * 0.5);
    expect(v.flatMap((x) => x.sucesos).filter((s) => s === 'cambio-sube' || s === 'engrana')).toEqual(['cambio-sube', 'engrana']);
  });
  it('el convertidor cambia sin soltar la fuerza', () => {
    const m = andando(fabrica('v8-compresor'));
    m.salidaAFondo();
    while (m.marcha < 2) m.avanzar(0.01);
    graba(m, 0.5);
    while (m.cambiando === 0) m.avanzar(0.001);
    const v = graba(m, 0.4);
    expect(Math.min(...v.map((x) => x.g))).toBeGreaterThan(0.05);
  });
  it.each(DE_FABRICA.map((f) => [f.id, f.config] as const))('%s: 40 s de gas, freno y cambios a lo loco, sin números raros', (_, c) => {
    const m = andando({ ...c, irrompible: true, limitador: false });
    m.automatica = false;
    let s = 5;
    const azar = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    let tope = 0;
    for (let i = 0; i < 2400; i++) {
      if (i % 20 === 0) [m.gas, m.freno] = [azar() < 0.6 ? azar() : 0, azar() < 0.2 ? azar() : 0];
      if (i % 35 === 0) m.pedirMarcha(Math.floor(azar() * (c.marchas.length + 1)));
      m.avanzar(1 / 60);
      tope = Math.max(tope, m.rpm);
      expect(Number.isFinite(m.rpm + m.velMs + m.tren.eje + m.tren.torsion + m.embragueC)).toBe(true);
    }
    expect(tope).toBeLessThan(c.rpmCorte * 1.7);
    expect(m.velMs * 3.6).toBeLessThan(700);
  });
});
