// BL-MJ-8 · el progreso de los desafíos en `localStorage`: estado (Logrado · Falta · Sin intentar), mejor cifra e intentos.
import { describe, expect, it } from 'vitest';
import { RESULTADO_FALTA_EJEMPLO, RESULTADO_LOGRADO_EJEMPLO } from '../../../src/contratos/ejemplos/desafios';
import type { ResultadoIntento } from '../../../src/contratos/desafios';
import { CLAVE_PROGRESO, desafioPorId, guardarProgreso, leerProgreso, progresoDe, progresoVacio, sumarIntento } from '../../../src/desafios';
import { textoMejor, TEXTO_ESTADO } from '../../../src/ui/desafios';

class Memoria {
  datos = new Map<string, string>();
  getItem(k: string) {
    return this.datos.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.datos.set(k, v);
  }
}

const volar = desafioPorId('volar-200')!;
const frenar = desafioPorId('frenar-50')!;
const carga = desafioPorId('carga-500')!;

describe('progreso de los desafíos', () => {
  it('sin nada guardado, cada reto está «Sin intentar» y sin cifra', () => {
    const p = progresoDe(progresoVacio(), volar);
    expect(p).toEqual({ desafio: 'volar-200', estado: 'sin-intentar', mejor: null, unidad: 'm', intentos: 0 });
    expect(TEXTO_ESTADO[p.estado]).toBe('Sin intentar');
    expect(textoMejor(volar, p)).toBe('Sin cifra todavía');
  });

  it('guarda la mejor cifra; «Logrado» no se pierde con un intento peor', () => {
    let p = sumarIntento(progresoVacio(), volar, RESULTADO_FALTA_EJEMPLO);
    expect(progresoDe(p, volar)).toMatchObject({ estado: 'falta', mejor: 143, intentos: 1 });
    expect(textoMejor(volar, progresoDe(p, volar))).toBe('Mejor: 143 m de 200 m');
    p = sumarIntento(p, volar, RESULTADO_LOGRADO_EJEMPLO);
    p = sumarIntento(p, volar, { ...RESULTADO_FALTA_EJEMPLO, alcanzada: { ...RESULTADO_FALTA_EJEMPLO.alcanzada, valor: 50 } });
    expect(progresoDe(p, volar)).toMatchObject({ estado: 'logrado', mejor: 200.4, intentos: 3 });
  });

  it('en «menos de» la mejor es la más baja; la cifra «—» no cuenta', () => {
    const r = (valor: number | null): ResultadoIntento => ({
      desafio: 'frenar-50',
      estado: valor !== null && valor < 15 ? 'logrado' : 'falta',
      alcanzada: { nombre: 'Distancia de frenado', valor, unidad: 'm', estimada: false, queLaMueve: 'x', decimales: 1, ...(valor === null ? { motivo: 'sin frenada' } : {}) },
      meta: { nombre: 'Meta', valor: 15, unidad: 'm', estimada: false, queLaMueve: 'x', decimales: 1 },
      motivo: 'x',
      duracionS: 1,
    });
    let p = sumarIntento(progresoVacio(), frenar, r(18));
    p = sumarIntento(p, frenar, r(null));
    p = sumarIntento(p, frenar, r(21));
    expect(progresoDe(p, frenar)).toMatchObject({ estado: 'falta', mejor: 18, intentos: 3 });
    expect(textoMejor(frenar, progresoDe(p, frenar))).toBe('Mejor: 18,0 m · pide menos de 15 m');
  });

  it('la masa de «Llevar 500 kg» no es la mejor distancia', () => {
    const liviano: ResultadoIntento = {
      desafio: 'carga-500',
      estado: 'falta',
      alcanzada: { nombre: 'Masa de la creación', valor: 280, unidad: 'kg', estimada: false, queLaMueve: 'x', decimales: 0 },
      meta: { nombre: 'Meta', valor: 500, unidad: 'kg', estimada: false, queLaMueve: 'x', decimales: 0 },
      motivo: 'tu creación pesa 280 kg de 500 kg.',
      duracionS: 0,
    };
    expect(progresoDe(sumarIntento(progresoVacio(), carga, liviano), carga)).toMatchObject({ estado: 'falta', mejor: null, unidad: 'm', intentos: 1 });
  });

  it('se guarda y se lee en el almacén; uno roto o ajeno empieza de cero', () => {
    const m = new Memoria();
    const p = sumarIntento(progresoVacio(), volar, RESULTADO_LOGRADO_EJEMPLO);
    expect(guardarProgreso(m, p)).toBe(true);
    expect(leerProgreso(m)).toEqual(p);
    m.setItem(CLAVE_PROGRESO, '{no es json');
    expect(leerProgreso(m)).toEqual(progresoVacio());
    m.setItem(CLAVE_PROGRESO, JSON.stringify({ version: 1, retos: [{ desafio: 'volar-200', estado: 'tres-estrellas', mejor: 1, unidad: 'm', intentos: 1 }] }));
    expect(leerProgreso(m)).toEqual(progresoVacio());
    expect(leerProgreso(null)).toEqual(progresoVacio());
    expect(guardarProgreso(null, p)).toBe(false);
    expect(guardarProgreso({ getItem: () => null, setItem: () => { throw new Error('lleno'); } }, p)).toBe(false);
  });
});
