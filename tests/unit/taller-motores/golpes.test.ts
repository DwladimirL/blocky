// «Manejar» (F21): los golpes. Qué le hace la baranda al carro y a la cabeza, cuándo un choque lo apaga y cómo vuelve, qué se oye, las chispas, y el volante que se afloja.
import { describe, expect, it } from 'vitest';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CarroEnPista, COSTADO_M, type Choque } from '../../../src/taller-motores/manejar/carro';
import { DESPIERTO, Desmayo, TIEMPOS, mata, vaDerechoA, type Suceso } from '../../../src/taller-motores/manejar/desmayo';
import { Camino } from '../../../src/taller-motores/manejar/lugares';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { CAMINO_QUIETO, SonidoCamino, type EstadoCamino } from '../../../src/taller-motores/manejar/sonido-camino';
import { AL_MORIR, Vibra } from '../../../src/taller-motores/manejar/vibra';
import { Cabeza } from '../../../src/taller-motores/manejar/vista/cabeza';
import { Volante } from '../../../src/taller-motores/manejar/volante';

const pista = new Pista();
const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config);
const GRADO = Math.PI / 180;

/** Un carro que ya va a esa velocidad por la recta, torcido esos grados hacia la baranda de la izquierda. */
function rumboA(kmh: number, grados: number, xM = 4): CarroEnPista {
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 1500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, pista, c);
  k.poner(250, xM, kmh / 3.6);
  let g = 1;
  while (g < c.marchas.length && m.rpmRueda(g) > 0.6 * c.rpmCorte) g++;
  m.pedirMarcha(g);
  k.desvia = grados * GRADO;
  return k;
}
/** Lo lleva contra la baranda: el golpe más fuerte, lo más que se movió la cabeza en centímetros y cuántas décimas antes se oyó venir. */
function pega(kmh: number, grados: number, cuanto = 1) {
  const k = rumboA(kmh, grados);
  const cabeza = new Cabeza(pista);
  let golpe: Choque | null = null;
  let mueve = 0;
  let avisa = 0;
  for (let i = 0; i < 120; i++) {
    k.choque = null;
    k.gas = 0.2;
    if (!golpe && vaDerechoA(k, pista.paredM(k.sM) - COSTADO_M)) avisa++;
    k.avanzar(1 / 60);
    const q = k.choque as Choque | null;
    if (q && (!golpe || q.deltaMs > golpe.deltaMs)) golpe = q;
    cabeza.avanzar(1 / 60, { ejeG: 0, ladoG: 0, carga: 1, velMs: k.vMs, cabeceo: 0, ladeo: 0, sM: k.sM, xM: k.xM, desvia: 0, choque: q }, cuanto);
    if (golpe) mueve = Math.max(mueve, 100 * Math.hypot(cabeza.x, cabeza.y, cabeza.z));
  }
  return { golpe: golpe!, mueve, avisa, cabeza };
}

describe('pegarle a la baranda', () => {
  it('un roce se nota, y un golpe de verdad sacude varias veces más; con la vista quieta, nada', () => {
    const [roce, duro] = [pega(60, 10), pega(100, 35)];
    expect(roce.golpe.deltaMs).toBeLessThan(5);
    expect(roce.mueve).toBeGreaterThan(1);
    expect(duro.mueve).toBeGreaterThan(3 * roce.mueve);
    expect(duro.mueve).toBeLessThan(20);
    expect(Math.hypot(duro.cabeza.x, duro.cabeza.y, duro.cabeza.z)).toBeLessThan(0.01);
    expect(pega(100, 35, 0).mueve).toBeLessThan(1e-6);
  });
  it.each([
    [60, 10, false],
    [120, 10, false],
    [30, 80, false],
    [100, 35, true],
    [60, 80, true],
    [200, 15, true],
  ])('a %d km/h y %d°, ¿lo apaga?: %s; y las llantas solo rechinan antes si sí', (kmh, grados, muere) => {
    const { golpe, avisa } = pega(kmh, grados);
    expect(mata(golpe)).toBe(muere);
    if (muere) expect(avisa).toBeGreaterThan(0);
    else expect(avisa).toBe(0);
  });
});

describe('«Moriste»', () => {
  const correr = (d: Desmayo, hasta: number, dt = 1 / 60): Suceso[] => {
    const l: Suceso[] = [];
    for (let t = 0; t < hasta; t += dt) l.push(...d.avanzar(dt));
    return l;
  };
  it('cada cosa a su hora y una sola vez, y al final no queda nada', () => {
    const d = new Desmayo();
    expect(d.empieza()).toBe(true);
    expect(d.empieza()).toBe(false);
    expect([d.activo, d.maneja, d.frena]).toEqual([true, false, true]);
    expect(correr(d, 7)).toEqual(['hueso', 'coloca', 'titulo', 'despierta', 'maneja', 'fin']);
    expect([d.activo, d.maneja, d.titulo]).toEqual([false, true, false]);
    expect(d.ve()).toEqual(DESPIERTO);
    expect(d.empieza()).toBe(true);
  });
  it('el carro se mueve de sitio solo con todo negro, y el título sale en lo negro', () => {
    const d = new Desmayo();
    d.empieza();
    for (let t = 0; t < 7; t += 1 / 60) {
      const s = d.avanzar(1 / 60);
      if (s.includes('coloca') || s.includes('titulo')) expect(d.ve().cierra).toBe(1);
    }
  });
  it('la luz baja una vez y vuelve una vez: nunca destella', () => {
    const d = new Desmayo();
    d.empieza();
    let [antes, sentido, vueltas, salto] = [1, 0, 0, 0];
    for (let t = 0; t < 7; t += 1 / 60) {
      d.avanzar(1 / 60);
      const { cierra, blanco } = d.ve();
      // Lo que se alcanza a ver, más claro cuanto más blanco.
      const luz = (1 - cierra) * (1 + 0.5 * blanco);
      const va = Math.sign(Math.round((luz - antes) * 1e4));
      if (va && va !== sentido) [sentido, vueltas] = [va, vueltas + 1];
      salto = Math.max(salto, Math.abs(luz - antes));
      antes = luz;
    }
    // Baja, abre, se cansa y abre del todo: menos de una vez por segundo.
    expect(vueltas).toBeLessThanOrEqual(5);
    expect(salto).toBeLessThan(0.06);
  });
  it('se salta con el título a la vista, no antes, y despierta despacio igual', () => {
    const d = new Desmayo();
    d.empieza();
    correr(d, 1);
    expect(d.salta()).toBe(false);
    correr(d, TIEMPOS.sePuedeSaltar - 1 + 0.05);
    expect(d.salta()).toBe(true);
    expect(d.salta()).toBe(false);
    expect(d.ve().cierra).toBeGreaterThan(0.95);
    expect(correr(d, 2.2)).toEqual(['despierta', 'maneja', 'fin']);
    expect(d.activo).toBe(false);
  });
  it('si la pestaña se durmió a mitad, un cuadro larguísimo la termina con todo lo que faltaba, en orden', () => {
    const d = new Desmayo();
    d.empieza();
    correr(d, 1);
    expect(d.avanzar(30)).toEqual(['coloca', 'titulo', 'despierta', 'maneja', 'fin']);
    expect([d.activo, d.maneja]).toEqual([false, true]);
  });
  it('viene prendido, se apaga en Ajustes y así se queda', () => {
    expect(AJUSTES_NORMALES.moriste).toBe(true);
    const guarda = (x: unknown) => ({ getItem: () => JSON.stringify(x) }) as unknown as Storage;
    expect(leerManejar(guarda({ moriste: false })).moriste).toBe(false);
    expect(leerManejar(guarda({ moriste: 'tal vez' })).moriste).toBe(true);
    expect(leerManejar(guarda({})).moriste).toBe(true);
  });
});

describe('lo que se oye', () => {
  const FS = 24000;
  const CUADRO = 128;
  const camino = new Camino();
  /** El nivel y el pico de cada tramo de `cada` segundos, con un tono en lugar de motor. */
  const suena = (seg: number, e: (t: number) => Partial<EstadoCamino>, cada = 0.25) => {
    const s = new SonidoCamino(FS, camino);
    const n = Math.floor((seg * FS) / CUADRO) * CUADRO;
    const izq = Float32Array.from({ length: n }, (_, i) => 0.18 * Math.sin((2 * Math.PI * 440 * i) / FS));
    const der = izq.slice();
    for (let i = 0; i < n; i += CUADRO) {
      // Lo que pasa una vez se dice una vez, como desde la pantalla: cada 1/60 de segundo.
      if (i % (3 * CUADRO) === 0) s.fijar({ ...CAMINO_QUIETO, llantas: 0, viento: 0, carroceria: 1, ...e(i / FS) });
      s.procesar(izq.subarray(i, i + CUADRO), der.subarray(i, i + CUADRO));
    }
    const m = Math.floor(cada * FS);
    const nivel: number[] = [];
    let pico = 0;
    for (let a = 0; a + m <= n; a += m) {
      let suma = 0;
      for (let i = a; i < a + m; i++) {
        suma += (izq[i]! ** 2 + der[i]! ** 2) / 2;
        pico = Math.max(pico, Math.abs(izq[i]!), Math.abs(der[i]!));
      }
      nivel.push(10 * Math.log10(suma / m + 1e-12));
    }
    return { nivel, pico, izq, der };
  };
  it('raspar suena a metal del lado que raspa, más fuerte cuanto más corre, y se calla al despegarse', () => {
    const raspa = (kmh: number) => suena(1.5, (t) => ({ velMs: kmh / 3.6, rapidezMs: kmh / 3.6, motor: 0, raspa: t < 0.75 ? 1 : 0 }));
    const [lento, rapido, nada] = [raspa(20), raspa(110), suena(1.5, () => ({ velMs: 30, rapidezMs: 30, motor: 0 }))];
    expect(rapido.nivel[2]! - lento.nivel[2]!).toBeGreaterThan(6);
    expect(rapido.nivel[4]!).toBeLessThan(rapido.nivel[2]! - 12);
    expect(rapido.nivel[2]! - nada.nivel[2]!).toBeGreaterThan(6);
    expect(rapido.pico).toBeLessThan(1);
    const lado = (x: Float32Array) => Math.hypot(...x.subarray(FS * 0.25, FS * 0.7));
    expect(lado(rapido.izq)).toBeGreaterThan(1.1 * lado(rapido.der));
  });
  it('la secuencia entera no se satura: el motor se aleja hasta callarse y al despertar queda justo como estaba', () => {
    const d = new Desmayo();
    let t0 = 0;
    const r = suena(9, (t) => {
      const e: Partial<EstadoCamino> = {};
      if (t >= 1 && t0 < 1) {
        d.empieza();
        e.choque = { fuerza: 1, lado: 1 };
      }
      const pasa = d.avanzar(t >= 1 && t0 >= 1 ? t - t0 : 0);
      t0 = t;
      if (pasa.includes('hueso')) e.suena = 'hueso';
      if (pasa.includes('titulo')) e.suena = 'titulo';
      return { ...e, lejos: d.ve().lejos, muere: d.activo };
    });
    const en = (t: number) => r.nivel[Math.round(t / 0.25)]!;
    expect(r.pico).toBeLessThan(1);
    expect(en(1)).toBeGreaterThan(en(0.5) + 4);
    // Justo antes del título, casi silencio; con él, suena; y al final, igual que antes de pegar.
    expect(en(3)).toBeLessThan(en(0.5) - 20);
    expect(en(3.5)).toBeGreaterThan(en(3) + 8);
    expect(Math.abs(en(8.5) - en(0.5))).toBeLessThan(0.3);
  });
});

describe('el volante en las manos', () => {
  const llevar = (flojo: number, giro: number, cuanto = 1) => {
    const v = new Volante();
    const l = Array.from({ length: 60 }, () => v.avanzar(1 / 60, { giro, flojo, velMs: 30 }, cuanto) - giro);
    return { cede: l.slice(30).reduce((a, b) => a + b, 0) / 30 / GRADO, mas: Math.max(...l.map(Math.abs)) / GRADO };
  };
  it('mientras agarran no hace nada; al pasarse cede unos grados hacia donde ya iba; con la vista quieta, tampoco', () => {
    expect(llevar(0, 1.5).mas).toBe(0);
    for (const s of [1, -1]) {
      const { cede, mas } = llevar(1, 1.5 * s);
      expect(s * cede).toBeGreaterThan(5);
      expect(mas).toBeLessThan(11);
    }
    expect(llevar(1, 1.5, 0).mas).toBe(0);
    expect(Math.abs(llevar(1, 0).cede)).toBeLessThan(0.5);
  });
  it('en el carro: pesa en la curva que agarra, y se afloja al doblar de más', () => {
    const dobla = (volante: number) => {
      const k = rumboA(80, 0, -4);
      for (let i = 0; i < 72; i++) {
        k.gas = 0.25;
        k.pideVolante = volante;
        k.avanzar(1 / 60);
      }
      return k;
    };
    const [bien, pasado] = [dobla(0.4), dobla(1)];
    expect(bien.pesa).toBeGreaterThan(0.7);
    expect(bien.flojo).toBeLessThan(0.05);
    expect(pasado.flojo).toBeGreaterThan(0.6);
    expect(pasado.pesa).toBeLessThan(0.6 * bien.pesa);
  });
  it('en el mando: la curva pesa, se cae al pasarse, y morir es un solo golpe a fondo', () => {
    const suave = (pesa: number, flojo: number) => {
      const v = new Vibra();
      let s = 0;
      for (let i = 0; i < 30; i++) s = v.avanzar(1 / 60, { resbala: 0.3, arrastraMs: 0, pesa, flojo, abs: false, golpe: 0, patada: 0, piso: 'asfalto', baranda: false, kmh: 100 })?.suave ?? s;
      return s;
    };
    expect(suave(0.2, 0)).toBe(0);
    expect(suave(1, 0)).toBeGreaterThan(0.2);
    expect(suave(0.3, 1)).toBeLessThan(0.6 * suave(1, 0));
    expect(AL_MORIR.fuerte).toBe(1);
    expect(AL_MORIR.ms).toBeLessThan(500);
  });
});
