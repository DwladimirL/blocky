// BL-T5-EDITOR: lo que hace cada botón del modo sencillo (`cambios.ts`), cómo se dice la regla (`frases.ts`) y las plantillas de «Ejemplos» (`ejemplos.ts`).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { BRAZO_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { validarLogica } from '../../../src/contratos/logica';
import {
  cambiarTermino, cambiarTipoEntonces, cambiarTipoTermino, cambiarUnion, contextoCambios, elegirModoDeSalida, elegirPiezaEntonces, fijarDespuesDe, fijarIntensidadPorciento,
  fijarObjetivo, fijarRampa, quitarTermino, sumarTermino,
} from '../../../src/editor/logica/cambios';
import { opcionesDeConstruir } from '../../../src/editor/logica/contexto';
import { PLANTILLAS, reglasDePlantilla } from '../../../src/editor/logica/ejemplos';
import { fichasRegla, leerEnFrase, textoValor, type ContextoFrase } from '../../../src/editor/logica/frases';
import { nombresDePiezas } from '../../../src/contratos/nombres';
import { reemplazarRegla, reglaNueva, listarReglas, type ReglaSencilla } from '../../../src/editor/logica/regla';

const def = cargarCatalogo().obtener;
const g = VEHICULO_CON_ALETA_EJEMPLO;
const c = contextoCambios(g, def, ['normal', 'sport']);
const nombres = nombresDePiezas(g, def);
const ctxFrase: ContextoFrase = { nombre: (u) => nombres.get(u), unidad: (u) => (c.actuador(u) ? c.actuador(u)!.unidad : '') };
const aleta = c.piezas.find((p) => p.actuador)!;

describe('textoValor', () => {
  it('lleva unidad y usa la coma y el menos de verdad', () => {
    expect(textoValor(200, 'km/h')).toBe('200 km/h');
    expect(textoValor(30, '°')).toBe('30°');
    expect(textoValor(-12.5, 'm')).toBe('−12,5 m');
    expect(textoValor(0.3, 's', 1)).toBe('0,3 s');
  });
});

describe('cambios de una regla', () => {
  const base = () => reglaNueva();

  it('elegir una pieza que mueve cambia la salida a «mover» con su objetivo dentro del recorrido', () => {
    const r = elegirPiezaEntonces(base(), aleta.uid, c);
    expect(r.entonces.tipo).toBe('mover');
    const barra = c.actuador(aleta.uid)!;
    const f = fijarObjetivo(r, barra.max + 1000, c);
    expect(f.entonces.tipo === 'mover' && f.entonces.objetivo).toBe(barra.max);
    const f2 = fijarObjetivo(r, barra.min - 1000, c);
    expect(f2.entonces.tipo === 'mover' && f2.entonces.objetivo).toBe(barra.min);
  });

  it('una pieza que solo recibe órdenes pasa la salida a «potencia»', () => {
    const rueda = c.piezas.find((p) => !p.actuador && p.ordenes.length > 0)!;
    const r = elegirPiezaEntonces(base(), rueda.uid, c);
    expect(r.entonces.tipo).toBe('potencia');
    const p = fijarIntensidadPorciento(r, 47);
    expect(p.entonces.tipo === 'potencia' && p.entonces.intensidad).toBe(0.45);
  });

  it('términos: sumar, cambiar de tipo, unir con o, negar, quitar; el modo sin modos no se arma', () => {
    let r = elegirPiezaEntonces(base(), aleta.uid, c);
    r = sumarTermino(r, 'o', c);
    expect(r.cuando.terminos).toHaveLength(2);
    expect(r.cuando.union).toBe('o');
    r = cambiarTipoTermino(r, 1, 'sensor', c);
    expect(r.cuando.terminos[1]!.entrada.tipo).toBe('sensor');
    r = cambiarTermino(r, 1, 'sensor', 'altitud', c);
    expect(r.cuando.terminos[1]!.entrada).toMatchObject({ tipo: 'sensor', sensor: 'altitud' });
    r = cambiarTermino(r, 0, 'negado', true, c);
    expect(r.cuando.terminos[0]!.negado).toBe(true);
    expect(cambiarUnion(r).cuando.union).toBe('y');
    expect(quitarTermino(r, 1).cuando.terminos).toHaveLength(1);
    const sinModos = contextoCambios(g, def, []);
    expect(cambiarTipoTermino(r, 0, 'modo', sinModos).cuando.terminos[0]!.entrada.tipo).not.toBe('modo');
  });

  it('el umbral con histéresis mantiene `apaga` del lado correcto al cambiar la comparación', () => {
    let r = elegirPiezaEntonces(base(), aleta.uid, c);
    r = cambiarTipoTermino(r, 0, 'sensor', c);
    r = cambiarTermino(r, 0, 'op', '>', c);
    r = cambiarTermino(r, 0, 'valor', 200, c);
    r = cambiarTermino(r, 0, 'apaga', 190, c);
    const e = r.cuando.terminos[0]!.entrada;
    expect(e.tipo === 'sensor' && e.apaga).toBe(190);
    r = cambiarTermino(r, 0, 'op', '<', c);
    const e2 = r.cuando.terminos[0]!.entrada;
    expect(e2.tipo === 'sensor' && (e2.apaga === undefined || e2.apaga >= 200)).toBe(true);
  });

  it('retardo, rampa y modo de salida', () => {
    let r = elegirPiezaEntonces(base(), aleta.uid, c);
    expect(fijarDespuesDe(r, 1.5).cuando.despuesS).toBe(1.5);
    expect(fijarDespuesDe(r, 99).cuando.despuesS).toBeLessThanOrEqual(10);
    r = fijarRampa(r, 1);
    expect(r.entonces.tipo === 'mover' && r.entonces.rampaS).toBe(1);
    const m = cambiarTipoEntonces(r, 'modo', c);
    expect(m.entonces).toEqual({ tipo: 'modo', a: null });
    expect(elegirModoDeSalida(m, 'sport').entonces).toEqual({ tipo: 'modo', a: 'sport' });
  });

  it('las transformaciones no cambian la regla de origen', () => {
    const r = elegirPiezaEntonces(base(), aleta.uid, c);
    const copia = structuredClone(r);
    sumarTermino(r, 'y', c);
    fijarRampa(r, 2);
    expect(r).toEqual(copia);
  });
});

describe('frases', () => {
  const regla: ReglaSencilla = {
    cuando: { terminos: [{ entrada: { tipo: 'sensor', sensor: 'velocidad', op: '>', valor: 200, apaga: 190 }, negado: false }], union: 'y', despuesS: 0 },
    entonces: { tipo: 'mover', pieza: aleta.uid, objetivo: 70, rampaS: 0 },
  };
  it('la frase plegada lleva cada cifra con su unidad', () => {
    const f = fichasRegla(regla, ctxFrase).map((x) => x.texto).join(' ');
    expect(f).toContain('200 km/h');
    expect(f).toContain('70°');
    expect(f).toContain(aleta.nombre);
  });
  it('«Se lee:» dice cuándo se apaga', () => {
    const t = leerEnFrase(regla, ctxFrase);
    expect(t).toContain('baja de 190 km/h');
    expect(t).toContain('70°');
  });
  it('sin pieza la ficha dice qué falta y lo marca', () => {
    const sin: ReglaSencilla = { ...regla, entonces: { tipo: 'mover', objetivo: 0, rampaS: 0 } };
    const fichas = fichasRegla(sin, ctxFrase);
    expect(fichas.some((x) => x.clase === 'falta' && x.campo === 'pieza')).toBe(true);
  });
});

describe('plantillas de «Ejemplos»', () => {
  it('cada una arma reglas que corren con las piezas del vehículo del jugador', () => {
    const cb = contextoCambios(BRAZO_EJEMPLO, def, []);
    const o = opcionesDeConstruir(BRAZO_EJEMPLO, def);
    for (const p of PLANTILLAS) {
      const { reglas, modos } = reglasDePlantilla(p.id, cb);
      expect(reglas.length).toBeGreaterThan(0);
      let l = null as ReturnType<typeof reemplazarRegla>['logica'] | null;
      for (const r of reglas) l = reemplazarRegla(l, null, r, o).logica;
      l!.modos = [...modos];
      expect(validarLogica(l!, BRAZO_EJEMPLO, def), p.id).toEqual([]);
      expect(listarReglas(l).length).toBe(reglas.length);
    }
  });
  it('sin la pieza que piden, la dejan sin elegir y la regla no corre', () => {
    const vacio = contextoCambios({ ...g, piezas: [], uniones: [], cables: [] }, def, []);
    const { reglas } = reglasDePlantilla('tecla', vacio);
    expect(reglas[0]!.entonces).toMatchObject({ tipo: 'mover' });
    expect((reglas[0]!.entonces as { pieza?: string }).pieza).toBeUndefined();
  });
});
