// Taller de motores (F21): la mesa de capas, los micrófonos y la muestra que suena sola.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { CAPAS_NORMALES, CLAVES_CAPA, MESA_NORMAL, MICROFONOS, mezclaCapas, type ClaveCapa, type ClaveMicrofono, type Mesa } from '../../../src/taller-motores/capas';
import { AIRES_NORMALES, PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { DURA_S, MUESTRA_S, Muestra } from '../../../src/taller-motores/muestra';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

const FS = 24000;
const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);

/** Un segundo al 80 % de sus vueltas, con un cambio y un petardo en medio. */
function suena(c: ConfigMotor, mesa: Partial<Mesa> = {}, escape = false, s = new Sintetizador(FS)): Float32Array {
  s.configurar(configSonido(c, calcular(c), PERILLAS_NORMALES, 'auto', { ...AIRES_NORMALES, escape }, { ...MESA_NORMAL, ...mesa }));
  const rpm = c.rpmCorte * 0.8;
  const [x, y] = [new Float32Array(190 * 128), new Float32Array(128)];
  for (let i = 0; i < x.length; i += 128) {
    if (i === 100 * 128) for (const tipo of ['petardo', 'dientes', 'sincro'] as const) s.golpe({ tipo, fuerza: 1 });
    s.fijar({ ...EN_SILENCIO, rpm, grados: ((i + 128) * rpm * 6) / FS, encendido: true, gas: 1, carga: 1, soplo: 1, compresor: 1 });
    s.procesar(x.subarray(i, i + 128), y);
  }
  return x;
}
const fuerza = (x: Float32Array) => Math.sqrt(x.subarray(FS / 4).reduce((a, v) => a + v * v, 0) / (x.length - FS / 4));

describe('la mesa de capas', () => {
  it('sin tocarla, todo suena como sale del motor', () => {
    const c = configSonido(de('l4-turbo'), calcular(de('l4-turbo')), PERILLAS_NORMALES);
    expect(c.capas).toEqual(CAPAS_NORMALES);
    expect(c.sola).toBe(1);
  });

  it('la sola gana, la apagada calla y el nivel multiplica', () => {
    const nivel = { ...CAPAS_NORMALES, metal: 1.5 };
    expect(mezclaCapas({ ...MESA_NORMAL, nivel, apagadas: ['escape'] })).toEqual({ ...CAPAS_NORMALES, metal: 1.5, escape: 0 });
    expect(mezclaCapas({ nivel, apagadas: ['metal'], sola: 'metal', microfono: 'cabina' })).toEqual({ escape: 0, petardos: 0, aspiracion: 0, soplador: 0, metal: 1.5, viento: 0, caja: 0 });
  });

  it('cada capa se oye sola y apagarla cambia el sonido', () => {
    const c = de('l4-turbo');
    // Con el viento del escape prendido, que de fábrica viene apagado.
    const todo = suena(c, {}, true);
    for (const k of CLAVES_CAPA) {
      expect(fuerza(suena(c, { sola: k })), `${k} sola`).toBeGreaterThan(0.004);
      const sin = suena(c, { apagadas: [k] }, true);
      expect(fuerza(todo.map((v, i) => v - sin[i]!)), `sin ${k}`).toBeGreaterThan(1e-4);
    }
    expect(fuerza(suena(c, { apagadas: CLAVES_CAPA }))).toBeLessThan(1e-3);
  });

  it('el medidor de cada capa sube con la suya y no toca el sonido', () => {
    const c = de('l4-turbo');
    const mide = (mesa: Partial<Mesa>) => {
      const s = new Sintetizador(FS);
      s.mide = true;
      return { x: suena(c, mesa, true, s), v: [...s.medidas] };
    };
    const todo = mide({});
    expect(todo.x).toEqual(suena(c, {}, true));
    CLAVES_CAPA.forEach((k, i) => {
      // El petardo ya pasó cuando se mira: su medidor vuelve a cero.
      if (k !== 'petardos') expect(todo.v[i], k).toBeGreaterThan(1e-7);
      expect(mide({ apagadas: [k] }).v[i], `${k} apagada`).toBeLessThan(1e-9);
    });
  });

  it('lo que el motor no lleva, solo, no suena', () => {
    expect(fuerza(suena(de('v8-cruzado'), { sola: 'soplador' }))).toBeLessThan(1e-3);
  });

  it('cada micrófono acerca lo suyo', () => {
    const c = de('v8-cruzado');
    // Cuánto pesa una capa desde un micrófono: lo que cambia al apagarla, contra el total.
    const pesa = (k: ClaveCapa, microfono: ClaveMicrofono) => {
      const [con, sin] = [suena(c, { microfono }), suena(c, { microfono, apagadas: [k] })];
      return fuerza(con.map((v, i) => v - sin[i]!)) / fuerza(con);
    };
    expect(pesa('aspiracion', 'toma')).toBeGreaterThan(4 * pesa('aspiracion', 'escape'));
    expect(pesa('metal', 'bloque')).toBeGreaterThan(4 * pesa('metal', 'escape'));
    for (const m of Object.keys(MICROFONOS) as ClaveMicrofono[]) {
      const x = suena(c, { microfono: m });
      expect(x.every(Number.isFinite), m).toBe(true);
      expect(Math.max(...x.map(Math.abs)), m).toBeLessThan(0.95);
      expect(fuerza(x) / fuerza(suena(c)), m).toBeGreaterThan(0.25);
    }
  });
});

describe('la muestra', () => {
  const prueba = (id: string) => {
    const c = de(id);
    const m = new Marcha(c);
    return { c, m, muestra: new Muestra(() => ({ m, ralenti: calcular(c).rpmRalenti, corte: c.rpmCorte })) };
  };
  const correr = (p: ReturnType<typeof prueba>, s: number, cada?: () => void) => {
    for (let t = 0; t < s; t += 1 / 60) {
      p.muestra.avanzar(1 / 60);
      p.m.avanzar(1 / 60);
      cada?.();
    }
  };

  it('enciende, pasa por los tres tramos, sube casi al corte y suelta el motor', () => {
    for (const id of ['v8-cruzado', 'radial', 'uno']) {
      const p = prueba(id);
      const tramos = new Set<string>();
      let tope = 0;
      p.muestra.empezar();
      correr(p, MUESTRA_S + 3, () => {
        if (p.muestra.donde) tramos.add(p.muestra.donde.tramo);
        tope = Math.max(tope, p.m.rpm);
      });
      expect([...tramos], id).toEqual(['ralenti', 'sube', 'suelta']);
      expect(tope / p.c.rpmCorte, id).toBeGreaterThan(0.9);
      expect(tope / p.c.rpmCorte, id).toBeLessThan(1);
      expect(p.muestra.t, id).toBeNull();
      expect(p.m.fijo, id).toBeNull();
    }
  });

  it('mover un deslizador seguido la dispara una sola vez, al parar', () => {
    const p = prueba('v8-cruzado');
    for (let i = 0; i < 10; i++) {
      p.muestra.pedir();
      correr(p, 0.1);
      expect(p.muestra.t).toBeNull();
    }
    correr(p, 0.4);
    expect(p.muestra.t).not.toBeNull();
  });

  it('pararla a media subida deja el motor suelto', () => {
    const p = prueba('v8-cruzado');
    p.muestra.empezar();
    correr(p, DURA_S.ralenti + 3);
    expect(p.m.fijo).not.toBeNull();
    p.muestra.parar();
    expect(p.m.fijo).toBeNull();
    expect(p.muestra.donde).toBeNull();
  });
});
