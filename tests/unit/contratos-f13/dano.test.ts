// F13 · BL-T13-CONTRATOS: contratos del daño (D-111, D-116, D-121): capacidad, golpe, estado, daño de la prueba y resumen.
import { describe, expect, it } from 'vitest';
import {
  capacidadUnionBienFormada,
  cifraCapacidad,
  consecuenciaGolpe,
  DANO_VACIO,
  danoDePruebaBienFormado,
  estadoDanoPiezaBienFormado,
  eventoGolpeBienFormado,
  hayDano,
  resumenDanoBienFormado,
  UMBRAL_ABOLLADURA_FRACCION,
} from '../../../src/contratos/dano';
import {
  CAPACIDAD_RUEDA_EJEMPLO,
  CAPACIDAD_SIN_CIFRA_EJEMPLO,
  DANO_PRUEBA_EJEMPLO,
  GOLPE_ABOLLA_EJEMPLO,
  GOLPE_SUELTA_RUEDA_EJEMPLO,
  RESUMEN_DANO_EJEMPLO,
} from '../../../src/contratos/ejemplos/f13';

describe('capacidad de una unión (D-116)', () => {
  it('buenas: con cifra y sin cifra con motivo', () => {
    expect(capacidadUnionBienFormada(CAPACIDAD_RUEDA_EJEMPLO)).toEqual({ ok: true });
    expect(capacidadUnionBienFormada(CAPACIDAD_SIN_CIFRA_EJEMPLO)).toEqual({ ok: true });
  });
  it('malas', () => {
    expect(capacidadUnionBienFormada({ ...CAPACIDAD_RUEDA_EJEMPLO, capacidadN: 0 })).toMatchObject({ ok: false });
    expect(capacidadUnionBienFormada({ ...CAPACIDAD_RUEDA_EJEMPLO, seccionComunM2: null })).toMatchObject({ ok: false });
    expect(capacidadUnionBienFormada({ ...CAPACIDAD_RUEDA_EJEMPLO, materialMasDebil: null })).toMatchObject({ ok: false });
    expect(capacidadUnionBienFormada({ ...CAPACIDAD_SIN_CIFRA_EJEMPLO, motivo: undefined })).toMatchObject({ ok: false });
    expect(capacidadUnionBienFormada({ ...CAPACIDAD_RUEDA_EJEMPLO, union: '' })).toMatchObject({ ok: false });
  });
  it('como cifra: N, con qué la mueve; «—» con motivo, nunca 0', () => {
    expect(cifraCapacidad(CAPACIDAD_RUEDA_EJEMPLO)).toMatchObject({ valor: 4000, unidad: 'N' });
    const sin = cifraCapacidad(CAPACIDAD_SIN_CIFRA_EJEMPLO);
    expect(sin.valor).toBeNull();
    expect(sin.motivo).toBe('el motor no tiene material');
    expect(sin.queLaMueve).toBeTruthy();
  });
});

describe('golpe (D-116)', () => {
  it('buenos y malos', () => {
    expect(eventoGolpeBienFormado(GOLPE_SUELTA_RUEDA_EJEMPLO)).toEqual({ ok: true });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, union: null })).toEqual({ ok: true });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, fuerzaN: -1 })).toMatchObject({ ok: false });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, umbralAbolladuraN: 5000 })).toMatchObject({ ok: false });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, umbralCorteN: 0 })).toMatchObject({ ok: false });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, punto: [1, 2] })).toMatchObject({ ok: false });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, union: 3 })).toMatchObject({ ok: false });
    expect(eventoGolpeBienFormado({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, tiempoS: -1 })).toMatchObject({ ok: false });
  });
  it('consecuencia: nada bajo la mitad, abolla desde la mitad, suelta al pasar la capacidad', () => {
    expect(UMBRAL_ABOLLADURA_FRACCION).toBe(0.5);
    expect(consecuenciaGolpe(GOLPE_SUELTA_RUEDA_EJEMPLO)).toBe('suelta');
    expect(consecuenciaGolpe(GOLPE_ABOLLA_EJEMPLO)).toBe('abolla');
    expect(consecuenciaGolpe({ ...GOLPE_ABOLLA_EJEMPLO, fuerzaN: 2000 })).toBe('abolla');
    expect(consecuenciaGolpe({ ...GOLPE_ABOLLA_EJEMPLO, fuerzaN: 1999 })).toBe('nada');
    expect(consecuenciaGolpe({ ...GOLPE_ABOLLA_EJEMPLO, fuerzaN: 4000 })).toBe('abolla');
    expect(consecuenciaGolpe({ ...GOLPE_SUELTA_RUEDA_EJEMPLO, union: null })).toBe('abolla');
  });
});

describe('estado, daño de la prueba y resumen (D-121)', () => {
  it('estado de una pieza', () => {
    expect(estadoDanoPiezaBienFormado({ pieza: 'r1', abolladura: 0, suelta: false })).toEqual({ ok: true });
    expect(estadoDanoPiezaBienFormado({ pieza: 'r1', abolladura: 0.6, suelta: true, punto: [0, 0, 0] })).toEqual({ ok: true });
    expect(estadoDanoPiezaBienFormado({ pieza: 'r1', abolladura: 1.1, suelta: false })).toMatchObject({ ok: false });
    expect(estadoDanoPiezaBienFormado({ pieza: 'r1', abolladura: 0.2, suelta: 'no' })).toMatchObject({ ok: false });
    expect(estadoDanoPiezaBienFormado({ pieza: 'r1', abolladura: 0.2, suelta: false, punto: 'aquí' })).toMatchObject({ ok: false });
  });
  it('daño de la prueba: bueno, vacío y malos', () => {
    expect(danoDePruebaBienFormado(DANO_PRUEBA_EJEMPLO)).toEqual({ ok: true });
    expect(danoDePruebaBienFormado(DANO_VACIO)).toEqual({ ok: true });
    expect(hayDano(DANO_PRUEBA_EJEMPLO)).toBe(true);
    expect(hayDano(DANO_VACIO)).toBe(false);
    expect(danoDePruebaBienFormado({ abolladuras: [{ pieza: 'r1', abolladura: 0, punto: [0, 0, 0] }], unionesRotas: [] })).toMatchObject({ ok: false });
    expect(danoDePruebaBienFormado({ abolladuras: [{ pieza: 'r1', abolladura: 0.5 }], unionesRotas: [] })).toMatchObject({ ok: false });
    expect(danoDePruebaBienFormado({ abolladuras: [DANO_PRUEBA_EJEMPLO.abolladuras[0], DANO_PRUEBA_EJEMPLO.abolladuras[0]], unionesRotas: [] })).toMatchObject({ ok: false });
    expect(danoDePruebaBienFormado({ abolladuras: [], unionesRotas: ['u8', 'u8'] })).toMatchObject({ ok: false });
    expect(danoDePruebaBienFormado({ abolladuras: [] })).toMatchObject({ ok: false });
  });
  it('es dato puro: sobrevive a JSON', () => {
    expect(JSON.parse(JSON.stringify(DANO_PRUEBA_EJEMPLO))).toEqual(DANO_PRUEBA_EJEMPLO);
  });
  it('resumen: cada línea con cifra, unidad y motivo; suelta con su unión', () => {
    expect(resumenDanoBienFormado(RESUMEN_DANO_EJEMPLO)).toEqual({ ok: true });
    expect(resumenDanoBienFormado({ lineas: [] })).toEqual({ ok: true });
    const [suelta, abollada] = RESUMEN_DANO_EJEMPLO.lineas;
    expect(resumenDanoBienFormado({ lineas: [{ ...suelta!, union: undefined }] })).toMatchObject({ ok: false });
    expect(resumenDanoBienFormado({ lineas: [{ ...abollada!, motivo: '' }] })).toMatchObject({ ok: false });
    expect(resumenDanoBienFormado({ lineas: [{ ...abollada!, cifra: { ...abollada!.cifra, unidad: '' } }] })).toMatchObject({ ok: false });
    expect(resumenDanoBienFormado({ lineas: [{ ...abollada!, cifra: { ...abollada!.cifra, valor: null } }] })).toMatchObject({ ok: false });
    expect(resumenDanoBienFormado({ lineas: [{ ...abollada!, tipo: 'rota' }] })).toMatchObject({ ok: false });
  });
});
