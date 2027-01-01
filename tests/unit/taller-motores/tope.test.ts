// El motor contra su limitador (F21): rebota y grita, no se opaca. Se compara el sonido de un cuarto de segundo antes de tocarlo con el de ya estar ahí.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA } from '../../../src/taller-motores/modelo';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { Sintetizador } from '../../../src/taller-motores/sintesis';

const FS = 48000;
const CUADRO = 800;

/** Lo que suena por encima de `hz`, en decibeles. */
function encima(x: Float32Array, hz: number): number {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / FS);
  let [a, b, e] = [0, 0, 0];
  for (const v of x) {
    a += (v - a) * k;
    b += (v - a - b) * k;
    e += (v - a - b) ** 2;
  }
  return 10 * Math.log10(e / x.length + 1e-12);
}

/** A fondo en punto muerto, desde abajo hasta quedarse en el tope. */
function alTope(id: string) {
  const c = DE_FABRICA.find((m) => m.id === id)!.config;
  const m = new Marcha(c);
  const s = new Sensacion();
  const voz = new Sintetizador(FS);
  voz.configurar(configSonido(c, m.resultado, PERILLAS_NORMALES));
  m.encender();
  for (let i = 0; i < 90; i++) m.avanzar(1 / 60);
  m.sacarSucesos();
  const y = new Float32Array(4 * FS);
  const r = new Float32Array(CUADRO);
  const limites: number[] = [];
  const cargas: { de: number; oida: number; real: number }[] = [];
  let toca = -1;
  for (let n = 0; n + CUADRO <= y.length; n += CUADRO) {
    m.gas = n < FS / 2 ? 0 : 1;
    m.avanzar(1 / 60);
    for (const g of s.avanzar(1 / 60, m, c, m.resultado, m.sacarSucesos())) voz.golpe(g);
    voz.fijar(s.estado);
    voz.procesar(y.subarray(n, n + CUADRO), r);
    if (m.cortando && toca < 0) toca = n;
    if (toca < 0) expect(s.estado.limite).toBe(0);
    else {
      limites.push(s.estado.limite);
      cargas.push({ de: s.estado.carga, oida: s.estado.cargaOida!, real: Math.min(1 + 0.25 * m.chorro, Math.max(0, m.par / m.resultado.parMaxNm)) });
    }
  }
  return { antes: y.subarray(toca - FS / 4, toca), en: y.subarray(toca + FS / 4, toca + FS * 1.25), limites, cargas, y, m, s, c };
}

describe('en el tope de vueltas', () => {
  it.each(['v8-cruzado', 'v8-biturbo', 'v8-chico'])('%s grita: los medios y los agudos no se caen, y se oye el rebote', (id) => {
    const { antes, en, limites, y } = alTope(id);
    expect(encima(en, 900)).toBeGreaterThan(encima(antes, 900) - 2);
    expect(encima(en, 2500)).toBeGreaterThan(encima(antes, 2500) - 2);
    // Sigue rebotando sin soltarse entre un corte y otro.
    expect(Math.min(...limites)).toBeGreaterThan(5);
    const partes = Array.from({ length: 100 }, (_, i) => encima(en.subarray(i * 480, (i + 1) * 480), 20)).sort((a, b) => a - b);
    expect(partes[95]! - partes[5]!).toBeGreaterThan(3.5);
    expect(y.reduce((a, v) => Math.max(a, Math.abs(v)), 0)).toBeLessThanOrEqual(1);
  });

  it('el grito es solo del sonido: lo que calienta el escape, echa humo y sacude el motor es lo que empuja de verdad', () => {
    const { cargas } = alTope('v8-cruzado');
    for (const { de, real } of cargas) expect(de).toBeCloseTo(real, 9);
    const media = (de: 'de' | 'oida') => cargas.reduce((a, q) => a + q[de], 0) / cargas.length;
    expect(media('de')).toBeLessThan(0.8 * media('oida'));
  });
  it('al soltar el gas deja el tope enseguida', () => {
    const { m, s, c } = alTope('v8-cruzado');
    m.gas = 0;
    for (let i = 0; i < 15; i++) {
      m.avanzar(1 / 60);
      s.avanzar(1 / 60, m, c, m.resultado, m.sacarSucesos());
    }
    expect(s.estado.limite).toBe(0);
    expect(s.estado.carga).toBeLessThan(0.1);
  });
});
