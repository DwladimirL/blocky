// «Manejar» (F21): lo que hay a la orilla y lo que suena al pasar: dónde va cada cosa, un aviso por cosa, el soplo del lado que es, la grava y el golpe de presión del túnel.
import { describe, expect, it } from 'vitest';
import { frenadas, marcas, orilla } from '../../../src/taller-motores/manejar/orilla';
import { Vecindad, VozPasa, type PorPasar } from '../../../src/taller-motores/manejar/pasa';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { subeConVueltas } from '../../../src/taller-motores/manejar/mezcla';
import { CAMINO_QUIETO, SonidoCamino } from '../../../src/taller-motores/manejar/sonido-camino';

const FS = 48000;
const pista = new Pista();
const cosas = orilla(pista);

describe('la orilla de la pista', () => {
  it('nada estorba el asfalto ni va dentro del túnel o del puente, y va en orden', () => {
    for (const c of cosas) {
      if (c.clase !== 'arco') expect(Math.abs(c.xM), `${c.clase} en ${c.sM}`).toBeGreaterThan(pista.paredM(c.sM));
      expect(['tunel', 'puente']).not.toContain(pista.en(c.sM).lugar);
    }
    expect(cosas.every((c, i) => !i || cosas[i - 1]!.sM <= c.sM)).toBe(true);
    expect(orilla(pista)).toBe(cosas);
  });
  it('cada frenada lleva sus letreros antes de la curva, y las flechas van por fuera', () => {
    const f = frenadas(pista);
    expect(f.length).toBeGreaterThanOrEqual(5);
    for (const z of f) {
      const suyos = cosas.filter((c) => c.clase === 'letrero' && Math.abs(c.sM - (z.curvaM - c.dice)) < 1);
      expect(suyos.length, `frenada en ${z.curvaM}`).toBeGreaterThanOrEqual(1);
      for (const s of suyos) expect(Math.sign(s.xM)).toBe(-z.dobla);
    }
    for (const c of cosas) if (c.clase === 'flecha') expect(Math.sign(c.xM)).toBe(-Math.sign(pista.punto(c.sM).curva));
  });
  it('los postes solo van en las rectas', () => {
    const postes = cosas.filter((c) => c.clase === 'poste');
    expect(postes.length).toBeGreaterThan(80);
    for (const p of postes) expect(Math.abs(pista.punto(p.sM).curva)).toBeLessThan(0.003);
  });
  it('la goma crece hacia la curva y fuera de las frenadas no hay', () => {
    const m = marcas(pista);
    const z = frenadas(pista).reduce((a, b) => (b.quitaMs > a.quitaMs ? b : a));
    expect(m[Math.round(z.curvaM) % m.length]!).toBeGreaterThan(2 * m[Math.round(z.desdeM + 0.25 * (z.curvaM - z.desdeM)) % m.length]!);
    expect(m.filter((x) => x > 0).length / m.length).toBeLessThan(0.45);
  });
});

describe('lo que pasa junto al carro', () => {
  /** Una vuelta y media a esa velocidad. */
  const da = (v: number, dt: number) => {
    const u = new Vecindad(cosas, pista.largoM);
    const l: (PorPasar & { s: number })[] = [];
    for (let s = 5; s < pista.largoM + 5; s += v * dt) for (const p of u.mira(s, 0, v)) l.push({ ...p, s: s + p.enS * v });
    return l;
  };
  it('cada cosa se avisa una sola vez, antes de llegar, y a cualquier ritmo de dibujo', () => {
    for (const [v, dt] of [[50, 1 / 60], [72, 1 / 24], [12, 1 / 120]] as const) {
      const l = da(v, dt);
      expect(Math.abs(l.length - cosas.length)).toBeLessThanOrEqual(3);
      expect(l.every((p) => p.enS > 0 && p.enS < 0.3)).toBe(true);
    }
  });
  it('parado, de reversa o puesto en otro sitio no suena nada', () => {
    const u = new Vecindad(cosas, pista.largoM);
    for (let i = 0; i < 100; i++) expect(u.mira(300, 0, 2)).toEqual([]);
    expect(u.mira(2000, 0, 50)).toEqual([]);
    expect(u.mira(300, 0, 50)).toEqual([]);
  });

  const rms = (x: readonly number[]) => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);
  it('sopla más del lado por donde pasa, más fuerte cuanto más rápido, y se calla solo', () => {
    const oye = (v: number) => {
      const z = new VozPasa(FS);
      z.fijar(v, false, 0, [{ lado: 1, fuerza: 1, enS: 0.1, duraS: 0.08, hz: 900 }]);
      const [i, d]: [number[], number[]] = [[], []];
      for (let k = 0; k < FS * 0.3; k++) {
        z.paso();
        i.push(z.afuera[0]!);
        d.push(z.afuera[1]!);
      }
      return [rms(i.slice(0, 9000)), rms(d.slice(0, 9000)), rms(i.slice(-4800))] as const;
    };
    const [izq, der, cola] = oye(50);
    expect(izq).toBeGreaterThan(1.8 * der);
    expect(cola).toBe(0);
    expect(izq).toBeGreaterThan(2.5 * oye(25)[0]);
  });
  it('la grava pega solo en la tierra, unas quince veces por segundo a 70 km/h, y suelta las últimas piedras al volver', () => {
    const z = new VozPasa(FS);
    const cuenta = (s: number) => {
      let n = 0;
      let antes = 0;
      for (let k = 0; k < FS * s; k++) {
        z.paso();
        const a = Math.abs(z.grava[0]!) + Math.abs(z.grava[1]!);
        if (a > 1e-3 && antes < 1e-6) n++;
        antes = a;
      }
      return n / s;
    };
    z.fijar(20, false, 0, []);
    expect(cuenta(1)).toBe(0);
    z.fijar(20, true, 1, []);
    const n = cuenta(4);
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(24);
    z.fijar(20, false, 0, []);
    cuenta(6);
    expect(cuenta(2)).toBe(0);
  });
  it('al entrar al túnel los oídos se tapan un momento; puesto adentro de golpe, no', () => {
    const t = pista.largoM;
    let boca = 0;
    while (pista.en(boca).lugar !== 'tunel' && boca < t) boca++;
    const suena = (desde: number, hasta: number) => {
      const c = new SonidoCamino(FS, pista);
      const v = 50;
      let pico = 0;
      // Solo lo grave: ahí el viento casi no suena.
      let [g1, g2] = [0, 0];
      const k = 1 - Math.exp((-2 * Math.PI * 70) / FS);
      const [a, b] = [new Float32Array(128), new Float32Array(128)];
      for (let s = desde, i = 0; s < hasta; s += (v * 128) / FS, i++) {
        if (i % 6 === 0) c.fijar({ ...CAMINO_QUIETO, camara: 'cabina', sM: s, velMs: v, motor: 0, llantas: 0, lugar: 0, viento: 1e-2, carroceria: 0 });
        a.fill(0);
        b.fill(0);
        c.procesar(a, b);
        for (const x of a) {
          g1 += (x - g1) * k;
          g2 += (g1 - g2) * k;
          pico = Math.max(pico, Math.abs(g2));
        }
      }
      return pico;
    };
    expect(suena(boca - 30, boca + 30)).toBeGreaterThan(3 * suena(boca + 40, boca + 100));
  });
});

describe('el motor, más fuerte cuanto más arriba', () => {
  it('a fondo sube parejo de media vuelta al tope; sin gas sube menos', () => {
    const db = (x: number, g: number) => 20 * Math.log10(subeConVueltas(x, g));
    for (let x = 0.5; x < 1; x += 0.05) expect(db(x + 0.05, 1)).toBeGreaterThan(db(x, 1));
    expect(db(1, 1) - db(0.5, 1)).toBeGreaterThan(5);
    expect(db(1, 1) - db(0.5, 1)).toBeLessThan(7);
    expect(db(1, 0)).toBeLessThan(0.6 * db(1, 1));
    expect(subeConVueltas(0.1, 1)).toBe(1);
    expect(db(1.1, 1)).toBeCloseTo(db(1, 1));
  });
});
