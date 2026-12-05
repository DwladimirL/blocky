// BL-T7-CAPAS: los textos de las capas (`src/ui/capas-texto.ts`): toda cifra con unidad; sin dato, «—» con motivo.
import { describe, expect, it } from 'vitest';
import {
  CAPA_AIRE_AVION_EJEMPLO,
  CAPA_AIRE_QUIETO_EJEMPLO,
  CAPA_FLUJO_BATERIA_VACIA_EJEMPLO,
  CAPA_FLUJO_EJEMPLO,
  ESFUERZO_CARRO_EJEMPLO,
  SALIDA_FUENTES_FLUJO_EJEMPLO,
} from '../../../src/contratos/ejemplos/vistas';
import { erroresCuadreFlujo } from '../../../src/contratos/vistas';
import {
  causantesDeCapa,
  centroRespectoDeMasa,
  etiquetaEsfuerzo,
  etiquetaTramo,
  formaCorta,
  motivoSinAire,
  nombresDePiezas,
  numeroCapa,
  quietosDeFlujo,
  resumenEsfuerzo,
  salidasDeFuentes,
} from '../../../src/ui/capas-texto';

const E = ' ';
const nombres = new Map([
  ['x1', 'Eje'],
  ['e1', 'Batería'],
  ['t1', 'Tanque'],
  ['m1', 'Motor 1'],
  ['m2', 'Motor 2'],
]);

describe('números de las capas', () => {
  it('miles con espacio y coma decimal', () => {
    expect(numeroCapa(10000)).toBe(`10${E}000`);
    expect(numeroCapa(5000)).toBe(`5${E}000`);
    expect(numeroCapa(118.15)).toBe('118');
    expect(numeroCapa(0.304, 2)).toBe('0,30');
    expect(numeroCapa(-0.001)).toBe('0');
    expect(numeroCapa(null)).toBe('—');
    expect(numeroCapa(Number.NaN)).toBe('—');
  });
});

describe('esfuerzo', () => {
  it('etiquetas: % desde 80, «!» en el causante, «— motivo» sin dato, nada bajo 80', () => {
    expect(etiquetaEsfuerzo({ uid: 'x1', uso: 0.95 }, false)).toBe(`95${E}%`);
    expect(etiquetaEsfuerzo({ uid: 'x1', uso: 1.12 }, true)).toBe(`112${E}% !`);
    expect(etiquetaEsfuerzo({ uid: 'b1', uso: 0.5 }, false)).toBe('');
    expect(etiquetaEsfuerzo({ uid: 'z1', uso: null, motivo: 'No lleva carga.' }, false)).toBe('— No lleva carga.');
  });

  it('el causante es el que nombra el diagnóstico; si no nombra, la pieza más pasada', () => {
    const l = [{ uid: 'a', uso: 1.12 }, { uid: 'b', uso: 0.95 }, { uid: 'c', uso: 1.3 }];
    expect([...causantesDeCapa(l, ['a'])]).toEqual(['a']);
    expect([...causantesDeCapa(l, [])]).toEqual(['c']);
    expect([...causantesDeCapa(l, ['nadie'])]).toEqual(['c']);
    expect(causantesDeCapa([{ uid: 'b', uso: 0.95 }], []).size).toBe(0);
  });

  it('resumen de la leyenda con el carro de ejemplo: «Eje 95 % · 1 sin dato»', () => {
    const r = resumenEsfuerzo(ESFUERZO_CARRO_EJEMPLO, nombres, new Set());
    expect(r.ningunaCalculable).toBeNull();
    expect(r.partes).toEqual([`Eje 95${E}%`]);
    expect(r.sinDato).toBe(1);
  });

  it('sin ninguna pieza calculable lo dice con su motivo (ES2)', () => {
    const r = resumenEsfuerzo([{ uid: 'a', uso: null, motivo: 'sin capacidad' }], nombres, new Set());
    expect(r.ningunaCalculable).toBe('— Ninguna pieza con uso calculable: sin capacidad');
  });

  it('nombres repetidos llevan número en el orden del grafo', () => {
    const n = nombresDePiezas(
      [
        { uid: 'm1', tipo: 'motor' },
        { uid: 'e1', tipo: 'bateria' },
        { uid: 'm2', tipo: 'motor' },
      ],
      (t) => ({ motor: 'Motor eléctrico', bateria: 'Batería' })[t],
    );
    expect([...n.values()]).toEqual(['Motor eléctrico 1', 'Batería', 'Motor eléctrico 2']);
  });
});

describe('aire', () => {
  it('forma corta con unidad, y «— N» sin centro de presión', () => {
    expect(formaCorta('aire', { aire: CAPA_AIRE_AVION_EJEMPLO })).toBe(`Sust. 118${E}N · Arr. 69${E}N`);
    expect(formaCorta('aire', { aire: CAPA_AIRE_QUIETO_EJEMPLO })).toBe(`Sust. —${E}N · Arr. —${E}N`);
  });

  it('el motivo depende de dónde se mira', () => {
    expect(motivoSinAire(CAPA_AIRE_QUIETO_EJEMPLO, 'taller', 0)).toBe('Sin viento: sube la velocidad del túnel.');
    expect(motivoSinAire(CAPA_AIRE_QUIETO_EJEMPLO, 'prueba', 0)).toBe('Quieto: el aire se ve al moverte.');
    expect(motivoSinAire({ ...CAPA_AIRE_QUIETO_EJEMPLO, motivo: 'Sin aletas.' }, 'taller', 100)).toBe('Sin aletas.');
  });

  it('centro de presión respecto del de masa (Z adelante)', () => {
    expect(centroRespectoDeMasa([0, 0.28, 0.304], [0, 0.3, -0.4])).toBe(`0,70${E}m delante del centro de masa`);
    expect(centroRespectoDeMasa([0, 0, -0.3], [0, 0, 0])).toBe(`0,30${E}m detrás del centro de masa`);
  });
});

describe('flujo', () => {
  it('lo que sale de cada fuente cuadra con lo que entrega (±1 %, criterio 5)', () => {
    const s = salidasDeFuentes(CAPA_FLUJO_EJEMPLO, nombres);
    expect(s.map((x) => x.texto)).toEqual([`Batería da 10${E}000${E}W`, `Tanque da 12${E}L/h`]);
    const esperado = Object.fromEntries(s.map((x) => [x.uid, { caudal: x.caudal, unidad: x.unidad }]));
    expect(erroresCuadreFlujo(CAPA_FLUJO_EJEMPLO, SALIDA_FUENTES_FLUJO_EJEMPLO)).toEqual([]);
    expect(esperado).toEqual(SALIDA_FUENTES_FLUJO_EJEMPLO);
  });

  it('cifras de tramo y quietos con motivo, nunca solo el gris', () => {
    expect(etiquetaTramo(CAPA_FLUJO_EJEMPLO.tramos[0]!)).toBe(`5${E}000${E}W`);
    expect(etiquetaTramo(CAPA_FLUJO_EJEMPLO.tramos[2]!)).toBe(`12${E}L/h`);
    expect(etiquetaTramo(CAPA_FLUJO_BATERIA_VACIA_EJEMPLO.tramos[0]!)).toBe('Quieto · la batería está vacía (0 Wh)');
    expect(quietosDeFlujo(CAPA_FLUJO_BATERIA_VACIA_EJEMPLO, nombres)).toEqual(['— Motor 1 y Motor 2 quietos: la batería está vacía (0 Wh): el motor no recibe energía.']);
    expect(formaCorta('flujo', { flujo: CAPA_FLUJO_EJEMPLO })).toBe(`10${E}000${E}W · 12${E}L/h`);
  });
});
