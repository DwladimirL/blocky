// «Manejar» (F21): que cada carro se sienta distinto y como uno de verdad. Las metas de frenar y de agarrar de lado son de pruebas de pista publicadas de tres carros de esas clases.
import { describe, expect, it } from 'vitest';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CARROS, carroDe, type ClaveCarro } from '../../../src/taller-motores/manejar/carros';
import { CarroEnPista, type ClaveAyuda } from '../../../src/taller-motores/manejar/carro';
import { chillido } from '../../../src/taller-motores/manejar/llantas';
import { PesoCarro } from '../../../src/taller-motores/manejar/peso';
import { Pista, type PuntoPista } from '../../../src/taller-motores/manejar/pista';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

/** Asfalto plano y sin orilla. */
class Patio extends Pista {
  override readonly anchoM = 4000;
  override paredM = () => Infinity;
  override punto(s: number, o?: PuntoPista): PuntoPista {
    return Object.assign(super.punto(s, o), { curva: 0, cuesta: 0, valle: 0, peralte: 0 });
  }
}
const patio = new Patio();
const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
const TRES = ['v8-cruzado', 'v8-biturbo', 'v8-chico'] as const;

function carro(id: string, ayuda: ClaveAyuda = 'normal', cual?: ClaveCarro) {
  const c = de(id);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 1500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, patio, c, c.agarre, cual ? CARROS[cual] : undefined);
  k.ayuda = ayuda;
  return { k, m };
}
const chilla = (k: CarroEnPista) => Math.max(chillido(k.resbalaDelante, k.arrastraDelanteMs), chillido(k.resbalaAtras, k.arrastraAtrasMs));

describe('qué carro le toca a cada motor', () => {
  it('por lo que pesa, lo que agarra y las ruedas que empuja; y se puede escoger otro', () => {
    expect(TRES.map((id) => carroDe(de(id)))).toEqual(['cupe', 'musculo', 'central']);
    for (const f of DE_FABRICA) expect(CARROS[carroDe(normalizar(f.config))]).toBeDefined();
    const con = (v: unknown) => leerManejar({ getItem: () => JSON.stringify(v), setItem() {} });
    expect(AJUSTES_NORMALES).toMatchObject({ carro: 'suyo', viento: 1, carroceria: 1 });
    expect(con({ carro: 'kart', viento: 0.3, carroceria: 9 })).toMatchObject({ carro: 'kart', viento: 0.3, carroceria: 2 });
    expect(con({ carro: 'nave', viento: 'x' })).toMatchObject({ carro: 'suyo', viento: 1 });
  });

  it('cambiar de carro en marcha no lo para ni lo mueve', () => {
    const { k, m } = carro('v8-cruzado');
    k.poner(200, 1, 30);
    for (let i = 0; i < 30; i++) k.avanzar(1 / 60);
    const [s, v] = [k.sM, m.velMs];
    k.ponerCarro(CARROS.camion);
    expect([k.sM, m.velMs, k.carro]).toEqual([s, v, CARROS.camion]);
    k.avanzar(1 / 60);
    expect(m.velMs).toBeCloseTo(v, 0);
  });
});

describe('derrapes', () => {
  it.each(TRES)('%s de costado a 108 km/h se va de largo, no se queda clavado', (id) => {
    for (const grados of [30, 60, 85]) {
      const { k, m } = carro(id, 'apagado');
      k.poner(200);
      const a = (grados * Math.PI) / 180;
      m.velMs = 30 * Math.cos(a);
      k.ladoMs = 30 * Math.sin(a);
      let va = 0;
      let mayor = 0;
      for (let i = 0; i < 60; i++) {
        const antes = k.rapidezMs;
        k.avanzar(1 / 60);
        va += k.rapidezMs / 60;
        mayor = Math.max(mayor, (antes - k.rapidezMs) * 60);
      }
      // En un segundo no puede perder más que lo que le quita la goma: poco más de 1 g.
      expect(va).toBeGreaterThan(21);
      expect(mayor).toBeLessThan(1.6 * 9.81);
    }
  });

  it.each(TRES)('%s clavado de costado desde 108 km/h resbala lo que un carro de verdad en asfalto seco', (id) => {
    const { k, m } = carro(id, 'apagado');
    k.poner(200);
    const a = (85 * Math.PI) / 180;
    m.velMs = 30 * Math.cos(a);
    k.ladoMs = 30 * Math.sin(a);
    let va = 0;
    // Hasta que deja de ir de costado: lo que sigue es rodar a 8 km/h, no resbalar.
    for (let t = 0; Math.abs(k.ladoMs) > m.velMs && t < 15; t += 1 / 240) {
      k.giraRadS = 0; // sin dejarlo enderezar: si endereza, rueda y llega mucho más lejos
      va += k.rapidezMs / 240;
      k.avanzar(1 / 240);
    }
    // v² / 2μg con μ de 0,7 a 0,9, lo que se mide en asfalto seco: de 51 a 66 m.
    expect(va).toBeGreaterThan(48);
    expect(va).toBeLessThan(66);
  });

  it('un trompo da la vuelta entera sin perder de golpe lo que llevaba, y acaba andando o parado, no en números raros', () => {
    const { k, m } = carro('v8-cruzado', 'apagado');
    k.poner(200, 0, 25);
    k.giraRadS = 3.2;
    let giro = 0;
    for (let i = 0; i < 360; i++) {
      const antes = k.rapidezMs;
      giro += k.giraRadS / 60;
      k.avanzar(1 / 60);
      expect(antes - k.rapidezMs).toBeLessThan((1.7 * 9.81) / 60 + 0.05);
      expect(Number.isFinite(k.sM + k.xM + k.desvia + k.ladoMs + k.giraRadS + m.rpm)).toBe(true);
    }
    expect(Math.abs(giro)).toBeGreaterThan(Math.PI * 0.9);
  });

  it.each(TRES)('%s: un volantazo leve no hace chillar la llanta; tirarlo de costado, sí', (id) => {
    const tira = (seg: number, pide: number) => {
      const { k, m } = carro(id);
      k.poner(200, 0, 27.8);
      m.pedirMarcha(3);
      let mas = 0;
      for (let i = 0; i < 200; i++) {
        k.pideVolante = i > 40 && i < 40 + seg * 60 ? pide : 0;
        k.gas = 0.25;
        k.avanzar(1 / 60);
        if (i > 40) mas = Math.max(mas, chilla(k));
      }
      return mas;
    };
    expect(tira(0.2, 0.5)).toBeLessThan(0.02);
    expect(tira(1, 0.25)).toBeLessThan(0.02);
    const { k, m } = carro(id, 'apagado');
    k.poner(200);
    m.velMs = k.ladoMs = 18;
    k.avanzar(0.1);
    expect(chilla(k)).toBeGreaterThan(0.9);
  });
});

describe('frenar, doblar y mecerse', () => {
  const METAS: Record<(typeof TRES)[number], [lado: number, frenaM: number]> = { 'v8-cruzado': [0.96, 30.8], 'v8-biturbo': [0.99, 31], 'v8-chico': [0.96, 35] };
  it.each(TRES)('%s agarra de lado y frena cerca de lo que se ha medido en carros como ese', (id) => {
    const [lado, frenaM] = METAS[id];
    const a = carro(id);
    a.k.poner(200, 0, 22);
    a.m.pedirMarcha(3);
    let g = 0;
    for (let i = 0; i < 240; i++) {
      a.k.pideVolante = Math.min(1, i / 60);
      a.k.gas = a.m.velMs < 22 ? 0.5 : 0.1;
      a.k.avanzar(1 / 60);
      if (i >= 120) g += Math.abs(a.k.ladoG) / 120;
    }
    expect(Math.abs(g / lado - 1)).toBeLessThan(0.1);
    const b = carro(id);
    b.k.poner(200, 0, 26.82);
    b.k.freno = 1;
    let d = 0;
    for (let i = 0; i < 600 && b.m.velMs > 0.3; i++) {
      b.k.avanzar(1 / 60);
      d += b.m.velMs / 60;
    }
    expect(Math.abs(d / frenaM - 1)).toBeLessThan(0.1);
  });

  it('a fondo pulsa el antibloqueo y la llanta avisa; frenar suave no', () => {
    const frena = (pie: number) => {
      const { k } = carro('v8-cruzado');
      k.poner(200, 0, 30);
      k.freno = pie;
      for (let i = 0; i < 30; i++) k.avanzar(1 / 60);
      return { abs: k.abs, chilla: chilla(k) };
    };
    expect(frena(1)).toMatchObject({ abs: true });
    expect(frena(1).chilla).toBeGreaterThan(0.1);
    expect(frena(0.5)).toEqual({ abs: false, chilla: 0 });
  });

  it('el cupé frena plano, el muscle se clava y el camión se ladea más que nadie', () => {
    const mece = (c: ClaveCarro) => {
      const p = new PesoCarro(CARROS[c]);
      for (let i = 0; i < 600; i++) p.avanzar(1 / 60, { ejeG: -1, ladoG: 0.5 });
      return { clava: -p.cabeceo, ladea: Math.abs(p.ladeo) };
    };
    expect(mece('musculo').clava).toBeGreaterThan(1.5 * mece('cupe').clava);
    for (const c of Object.keys(CARROS) as ClaveCarro[]) if (c !== 'camion') expect(mece('camion').ladea).toBeGreaterThan(mece(c).ladea);
  });
});
