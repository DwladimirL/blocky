import { describe, expect, it } from 'vitest';
import { calcular } from '../../../src/taller-motores/calculo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { AYUDAS, CarroEnPista, LLANTAS, deLado, picoRad, pierde, type ClaveAyuda } from '../../../src/taller-motores/manejar/carro';
import { VozLlantas } from '../../../src/taller-motores/manejar/llantas';
import { ANCHO_M, ESQUINAS, Pista } from '../../../src/taller-motores/manejar/pista';
import { Piloto } from './piloto';

const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
const pista = new Pista();
/** Un patio de asfalto tan ancho que nadie llega a la orilla, para probar derrapes. */
class Patio extends Pista {
  override readonly anchoM = 2000;
  override paredM = () => Infinity;
}
const patio = new Patio();
const metros = Array.from({ length: Math.floor(pista.largoM) }, (_, s) => s);

function carro(id = 'v8-cruzado', ayuda: ClaveAyuda = 'normal', agarre?: number, donde = pista) {
  const c = de(id);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 1500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, donde, c, agarre);
  k.ayuda = ayuda;
  return { k, m, c };
}
/** Entra a fondo a la curva con el volante a medias y devuelve lo más que se le fue la cola, en grados, y a los cuántos segundos pasó de 20. */
function aFondoEnCurva(id: string, ayuda: ClaveAyuda, agarre?: number) {
  const { k, m } = carro(id, ayuda, agarre, patio);
  k.poner(200, 0, 16);
  m.pedirMarcha(2);
  let cola = 0;
  let seSuelta = Infinity;
  for (let i = 0; i < 180; i++) {
    k.gas = i > 40 ? 1 : 0.3;
    k.pideVolante = 0.6;
    k.avanzar(1 / 60);
    cola = Math.max(cola, (Math.abs(k.derrape) * 180) / Math.PI);
    if (cola > 20) seSuelta = Math.min(seSuelta, i / 60);
  }
  return { cola, seSuelta };
}

describe('los tres carros', () => {
  it.each([
    ['v8-cruzado', 517, 6800, 620],
    ['v8-biturbo', 1014, 7000, 1057],
    ['v8-chico', 420, 7800, 430],
  ])('%s da lo que dice su ficha, a un 6 %%, y no detona', (id, ps, rpm, nm) => {
    const r = calcular(de(id));
    const p = r.potenciaKW * 1.35962;
    expect(Math.abs(p / ps - 1)).toBeLessThan(0.06);
    expect(Math.abs(r.rpmPotencia / rpm - 1)).toBeLessThan(0.06);
    expect(Math.abs(r.parMaxNm / nm - 1)).toBeLessThan(0.06);
    expect(r.detona).toBeLessThan(0.5);
  });

  it('con las cuatro ruedas empujando sale más rápido que con dos', () => {
    const a100 = (traccion: 'atras' | 'cuatro') => {
      const m = new Marcha({ ...de('v8-chico'), agarre: 0.8, traccion });
      m.encender();
      for (let i = 0; i < 1500; i++) m.avanzar(0.001);
      m.salidaAFondo();
      for (let i = 0; i < 12000 && !m.prueba!.a100; i++) m.avanzar(0.001);
      return m.prueba!.a100!;
    };
    expect(a100('cuatro')).toBeLessThan(a100('atras') - 1);
  });
});

describe('la pista', () => {
  it('mide unos 4 km y se cierra: el final y el principio son el mismo sitio, a la misma altura y con el mismo rumbo', () => {
    expect(pista.largoM).toBeGreaterThan(3900);
    expect(pista.largoM).toBeLessThan(4300);
    const a = pista.punto(pista.largoM - 0.001);
    const b = pista.punto(0);
    for (const c of ['x', 'y', 'z', 'curva', 'cuesta', 'peralte'] as const) expect(a[c]).toBeCloseTo(b[c], 1);
    expect(Math.cos(a.rumbo - b.rumbo)).toBeGreaterThan(0.999);
    expect(pista.punto(pista.largoM * 3 + 100).z).toBeCloseTo(pista.punto(100).z, 6);
    expect(pista.noCierraM).toBeLessThan(20);
  });

  it('no da saltos: cada metro avanza uno, y ni el rumbo ni la cuesta brincan', () => {
    for (const s of metros) {
      const [a, b] = [pista.punto(s), pista.punto(s + 1)];
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(1, 1);
      expect(Math.abs(b.y - a.y - a.cuesta)).toBeLessThan(0.02);
      expect(Math.abs(b.curva - a.curva)).toBeLessThan(0.002);
    }
  });

  it('no se cruza ni se arrima a sí misma: siempre queda sitio para los árboles', () => {
    const p = metros.filter((s) => s % 10 === 0).map((s) => ({ s, ...pista.punto(s) }));
    let cerca = Infinity;
    for (const a of p) for (const b of p) if (Math.min(Math.abs(a.s - b.s), pista.largoM - Math.abs(a.s - b.s)) > 150) cerca = Math.min(cerca, Math.hypot(a.x - b.x, a.z - b.z));
    expect(cerca).toBeGreaterThan(4 * ANCHO_M);
  });

  it('sube y baja de verdad: más de 50 m entre lo alto y lo bajo, bajadas de más del 10 %, una cresta que aligera y un valle que aprieta', () => {
    const p = metros.map((s) => pista.punto(s));
    const de = (c: 'y' | 'cuesta' | 'valle') => [Math.min(...p.map((x) => x[c])), Math.max(...p.map((x) => x[c]))] as const;
    expect(de('y')[1] - de('y')[0]).toBeGreaterThan(50);
    expect(de('cuesta')[0]).toBeLessThan(-0.1);
    expect(de('cuesta')[1]).toBeGreaterThan(0.1);
    expect(de('cuesta')[1]).toBeLessThan(0.16);
    // A 144 km/h la cresta quita más de tres décimas del peso y el valle suma otro tanto.
    expect((de('valle')[0] * 40 ** 2) / 9.81).toBeLessThan(-0.3);
    expect((de('valle')[1] * 40 ** 2) / 9.81).toBeGreaterThan(0.3);
  });

  it('el peralte ayuda en cada curva, y la horquilla de losas es la más inclinada', () => {
    for (const s of metros) {
      const p = pista.punto(s);
      if (Math.abs(p.curva) > 0.004) expect(p.curva * p.peralte).toBeGreaterThan(0);
    }
    const masInclinada = metros.reduce((a, s) => (Math.abs(pista.punto(s).peralte) > Math.abs(pista.punto(a).peralte) ? s : a), 0);
    expect(pista.en(masInclinada).lugar).toBe('losas');
  });

  it('una esquina que no cabe lo dice', () => {
    expect(() => new Pista(ESQUINAS.map((e, i) => (i === 5 ? { ...e, radioM: 400 } : e)))).toThrow(/no cabe/);
  });

  it('los baches miden milímetros, crecen con lo gastado y no son iguales a los dos lados', () => {
    const rms = (g: number) => Math.sqrt(metros.reduce((a, s) => a + pista.bacheM(s, 0.8, g) ** 2, 0) / metros.length) * 1000;
    expect(rms(1)).toBeGreaterThan(1);
    expect(rms(1)).toBeLessThan(3);
    expect(rms(2) / rms(1)).toBeCloseTo(2, 3);
    expect(metros.some((s) => Math.abs(pista.bacheM(s, 0.8, 2) - pista.bacheM(s, -0.8, 2)) > 0.002)).toBe(true);
  });
});

describe('las llantas', () => {
  it('agarran más hasta su pico y después menos; la que más agarra se suelta antes y más de golpe', () => {
    for (const { agarre } of Object.values(LLANTAS)) {
      const pico = picoRad(agarre);
      expect(deLado(pico, agarre)).toBeCloseTo(1, 2);
      expect(deLado(pico / 2, agarre)).toBeLessThan(0.95);
      expect(deLado(1.4, agarre)).toBeLessThan(0.97);
      expect(deLado(-pico, agarre)).toBeCloseTo(-1, 2);
    }
    expect(picoRad(LLANTAS.pista.agarre)).toBeLessThan(picoRad(LLANTAS.calle.agarre));
    expect(pierde(LLANTAS.pista.agarre)).toBeGreaterThan(pierde(LLANTAS.dura.agarre));
  });

  it('el piano canta con la velocidad y el pasto suena más que el asfalto', () => {
    const FS = 24000;
    const oye = (piso: 'asfalto' | 'piano' | 'pasto') => {
      const v = new VozLlantas(FS);
      v.fijar({ velMs: 27, resbalaDelante: 0, resbalaAtras: 0, arrastraDelanteMs: 0, arrastraAtrasMs: 0, carga: 0, hueco: 0, piso, pisoLado: 1 });
      let [izq, der] = [0, 0];
      for (let i = 0; i < FS; i++) {
        v.paso();
        izq += v.izq ** 2;
        der += v.der ** 2;
      }
      return { izq, der };
    };
    expect(oye('piano').der).toBeGreaterThan(3 * oye('asfalto').der);
    expect(oye('pasto').der).toBeGreaterThan(3 * oye('asfalto').der);
    expect(oye('piano').der).toBeGreaterThan(2 * oye('piano').izq);
  });
});

describe('el carro en la pista', () => {
  it.each(['v8-cruzado', 'v8-biturbo', 'v8-chico'])('%s da una vuelta entera en Normal sin salirse del asfalto', (id) => {
    const { k, m, c } = carro(id);
    k.poner(60);
    const p = new Piloto(k, c);
    let [t, menos, mas] = [0, 1, 1];
    for (; k.sM < 60 + pista.largoM && t < 200; t += 1 / 60) {
      p.maneja();
      k.avanzar(1 / 60);
      expect(k.piso).toBe('asfalto');
      expect(Math.abs(k.derrape)).toBeLessThan(0.3);
      menos = Math.min(menos, k.carga);
      mas = Math.max(mas, k.carga);
    }
    expect(t).toBeLessThan(135);
    expect(m.estado).toBe('encendido');
    expect(menos).toBeLessThan(0.75);
    expect(mas).toBeGreaterThan(1.4);
  });

  it('a fondo en plena curva: Normal lo sujeta, Deportivo deja salir la cola y Apagado se va de trompo', () => {
    const [n, d, a] = (Object.keys(AYUDAS) as ClaveAyuda[]).map((x) => aFondoEnCurva('v8-biturbo', x).cola);
    expect(n).toBeLessThan(12);
    expect(d).toBeGreaterThan(n!);
    expect(d).toBeLessThan(35);
    expect(a).toBeGreaterThan(45);
  });

  it('con la llanta dura se va antes que con la de pista', () => {
    const suelta = (l: keyof typeof LLANTAS) => aFondoEnCurva('v8-cruzado', 'apagado', LLANTAS[l].agarre).seSuelta;
    expect(suelta('dura')).toBeLessThan(suelta('pista') - 0.1);
  });

  it('la bajada empuja y la subida frena', () => {
    const rueda = (s: number) => {
      const { k, m } = carro();
      k.poner(s, 0, 20);
      for (let i = 0; i < 60; i++) k.avanzar(1 / 60);
      return m.velMs - 20;
    };
    const cuestas = metros.map((s) => pista.punto(s).cuesta);
    const recta = (s: number) => Math.abs(pista.punto(s + 10).curva) < 1e-4;
    const rectas = metros.filter((s) => recta(s) && recta(s + 10));
    expect(rueda(rectas.reduce((a, s) => (cuestas[s]! < cuestas[a]! ? s : a)))).toBeGreaterThan(0.5);
    expect(rueda(rectas.reduce((a, s) => (cuestas[s]! > cuestas[a]! ? s : a)))).toBeLessThan(-0.9);
  });

  it('frena en lo que dan sus llantas, sin trabarse, y en el pasto tarda más', () => {
    const frena = (x: number, agarre: number) => {
      const { k, m } = carro('v8-cruzado', 'normal', agarre);
      k.poner(150, x, 30);
      k.freno = 1;
      let t = 0;
      for (; m.velMs > 1 && t < 12; t += 1 / 60) k.avanzar(1 / 60);
      return t;
    };
    expect(frena(0, 1.25)).toBeCloseTo(29 / (1.25 * 0.95 * 9.81), 0);
    expect(frena(0, 0.75)).toBeGreaterThan(frena(0, 1.25) * 1.3);
    expect(frena(8, 1.25)).toBeGreaterThan(frena(0, 1.25) * 1.3);
  });

  it('la reversa entra solo con el carro quieto, retrocede hacia donde se dobla y saca el carro de la baranda', () => {
    const { k, m } = carro();
    const pasan = (s: number) => {
      for (let i = 0; i < s * 60; i++) k.avanzar(1 / 60);
      m.sacarSucesos();
    };
    k.poner(150, 0, 12);
    expect(m.pedirMarcha(-1)).toBe(false);
    k.freno = 1;
    pasan(2.5);
    k.freno = 0;
    // De frente contra la baranda, apuntando afuera.
    k.poner(150, pista.paredM(150) - 1, 0);
    k.desvia = 0.9;
    expect(m.pedirMarcha(-1)).toBe(true);
    pasan(0.6);
    const [s0, x0] = [k.sM, k.xM];
    k.gas = 0.35;
    pasan(2);
    expect(m.atras).toBe(true);
    expect(k.vMs).toBeLessThan(-1);
    expect(k.sM).toBeLessThan(s0 - 0.5);
    expect(k.xM).toBeLessThan(x0 - 1);
    // Yendo para atrás no entra primera; parado, sí, y sale hacia adelante.
    expect(m.pedirMarcha(1)).toBe(false);
    [k.gas, k.freno] = [0, 1];
    pasan(2);
    expect(m.pedirMarcha(1)).toBe(true);
    [k.gas, k.freno] = [0.35, 0];
    pasan(2);
    expect(m.atras).toBe(false);
    expect(k.vMs).toBeGreaterThan(1);
  });

  it('de reversa va despacio, dobla para donde apuntan las ruedas y no da números raros', () => {
    const { k, m } = carro('v8-cruzado', 'apagado', undefined, patio);
    k.poner(200);
    m.pedirMarcha(-1);
    k.gas = 1;
    for (let i = 0; i < 360; i++) {
      k.pideVolante = i > 180 ? 1 : 0;
      k.avanzar(1 / 60);
      expect(Number.isFinite(k.sM + k.xM + k.desvia + k.ladoMs + k.usoAtras + m.rpm)).toBe(true);
      if (i === 180) expect(k.vMs).toBeLessThan(-5);
      // Volante a la izquierda y para atrás: la trompa se va a la derecha, medio segundo después de empezar a girarlo.
      if (i === 210) expect(k.desvia).toBeLessThan(-0.05);
    }
    expect(k.rapidezMs).toBeLessThan(25);
  });

  it('en el banco del taller no hay reversa', () => {
    const m = new Marcha(de('v8-cruzado'));
    m.encender();
    for (let i = 0; i < 1500; i++) m.avanzar(0.001);
    expect(m.pedirMarcha(-1)).toBe(false);
  });

  it('la baranda lo para: no la cruza, un roce lo frena poco y de frente lo deja casi parado', () => {
    const choca = (desvia: number) => {
      const { k, m } = carro();
      k.poner(150, 4, 40);
      k.desvia = desvia;
      let golpe = 0;
      let lejos = 0;
      for (let i = 0; i < 60; i++) {
        k.avanzar(1 / 60);
        golpe = Math.max(golpe, k.golpe);
        k.golpe = 0;
        lejos = Math.max(lejos, Math.abs(k.xM));
      }
      expect(lejos).toBeLessThanOrEqual(pista.paredM(k.sM) - 0.9);
      expect(Number.isFinite(m.velMs + k.desvia + k.ladoMs)).toBe(true);
      return { v: m.velMs, golpe };
    };
    const [roce, frente] = [choca(0.06), choca(1.2)];
    expect(roce.v).toBeGreaterThan(28);
    expect(frente.v).toBeLessThan(15);
    expect(frente.golpe).toBeGreaterThan(roce.golpe);
  });

  it('en el puente y en el túnel la orilla queda más cerca', () => {
    const en = (lugar: string) => metros.filter((s) => pista.en(s).lugar === lugar).map((s) => pista.paredM(s));
    expect(Math.max(...en('puente'))).toBeLessThan(6);
    expect(Math.max(...en('tunel'))).toBeLessThan(6.3);
    expect(Math.min(...en('losas'))).toBeCloseTo(6.9, 1);
    expect(Math.min(...metros.map((s) => pista.paredM(s)))).toBeGreaterThan(pista.anchoM / 2 + 0.9);
  });
});
