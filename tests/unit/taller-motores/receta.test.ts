import { describe, expect, it } from 'vitest';
import { calcular } from '../../../src/taller-motores/calculo';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { PERILLAS_NORMALES, caracterDe, conToque, mezclaDe } from '../../../src/taller-motores/caracter';
import { CLAVE_AJUSTES, CLAVE_TONOS, guardarTono, leerAjustes, leerTonos } from '../../../src/taller-motores/guardados';
import { MESA_NORMAL } from '../../../src/taller-motores/capas';
import { DE_FABRICA, RANGOS, normalizar } from '../../../src/taller-motores/modelo';
import { TONO_NORMAL, conTamano, copiarReceta, copiarTono, entreRecetas, esPropio, type Receta } from '../../../src/taller-motores/receta';

const motor = (id: string) => normalizar(DE_FABRICA.find((m) => m.id === id)!.config);
const V8: Receta = { c: motor('v8-cruzado'), tono: copiarTono(TONO_NORMAL) };
const ROTOR: Receta = { c: motor('rotativo'), tono: { ...copiarTono(TONO_NORMAL), perillas: { ...PERILLAS_NORMALES, grave: 2 }, capas: { ...TONO_NORMAL.capas, metal: 2 }, apagadas: ['petardos'] } };
const almacen = (dentro: Record<string, string> = {}) => ({ getItem: (k: string) => dentro[k] ?? null, setItem: (k: string, v: string) => void (dentro[k] = v) });

describe('mezclar dos sonidos (A/B)', () => {
  it('en las puntas son los dos de origen, sin tocarlos', () => {
    const [a, b] = [JSON.stringify(V8), JSON.stringify(ROTOR)];
    expect(entreRecetas(V8, ROTOR, 1)).toEqual(copiarReceta(ROTOR));
    const cero = entreRecetas(V8, ROTOR, 0);
    expect(cero).toEqual({ c: { ...V8.c, nombre: ROTOR.c.nombre }, tono: V8.tono });
    entreRecetas(V8, ROTOR, 0.4);
    expect([JSON.stringify(V8), JSON.stringify(ROTOR)]).toEqual([a, b]);
  });

  it('en medio va poco a poco, y lo que se cuenta queda entero', () => {
    const { c, tono } = entreRecetas(V8, ROTOR, 0.25);
    expect(tono.perillas.grave).toBeCloseTo(1.25);
    expect(tono.capas.metal).toBeCloseTo(1.25);
    // La capa apagada en uno solo baja; no se corta de golpe.
    expect(tono.apagadas).toEqual([]);
    expect(tono.capas.petardos).toBeCloseTo(0.75);
    expect(c.cilindros).toBe(V8.c.cilindros);
    expect(Number.isInteger(c.valvulas)).toBe(true);
    for (const x of [0.1, 0.5, 0.9]) {
      const m = entreRecetas(V8, ROTOR, x).c;
      expect(normalizar(m)).toEqual(m);
    }
  });

  it('el carácter pasa de uno al otro', () => {
    const [de, a] = [mezclaDe(V8.c), mezclaDe(ROTOR.c)];
    expect(de).not.toBe(a);
    expect(entreRecetas(V8, ROTOR, 0.25).tono).toMatchObject({ mezcla: de, toque: { voz: a, cuanto: 0.25 } });
    expect(entreRecetas(V8, ROTOR, 0.75).tono).toMatchObject({ mezcla: a, toque: { voz: de, cuanto: 0.25 } });
    expect(entreRecetas(V8, copiarReceta(V8), 0.5).tono).toEqual(TONO_NORMAL);
  });
});

describe('un toque de otro carácter', () => {
  it('sin toque es el mismo, a medias queda entre los dos y a tope es el otro', () => {
    const c = V8.c;
    const [solo, otro] = [caracterDe(c), caracterDe(c, 'agudo')];
    expect(conToque(c, mezclaDe(c), null)).toEqual(solo);
    expect(conToque(c, mezclaDe(c), { voz: 'agudo', cuanto: 1 }).rasgado).toBeCloseTo(otro.rasgado);
    const r = conToque(c, mezclaDe(c), { voz: 'agudo', cuanto: 0.5 }).rasgado;
    expect(r).toBeCloseTo((solo.rasgado + otro.rasgado) / 2);
  });
  it('con todo en normal, al sintetizador le llega lo mismo que antes de la mesa', () => {
    const r = calcular(V8.c);
    const { mezcla, perillas, aires, toque } = TONO_NORMAL;
    expect(configSonido(V8.c, r, perillas, mezcla, aires, MESA_NORMAL, toque)).toEqual(configSonido(V8.c, r, PERILLAS_NORMALES));
  });
});

describe('el tamaño de cada cilindro', () => {
  it('cambia el volumen lo que se pide y guarda la forma', () => {
    const c = V8.c;
    const n = conTamano(c, 1.1);
    expect((n.diametroMm / c.diametroMm) ** 2 * (n.carreraMm / c.carreraMm)).toBeCloseTo(1.1);
    expect(n.diametroMm / n.carreraMm).toBeCloseTo(c.diametroMm / c.carreraMm);
  });
  it('no se sale de lo que se puede armar', () => {
    for (const veces of [0.0001, 1000]) {
      const n = conTamano(V8.c, veces);
      for (const k of ['diametroMm', 'carreraMm'] as const) {
        expect(n[k]).toBeGreaterThanOrEqual(RANGOS[k].min - 1e-6);
        expect(n[k]).toBeLessThanOrEqual(RANGOS[k].max + 1e-6);
      }
    }
  });
});

describe('guardar el sonido con su motor', () => {
  it('vuelve igual; el normal no ocupa lugar', () => {
    const a = almacen();
    guardarTono(a, 'Uno', ROTOR.tono);
    guardarTono(a, 'Dos', TONO_NORMAL);
    expect(leerTonos(a)).toEqual({ Uno: ROTOR.tono });
    guardarTono(a, 'Uno', TONO_NORMAL);
    expect(leerTonos(a)).toEqual({});
  });
  it('lo roto se lee en normal, y los ajustes de antes siguen sirviendo', () => {
    const roto = almacen({ [CLAVE_TONOS]: '{"X":{"mezcla":"nada","toque":{"voz":"agudo","cuanto":"mucho"},"capas":{"metal":99},"apagadas":["inventada","caja"]},"Y":null}', [CLAVE_AJUSTES]: '{"volumen":0.5,"mezcla":"agudo"}' });
    expect(leerTonos(roto)).toEqual({ X: { ...copiarTono(TONO_NORMAL), capas: { ...TONO_NORMAL.capas, metal: 2 }, apagadas: ['caja'] }, Y: copiarTono(TONO_NORMAL) });
    expect(leerAjustes(roto)).toMatchObject({ volumen: 0.5, mezcla: 'agudo', toque: null, general: null, grafica: true, solita: true });
    expect(esPropio(leerTonos(roto).Y!)).toBe(false);
  });
});
