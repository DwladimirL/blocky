// «Manejar» (F21): la emoción de la vuelta: fantasma, parciales, cuenta regresiva, y la pantalla que se esconde sola con sus avisos.
import { describe, expect, it } from 'vitest';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { Cronometro, META_M, guardarVuelta, leerVueltas, type Mejor, type Parcial } from '../../../src/taller-motores/manejar/cronometro';
import { Cuenta } from '../../../src/taller-motores/manejar/cuenta';
import { Avisos, Despeja, QUEDA_S, diceAgarre } from '../../../src/taller-motores/manejar/despeja';
import { Fantasma } from '../../../src/taller-motores/manejar/fantasma';

const LARGO = 3000;
/** Una vuelta a velocidad `v(s)`, de lado `x(s)`; lo que pasó por el camino. */
function corre(c: Cronometro, v: (s: number) => number, x: (s: number) => number, dt = 1 / 120) {
  const vio: { t: number; s: number; x: number }[] = [];
  const parciales: Parcial[] = [];
  let s = META_M - 5;
  c.poner(s);
  for (let i = 0; i < 1e6; i++) {
    const d = (((s - META_M) % LARGO) + LARGO) % LARGO;
    s += v(d) * dt;
    const r = c.avanzar(dt, s, x(s - META_M));
    if (c.parcial) parciales.push(c.parcial);
    if (r) return { r, vio, parciales };
    if (c.vaS !== null) vio.push({ t: c.vaS, s: s - META_M, x: x(s - META_M) });
  }
  throw new Error('no llegó');
}
const ondea = (s: number) => 40 + 22 * Math.sin(s / 130);
const lado = (s: number) => 2.5 * Math.sin(s / 90);

describe('el fantasma', () => {
  it('pasa por donde pasó la vuelta, en el mismo segundo, sin tirones', () => {
    const c = new Cronometro(LARGO);
    const { vio } = corre(c, ondea, lado);
    const f = new Fantasma(c.mejor!, LARGO);
    let peor = 0;
    let deLado = 0;
    for (const q of vio) {
      const en = f.en(q.t);
      if (!en) continue;
      peor = Math.max(peor, Math.abs(en.sM - q.s));
      deLado = Math.max(deLado, Math.abs(en.xM - q.x));
    }
    expect(peor).toBeLessThan(0.4);
    expect(deLado).toBeLessThan(0.3);
    // Su velocidad tampoco salta de un cuadro al otro.
    let antes = f.en(5)!.sM;
    let va = 0;
    for (let t = 5 + 1 / 60; t < 40; t += 1 / 60) {
      const s = f.en(t)!.sM;
      const v = (s - antes) * 60;
      if (va) expect(Math.abs(v - va)).toBeLessThan(2.5);
      [antes, va] = [s, v];
    }
  });
  it('una vuelta guardada antes, sin su recorrido, también corre: por en medio', () => {
    const c = new Cronometro(LARGO);
    const { vio } = corre(c, ondea, lado);
    const { s, pasos } = c.mejor!;
    const f = new Fantasma({ s, pasos }, LARGO);
    for (const q of vio.filter((_, i) => i % 200 === 0)) {
      const en = f.en(q.t)!;
      expect(Math.abs(en.sM - q.s)).toBeLessThan(6);
      expect(en.xM).toBe(0);
    }
  });
  it('antes de la raya y después de llegar no hay nadie; y se puede preguntar hacia atrás', () => {
    const c = new Cronometro(LARGO);
    corre(c, ondea, lado);
    const f = new Fantasma(c.mejor!, LARGO);
    expect(f.en(-1)).toBeNull();
    expect(f.en(NaN)).toBeNull();
    expect(f.en(c.mejor!.s + 0.1)).toBeNull();
    const a = f.en(10)!;
    f.en(50);
    expect(f.en(10)).toEqual(a);
  });
  it('si te paras a media vuelta, se para contigo y no retrocede', () => {
    const c = new Cronometro(LARGO);
    corre(c, (s) => (s > 1000 && s < 1000.4 ? 0.1 : 35), () => 0);
    const f = new Fantasma(c.mejor!, LARGO);
    let va = 0;
    for (let t = 0; t < c.mejor!.s; t += 0.05) {
      const { sM } = f.en(t)!;
      expect(sM).toBeGreaterThanOrEqual(va - 1e-9);
      va = sM;
    }
  });
});

describe('guardar la vuelta con su recorrido', () => {
  const almacen = (cabe = Infinity) => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void (v.length > cabe ? (() => { throw new Error('lleno'); })() : m.set(k, v)) };
  };
  const vuelta = (): Mejor => {
    const c = new Cronometro(LARGO);
    corre(c, ondea, lado);
    return c.mejor!;
  };
  it('va y vuelve igual, al milímetro de tiempo y a la decena de centímetros', () => {
    const a = almacen();
    const m = vuelta();
    expect(guardarVuelta(a, 'uno', m)).toBe(true);
    const l = leerVueltas(a).get('uno')!;
    expect(l.trazo!.length).toBe(m.trazo!.length);
    expect(l.trazo!.length).toBe(2 * (LARGO / 10 - 1));
    for (let i = 0; i < l.trazo!.length; i++) expect(Math.abs(l.trazo![i]! - m.trazo![i]!)).toBeLessThan(i & 1 ? 0.051 : 0.00051);
  });
  it('si no cabe todo, suelta primero el recorrido de los otros motores, y los tiempos se quedan', () => {
    const suelto = almacen();
    guardarVuelta(suelto, 'uno', vuelta());
    const a = almacen([...suelto.m.values()][0]!.length * 1.5);
    guardarVuelta(a, 'uno', vuelta());
    expect(guardarVuelta(a, 'dos', vuelta())).toBe(true);
    const l = leerVueltas(a);
    expect([l.get('uno')!.trazo, l.get('dos')!.trazo?.length]).toEqual([undefined, 2 * (LARGO / 10 - 1)]);
    expect(l.get('uno')!.s).toBeGreaterThan(0);
  });
  it('un recorrido roto se tira, y queda el tiempo', () => {
    const a = almacen();
    a.setItem('blocky.motores.vueltas', JSON.stringify([{ nombre: 'x', s: 80, pasos: [1, 2], trazo: [1, 'no'] }, { nombre: 'y', s: 80, pasos: [1, 2], trazo: [1] }]));
    const l = leerVueltas(a);
    expect([...l.values()].map((v) => [v.s, v.trazo])).toEqual([[80, undefined], [80, undefined]]);
  });
});

describe('los parciales', () => {
  it('dos por vuelta, que con el resto suman el tiempo, y dicen cuánto ganaste en ese tercio', () => {
    const c = new Cronometro(LARGO);
    const a = corre(c, () => 30, () => 0);
    expect(a.parciales.map((p) => [p.n, p.contraS])).toEqual([[1, null], [2, null]]);
    for (const p of a.parciales) expect(p.s).toBeCloseTo(1000 / 30, 1);
    // Más rápido solo en el segundo tercio.
    const b = corre(c, (s) => (s >= 1000 && s < 2000 ? 40 : 30), () => 0);
    expect(b.parciales[0]!.contraS!).toBeCloseTo(0, 1);
    expect(b.parciales[1]!.contraS!).toBeCloseTo(1000 / 40 - 1000 / 30, 1);
    expect(b.r.contraS!).toBeCloseTo(b.parciales[1]!.contraS!, 1);
  });
});

describe('la cuenta regresiva', () => {
  it('tres, dos, uno, ya: un pito por número, a cualquier ritmo de dibujo, y se va sola', () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 10]) {
      const c = new Cuenta();
      expect([c.espera, c.dice]).toEqual([false, '']);
      c.empieza();
      const suena: string[] = [];
      const dice: string[] = [];
      let espera = 0;
      for (let t = 0; t < 6; t += dt) {
        const q = c.avanzar(dt);
        if (q) suena.push(q);
        if (c.dice && dice.at(-1) !== c.dice) dice.push(c.dice);
        if (c.espera) espera += dt;
      }
      expect(suena).toEqual(['cuenta', 'cuenta', 'cuenta', 'ya']);
      expect(dice).toEqual(['3', '2', '1', '¡Ya!']);
      expect(espera).toBeGreaterThan(2.4);
      expect(espera).toBeLessThan(3);
      expect(c.t).toBeNull();
    }
  });
  it('se puede saltar y volver a pedir', () => {
    const c = new Cuenta();
    c.empieza();
    c.avanzar(0.1);
    c.quita();
    expect([c.espera, c.avanzar(0.1)]).toEqual([false, null]);
    c.empieza();
    expect(c.avanzar(0.1)).toBe('cuenta');
  });
});

describe('la pantalla que se esconde', () => {
  const anda = (d: Despeja, s: number, v: number) => {
    for (let t = 0; t < s; t += 1 / 60) d.avanzar(1 / 60, v);
    return d.solo;
  };
  it('se va a los pocos segundos de ir andando y vuelve al buscarla o al parar', () => {
    const d = new Despeja();
    expect(anda(d, 20, 0)).toBe(false);
    expect(anda(d, QUEDA_S - 0.2, 20)).toBe(false);
    expect(anda(d, 0.5, 20)).toBe(true);
    d.llama();
    expect(d.solo).toBe(false);
    expect(anda(d, 1, 20)).toBe(false);
    expect(anda(d, QUEDA_S, 20)).toBe(true);
    expect(anda(d, 1, 0)).toBe(true);
    expect(anda(d, 1, 0)).toBe(false);
  });
  it('los avisos salen solo cuando algo trabaja y no parpadean', () => {
    const a = new Avisos();
    const q = { abs: false, empuje: false, agarre: 40, velMs: 20 };
    expect(a.avanzar(0.03, q)).toEqual({ abs: false, empuje: false, agarre: null });
    expect(a.avanzar(0.03, { ...q, abs: true, agarre: 110 })).toEqual({ abs: true, empuje: false, agarre: 'derrapa' });
    expect(a.avanzar(0.2, q)).toMatchObject({ abs: true, agarre: 'derrapa' });
    expect(a.avanzar(0.5, q)).toMatchObject({ abs: false, agarre: null });
    expect(a.avanzar(0.03, { ...q, agarre: 120, velMs: 1 }).agarre).toBeNull();
    expect([50, 90, 105].map(diceAgarre)).toEqual(['bien', 'al límite', 'derrapa']);
  });
  it('fantasma y cuenta vienen puestos y se pueden quitar', () => {
    expect([AJUSTES_NORMALES.fantasma, AJUSTES_NORMALES.cuenta]).toEqual([true, true]);
    const lee = (x: object) => leerManejar({ getItem: () => JSON.stringify(x), setItem: () => {} });
    expect([lee({}).fantasma, lee({ fantasma: false }).fantasma, lee({ cuenta: false }).cuenta]).toEqual([true, false, false]);
  });
});
