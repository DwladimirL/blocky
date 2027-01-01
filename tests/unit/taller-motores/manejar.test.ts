import { describe, expect, it } from 'vitest';
import { sopla } from '../../../src/taller-motores/manejar/adentro';
import { CHILLA_DESDE, VozLlantas, arrastre, chillido, crujido, rueda, tonoChillidoHz } from '../../../src/taller-motores/manejar/llantas';
import { Camino, LUGARES_CAMINO, VUELTA, ecoDe, type TramoCamino } from '../../../src/taller-motores/manejar/lugares';
import { ORILLA_CADA_M, carroEn, frenteAViga, orejaDe, rebotes, tonoDoppler } from '../../../src/taller-motores/manejar/oido';
import { BATALLA_M, PesoCarro, cargaAtras, curvaG, usoLlantas } from '../../../src/taller-motores/manejar/peso';
import { CAMINO_QUIETO, SonidoCamino, type EstadoCamino } from '../../../src/taller-motores/manejar/sonido-camino';

const FS = 24000;
const CUADRO = 400;
const solo = (lugar: TramoCamino['lugar'], largoM = 4000) => new Camino([{ lugar, largoM, radioM: null }]);
const energia = (x: Float32Array, a = 0, b = x.length) => Math.sqrt(x.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
/** Lo fuerte que suena una frecuencia en un pedazo (Goertzel con ventana). */
function nota(x: Float32Array, hz: number, a: number, n: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    re += x[a + i]! * w * Math.cos((2 * Math.PI * hz * i) / FS);
    im += x[a + i]! * w * Math.sin((2 * Math.PI * hz * i) / FS);
  }
  return Math.hypot(re, im) / n;
}
const masFuerte = (x: Float32Array, de: number, a: number, desde: number, n: number): number => {
  let mejor = de;
  for (let hz = de; hz <= a; hz += 1) if (nota(x, hz, desde, n) > nota(x, mejor, desde, n)) mejor = hz;
  return mejor;
};

/** El carro anda `seg` a velocidad pareja con un tono (o lo que diga `entra`) en lugar de motor. */
function anda(c: Camino, e: Partial<EstadoCamino>, seg: number, entra: (i: number) => number = (i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / FS)) {
  const s = new SonidoCamino(FS, c);
  const n = Math.floor((seg * FS) / CUADRO) * CUADRO;
  const izq = Float32Array.from({ length: n }, (_, i) => entra(i));
  const der = izq.slice();
  const e0 = { ...CAMINO_QUIETO, llantas: 0, ...e };
  for (let i = 0; i < n; i += CUADRO) {
    s.fijar({ ...e0, sM: e0.sM + (e0.velMs * i) / FS });
    s.procesar(izq.subarray(i, i + CUADRO), der.subarray(i, i + CUADRO));
  }
  return { izq, der, s };
}

describe('los lugares del camino', () => {
  it('la vuelta mide 3,2 km y junta los tramos del mismo lugar, también en la meta', () => {
    const c = new Camino();
    expect(c.largoM).toBe(3200);
    expect(VUELTA.reduce((s, t) => s + t.largoM, 0)).toBe(3200);
    expect(c.en(1100)).toMatchObject({ lugar: 'tunel', largoM: 420, desdeM: 1020, dentroM: 80 });
    // La recta de la meta: 720 m antes y 420 después.
    for (const s of [2500, 100, 3300]) expect(c.en(s)).toMatchObject({ lugar: 'abierto', largoM: 1140, sigue: 'cerro' });
    expect(c.en(100)).toMatchObject({ desdeM: -720, faltaM: 320 });
    expect(c.en(2500)).toMatchObject({ desdeM: 2480, faltaM: 1120 });
    expect(c.en(3200 * 5 + 1100)).toMatchObject({ lugar: 'tunel', desdeM: 3200 * 5 + 1020 });
  });

  it('el eco sale de las medidas: unos 2 s en el túnel, menos de 1 en el puente y nada al aire libre', () => {
    const { tunel, puente, cerro, abierto } = LUGARES_CAMINO;
    const t = ecoDe(tunel, 420);
    expect(t.segundos).toBeGreaterThan(1.8);
    expect(t.segundos).toBeLessThan(2.3);
    expect(ecoDe(puente, 380).segundos).toBeLessThan(1);
    expect(ecoDe(puente, 380).fuerza).toBeLessThan(t.fuerza / 2);
    for (const l of [cerro, abierto]) expect(ecoDe(l, 500)).toEqual({ segundos: 0, fuerza: 0 });
    // Más largo o más ancho, más eco; paredes que se comen más, menos.
    expect(ecoDe(tunel, 100).segundos).toBeLessThan(t.segundos);
    expect(ecoDe({ ...tunel, izqM: 9, derM: 9, techoM: 8 }, 420).segundos).toBeGreaterThan(t.segundos);
    expect(ecoDe({ ...tunel, absorbe: 0.5 }, 420).segundos).toBeLessThan(t.segundos);
  });
});

describe('desde dónde se oye', () => {
  it('cada pared devuelve el sonido por su lado; más cerca, más pronto y más fuerte', () => {
    const oye = (x: number, l = LUGARES_CAMINO.cerro) => rebotes('atras', carroEn(0, x), orejaDe('atras', carroEn(0, x)), l);
    const [izq, der, techo] = oye(0);
    expect(der).toBeNull();
    expect(techo).toBeNull();
    expect(izq!.lado).toBeLessThan(0);
    const cerca = oye(3)[0]!;
    expect(cerca.recorreM).toBeLessThan(izq!.recorreM);
    expect(cerca.fuerza).toBeGreaterThan(izq!.fuerza);
    expect(oye(0, LUGARES_CAMINO.tunel).filter(Boolean)).toHaveLength(3);
  });

  it('la orilla espera quieta y cambia de sitio a la mitad, cuando el carro está igual de lejos de los dos', () => {
    const a = orejaDe('orilla', carroEn(ORILLA_CADA_M * 2 + 50, 0));
    expect(orejaDe('orilla', carroEn(ORILLA_CADA_M * 2 - 50, 0))).toEqual(a);
    expect(orejaDe('orilla', carroEn(ORILLA_CADA_M * 2 + ORILLA_CADA_M / 2 + 1, 0)).sM).toBe(a.sM + ORILLA_CADA_M);
  });

  it('las vigas rebotan solo al pasar frente a ellas', () => {
    expect(frenteAViga(26, 13)).toBeCloseTo(1, 5);
    expect(frenteAViga(32.5, 13)).toBeLessThan(0.15);
  });
});

describe('el peso y las llantas', () => {
  it('acelerando carga atrás, frenando adelante, y la curva sale de la velocidad y el radio', () => {
    expect(cargaAtras(0)).toBe(0.5);
    expect(cargaAtras(0.8)).toBeGreaterThan(0.6);
    expect(cargaAtras(-0.8)).toBeLessThan(0.4);
    expect(curvaG(30, null)).toBe(0);
    expect(curvaG(30, 100)).toBeCloseTo(0.917, 2);
    expect(curvaG(30, -100)).toBeCloseTo(-0.917, 2);
  });

  it('el agarre se gasta entre acelerar, frenar y doblar', () => {
    const nada = usoLlantas({ ejeG: 0, ladoG: 0 }, 1.2);
    expect(nada).toEqual({ delante: 0, atras: 0 });
    // En curva pareja los dos ejes van igual; pisar el gas gasta atrás y frenar gasta adelante.
    const curva = usoLlantas({ ejeG: 0, ladoG: 1 }, 1.2);
    expect(curva.delante).toBeCloseTo(1 / 1.2, 5);
    expect(curva.atras).toBeCloseTo(curva.delante, 5);
    expect(usoLlantas({ ejeG: 0.5, ladoG: 0.8 }, 1.2).atras).toBeGreaterThan(usoLlantas({ ejeG: 0, ladoG: 0.8 }, 1.2).atras);
    expect(usoLlantas({ ejeG: -0.8, ladoG: 0 }, 1.2).delante).toBeGreaterThan(0.6);
    expect(usoLlantas({ ejeG: 0.4, ladoG: 0 }, 1.2, 9).atras).toBeGreaterThan(1.3);
    expect(usoLlantas({ ejeG: 0, ladoG: 1 }, 1.8).delante).toBeLessThan(curva.delante);
  });

  it('se sienta, se clava y se ladea: llega tarde, se pasa un poco y se asienta', () => {
    const p = new PesoCarro(1500);
    let tope = 0;
    p.avanzar(1 / 60, { ejeG: 0.8, ladoG: 0 });
    expect(p.cabeceo).toBeLessThan(0.006);
    for (let i = 0; i < 240; i++) {
      p.avanzar(1 / 60, { ejeG: 0.8, ladoG: -1 });
      tope = Math.max(tope, p.cabeceo);
    }
    const quieto = (0.8 * 1.7 * Math.PI) / 180;
    expect(p.cabeceo).toBeCloseTo(quieto, 4);
    expect(tope).toBeGreaterThan(quieto * 1.1);
    expect(p.ladeo).toBeCloseTo((-3 * Math.PI) / 180, 4);
    for (let i = 0; i < 30; i++) p.avanzar(1 / 60, { ejeG: -1, ladoG: 0 });
    expect(p.cabeceo).toBeLessThan(0);
  });

  it('crujen al acercarse a su límite, chillan al pasarlo y rugen al irse de largo, cada vez más graves; y ruedan 30 dB más por cada diez veces', () => {
    for (const s of [0, 0.3, 0.6]) expect(crujido(s) + chillido(s, 0) + arrastre(0)).toBe(0);
    expect(crujido(0.9)).toBeGreaterThan(0.3);
    expect(chillido(CHILLA_DESDE, 5)).toBe(0);
    expect(chillido(1.05, 0.5)).toBeLessThan(0.15);
    expect(chillido(1.5, 4)).toBe(1);
    expect(arrastre(2)).toBe(0);
    expect(arrastre(12)).toBe(1);
    expect(tonoChillidoHz(14)).toBeLessThan(tonoChillidoHz(1) - 300);
    expect(20 * Math.log10(rueda(50) / rueda(5))).toBeCloseTo(30, 5);
  });

  it('en la curva chillan más las de afuera', () => {
    const v = new VozLlantas(FS);
    v.fijar({ velMs: 30, resbalaDelante: 1.4, resbalaAtras: 1.1, arrastraDelanteMs: 2, arrastraAtrasMs: 1, carga: 1, hueco: 0 });
    let [i, d] = [0, 0];
    for (let k = 0; k < FS; k++) {
      v.paso();
      i += v.izq ** 2;
      d += v.der ** 2;
    }
    expect(d).toBeGreaterThan(4 * i);
  });

  it('las de atrás pisan la junta después de las de adelante, según la velocidad', () => {
    const entre = (velMs: number) => {
      const v = new VozLlantas(FS);
      v.fijar({ velMs, resbalaDelante: 0, resbalaAtras: 0, arrastraDelanteMs: 0, arrastraAtrasMs: 0, carga: 0, hueco: 1 });
      v.junta();
      const f = Float32Array.from({ length: FS / 2 }, () => (v.paso(), v.izq));
      const golpe = (a: number) => energia(f, a, a + 240);
      let mejor = 0;
      for (let k = 1200; k < f.length - 240; k += 24) if (golpe(k) > (mejor ? golpe(mejor) : 0)) mejor = k;
      return mejor / FS;
    };
    expect(entre(20)).toBeCloseTo(BATALLA_M / 20, 1);
    expect(entre(10)).toBeCloseTo(BATALLA_M / 10, 1);
  });
});

describe('lo que llega al oído', () => {
  it('desde el carro, al aire libre, el motor suena como sale: nada lo mueve ni lo colorea', () => {
    const { izq, der } = anda(solo('abierto'), { velMs: 40, sM: 100 }, 1);
    expect(energia(izq, FS / 2)).toBeCloseTo((0.8 * 0.3) / Math.SQRT2, 3);
    expect([...der.subarray(FS / 2, FS / 2 + 50)]).toEqual([...izq.subarray(FS / 2, FS / 2 + 50)]);
    expect(masFuerte(izq, 420, 460, FS / 2, FS / 4)).toBe(440);
  });

  it('desde la orilla pasa agudo al venir y grave al irse, y cruza de izquierda a derecha', () => {
    const velMs = 40;
    const { izq, der } = anda(solo('abierto'), { camara: 'orilla', velMs, sM: ORILLA_CADA_M * 2 - 100 }, 5);
    const viene = masFuerte(izq, 380, 520, FS * 0.8, FS / 4);
    const seVa = masFuerte(der, 360, 520, FS * 4.2, FS / 4);
    expect(Math.abs(viene - 440 * tonoDoppler(velMs))).toBeLessThan(3);
    expect(Math.abs(seVa - 440 * tonoDoppler(-velMs))).toBeLessThan(3);
    expect(energia(izq, FS, FS * 1.5)).toBeGreaterThan(2 * energia(der, FS, FS * 1.5));
    expect(energia(der, FS * 4, FS * 4.5)).toBeGreaterThan(2 * energia(izq, FS * 4, FS * 4.5));
    const alPasar = energia(izq, FS * 2.5, FS * 2.7);
    expect(alPasar).toBeGreaterThan(4 * energia(izq, 0, FS * 0.4));
  });

  it('el eco del túnel se apaga en el tiempo que se calculó, y sin lugar no queda nada', () => {
    const c = solo('tunel', 420);
    const ruido = (i: number) => (i < FS ? 0.4 * Math.sin(i * i * 0.37) : 0);
    const { izq } = anda(c, { sM: 210 }, 3, ruido);
    const db = (a: number) => 20 * Math.log10(energia(izq, a, a + FS / 4));
    const cae = db(FS * 1.25) - db(FS * 2.25);
    // En los agudos la piedra lo acorta: cae algo más rápido que lo calculado.
    const calculado = 60 / ecoDe(LUGARES_CAMINO.tunel, 420).segundos;
    expect(cae).toBeGreaterThan(calculado * 0.85);
    expect(cae).toBeLessThan(calculado * 1.7);
    expect(energia(anda(c, { sM: 210, lugar: 0 }, 2, ruido).izq, FS * 1.1)).toBeLessThan(1e-5);
    expect(energia(anda(solo('abierto'), {}, 2, ruido).izq, FS * 1.1)).toBeLessThan(1e-5);
  });

  it('cada parte se apaga por su lado', () => {
    const base = { velMs: 40, sM: 100, resbalaDelante: 1.5, resbalaAtras: 1.5, arrastraDelanteMs: 3, arrastraAtrasMs: 3 };
    const callado = () => 0;
    expect(energia(anda(solo('abierto'), { ...base, llantas: 1 }, 1, callado).izq)).toBeGreaterThan(0.01);
    expect(energia(anda(solo('abierto'), { ...base, llantas: 0 }, 1, callado).izq)).toBe(0);
    expect(energia(anda(solo('abierto'), { ...base, motor: 0 }, 1).izq, FS / 2)).toBeLessThan(0.002);
  });

  it('el viento y la carrocería vienen apagados, solo los oye quien va sentado, y crecen con la velocidad', () => {
    const callado = () => 0;
    const suena = (e: Partial<EstadoCamino>) => energia(anda(solo('abierto'), { sM: 100, llantas: 0, ...e }, 2, callado).izq, FS);
    expect(suena({ velMs: 50, resbalaDelante: 2, freno: 1, abs: true })).toBe(0);
    for (const k of ['viento', 'carroceria'] as const) {
      expect(suena({ velMs: 50, [k]: 1, camara: 'orilla' })).toBe(0);
      expect(suena({ velMs: 0, [k]: 1 })).toBeLessThan(1e-4);
      expect(suena({ velMs: 50, [k]: 1 })).toBeGreaterThan(2 * suena({ velMs: 20, [k]: 1 }));
    }
    expect(20 * Math.log10(sopla(30) / sopla(15))).toBeGreaterThan(15);
    // Un vidrio arriba deja afuera buena parte del viento.
    expect(suena({ velMs: 30, viento: 1, camara: 'cabina' })).toBeLessThan(0.75 * suena({ velMs: 30, viento: 1, camara: 'atras' }));
  });

  it('los frenos cantan y bajan de nota al ir parando, y un bache hace crujir la carrocería', () => {
    const callado = () => 0;
    const oye = (e: Partial<EstadoCamino>) => anda(solo('abierto'), { sM: 100, llantas: 0, carroceria: 1, ...e }, 1.5, callado).izq;
    const canta = (velMs: number) => masFuerte(oye({ velMs, freno: 1 }), 120, 700, FS / 2, FS / 2);
    expect(canta(40) / canta(20)).toBeCloseTo(2, 1);
    expect(energia(oye({ velMs: 20, freno: 1, abs: true }), FS / 2)).toBeGreaterThan(1.3 * energia(oye({ velMs: 20, freno: 1 }), FS / 2));
    expect(energia(oye({ velMs: 20, golpe: 0.8 }))).toBeGreaterThan(2 * energia(oye({ velMs: 20 })));
  });

  it('con todo encima a 300 km/h no da números raros ni se pasa del tope', () => {
    for (const camara of ['atras', 'cabina', 'motor'] as const) {
      const { izq, der } = anda(solo('tunel'), { camara, velMs: 83, sM: 100, llantas: 2, viento: 2, carroceria: 2, resbalaDelante: 4, resbalaAtras: 4, arrastraDelanteMs: 20, arrastraAtrasMs: 20, deLado: 1, freno: 1, abs: true, golpe: 1 }, 1.5);
      expect([...izq, ...der].every((x) => Math.abs(x) <= 1)).toBe(true);
    }
  });

  it('una vuelta entera a 300 km/h, saltando de cámara, no truena ni se pasa del tope', () => {
    const s = new SonidoCamino(FS, new Camino());
    const v = 83;
    const camaras = ['atras', 'orilla', 'motor', 'cabina'] as const;
    let [antes, brinco, pico] = [0, 0, 0];
    for (let i = 0; i < 40 * FS; i += CUADRO) {
      const izq = Float32Array.from({ length: CUADRO }, (_, k) => 0.5 * Math.sin((2 * Math.PI * 220 * (i + k)) / FS));
      const der = izq.slice();
      s.fijar({ ...CAMINO_QUIETO, camara: camaras[Math.floor(i / FS / 1.7) % 4]!, velMs: v, sM: (v * i) / FS, llantas: 0 });
      s.procesar(izq, der);
      for (const x of izq) {
        brinco = Math.max(brinco, Math.abs(x - antes));
        pico = Math.max(pico, Math.abs(x));
        antes = x;
      }
    }
    expect(pico).toBeLessThan(0.9);
    // Lo más que cambia entre dos muestras un tono de 220 Hz a todo volumen, con holgura para lo que suman los rebotes.
    expect(brinco).toBeLessThan(0.89 * ((2 * Math.PI * 220 * tonoDoppler(v)) / FS) * 1.6);
  });
});
