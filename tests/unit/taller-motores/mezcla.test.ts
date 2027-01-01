// BL-T25-SONIDO · cómo se acomodan los sonidos de «Manejar»: el motor cede a la llanta, una voz por llanta, el rodar por dentro, la cabina y el golpe del cambio.
import { describe, expect, it } from 'vitest';
import { Carroceria, retumbo } from '../../../src/taller-motores/manejar/adentro';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { VozLlantas, cantaLado, type EstadoLlantas } from '../../../src/taller-motores/manejar/llantas';
import { AgarreATiempo, CABINA_S, CEDE_DB, CedeSitio, RespuestaCabina, rebotesCabina } from '../../../src/taller-motores/manejar/mezcla';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { CAMINO_QUIETO, SonidoCamino, type EstadoCamino } from '../../../src/taller-motores/manejar/sonido-camino';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { Sensacion } from '../../../src/taller-motores/sensacion';

const FS = 48000;
const pista = new Pista();
const db = (x: number) => 20 * Math.log10(x);
/** Lo fuerte de una nota en un pedazo, con ventana. */
function nota(x: ArrayLike<number>, hz: number, a = 0, n = x.length - a): number {
  let [re, im] = [0, 0];
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    re += x[a + i]! * w * Math.cos((2 * Math.PI * hz * i) / FS);
    im += x[a + i]! * w * Math.sin((2 * Math.PI * hz * i) / FS);
  }
  return Math.hypot(re, im) / n;
}
/** Lo fuerte de una banda: varias notas juntas. */
const banda = (x: ArrayLike<number>, de: number, a: number, desde: number) => {
  let e = 0;
  for (let hz = de; hz <= a; hz += 20) e += nota(x, hz, desde, 24000) ** 2;
  return Math.sqrt(e);
};
const rms = (x: ArrayLike<number>, a = 0, b = x.length) => {
  let e = 0;
  for (let i = a; i < b; i++) e += x[i]! ** 2;
  return Math.sqrt(e / (b - a));
};
const tres = ['v8-cruzado', 'v8-biturbo', 'v8-chico'] as const;
const motor = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);

describe('el motor le hace sitio a la llanta', () => {
  const tonos = [200, 800, 1400, 5000];
  const pasa = (chilla: (i: number) => number) => {
    const s = new CedeSitio(FS);
    return Float64Array.from({ length: FS }, (_, i) => (s.paso(0.1 * tonos.reduce((t, hz) => t + Math.sin((2 * Math.PI * hz * i) / FS), 0), 0, chilla(i)), s.izq));
  };
  it('sin chillido sale tal cual', () => {
    const x = pasa(() => 0);
    for (const i of [1, 999, 47000]) expect(x[i]).toBe(0.1 * tonos.reduce((t, hz) => t + Math.sin((2 * Math.PI * hz * i) / FS), 0));
  });
  it('con la llanta chillando cede entre 4 y 8 dB donde ella canta, y casi nada en los graves y en el filo', () => {
    const [antes, con] = [pasa(() => 0), pasa(() => 0.5)];
    const baja = tonos.map((hz) => db(nota(antes, hz, 24000, 24000) / nota(con, hz, 24000, 24000)));
    expect(baja[1]).toBeGreaterThan(4);
    expect(baja[1]).toBeLessThan(8);
    expect(baja[2]).toBeGreaterThan(4);
    expect(baja[2]).toBeLessThan(8);
    expect(Math.abs(baja[0]!)).toBeLessThan(0.8);
    expect(Math.abs(baja[3]!)).toBeLessThan(0.8);
    expect(CEDE_DB).toBeLessThanOrEqual(8);
  });
  it('no respira con los pulsos del antibloqueo', () => {
    const s = new CedeSitio(FS);
    let [min, max] = [1, 0];
    for (let i = 0; i < FS; i++) {
      s.paso(0, 0, ((i * 11) / FS) % 1 < 0.55 ? 0.5 : 0.07);
      if (i > FS / 2) [min, max] = [Math.min(min, s.cede), Math.max(max, s.cede)];
    }
    expect(max - min).toBeLessThan(0.15);
  });
});

describe('una voz por llanta', () => {
  const suena = (e: Partial<EstadoLlantas>) => {
    const v = new VozLlantas(FS);
    v.fijar({ velMs: 30, resbalaDelante: 0, resbalaAtras: 0, arrastraDelanteMs: 0, arrastraAtrasMs: 0, carga: 0, hueco: 0, ...e });
    const [i, d] = [new Float64Array(FS), new Float64Array(FS)];
    for (let k = 0; k < FS; k++) {
      v.paso();
      [i[k], d[k]] = [v.izq, v.der];
    }
    return { i, d, grita: v.grita };
  };
  it('la de afuera canta casi todo, y las dos juntas suenan igual de fuerte en recta que en curva', () => {
    expect(cantaLado(-1, 1)).toBeGreaterThan(4 * cantaLado(1, 1));
    for (const c of [-1, -0.4, 0, 0.7, 1]) expect(cantaLado(1, c) ** 2 + cantaLado(-1, c) ** 2).toBeCloseTo(2, 9);
  });
  it('se oye por qué lado se va: a la derecha en una curva a la izquierda, y al revés', () => {
    const e = { resbalaDelante: 1.5, arrastraDelanteMs: 3 };
    const [izquierda, derecha] = [suena({ ...e, carga: 0.9 }), suena({ ...e, carga: -0.9 })];
    expect(db(rms(izquierda.d, 24000) / rms(izquierda.i, 24000))).toBeGreaterThan(6);
    expect(db(rms(derecha.i, 24000) / rms(derecha.d, 24000))).toBeGreaterThan(6);
  });
  it('las de atrás cantan más grave que las de adelante: se distingue cuál eje se suelta', () => {
    const grave = (x: Float64Array) => banda(x, 800, 920, 24000) / banda(x, 960, 1060, 24000);
    expect(grave(suena({ resbalaAtras: 1.5, arrastraAtrasMs: 3 }).d)).toBeGreaterThan(2 * grave(suena({ resbalaDelante: 1.5, arrastraDelanteMs: 3 }).d));
  });
  it('rodando no le pide nada al motor', () => expect(suena({ resbalaDelante: 0.85, resbalaAtras: 0.85 }).grita).toBe(0));
});

describe('rodar por dentro', () => {
  const retumba = (velMs: number, aspero?: number) => {
    const c = new Carroceria(FS);
    c.fijar({ velMs, deLado: 0, cierra: 1, freno: 0, abs: false, aspero });
    return Float64Array.from({ length: FS * 1.5 }, () => (c.paso(0), c.izq));
  };
  it('es grave: lo de arriba de 1 kHz queda 25 dB abajo', () => {
    const x = retumba(30);
    expect(db(banda(x, 80, 300, 48000) / banda(x, 1000, 1220, 48000))).toBeGreaterThan(25);
  });
  it('crece con la velocidad y con lo áspero del asfalto', () => {
    expect(retumbo(50)).toBeGreaterThan(1.8 * retumbo(30));
    expect(retumbo(0)).toBe(0);
    expect(rms(retumba(30, 1.4), 24000)).toBeGreaterThan(1.25 * rms(retumba(30, 1), 24000));
  });
});

describe('la cabina', () => {
  const impulso = () => {
    const c = new RespuestaCabina(FS);
    return Float64Array.from({ length: 9600 }, (_, i) => (c.paso(i ? 0 : 1, i ? 0 : 1), c.izq));
  };
  it('se apaga entre 60 y 80 ms', () => {
    const h = impulso();
    const queda = (ms: number) => 2 * db(rms(h, (ms * FS) / 1000) * Math.sqrt(h.length - (ms * FS) / 1000)) - 2 * db(rms(h) * Math.sqrt(h.length));
    expect(queda(40) / 2).toBeGreaterThan(-60);
    expect(queda(85) / 2).toBeLessThan(-60);
    expect(CABINA_S).toBe(0.07);
  });
  it('cada oído tiene sus rebotes, todos dentro de la cabina y ninguno más fuerte que lo directo', () => {
    const [i, d] = [rebotesCabina(1), rebotesCabina(-1)];
    expect(i.map((r) => r.s)).not.toEqual(d.map((r) => r.s));
    for (const r of [...i, ...d]) {
      expect(r.s).toBeGreaterThan(0);
      expect(r.s).toBeLessThan(0.012);
      expect(r.g).toBeLessThan(1);
    }
  });
  it('no toca los graves del motor ni le cambia la voz: menos de 4 dB en cualquier nota', () => {
    const h = impulso();
    for (const hz of [63, 125, 250, 350, 500, 630, 800, 1000, 1250, 1600, 2000, 3000]) {
      let [re, im] = [1, 0];
      h.forEach((v, i) => {
        re += v * Math.cos((2 * Math.PI * hz * i) / FS);
        im -= v * Math.sin((2 * Math.PI * hz * i) / FS);
      });
      expect(Math.abs(db(Math.hypot(re, im))), `${hz} Hz`).toBeLessThan(hz < 200 ? 0.5 : 4);
    }
  });
});

describe('todo junto', () => {
  const ruido = (() => {
    let s = 7;
    return Float32Array.from({ length: FS }, () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) / 2147483648) * 0.1);
  })();
  const camino = (e: Partial<EstadoCamino>, entra = ruido) => {
    const s = new SonidoCamino(FS, pista);
    const [a, b] = [entra.slice(), entra.slice()];
    for (let i = 0; i < a.length; i += 800) {
      s.fijar({ ...CAMINO_QUIETO, sM: 300, velMs: 30, rapidezMs: 30, lugar: 0, ...e });
      s.procesar(a.subarray(i, i + 800), b.subarray(i, i + 800));
    }
    return a;
  };
  it('mientras la llanta agarra, el motor suena igual que con las llantas apagadas', () => {
    const e = { llantas: 1, resbalaDelante: 0.85 };
    const [juntos, llanta, sin] = [camino(e), camino({ ...e, motor: 0 }), camino({ llantas: 0 })];
    const con = juntos.map((v, i) => v - llanta[i]!);
    for (const hz of [700, 1000, 1500]) expect(Math.abs(db(banda(con, hz, hz + 200, 24000) / banda(sin, hz, hz + 200, 24000)))).toBeLessThan(0.1);
  });
  it('con las llantas apagadas en los ajustes, el motor no cede', () => {
    expect(camino({ llantas: 0, resbalaDelante: 2, arrastraDelanteMs: 5 })).toEqual(camino({ llantas: 0 }));
  });
  it('afuera no hay cabina, y con las ventanas abajo hay menos que con ellas arriba', () => {
    const cambia = (camara: EstadoCamino['camara']) => {
      const [con, sin] = [camino({ camara, cabina: 1 }), camino({ camara, cabina: 0 })];
      return rms(con.map((v, i) => v - sin[i]!), 24000) / rms(sin, 24000);
    };
    expect(cambia('orilla')).toBe(0);
    expect(cambia('atras')).toBeGreaterThan(0.02);
    expect(cambia('cabina')).toBeGreaterThan(1.5 * cambia('atras'));
  });
  it('el ajuste se guarda, y quien ya tenía los suyos lo recibe en lo normal', () => {
    const lee = (v: object) => leerManejar({ getItem: () => JSON.stringify(v), setItem: () => {} });
    expect(AJUSTES_NORMALES.cabina).toBe(1);
    expect(lee({ viento: 0 }).cabina).toBe(1);
    expect(lee({ cabina: 0 }).cabina).toBe(0);
    expect(lee({ cabina: 9 }).cabina).toBe(2);
  });
});

describe('el golpe del cambio', () => {
  it.each(tres)('%s: el embrague suena cuando entra el empujón, a menos de 30 ms', (id) => {
    const c = motor(id);
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 1500; i++) m.avanzar(0.001);
    const k = new CarroEnPista(m, pista, c);
    k.poner(200);
    m.automatica = true;
    m.pedirMarcha(1);
    const [s, agarre] = [new Sensacion(), new AgarreATiempo()];
    const dt = 1 / 120;
    const tarda: number[] = [];
    let empujes: number[] = [];
    let [cambia, suena] = [-1, -1];
    for (let t = 0; t < 9 && tarda.length < 2; t += dt) {
      k.gas = t > 0.5 ? 1 : 0;
      k.avanzar(dt);
      const sucesos = m.sacarSucesos();
      const golpes = agarre.pasa(s.avanzar(dt, m, c, m.resultado, sucesos), k.patada, m.velMs, dt);
      k.patada = 0;
      if (sucesos.includes('cambio-sube')) {
        [cambia, suena] = [t, -1];
        empujes = [];
      }
      if (cambia < 0) continue;
      empujes.push(m.tren.empujeG);
      if (golpes.some((g) => g.tipo === 'acople')) suena = t - cambia;
      if (t - cambia < 0.3) continue;
      const hueco = Math.min(...empujes.slice(0, 24));
      const desde = empujes.indexOf(hueco);
      const vuelve = Math.max(...empujes.slice(desde, desde + 18));
      tarda.push(Math.abs(empujes.findIndex((e, i) => i > desde && e > (hueco + vuelve) / 2) * dt - suena));
      cambia = -1;
    }
    expect(tarda).toHaveLength(2);
    for (const x of tarda) expect(x).toBeLessThan(0.03);
  });
  it('pisar el gas poco a poco no patea', () => {
    const c = motor('v8-cruzado');
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 1500; i++) m.avanzar(0.001);
    const k = new CarroEnPista(m, pista, c);
    k.poner(200, 0, 30);
    m.automatica = false;
    m.pedirMarcha(4);
    for (let i = 0; i < 240; i++) k.avanzar(1 / 120);
    k.patada = 0;
    for (let i = 0; i < 180; i++) {
      k.gas = i / 180;
      k.avanzar(1 / 120);
    }
    expect(k.patada).toBe(0);
  });
  it('parado, el embrague suena al momento; andando, espera al empujón y como mucho 90 ms', () => {
    const g = { tipo: 'acople', fuerza: 1 } as const;
    const a = new AgarreATiempo();
    expect(a.pasa([g], 0, 0, 0.016)).toEqual([g]);
    expect(a.pasa([g, { tipo: 'dientes', fuerza: 1 }], 0, 20, 0.016)).toEqual([{ tipo: 'dientes', fuerza: 1 }]);
    expect(a.pasa([], 0.5, 20, 0.016)).toEqual([g]);
    expect(a.pasa([g], 0, 20, 0.05)).toEqual([]);
    expect(a.pasa([], 0, 20, 0.05)).toEqual([]);
    expect(a.pasa([], 0, 20, 0.05)).toEqual([g]);
    expect(a.pasa([], 0, 20, 0.05)).toEqual([]);
  });
});
