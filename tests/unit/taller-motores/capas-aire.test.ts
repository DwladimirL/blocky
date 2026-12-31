// Taller de motores (F21): las capas de aire se prenden y se apagan una por una, y el motor aspira a tragos en vez de soplar parejo.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { AIRES, AIRES_NORMALES, PERILLAS_NORMALES, type ClaveAire } from '../../../src/taller-motores/caracter';
import { CLAVE_AJUSTES, guardarAjustes, leerAjustes } from '../../../src/taller-motores/guardados';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

const FS = 24000;
const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
const conf = (c: ConfigMotor, a: Partial<Record<ClaveAire, boolean>> = {}) => configSonido(c, calcular(c), PERILLAS_NORMALES, 'auto', { ...AIRES_NORMALES, ...a });

/** Un segundo y medio a fondo; `luego` cambia las capas a la mitad. */
function suena(c: ConfigMotor, parte: number, a: Partial<Record<ClaveAire, boolean>>, luego?: Partial<Record<ClaveAire, boolean>>): Float32Array {
  const s = new Sintetizador(FS);
  s.configurar(conf(c, a));
  const rpm = c.rpmCorte * parte;
  const [x, y] = [new Float32Array(281 * 128), new Float32Array(128)];
  for (let i = 0; i < x.length; i += 128) {
    if (luego && i === 140 * 128) s.configurar(conf(c, luego));
    s.fijar({ ...EN_SILENCIO, rpm, grados: ((i + 128) * rpm * 6) / FS, encendido: true, gas: 1, carga: 1, soplo: 1, compresor: 1 });
    s.procesar(x.subarray(i, i + 128), y);
  }
  return x;
}
const fuerza = (x: Float32Array) => Math.sqrt(x.subarray(FS / 2).reduce((a, v) => a + v * v, 0) / (x.length - FS / 2));

describe('capas de aire', () => {
  it('de fábrica no sopla el viento del escape y sí aspira', () => {
    for (const f of DE_FABRICA) {
      const { caracter } = conf(normalizar(f.config));
      expect(caracter.flujo, f.id).toBe(0);
      expect(caracter.aspiracion, f.id).toBeGreaterThan(0);
    }
    expect(conf(de('v8-cruzado'), { escape: true }).caracter.flujo).toBeGreaterThan(0.2);
  });

  it('cada interruptor toca solo su capa', () => {
    const c = de('l4-turbo');
    const base = conf(c);
    expect({ ...conf(c, { admision: false }).caracter, aspiracion: base.caracter.aspiracion }).toEqual(base.caracter);
    expect({ ...conf(c, { soplador: false }), siseo: 1 }).toEqual(base);
    expect({ ...conf(c, { soplo: false }), soplo: 1 }).toEqual(base);
    const g = de('giratoria');
    expect(conf(g).aspas).not.toBeNull();
    expect(conf(g, { helice: false }).aspas).toBeNull();
  });

  it('solo se ofrecen las que este motor tiene', () => {
    const suyas = (id: string) => AIRES.filter((x) => x.lleva(de(id))).map((x) => x.clave);
    expect(suyas('v8-cruzado')).toEqual(['admision', 'escape']);
    expect(suyas('l4-turbo')).toEqual(['admision', 'escape', 'soplador', 'soplo']);
    expect(suyas('v8-compresor')).toEqual(['admision', 'escape', 'soplador']);
    expect(suyas('giratoria')).toEqual(['admision', 'escape', 'helice']);
  });

  it('apagada no se oye y prendida sí', () => {
    const casos: [string, ClaveAire][] = [['radial', 'escape'], ['leva-doble', 'admision'], ['doble-estrella', 'soplador'], ['giratoria', 'helice']];
    for (const [id, k] of casos) {
      const [si, no] = [suena(de(id), 0.9, { [k]: true }), suena(de(id), 0.9, { [k]: false })];
      expect(fuerza(si.map((v, i) => v - no[i]!)) / fuerza(no), `${id} ${k}`).toBeGreaterThan(0.02);
    }
  });

  it('con la aspiración apagada tampoco se oye el bufido al cerrar el gas', () => {
    const c = de('v8-cruzado');
    const al = (bufa: boolean) => {
      const s = new Sintetizador(FS);
      s.configurar(conf(c, { admision: false }));
      const x = new Float32Array(40 * 128);
      for (let i = 0; i < x.length; i += 128) {
        if (bufa && i === 1280) s.golpe({ tipo: 'bufido', fuerza: 1 });
        s.fijar({ ...EN_SILENCIO, rpm: 3000, grados: ((i + 128) * 18000) / FS, encendido: true });
        s.procesar(x.subarray(i, i + 128), new Float32Array(128));
      }
      return x;
    };
    // El bufido gasta números al azar, así que se compara la fuerza y no muestra por muestra.
    const total = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0));
    expect(total(al(true)) / total(al(false))).toBeCloseTo(1, 1);
  });

  it('prender o apagar andando no truena', () => {
    const c = de('v8-cruzado');
    const paso = (x: Float32Array, a: number, b: number) => {
      let m = 0;
      for (let i = a + 1; i < b; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
      return m;
    };
    const x = suena(c, 0.8, { escape: true, admision: true }, { escape: false, admision: false });
    expect(x.every(Number.isFinite)).toBe(true);
    expect(paso(x, 140 * 128 - 4, 144 * 128)).toBeLessThan(1.3 * paso(x, 60 * 128, 130 * 128));
  });

  it('un cilindro solo aspira a tragos: el aire late con sus vueltas', () => {
    const c = de('uno');
    const [si, no] = [suena(c, 0.4, {}), suena(c, 0.4, { admision: false })];
    const porCiclo = (120 / (c.rpmCorte * 0.4)) * FS;
    const parte = new Float64Array(12);
    for (let i = FS / 2; i < si.length; i++) parte[Math.floor(((i % porCiclo) / porCiclo) * 12)]! += (si[i]! - no[i]!) ** 2;
    expect(Math.max(...parte) / Math.min(...parte)).toBeGreaterThan(20);
  });
});

it('las capas se guardan y lo dañado vuelve a lo normal', () => {
  const m = new Map<string, string>();
  const a = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  expect(leerAjustes(a).aires).toEqual(AIRES_NORMALES);
  guardarAjustes(a, { ...leerAjustes(a), aires: { ...AIRES_NORMALES, escape: true, soplo: false } });
  expect(leerAjustes(a).aires).toEqual({ ...AIRES_NORMALES, escape: true, soplo: false });
  a.setItem(CLAVE_AJUSTES, '{"aires":{"admision":"no","escape":1}}');
  expect(leerAjustes(a).aires).toEqual(AIRES_NORMALES);
});
