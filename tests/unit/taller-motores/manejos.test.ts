// «Manejar» (F21): los modos de manejo y el empuje. Cada cifra sale de la entrada de teclado de verdad contra la física de verdad.
import { describe, expect, it } from 'vitest';
import { EntradaManejar, TECLAS_MANEJAR, type ModoManejo } from '../../../src/entrada/manejar';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { MANEJOS, ORDEN_MANEJOS, acomodar, siente } from '../../../src/taller-motores/manejar/modos';
import { Pista, type PuntoPista } from '../../../src/taller-motores/manejar/pista';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

/** Asfalto plano, liso y sin orilla. */
class Patio extends Pista {
  override readonly anchoM = 4000;
  override paredM = () => Infinity;
  override bacheM = () => 0;
  override punto(s: number, o?: PuntoPista): PuntoPista {
    return Object.assign(super.punto(s, o), { curva: 0, cuesta: 0, valle: 0, peralte: 0 });
  }
}
const patio = new Patio();
const TRES = ['v8-cruzado', 'v8-biturbo', 'v8-chico'] as const;
const DT = 1 / 120;

function carro(id: string, kmh = 0, marcha = 1) {
  const c = normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 2500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, patio, c);
  k.poner(200, 0, kmh / 3.6);
  m.automatica = true;
  m.pedirMarcha(marcha);
  return { k, m };
}
/** Alguien con las teclas: `cuales` dice qué tiene apretado a los tantos segundos. */
function maneja(id: string, modo: ModoManejo, kmh: number, marcha: number, seg: number, cuales: (t: number) => string[], mira: (k: CarroEnPista, t: number) => void) {
  const { k, m } = carro(id, kmh, marcha);
  const v = Object.assign(new EventTarget(), { document: new EventTarget() });
  const e = new EntradaManejar(() => {}, () => {}, 'teclas', () => []);
  e.modo = modo;
  e.conectar(v as unknown as Window);
  let antes: string[] = [];
  for (let t = 0; t < seg; t += DT) {
    const ahora = cuales(t);
    for (const c of ahora) if (!antes.includes(c)) v.dispatchEvent(Object.assign(new Event('keydown'), { code: c }));
    for (const c of antes) if (!ahora.includes(c)) v.dispatchEvent(Object.assign(new Event('keyup'), { code: c }));
    antes = ahora;
    e.leer(DT, siente(k));
    acomodar(k, e);
    k.gas = m.velMs < kmh / 3.6 ? 0.45 : 0.1;
    k.pideVolante = e.volante;
    k.avanzar(DT);
    m.sacarSucesos();
    mira(k, t);
  }
}

describe('el empuje', () => {
  it.each([['v8-cruzado', 4.65], ['v8-biturbo', 4], ['v8-chico', 4.6]] as const)('%s a fondo: subir de marcha no deja hueco, y llega a 100 km/h en menos de %f s', (id, tope) => {
    const { k, m } = carro(id);
    let [llega, cambio, tenia, flojo, peor] = [0, -9, 0, 0, 0];
    // Medio segundo para que entre la primera, y a fondo.
    for (let t = -0.5; t < 6; t += DT) {
      k.gas = t > 0 ? 1 : 0;
      const [g, marcha] = [m.tren.empujeG, m.haciaMarcha];
      k.avanzar(DT);
      m.sacarSucesos();
      if (!llega && m.velMs > 100 / 3.6) llega = t;
      if (m.haciaMarcha > marcha && marcha > 0) [cambio, tenia, flojo] = [t, g, 0];
      if (t - cambio < 1.2 && m.tren.empujeG < tenia / 2) peor = Math.max(peor, (flojo += DT));
    }
    expect(cambio).toBeGreaterThan(0);
    expect(peor).toBeLessThan(0.13);
    expect(llega).toBeGreaterThan(3);
    expect(llega).toBeLessThan(tope);
  });

  it.each(TRES)('%s: con la ayuda normal, a fondo en media curva de segunda no suelta la cola', (id) => {
    for (const [kmh, pide] of [[55, 1], [55, 0.75], [70, 0.75]] as const) {
      const { k, m } = carro(id, kmh, 2);
      let cola = 0;
      for (let t = 0; t < 5; t += DT) {
        k.pideVolante = Math.min(pide, t * 2.5);
        k.gas = t > 2 ? 1 : m.velMs < kmh / 3.6 ? 0.5 : 0.1;
        k.avanzar(DT);
        m.sacarSucesos();
        expect(k.trompo).toBe(false);
        if (t > 2) cola = Math.max(cola, Math.abs(k.derrape));
      }
      expect((cola * 180) / Math.PI).toBeLessThan(9);
    }
  });
});

describe('los modos de manejo', () => {
  it.each(TRES)('%s: un toque de la tecla a 200 km/h es un volantazo en «Directo» y un toque en «Piloto»', (id) => {
    const jala = (modo: ModoManejo) => {
      let g = 0;
      maneja(id, modo, 200, 5, 1.6, (t) => (t > 0.5 && t < 0.58 ? ['KeyA'] : []), (k) => (g = Math.max(g, k.ladoG)));
      return g;
    };
    expect(jala('directo')).toBeGreaterThan(0.35);
    expect(jala('piloto')).toBeGreaterThan(0.03);
    expect(jala('piloto')).toBeLessThan(0.15);
  });

  it.each(TRES)('%s: en «Piloto», la tecla sostenida dobla tanto como en «Directo», con la trompa más quieta', (id) => {
    const dobla = (modo: ModoManejo) => {
      let [g, n, menos, mas] = [0, 0, 1e9, -1e9];
      maneja(id, modo, 160, 4, 4, (t) => (t > 0.5 ? ['KeyA'] : []), (k, t) => {
        if (t < 1.8) return;
        g += k.ladoG;
        n++;
        menos = Math.min(menos, k.giraRadS);
        mas = Math.max(mas, k.giraRadS);
      });
      return { g: g / n, menea: mas - menos };
    };
    const [d, p] = [dobla('directo'), dobla('piloto')];
    expect(p.g).toBeGreaterThan(d.g);
    expect(p.menea).toBeLessThan(0.75 * d.menea);
  });

  it.each(TRES)('%s: cambiar de lado de golpe sigue siendo rápido en «Piloto»', (id) => {
    const tarda = (modo: ModoManejo) => {
      let cruza = NaN;
      maneja(id, modo, 100, 3, 4, (t) => (t < 0.5 ? [] : t < 2 ? ['KeyA'] : ['KeyD']), (k, t) => {
        if (t > 2 && Number.isNaN(cruza) && k.ladoG < -0.3) cruza = t - 2;
      });
      return cruza;
    };
    expect(tarda('piloto')).toBeLessThan(tarda('directo') + 0.2);
  });

  it('en la curva el gas de «Piloto» entra más despacio que en la recta; al soltarlo, siempre de una vez', () => {
    const tarda = (modo: ModoManejo, ladoG: number) => {
      const v = Object.assign(new EventTarget(), { document: new EventTarget() });
      const e = new EntradaManejar(() => {}, () => {}, 'teclas', () => []);
      e.modo = modo;
      e.conectar(v as unknown as Window);
      v.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
      let t = 0;
      for (; e.gas < 1 && t < 2; t += 0.005) e.leer(0.005, { kmh: 80, ladoG, direccion: 1 });
      return t;
    };
    expect(tarda('directo', 1)).toBeCloseTo(0.17, 1);
    expect(tarda('piloto', 0)).toBeCloseTo(0.17, 1);
    expect(tarda('piloto', -1)).toBeCloseTo(0.4, 1);
  });

  it('con los dedos o con un mando, los dos modos son el mismo', () => {
    for (const medio of ['dedos', 'mando'] as const) {
      const { k } = carro('v8-cruzado', 100, 3);
      acomodar(k, { modo: 'piloto', medio });
      expect([k.dobla, k.manos]).toEqual([null, 1]);
    }
    const { k } = carro('v8-cruzado', 100, 3);
    const libre = k.alcanzaRad();
    acomodar(k, { modo: 'piloto', medio: 'teclas' });
    expect(k.alcanzaRad()).toBeLessThan(libre);
    // Quien quita las ayudas quiere el volante entero.
    k.ayuda = 'apagado';
    acomodar(k, { modo: 'piloto', medio: 'teclas' });
    expect(k.dobla).toBeNull();
  });

  it('se escoge en «Ajustes» o con M, y se guarda: quien ya tenía ajustes empieza en «Piloto»', () => {
    const lee = (v: unknown) => leerManejar({ getItem: () => JSON.stringify(v), setItem() {} });
    expect(TECLAS_MANEJAR.KeyM).toBe('manejo');
    expect(ORDEN_MANEJOS).toEqual(['piloto', 'directo']);
    expect(AJUSTES_NORMALES.manejo).toBe('piloto');
    expect(lee({ guia: 'nada' })).toMatchObject({ manejo: 'piloto', guia: 'nada' });
    expect(lee({ manejo: 'directo' }).manejo).toBe('directo');
    expect(lee({ manejo: 'volador' }).manejo).toBe('piloto');
    for (const k of ORDEN_MANEJOS) expect(MANEJOS[k].nota.length).toBeGreaterThan(20);
  });
});
