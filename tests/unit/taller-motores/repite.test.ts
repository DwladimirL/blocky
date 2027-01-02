// «Manejar» (F21): la repetición: que pase lo mismo que pasó, a cualquier ritmo, y que quien la filma vea siempre al carro.
import { describe, expect, it } from 'vitest';
import { Marcha, type Suceso } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { Realizador } from '../../../src/taller-motores/manejar/camaras';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { orilla } from '../../../src/taller-motores/manejar/orilla';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { GUARDA_S, Grabadora, type Repeticion } from '../../../src/taller-motores/manejar/repite';
import { Piloto } from './piloto';

const pista = new Pista();
const DT = 1 / 60;

function maneja(segundos: number, dt = DT) {
  const c = normalizar(DE_FABRICA.find((x) => x.id === 'v8-cruzado')!.config);
  const m = new Marcha(c);
  const k = new CarroEnPista(m, pista, c);
  const piloto = new Piloto(k, c);
  const g = new Grabadora();
  m.encender();
  for (let i = 0; i < 1500; i++) m.avanzar(0.001);
  m.sacarSucesos();
  k.poner(700);
  const fue: { t: number; sM: number; xM: number; rpm: number }[] = [];
  const sucesos: Suceso[] = [];
  let t = 0;
  for (; t < segundos; t += dt) {
    piloto.maneja();
    k.avanzar(dt);
    g.avanzar(dt, k, m);
    const l = m.sacarSucesos();
    g.suceso(l);
    sucesos.push(...l);
    fue.push({ t, sM: k.sM, xM: k.xM, rpm: m.rpm });
    k.golpe = k.patada = 0;
  }
  return { k, m, g, fue, sucesos };
}
const pasa = (r: Repeticion, dt: number, mira: () => void = () => {}): Suceso[] => {
  const l: Suceso[] = [];
  for (let i = 0; i < 1e5 && !r.acabo; i++) {
    l.push(...r.avanzar(dt));
    mira();
  }
  return l;
};

describe('Manejar · la repetición', () => {
  const { k, m, g, fue, sucesos } = maneja(14);

  it('pasa por donde pasó el carro, con las mismas vueltas y los mismos cambios, y no toca al de verdad', () => {
    const [s, v] = [k.sM, m.velMs];
    const r = g.repetir(k, pista)!;
    const van: Suceso[] = [];
    for (const q of fue.slice(1)) {
      van.push(...r.avanzar(DT));
      expect(Math.abs(r.carro.sM - q.sM)).toBeLessThan(0.02 + DT * m.velMs * 0.05);
      expect(Math.abs(r.carro.xM - q.xM)).toBeLessThan(0.02);
      expect(Math.abs(r.motor.rpm / q.rpm - 1)).toBeLessThan(0.02);
    }
    expect(van.filter((x) => x === 'cambio-sube').length).toBe(sucesos.filter((x) => x === 'cambio-sube').length);
    expect(van).toContain('cambio-sube');
    expect([k.sM, m.velMs]).toEqual([s, v]);
  });

  it('a pocos cuadros por segundo pasa todo lo que sonó, y a muchos va parejo', () => {
    const r = g.repetir(k, pista)!;
    expect(pasa(r, 0.25).filter((x) => x === 'cambio-sube')).toEqual(pasa(g.repetir(k, pista)!, 1 / 240).filter((x) => x === 'cambio-sube'));
    const q = g.repetir(k, pista)!;
    let antes = q.carro.sM;
    pasa(q, 1 / 240, () => {
      const anda = (q.carro.sM - antes) * 240;
      expect(anda).toBeGreaterThanOrEqual(-1e-9);
      expect(anda).toBeLessThan(70);
      antes = q.carro.sM;
    });
  });

  it('en cámara lenta tarda más, el motor baja de tono y todo corre más despacio', () => {
    const [a, b] = [g.repetir(k, pista)!, g.repetir(k, pista)!];
    b.ritmo = 0.3;
    for (let i = 0; i < 60; i++) a.avanzar(DT);
    for (let i = 0; i < 200; i++) b.avanzar(DT);
    expect(b.carro.sM).toBeCloseTo(a.carro.sM, 1);
    expect(b.motor.rpm / a.motor.rpm).toBeCloseTo(0.3, 2);
    expect(b.carro.vMs / a.carro.vMs).toBeCloseTo(0.3, 2);
  });

  it('guarda solo lo último, y parado no gasta', () => {
    const largo = maneja(GUARDA_S + 6);
    expect(largo.g.duraS).toBeGreaterThan(GUARDA_S - 0.5);
    expect(largo.g.duraS).toBeLessThan(GUARDA_S + 0.5);
    expect(largo.g.repetir(largo.k, pista)!.carro.sM).toBeGreaterThan(largo.fue[0]!.sM + 50);
    const dura = g.duraS;
    const c = maneja(1);
    c.m.velMs = 0;
    for (let i = 0; i < 600; i++) c.g.avanzar(DT, c.k, c.m);
    expect(c.g.duraS).toBeLessThan(3);
    expect(g.duraS).toBe(dura);
    expect(new Grabadora().repetir(k, pista)).toBeNull();
  });

  it('si a medio camino lo devolvieron a la pista, salta; no cruza el monte volando', () => {
    const q = maneja(3);
    const de = q.k.sM;
    q.k.poner(de + 900, 0, 20);
    for (let i = 0; i < 120; i++) {
      q.k.avanzar(DT);
      q.g.avanzar(DT, q.k, q.m);
    }
    const r = q.g.repetir(q.k, pista)!;
    pasa(r, 1 / 300, () => expect(r.carro.sM < de + 2 || r.carro.sM > de + 898).toBe(true));
  });
});

describe('Manejar · quién filma', () => {
  const clavado = orilla(pista);
  const vuelta = (v: number, mira: (e: ReturnType<Realizador['avanzar']>, s: number) => void, dt = 1 / 30) => {
    const r = new Realizador(pista, clavado);
    r.empieza();
    for (let s = 0; s < pista.largoM; s += v * dt) mira(r.avanzar(dt, { sM: s, xM: 1.5 * Math.sin(s / 60), desvia: 0, vMs: v }), s);
  };

  it('en la vuelta salen todas las tomas y cada una dura lo suficiente para entenderla', () => {
    for (const v of [18, 45]) {
      const tomas = new Set<string>();
      const duran: number[] = [];
      let van = 0;
      vuelta(v, (e) => {
        tomas.add(e.toma);
        if (e.corta && van) {
          duran.push(van);
          van = 0;
        }
        van += 1 / 30;
      });
      expect([...tomas].sort()).toEqual(['costado', 'orilla', 'persigue', 'rueda', 'trompa']);
      expect(Math.min(...duran)).toBeGreaterThan(0.55);
      expect(duran.filter((d) => d < 1).length / duran.length).toBeLessThan(0.15);
    }
  });

  it('ninguna cámara queda metida en la baranda, en un poste ni dentro del carro', () => {
    vuelta(30, (e, s) => {
      const pared = pista.paredM(e.en.sM);
      if (e.toma === 'orilla') {
        expect(Math.abs(Math.abs(e.en.xM) - pared)).toBeGreaterThan(0.3);
        // En puente o túnel no hay detrás: va por dentro, más alta que el carro.
        if (Math.abs(e.en.xM) < pared) expect(e.en.altoM).toBeGreaterThan(2.2);
        for (const o of clavado) if (o.xM < 0 && Math.abs(o.sM - e.en.sM) < 1.2) expect.fail(`hay un ${o.clase} en ${o.sM}`);
      } else {
        expect(Math.abs(e.en.xM)).toBeLessThan(pared);
        expect(Math.hypot(e.en.sM - s, e.en.xM - 1.5 * Math.sin(s / 60))).toBeGreaterThan(2.4);
      }
    });
  });

  it('la de la orilla sigue al carro y acerca el lente cuando va lejos', () => {
    let [cerca, lejos] = [0, 90];
    vuelta(40, (e, s) => {
      if (e.toma !== 'orilla') return;
      expect(Math.abs(e.mira.sM - s)).toBeLessThan(4);
      expect(Math.abs(e.en.sM - s)).toBeLessThan(85);
      if (Math.abs(e.en.sM - s) < 5) cerca = Math.max(cerca, e.campo);
      if (Math.abs(e.en.sM - s) > 50) lejos = Math.min(lejos, e.campo);
    });
    expect(cerca).toBeGreaterThan(35);
    expect(lejos).toBeLessThan(9.1);
  });
});
