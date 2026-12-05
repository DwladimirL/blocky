// BL-T8-CONTRATOS: la vía (criterio 9 de F8): tramos fijos y libres, conexiones, fallos con su motivo, muestreo, unir y quitar.
import { describe, expect, it } from 'vitest';
import { CELDA_M } from '../../../src/contratos/vehiculo';
import type { PosicionEnVia, TramoVia, Via } from '../../../src/contratos/rieles';
import {
  avanzarEnVia,
  CELDA_VIA_M,
  conexionesDeVia,
  extremosDeTramo,
  extremosLibres,
  largoTramoM,
  medidasDeTramo,
  muestrearTramo,
  muestrearVia,
  PENDIENTE_MAX_PCT,
  prepararVia,
  proyectarEnVia,
  quitarTramo,
  RADIO_MIN_M,
  unirTramo,
  validarVia,
} from '../../../src/contratos/rieles';
import { OVALO_EJEMPLO, VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos';

const cerca = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const recto = (id: string, posicion: [number, number, number], rumboGrados = 0, largoM = 2): TramoVia => ({ id, forma: { tipo: 'recto', largoM }, posicion, rumboGrados });
const via = (...tramos: TramoVia[]): Via => ({ id: 'v', nombre: 'v', tramos });

describe('vía: los ejemplos pasan sus validadores', () => {
  it('el óvalo de tramos fijos con cuesta no tiene fallos, cierra y tiene 8 uniones', () => {
    expect(validarVia(OVALO_EJEMPLO)).toEqual([]);
    expect(conexionesDeVia(OVALO_EJEMPLO)).toHaveLength(8);
  });

  it('la vía libre de 5 puntos no tiene fallos: radio sobre el mínimo y pendiente bajo el máximo', () => {
    expect(validarVia(VIA_LIBRE_EJEMPLO)).toEqual([]);
    const m = medidasDeTramo(VIA_LIBRE_EJEMPLO.tramos[0]!);
    expect(m.radioMinM).toBeGreaterThan(RADIO_MIN_M);
    expect(m.pendienteMaxPct).toBeLessThan(PENDIENTE_MAX_PCT);
    expect((VIA_LIBRE_EJEMPLO.tramos[0]!.forma as { puntos: unknown[] }).puntos).toHaveLength(5);
  });

  it('la grilla de la vía es la del juego', () => {
    expect(CELDA_VIA_M).toBe(CELDA_M);
  });

  it('una vía de un solo tramo es válida (dos finales de vía)', () => {
    expect(validarVia(via(recto('t', [0, 0, 0])))).toEqual([]);
  });
});

describe('vía: fallos con su motivo', () => {
  it('un tramo suelto da «no conecta» y dice a cuánto queda', () => {
    const v = { ...OVALO_EJEMPLO, tramos: [...OVALO_EJEMPLO.tramos, recto('suelto', [20, 0, 20])] };
    const f = validarVia(v);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tramo: 'suelto', tipo: 'no-conecta' });
    expect(f[0]!.motivo.startsWith('no conecta: queda a ')).toBe(true);
  });

  it('un tramo que llega a 0,3 m del otro no conecta; a 0,05 m sí', () => {
    expect(validarVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 2.5]))).map((x) => x.tipo)).toEqual(['no-conecta', 'no-conecta']);
    expect(validarVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 2]))).map((x) => x.tipo)).toEqual([]);
  });

  it('un tramo que llega al punto girado 90° no conecta y lo dice', () => {
    const f = validarVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 2], 90)));
    expect(f.every((x) => x.tipo === 'no-conecta')).toBe(true);
    expect(f[0]!.motivo).toContain('girado 90°');
  });

  it('una curva libre más cerrada que el radio mínimo da «curva muy cerrada» con la cifra', () => {
    const cerrada: TramoVia = { id: 'l', forma: { tipo: 'libre', puntos: [[0, 0, 0], [0, 0, 1], [1, 0, 2], [2, 0, 2], [3, 0, 1]] }, posicion: [0, 0, 0], rumboGrados: 0 };
    const f = validarVia(via(cerrada));
    expect(f.map((x) => x.tipo)).toEqual(['curva-cerrada']);
    expect(f[0]!.motivo).toMatch(/^curva muy cerrada: radio de [\d,]+ m; el mínimo es 3 m$/);
  });

  it('una curva fija de 2 m de radio también es «curva muy cerrada»', () => {
    const f = validarVia(via({ id: 'c', forma: { tipo: 'curva', radioM: 2, anguloGrados: 90 }, posicion: [0, 0, 0], rumboGrados: 0 }));
    expect(f.map((x) => x.tipo)).toEqual(['curva-cerrada']);
  });

  it('una pendiente de 25 % da «pendiente excesiva»; una de 20 % no', () => {
    const p = (desnivelM: number): TramoVia => ({ id: 'p', forma: { tipo: 'pendiente', largoM: 4, desnivelM }, posicion: [0, 0, 0], rumboGrados: 0 });
    const f = validarVia(via(p(1)));
    expect(f.map((x) => x.tipo)).toEqual(['pendiente-excesiva']);
    expect(f[0]!.motivo).toBe('pendiente excesiva: 25 %; el máximo es 20 %');
    expect(validarVia(via(p(0.75)))).toEqual([]);
  });

  it('un ángulo fuera de los pasos de 15°, o un tramo fijo fuera de la grilla y suelto, es «forma no válida»', () => {
    expect(validarVia(via({ id: 'c', forma: { tipo: 'curva', radioM: 4, anguloGrados: 20 }, posicion: [0, 0, 0], rumboGrados: 0 })).map((x) => x.tipo)).toEqual(['forma-invalida']);
    expect(validarVia(via(recto('a', [0.3, 0, 0]))).map((x) => x.tipo)).toEqual(['forma-invalida']);
  });

  it('un tramo con fallo no guía: la física se para antes de él', () => {
    const v = via(recto('a', [0, 0, 0]), { id: 'c', forma: { tipo: 'curva', radioM: 2, anguloGrados: 90 }, posicion: [0, 0, 2], rumboGrados: 0 });
    const prep = prepararVia(v);
    expect([...prep.guian]).toEqual(['a']);
    expect(muestrearVia(prep, { tramo: 'c', distanciaM: 0, sentido: 1 })).toBeNull();
    const r = avanzarEnVia(prep, { tramo: 'a', distanciaM: 1, sentido: 1 }, 5);
    expect(r.finDeVia).toBe(true);
    expect(r.posicion).toEqual({ tramo: 'a', distanciaM: 2, sentido: 1 });
  });
});

describe('vía: muestreo', () => {
  it('una curva de 90° y 4 m de radio a la izquierda termina 4 m a la izquierda y 4 m adelante, mirando a +X', () => {
    const c = OVALO_EJEMPLO.tramos.find((t) => t.id === 'c')!;
    cerca(largoTramoM(c), 2 * Math.PI);
    const fin = muestrearTramo(c, largoTramoM(c));
    [4, 0.5, 10].forEach((v, i) => cerca(fin.posicion[i]!, v));
    [1, 0, 0].forEach((v, i) => cerca(fin.tangente[i]!, v));
    [0, 0, -1].forEach((v, i) => cerca(fin.izquierda[i]!, v));
  });

  it('una vuelta entera al óvalo vuelve al mismo punto sin final de vía, hacia adelante y hacia atrás', () => {
    const prep = prepararVia(OVALO_EJEMPLO);
    const vuelta = [...prep.largos.values()].reduce((a, b) => a + b, 0);
    const desde = { tramo: 'a', distanciaM: 1, sentido: 1 as const };
    for (const signo of [1, -1]) {
      let pos: PosicionEnVia = desde;
      for (let i = 0; i < 100; i++) {
        const r = avanzarEnVia(prep, pos, (signo * vuelta) / 100);
        expect(r.finDeVia).toBe(false);
        pos = r.posicion;
      }
      expect(pos.tramo).toBe('a');
      cerca(pos.distanciaM, 1, 1e-6);
    }
  });

  it('al final de una vía abierta se queda en el extremo con «fin de vía»', () => {
    const prep = prepararVia(VIA_LIBRE_EJEMPLO);
    const L = prep.largos.get('l1')!;
    const r = avanzarEnVia(prep, { tramo: 'l1', distanciaM: 1, sentido: 1 }, L);
    expect(r).toEqual({ posicion: { tramo: 'l1', distanciaM: L, sentido: 1 }, finDeVia: true });
    expect(avanzarEnVia(prep, { tramo: 'l1', distanciaM: 1, sentido: -1 }, 2).finDeVia).toBe(true);
  });

  it('pasar a un tramo puesto al revés invierte el sentido y sigue en el mismo punto del mundo', () => {
    // «b» va de (0,0,4) a (0,0,2): su fin toca el fin de «a».
    const prep = prepararVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 4], 180)));
    const r = avanzarEnVia(prep, { tramo: 'a', distanciaM: 1.5, sentido: 1 }, 1);
    expect(r.posicion.tramo).toBe('b');
    expect(r.posicion.sentido).toBe(-1);
    const m = muestrearVia(prep, r.posicion)!;
    [0, 0, 2.5].forEach((v, i) => cerca(m.posicion[i]!, v));
    [0, 0, 1].forEach((v, i) => cerca(m.tangente[i]!, v));
  });

  it('proyectar un punto da el tramo, la distancia y el desvío lateral (positivo a la izquierda)', () => {
    const prep = prepararVia(via(recto('a', [0, 0, 0], 0, 4)));
    const p = proyectarEnVia(prep, [0.6, 0.3, 1.5])!;
    expect(p.posicion.tramo).toBe('a');
    cerca(p.posicion.distanciaM, 1.5);
    cerca(p.desvioLateralM, 0.6);
    cerca(p.alturaM, 0.3);
  });
});

describe('vía: unir y quitar', () => {
  it('unir un recto al fin de una curva lo pega a su extremo con su rumbo', () => {
    const v = unirTramo(via(OVALO_EJEMPLO.tramos[2]!), recto('n', [0, 0, 0]), { tramo: 'c', lado: 'fin' });
    const n = v.tramos.find((t) => t.id === 'n')!;
    [4, 0.5, 10].forEach((x, i) => cerca(n.posicion[i]!, x));
    expect(n.rumboGrados).toBe(90);
    expect(validarVia(v)).toEqual([]);
  });

  it('unir no cambia la vía de entrada y no acepta un id repetido', () => {
    const v0 = via(recto('a', [0, 0, 0]));
    const v1 = unirTramo(v0, recto('b', [0, 0, 0]), { tramo: 'a', lado: 'fin' });
    expect(v0.tramos).toHaveLength(1);
    expect(v1.tramos).toHaveLength(2);
    expect(unirTramo(v1, recto('a', [9, 0, 9]))).toBe(v1);
  });

  it('quitar un tramo del óvalo deja una vía abierta sin fallos, con dos finales de vía', () => {
    const v = quitarTramo(OVALO_EJEMPLO, 'b');
    expect(v.tramos).toHaveLength(7);
    expect(OVALO_EJEMPLO.tramos).toHaveLength(8);
    expect(validarVia(v)).toEqual([]);
    expect(conexionesDeVia(v)).toHaveLength(6);
    expect(avanzarEnVia(prepararVia(v), { tramo: 'a', distanciaM: 0, sentido: 1 }, 10).finDeVia).toBe(true);
    expect(quitarTramo(v, 'no-esta')).toBe(v);
  });

  it('los extremos apuntan hacia afuera', () => {
    const [ini, fin] = extremosDeTramo(recto('a', [0, 0, 0]));
    expect(ini.direccion[2]).toBeCloseTo(-1);
    expect(fin.direccion[2]).toBeCloseTo(1);
  });
});

describe('vía: lo que pide el diseño (BL-P6)', () => {
  it('cada fallo con cifra la trae como número, con su unidad y su límite', () => {
    const hueco = validarVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 2.5])))[0]!;
    expect(hueco.cifra?.unidad).toBe('m');
    expect(hueco.cifra?.valor).toBeCloseTo(0.5, 6);
    expect(hueco.cifra?.limite).toBe(0.05);
    expect(validarVia(via(recto('a', [0, 0, 0]), recto('b', [0, 0, 2], 90)))[0]!.cifra).toEqual({ valor: 90, unidad: '°', limite: 5 });
    expect(validarVia(via({ id: 'c', forma: { tipo: 'curva', radioM: 2, anguloGrados: 90 }, posicion: [0, 0, 0], rumboGrados: 0 }))[0]!.cifra).toEqual({ valor: 2, unidad: 'm', limite: RADIO_MIN_M });
    const pend = validarVia(via({ id: 'p', forma: { tipo: 'pendiente', largoM: 4, desnivelM: 1 }, posicion: [0, 0, 0], rumboGrados: 0 }))[0]!.cifra!;
    expect(pend.unidad).toBe('%');
    expect(pend.valor).toBeCloseTo(25, 6);
    expect(pend.limite).toBe(PENDIENTE_MAX_PCT);
    expect(validarVia(via(recto('a', [0.3, 0, 0])))[0]!.cifra).toBeUndefined();
  });

  it('los extremos libres: ninguno en el óvalo cerrado, dos al quitarle un tramo, con su posición y su dirección hacia afuera', () => {
    expect(extremosLibres(OVALO_EJEMPLO)).toEqual([]);
    const libres = extremosLibres(quitarTramo(OVALO_EJEMPLO, 'b'));
    expect(libres.map((e) => `${e.tramo}:${e.lado}`).sort()).toEqual(['a:fin', 'c:inicio']);
    const finA = libres.find((e) => e.tramo === 'a')!;
    [0, 0.5, 4].forEach((v, i) => cerca(finA.posicion[i]!, v));
    expect(finA.direccion[2]).toBeGreaterThan(0.99);
  });
});
