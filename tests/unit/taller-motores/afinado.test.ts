// Taller de motores (F21): lo que se afinó sobre lo que ya había. La lista por familias y el ralentí, que tiene que oírse en una bocina chica sin cambiar el motor a fondo.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { FAMILIAS } from '../../../src/taller-motores/fichas';
import { DE_FABRICA } from '../../../src/taller-motores/modelo';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

it('cada motor de fábrica está en una sola familia, y ninguna está vacía', () => {
  for (const f of DE_FABRICA) expect(FAMILIAS.filter((x) => x.es(f.config)).map((x) => x.id), f.id).toHaveLength(1);
  for (const x of FAMILIAS) expect(DE_FABRICA.filter((f) => x.es(f.config)).length, x.id).toBeGreaterThan(1);
});

describe('el ralentí en una bocina chica', () => {
  const FS = 24000;
  /** Lo que daría una bocina que cae 12 dB por octava debajo de 220 Hz, en dB. */
  const bocina = (x: Float32Array) => {
    const k = Math.exp((-2 * Math.PI * 220) / FS);
    let y = x;
    for (let v = 0; v < 2; v++) {
      const o = new Float32Array(y.length);
      for (let i = 1; i < y.length; i++) o[i] = k * (o[i - 1]! + y[i]! - y[i - 1]!);
      y = o;
    }
    return 10 * Math.log10(y.reduce((s, q) => s + q * q, 0) / y.length + 1e-12);
  };
  const suena = (id: string, gas: 0 | 1) => {
    const c = DE_FABRICA.find((f) => f.id === id)!.config;
    const r = calcular(c);
    const s = new Sintetizador(FS);
    s.configurar(configSonido(c, r, PERILLAS_NORMALES));
    const rpm = gas ? c.rpmCorte * 0.9 : r.rpmRalenti;
    const [x, y] = [new Float32Array(FS * 3), new Float32Array(128)];
    for (let i = 0; i + 128 <= x.length; i += 128) {
      s.fijar({ ...EN_SILENCIO, rpm, grados: ((i + 128) * rpm * 6) / FS, encendido: true, gas, carga: gas });
      s.procesar(x.subarray(i, i + 128), y);
    }
    return bocina(x.subarray(FS));
  };
  for (const id of ['v8-cruzado', 'boxer', 'v2-moto', 'canon'])
    it(`${id}: queda a menos de 32 dB de a fondo, y nunca más fuerte`, () => {
      const falta = suena(id, 1) - suena(id, 0);
      expect(falta).toBeLessThan(32);
      expect(falta).toBeGreaterThan(8);
    });
});
