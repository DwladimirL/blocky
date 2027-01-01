// BL-T26 · parte A: cómo se porta la cola en el límite, y que el V8 6.2 salga, frene y cambie como los de las pruebas publicadas de un cupé así.
// Publicado: 0 a 97 km/h en 4,0 a 4,2 s, 0 a 200 en 13,9 s, 402 m a 184 km/h y de 97 a 0 en 30,8 m.
import { describe, expect, it } from 'vitest';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CARROS, type ClaveCarro } from '../../../src/taller-motores/manejar/carros';
import { AYUDAS, COLAS, CarroEnPista, type ClaveAyuda, type ClaveCola } from '../../../src/taller-motores/manejar/carro';
import { Pista, type PuntoPista } from '../../../src/taller-motores/manejar/pista';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { TrenMotriz } from '../../../src/taller-motores/tren-motriz';

/** Asfalto plano y sin orilla. */
class Patio extends Pista {
  override readonly anchoM = 4000;
  override paredM = () => Infinity;
  override punto(s: number, o?: PuntoPista): PuntoPista {
    return Object.assign(super.punto(s, o), { curva: 0, cuesta: 0, valle: 0, peralte: 0 });
  }
}
const patio = new Patio();
const DT = 1 / 120;
const GRADOS = 180 / Math.PI;

function carro(id: string, kmh: number, ayuda: ClaveAyuda = 'normal', cola: ClaveCola = 'firme') {
  const c = normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 1500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, patio, c);
  Object.assign(k, { ayuda, cola });
  k.poner(200, 0, kmh / 3.6);
  m.automatica = true;
  let marcha = 1;
  while (marcha < c.marchas.length && m.rpmRueda(marcha) > 0.7 * c.rpmCorte) marcha++;
  m.pedirMarcha(marcha);
  for (let i = 0; i < 60; i++) k.avanzar(DT);
  return { k, m };
}
/** Volante sostenido a velocidad pareja, 6 s. `gas`: null lo que haga falta para no perder velocidad. */
function dobla(id: string, kmh: number, pide: number, ayuda: ClaveAyuda, cola: ClaveCola, gas: number | null = null) {
  const { k, m } = carro(id, kmh, ayuda, cola);
  const giros: number[] = [];
  let [fuera, trompo, g] = [0, false, 0];
  for (let t = 0; t < 6; t += DT) {
    k.pideVolante = Math.min(pide, t * 2);
    k.manos = 3;
    k.gas = t > 3 && gas !== null ? gas : m.velMs * 3.6 < kmh ? 0.6 : 0.1;
    k.avanzar(DT);
    m.sacarSucesos();
    trompo ||= k.trompo;
    if (t < 2) continue;
    fuera = Math.max(fuera, Math.abs(k.derrape * GRADOS));
    giros.push(k.giraRadS * GRADOS);
    g = Math.max(g, k.ladoG);
  }
  return { fuera, trompo, g, vaiven: Math.max(...giros) - Math.min(...giros) };
}

describe('la cola', () => {
  it('firme de fábrica; se escoge, se guarda y lo mal puesto vuelve a firme', () => {
    const con = (v: unknown) => leerManejar({ getItem: () => JSON.stringify(v), setItem() {} });
    expect(AJUSTES_NORMALES.cola).toBe('firme');
    expect([con({}), con({ cola: 'suelta' }), con({ cola: 'x' })].map((a) => a.cola)).toEqual(['firme', 'suelta', 'firme']);
    for (const c of Object.values(COLAS)) expect(c.nota.length).toBeGreaterThan(20);
    for (const c of Object.values(CARROS)) expect(c.balanza).toBeGreaterThan(c.suelta);
  });

  it('firme, el V8 6.2 no hace trompo a 160 ni a 200 km/h con gas parejo, con ninguna ayuda, y no se mece', () => {
    for (const ayuda of Object.keys(AYUDAS) as ClaveAyuda[])
      for (const kmh of [160, 200])
        for (const pide of [0.5, 0.75, 1]) {
          const d = dobla('v8-cruzado', kmh, pide, ayuda, 'firme');
          const caso = `${ayuda} a ${kmh} km/h con ${pide} de volante`;
          expect(d.trompo, caso).toBe(false);
          expect(d.fuera, caso).toBeLessThan(6);
          expect(d.vaiven, caso).toBeLessThan(8);
          expect(d.g, caso).toBeGreaterThan(0.85);
        }
  }, 30_000);

  it.each([['v8-ovalo', 160], ['v8-biturbo', 160], ['v8-chico', 160], ['v8-plano', 160], ['l4-turbo', 160], ['v10', 160], ['diesel', 110]] as const)('firme, %s tampoco, a %i km/h y sin ayudas', (id, kmh) => {
    for (const pide of [0.5, 1]) expect(dobla(id, kmh, pide, 'apagado', 'firme')).toMatchObject({ trompo: false });
  });

  it('firme, a fondo a media curva la cola sí sale; sin ayudas, de más', () => {
    expect(dobla('v8-cruzado', 60, 0.5, 'deportivo', 'firme', 1).fuera).toBeGreaterThan(12);
    expect(dobla('v8-cruzado', 60, 0.5, 'apagado', 'firme', 1).fuera).toBeGreaterThan(30);
  });

  it('suelta, sin ayudas, a 160 km/h se va sola, como antes', () => {
    expect(dobla('v8-cruzado', 160, 0.5, 'apagado', 'suelta').trompo).toBe(true);
  });
});

describe('el V8 6.2 en la recta', () => {
  it('sale, acelera y llega a lo que un cupé así en una prueba', () => {
    const { k, m } = carro('v8-cruzado', 0);
    const en: Record<number, number> = {};
    let [t, kmh400] = [0, 0];
    for (const s0 = k.sM; t < 15; t += DT) {
      k.gas = Math.min(1, t * 6);
      k.avanzar(DT);
      for (const x of [97, 200]) if (m.velMs * 3.6 >= x) en[x] ??= t;
      if (k.sM - s0 >= 402) kmh400 ||= m.velMs * 3.6;
    }
    expect(en[97]).toBeGreaterThan(4);
    expect(en[97]).toBeLessThan(4.45);
    expect(en[200]).toBeGreaterThan(13.2);
    expect(en[200]).toBeLessThan(14.2);
    expect(kmh400).toBeLessThan(195);
  });

  it('lo que pesa quien maneja solo cuenta con llantas de calle, y no toca el motor en su banco', () => {
    expect(new TrenMotriz().rinde).toBe(1);
    for (const [id, rinde] of [['v8-cruzado', CARROS.cupe.rinde], ['v8-ovalo', 1]] as const) expect(carro(id, 50).m.tren.rinde).toBe(rinde);
    for (const k of Object.keys(CARROS) as ClaveCarro[]) expect(CARROS[k].rinde).toBeGreaterThan(0.9);
  });

  it('frenando, la caja no sube de marcha: baja, y el motor no se pasa de vueltas', () => {
    const corte = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config).rpmCorte;
    for (const freno of [0.45, 1]) {
      const { k, m } = carro('v8-cruzado', 130);
      let [antes, bajo] = [m.haciaMarcha, 0];
      while (m.velMs > 5) {
        k.freno = freno;
        k.avanzar(DT);
        expect(m.haciaMarcha).toBeLessThanOrEqual(antes);
        if (m.haciaMarcha < antes) bajo++;
        antes = m.haciaMarcha;
        expect(m.rpm).toBeLessThan(corte);
      }
      expect(bajo).toBeGreaterThan(1);
    }
  });
});
