// «Manejar» (F21): que la velocidad se sienta y se lea bien. El mundo avanza lo que marca el reloj, las franjas antes de cada curva avisan a tiempo, los números salen en km/h o en mph, y los cortes se cuentan.
import { describe, expect, it } from 'vitest';
import { calcular } from '../../../src/taller-motores/calculo';
import { AJUSTES_NORMALES, guardarManejar, leerManejar, type Almacen } from '../../../src/taller-motores/manejar/ajustes';
import { Cortes } from '../../../src/taller-motores/manejar/cortes';
import { frenadas, franjas, orilla, ritmo } from '../../../src/taller-motores/manejar/orilla';
import { PisaFranjas } from '../../../src/taller-motores/manejar/pasa';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { CAMINO_QUIETO, SonidoCamino } from '../../../src/taller-motores/manejar/sonido-camino';
import { UNIDADES, aconsejada, leida } from '../../../src/taller-motores/manejar/unidades';
import { escalaDe, topeMs } from '../../../src/taller-motores/manejar/vista/relojes';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

const pista = new Pista();
const L = pista.largoM;

describe('el mundo avanza lo que dice el reloj', () => {
  it('un metro de pista es un metro de mundo, en toda la vuelta', () => {
    let va = 0;
    for (let s = 0; s < L; s++) {
      const [a, b] = [{ ...pista.punto(s) }, { ...pista.punto(s + 1) }];
      const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      expect(d, `en ${s}`).toBeGreaterThan(0.97);
      expect(d, `en ${s}`).toBeLessThan(1.04);
      va += d;
    }
    expect(va / L).toBeGreaterThan(0.99);
    expect(va / L).toBeLessThan(1.012);
  });
});

describe('las franjas antes de cada curva', () => {
  const v = ritmo(pista, false);
  const l = franjas(pista);
  it('hay antes de cada frenada, y se juntan hacia la curva', () => {
    for (const f of frenadas(pista)) {
      const suyas = l.map((x) => ({ d: (((f.finM - x.sM) % L) + L) % L, debe: x.debeMs })).filter((x) => x.d < 60).sort((a, b) => b.d - a.d);
      expect(suyas.length, `curva en ${f.curvaM}`).toBeGreaterThanOrEqual(4);
      expect(suyas.at(-1)!.debe).toBeLessThan(suyas[0]!.debe);
    }
  });
  it('a la velocidad que piden se cruzan parejas, unas cuatro por segundo; al doble, el doble', () => {
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1]!, l[i]!];
      const d = b.sM - a.sM;
      if (d > 20) continue;
      const s = d / ((a.debeMs + b.debeMs) / 2);
      expect(s, `en ${a.sM}`).toBeGreaterThan(0.15);
      expect(s, `en ${a.sM}`).toBeLessThan(0.36);
    }
  });
  it('nunca piden más de lo que llevaría un buen piloto', () => {
    for (const x of l) expect(x.debeMs).toBeLessThan(v[Math.floor(x.sM)]!);
  });
  it('cada una se pisa una sola vez, a cualquier ritmo de dibujo; parado o de un salto, ninguna', () => {
    for (const [vel, dt] of [[20, 1 / 120], [44, 1 / 60], [70, 1 / 20]] as const) {
      const p = new PisaFranjas(l, L);
      let n = 0;
      for (let s = 5; s < L + 5; s += vel * dt) n += p.mira(s, vel).length;
      expect(Math.abs(n - l.length)).toBeLessThanOrEqual(2);
    }
    const p = new PisaFranjas(l, L);
    expect(p.mira(300, 0)).toEqual([]);
    expect(p.mira(2000, 40)).toEqual([]);
    expect(p.mira(300, 40)).toEqual([]);
  });
  it('se oyen: un golpe grave que sin ellas no está, y más suave que una junta', () => {
    const solo = (franjas: number[]) => {
      const s = new SonidoCamino(48000, { en: () => ({ lugar: 'abierto', desdeM: 0, largoM: 1000, dentroM: 500 }) } as unknown as ConstructorParameters<typeof SonidoCamino>[1]);
      const e = { ...CAMINO_QUIETO, camara: 'cabina' as const, velMs: 30, sM: 100 };
      const nada = () => [new Float32Array(4800), new Float32Array(4800)] as const;
      for (let i = 0; i < 4; i++) {
        s.fijar(e);
        s.procesar(...nada());
      }
      s.fijar({ ...e, franjas });
      const [a, b] = nada();
      s.procesar(a, b);
      return Math.max(...a.map(Math.abs));
    };
    const [sin, con] = [solo([]), solo([0.02])];
    expect(con).toBeGreaterThan(1.5 * sin);
    expect(con).toBeLessThan(0.3);
  });
});

describe('la velocidad aconsejada', () => {
  const consejos = orilla(pista).filter((c) => c.clase === 'consejo');
  it('hay un letrero para casi cada frenada, antes de donde se frena, y con una velocidad que sí se puede', () => {
    const f = frenadas(pista);
    expect(consejos.length).toBeGreaterThanOrEqual(f.length - 2);
    expect(consejos.length).toBeLessThanOrEqual(16);
    for (const c of consejos) {
      const suya = f.map((x) => ({ x, d: (((x.desdeM - c.sM) % L) + L) % L })).sort((a, b) => a.d - b.d)[0]!;
      expect(suya.d, `en ${c.sM}`).toBeGreaterThan(40);
      expect(suya.d, `en ${c.sM}`).toBeLessThan(160);
      expect(c.dice).toBeLessThan(suya.x.quedaMs);
      expect(Math.sign(c.xM)).toBe(-suya.x.dobla);
    }
  });
  it('es un número redondo en la unidad que se lee, y nunca pide más de lo que se puede', () => {
    for (const { dice } of consejos) {
      expect(aconsejada(dice, 'kmh') % 10).toBe(0);
      expect(aconsejada(dice, 'mph') % 5).toBe(0);
      for (const u of ['kmh', 'mph'] as const) expect(aconsejada(dice, u) / leida(dice, u)).toBeLessThan(1.05);
    }
  });
});

describe('km/h o mph', () => {
  it('100 km/h son 62 mph y 60 mph son 97 km/h', () => {
    expect(Math.round(leida(100 / 3.6, 'mph'))).toBe(62);
    expect(Math.round(60 / UNIDADES.mph.porKmh)).toBe(97);
    expect(leida(10, 'kmh')).toBe(36);
  });
  it('el reloj en mph marca lo mismo con la aguja en el mismo sitio de su cara, con números que se leen', () => {
    for (const f of DE_FABRICA) {
      const c = normalizar(f.config);
      const r = calcular(c);
      const e = escalaDe(c, r, 'mph');
      expect(e.kmhMax * UNIDADES.mph.porKmh, f.id).toBeCloseTo(e.velMax, 6);
      expect(e.velMax, f.id).toBeGreaterThan(leida(topeMs(c, r), 'mph'));
      const n = e.velMax / e.velPaso;
      expect(Math.abs(n - Math.round(n)), f.id).toBeLessThan(1e-9);
      expect(n, f.id).toBeGreaterThanOrEqual(5);
      expect(n, f.id).toBeLessThanOrEqual(20);
    }
  });
  it('se recuerda entre visitas, y lo guardado antes sigue en km/h con franjas', () => {
    const d = new Map<string, string>();
    const a: Almacen = { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v) };
    expect(leerManejar(a)).toMatchObject({ unidad: 'kmh', franjas: true });
    guardarManejar(a, { ...AJUSTES_NORMALES, unidad: 'mph', franjas: false });
    expect(leerManejar(a)).toMatchObject({ unidad: 'mph', franjas: false });
    d.forEach((_, k) => d.set(k, JSON.stringify({ unidad: 'nudos', guia: 'mucha' })));
    expect(leerManejar(a)).toMatchObject({ unidad: 'kmh', franjas: true, guia: 'mucha' });
  });
});

describe('la cuenta de los cortes', () => {
  const con = (pasos: readonly (readonly [number, number])[]) => {
    const c = new Cortes();
    for (const [p, t] of pasos) c.cuadro(p, t);
    return c;
  };
  const normales = (n: number, ms = 8.3) => Array.from({ length: n }, () => [ms, 3] as const);
  it('sin cortes lo dice, y antes de juntar 5 s no dice nada', () => {
    expect(con(normales(100)).dice()).toBe('');
    expect(con(normales(1000)).dice()).toMatch(/ningún corte/);
  });
  it('separa los del juego de los de afuera, y dice el más largo', () => {
    const c = con([...normales(700), [90, 85], ...normales(50), [140, 4], ...normales(50)]);
    expect(c.cuenta).toMatchObject({ todos: 2, suyos: 1, largoMs: 140 });
    expect(c.dice()).toMatch(/2 cortes: 1 del juego y 1 de afuera.*140 ms/);
  });
  it('una máquina pareja a 30 por segundo no tiene cortes, y una pestaña escondida no cuenta', () => {
    expect(con(normales(400, 33.3)).cuenta.todos).toBe(0);
    expect(con([...normales(700), [9000, 2], ...normales(10)]).cuenta.todos).toBe(0);
  });
  it('los de hace más de un minuto se olvidan', () => {
    expect(con([...normales(100), [200, 190], ...normales(8000)]).cuenta.todos).toBe(0);
  });
});
