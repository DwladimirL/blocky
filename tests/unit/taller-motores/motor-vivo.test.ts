// BL-T24-F21 · el motor vivo sin caja ni carro: da lo mismo que dentro de `Marcha`, alimenta a `Sensacion` y se puede traer sin three.js, DOM ni audio.
import { describe, expect, it } from 'vitest';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { MotorVivo, SIN_CARGA, type EntradaMotor, type LecturaMotor, type Suceso } from '../../../src/taller-motores/motor-vivo';
import { Sensacion } from '../../../src/taller-motores/sensacion';

const fabrica = (id: string, mas = {}) => normalizar({ ...DE_FABRICA.find((f) => f.id === id)!.config, ...mas });
const MS = 0.001;

/** Lleva un motor vivo a las vueltas que traiga `marcha` y compara, paso a paso, lo que da cada uno. */
function aLaPar(id: string, mas: object, guion: [number, Partial<Pick<Marcha, 'gas' | 'nitroso'>>][]): { suyos: Suceso[]; solos: Suceso[]; pasos: number } {
  const c = fabrica(id, mas);
  const [m, v] = [new Marcha(c), new MotorVivo(c)];
  const suyos: Suceso[] = [];
  const solos: Suceso[] = [];
  m.encender();
  v.encender();
  let pasos = 0;
  for (const [segundos, pone] of guion) {
    Object.assign(m, pone);
    for (let i = 0; i < segundos * 1000; i++) {
      const rpm = m.rpm;
      const arranca = v.estado === 'arrancando';
      const e: EntradaMotor = { ...SIN_CARGA, gas: m.gas, nitroso: m.nitroso, irrompible: c.irrompible };
      m.avanzar(MS);
      const par = v.llevar(MS, rpm, e);
      if (!arranca) expect(par).toBe(m.parJunto);
      if (par !== m.parJunto && !arranca) return { suyos, solos, pasos };
      expect([v.estado, v.grados, v.aire, v.turbo, v.chorro, v.botella, v.bateria, v.dano, v.cortando]).toEqual([m.estado, m.grados, m.aire, m.turbo, m.chorro, m.botella, m.bateria, m.dano, m.cortando]);
      suyos.push(...m.sacarSucesos());
      solos.push(...v.sacarSucesos());
      pasos++;
    }
  }
  return { suyos, solos, pasos };
}

describe('el motor vivo, solo', () => {
  it.each(DE_FABRICA.map((f) => f.id))('%s: con las mismas vueltas da el mismo par que dentro de Marcha', (id) => {
    const r = aLaPar(id, { nitrosoHp: 100 }, [[1, {}], [0.25, { gas: 0.4 }], [0.5, { gas: 1, nitroso: true }], [0.4, { gas: 0, nitroso: false }]]);
    expect(r.solos).toEqual(r.suyos);
    expect(r.solos).toContain('enciende');
    expect(r.pasos).toBe(2150);
  });

  it('se rompe igual y por lo mismo, y con «Irrompible» no', () => {
    const c = fabrica('v8-cruzado', { limitador: false });
    const gira = (irrompible: boolean) => {
      const v = new MotorVivo(c);
      v.encenderYa();
      for (let t = 0; t < 4; t += 0.005) v.llevar(0.005, c.rpmCorte * 1.5, { ...SIN_CARGA, gas: 1, irrompible });
      return v;
    };
    const roto = gira(false);
    expect(roto.estado).toBe('roto');
    expect(roto.causa).not.toBe('');
    expect(roto.sacarSucesos()).toContain('revienta');
    // Roto, ya solo estorba.
    expect(roto.llevar(0.01, 2000, { ...SIN_CARGA, gas: 1 })).toBeLessThan(0);
    const sano = gira(true);
    expect(sano.estado).toBe('encendido');
    expect(sano.dano).toBeLessThan(1);
  });

  it('dice cuántos segundos de óxido nitroso quedan, y son los que dura', () => {
    expect(new MotorVivo(fabrica('v8-cruzado', { nitrosoHp: 0 })).nitrosoS).toBeNull();
    const c = fabrica('v8-cruzado', { nitrosoHp: 150, irrompible: true });
    const v = new MotorVivo(c);
    v.encenderYa();
    const dice = v.nitrosoS!;
    const e = { ...SIN_CARGA, gas: 1, nitroso: true, irrompible: true };
    let dura = 0;
    while (v.botella > 0 && dura < 400) {
      v.llevar(0.01, 4500, e);
      if (v.chorro > 0) dura += 0.01;
    }
    expect(Math.abs(dura - dice)).toBeLessThan(0.05);
    expect(v.nitrosoS).toBe(0);
  });

  it('dice qué se exige más contra su límite: lo mismo que lo castiga', () => {
    const c = fabrica('v8-cruzado', { limitador: false });
    const v = new MotorVivo(c);
    expect(v.esfuerzo).toBeNull();
    v.encenderYa();
    for (let t = 0; t < 0.5; t += 0.005) v.llevar(0.005, 2000, SIN_CARGA);
    expect(v.esfuerzo!.uso).toBeLessThan(0.6);
    // El límite que se dice es el del panel; el castigo empieza, como mucho, un 2 % más arriba. Por debajo de 1 no se castiga, y las cifras dicen lo mismo que el uso.
    let antes = 0;
    for (let rpm = 3000; v.estado === 'encendido' && rpm < c.rpmCorte * 2; rpm += 20) {
      for (let i = 0; i < 4; i++) v.llevar(0.005, rpm, { ...SIN_CARGA, gas: 1 });
      if (v.estado !== 'encendido') break;
      const { uso, cifras } = v.esfuerzo!;
      if (uso < 0.999) expect(v.dano).toBeLessThanOrEqual(antes);
      if (uso > 1.021) expect(v.dano).toBeGreaterThan(antes);
      if (cifras) expect(cifras.valor / cifras.limite).toBeCloseTo(uso, 10);
      antes = v.dano;
    }
    // Roto, se queda con lo que lo rompió.
    expect(v.estado).toBe('roto');
    const fin = v.esfuerzo!;
    expect(fin.uso).toBeGreaterThan(1);
    expect(fin.cifras).toMatchObject({ que: 'vueltas', unidad: 'rpm' });
    expect(Math.round(fin.cifras!.limite)).toBe(Math.round(v.resultado.rpmAguanta));
    v.llevar(0.01, 1000, SIN_CARGA);
    expect(v.esfuerzo).toBe(fin);
  });

  it('empieza ya girando cuando se le pide, salvo el que no enciende', () => {
    const v = new MotorVivo(fabrica('v8-cruzado'));
    expect(v.encenderYa()).toBe(true);
    expect(v.rpm).toBe(v.resultado.rpmRalenti);
    expect(v.sacarSucesos()).toEqual([]);
    expect(v.encenderYa()).toBe(false);
    const malo = new MotorVivo(fabrica('v8-cruzado', { compresion: 30, combustible: 'regular' }));
    if (!malo.resultado.enciende) expect(malo.encenderYa()).toBe(false);
  });

  it('en un cambio corta la chispa al subir y da un golpe de gas al bajar', () => {
    const v = new MotorVivo(fabrica('v8-cruzado'));
    v.encenderYa();
    const e = { ...SIN_CARGA, gas: 1, marcha: 2, suelto: false, velMs: 20 };
    for (let i = 0; i < 40; i++) v.llevar(0.005, 4500, e);
    const aFondo = v.llevar(0.005, 4500, e);
    expect(aFondo).toBeGreaterThan(300);
    expect(v.chispa).toBe(true);
    expect(v.llevar(0.005, 4500, { ...e, cambiando: true, cortaChispa: true })).toBeLessThan(0);
    expect(v.chispa).toBe(false);
    const suelto = { ...e, gas: 0 };
    for (let i = 0; i < 80; i++) v.llevar(0.005, 4500, suelto);
    expect(v.llevar(0.005, 4500, suelto)).toBeLessThan(0);
    expect(v.llevar(0.005, 4500, { ...suelto, cambiando: true, rpmCambio: 6000 })).toBeGreaterThan(100);
  });

  it('dice desde qué vueltas le conviene agarrar: un dos tiempos, mucho más arriba con gas que sin él', () => {
    const v = new MotorVivo(fabrica('dos-tiempos'));
    v.encenderYa();
    const quieto = v.rpmAgarre;
    for (let i = 0; i < 60; i++) v.llevar(0.005, 3000, { ...SIN_CARGA, gas: 1 });
    expect(v.rpmAgarre).toBeGreaterThan(quieto * 1.5);
  });

  it('un rato de cero segundos no da una cuenta rara', () => {
    const v = new MotorVivo(fabrica('v10'));
    v.encenderYa();
    expect(Number.isFinite(v.llevar(0, 3000, SIN_CARGA))).toBe(true);
  });

  it('le basta a la sensación para sonar, con la transmisión en ceros', () => {
    const c = fabrica('v8-biturbo');
    const v = new MotorVivo(c);
    v.encenderYa();
    const s = new Sensacion();
    const sinTren = { marcha: 0, haciaMarcha: 0, cambiando: 0, subiendo: false, tiron: 0, golpeHolgura: 0, sostiene: 0, velMs: 0, rpmCardan: 0, trenRoto: null };
    for (let i = 0; i < 200; i++) {
      v.llevar(0.005, 5000, { ...SIN_CARGA, gas: 1 });
      const { estado, rpm, grados, aire, par, parJunto, electrico, chorro, bar, turbo, compresor, antilag, cortando, callada, descanso, flotan } = v;
      const lee: LecturaMotor = { ...sinTren, estado, rpm, grados, aire, par, parJunto, electrico, chorro, bar, turbo, compresor, antilag, cortando, callada, descanso, flotan };
      s.avanzar(0.005, lee, c, v.resultado, v.sacarSucesos());
    }
    expect(s.estado.encendido).toBe(true);
    expect(s.estado.rpm).toBe(5000);
    expect(s.estado.carga).toBeGreaterThan(0.5);
    expect(s.estado.soplo).toBeGreaterThan(0.3);
    expect(Object.values(s.estado).every((x) => typeof x !== 'number' || Number.isFinite(x))).toBe(true);
  });
});

describe('lo que un vehículo puede traer sin el dibujo ni el sonido', () => {
  const TODOS = import.meta.glob('../../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const RAIZ = '../../../src/taller-motores/';
  const junta = (de: string, a: string) => new URL(a, `http://x/a/b/c/${de.replaceAll('../', '')}`).pathname.replace('/a/b/c/', '../../../');
  /** Todo lo que trae un archivo, siguiendo sus `import` de valores. Los de solo tipos no llegan al navegador. */
  function trae(archivo: string, visto = new Map<string, string>()): Map<string, string> {
    if (visto.has(archivo)) return visto;
    const texto = TODOS[archivo]!;
    visto.set(archivo, texto);
    for (const [, tipo, de] of texto.matchAll(/^(?:import|export)\s+(type\s)?[^'";]*?from\s+'([^']+)'/gms)) {
      if (tipo) continue;
      if (!de!.startsWith('.')) visto.set(de!, '');
      else {
        const esta = [`${junta(archivo, de!)}.ts`, `${junta(archivo, de!)}/index.ts`].find((x) => x in TODOS);
        expect(esta, `${archivo} trae ${de}`).toBeDefined();
        trae(esta!, visto);
      }
    }
    return visto;
  }
  it.each(['motor-vivo.ts', 'calculo.ts', 'modelo.ts', 'medidas.ts'])('%s no trae three.js, pantalla ni audio', (archivo) => {
    const todo = trae(RAIZ + archivo);
    if (archivo !== 'modelo.ts') expect(todo.size).toBeGreaterThan(1);
    for (const [cual, texto] of todo) {
      expect(cual.startsWith('.'), `${archivo} trae el paquete ${cual}`).toBe(true);
      const limpio = texto.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "''");
      expect(limpio, cual).not.toMatch(/\b(document|window|navigator|AudioContext|HTMLElement|getComputedStyle)\b/);
    }
  });
  it('la revisión sí ve three.js donde lo hay', () => expect([...trae(`${RAIZ}armado.ts`).keys()]).toContain('three'));
});
