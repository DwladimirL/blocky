// BL-T9-VIA (criterio 4 de F9, de BL-T8-TRAZO): guía por segmento. En un trazo libre, si un segmento falla por radio o pendiente, solo ese deja de guiar:
// el tren se para antes de él (como en un final de vía) y los demás segmentos guían. Contrato: `ViaPreparada.rangosGuia` y `rangosQueGuian` (aditivos).
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { TramoVia, Via } from '../../../src/contratos/rieles';
import { avanzarEnVia, largoTramoM, muestrearVia, prepararVia, proyectarEnVia, rangosQueGuian, unirTramo, validarVia } from '../../../src/contratos/rieles';
import { extremosHaciaSinGuia, motivoDeFinal } from '../../../src/rieles';
import { escenarioCon, iniciarRapier, Tren } from '../via-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Un trazo de 5 puntos: recto 8 m, un escalón de 1 m de lado en 2 m (el segmento 2, de los puntos 2 a 3: radio bajo el mínimo), y dos rectos de 8 m. */
const TRAZO: TramoVia = {
  id: 'l',
  forma: {
    tipo: 'libre',
    puntos: [
      [0, 0, 0],
      [0, 0, 8],
      [1, 0, 10],
      [1, 0, 18],
      [1, 0, 26],
    ],
  },
  posicion: [0, 0, 0],
  rumboGrados: 0,
};
const via: Via = { id: 'trazo', nombre: 'trazo', tramos: [TRAZO] };
const prep = prepararVia(via);
const L = largoTramoM(TRAZO);

describe('qué guía de un trazo con un segmento cerrado', () => {
  it('el contrato marca el trazo (curva muy cerrada) y aun así guía: todo menos el segmento 2', () => {
    expect(validarVia(via).map((f) => f.tipo)).toEqual(['curva-cerrada']);
    expect(prep.guian.has('l')).toBe(true);
    const r = prep.rangosGuia!.get('l')!;
    expect(r).toHaveLength(2);
    // El primer rango acaba en el punto 2 (≈ 8 m) y el segundo empieza en el 3 y llega al final.
    expect(r[0]![0]).toBe(0);
    expect(r[0]![1]).toBeCloseTo(8, 1);
    expect(r[1]![0]).toBeGreaterThan(r[0]![1] + 1.5);
    expect(r[1]![1]).toBeCloseTo(L, 6);
  });

  it('un trazo que cumple no lleva rangos (guía entero, como en F8)', () => {
    expect(rangosQueGuian(VIA_LIBRE_EJEMPLO.tramos[0]!)).toBeNull();
    expect(prepararVia(VIA_LIBRE_EJEMPLO).rangosGuia).toBeUndefined();
  });

  it('avanzar se para en el borde del segmento sin guía, con «tramo-sin-guia», y del otro lado guía', () => {
    const [r0, r1] = prep.rangosGuia!.get('l')!;
    const ida = avanzarEnVia(prep, { tramo: 'l', distanciaM: 2, sentido: 1 }, 20);
    expect(ida.finDeVia).toBe(true);
    expect(ida.posicion.distanciaM).toBeCloseTo(r0![1], 6);
    expect(motivoDeFinal(prep, ida.posicion, extremosHaciaSinGuia(prep))).toBe('tramo-sin-guia');
    const vuelta = avanzarEnVia(prep, { tramo: 'l', distanciaM: L - 1, sentido: 1 }, -20);
    expect(vuelta.finDeVia).toBe(true);
    expect(vuelta.posicion.distanciaM).toBeCloseTo(r1![0], 6);
    expect(avanzarEnVia(prep, { tramo: 'l', distanciaM: r1![0] + 1, sentido: 1 }, 3).finDeVia).toBe(false);
    // Dentro del segmento sin guía no hay muestra, y proyectar no cae en él.
    expect(muestrearVia(prep, { tramo: 'l', distanciaM: (r0![1] + r1![0]) / 2, sentido: 1 })).toBeNull();
    const p = proyectarEnVia(prep, [0.5, 0, 9])!;
    expect(p.posicion.distanciaM <= r0![1] + 1e-6 || p.posicion.distanciaM >= r1![0] - 1e-6).toBe(true);
    // El final de verdad sigue siendo `fin-de-via`.
    const fin = avanzarEnVia(prep, { tramo: 'l', distanciaM: L - 2, sentido: 1 }, 5);
    expect(motivoDeFinal(prep, fin.posicion, extremosHaciaSinGuia(prep))).toBe('fin-de-via');
  });

  it('un recto pegado a un extremo del trazo que cae en un segmento sin guía no se une a él: para el recto es un tramo sin guía', () => {
    // Al revés: el trazo empieza con el escalón (sus primeros segmentos no guían) y un recto llega a su inicio.
    const malo: TramoVia = { ...TRAZO, id: 'm', forma: { tipo: 'libre', puntos: [[0, 0, 0], [0, 0, 2], [1, 0, 4], [1, 0, 12], [1, 0, 20]] } };
    let v: Via = { id: 'v', nombre: 'v', tramos: [{ id: 'r', forma: { tipo: 'recto', largoM: 6 }, posicion: [0, 0, -6], rumboGrados: 0 }] };
    v = unirTramo(v, { ...malo, posicion: [0, 0, 0] }, { tramo: 'r', lado: 'fin' });
    const pv = prepararVia(v);
    expect(pv.rangosGuia?.get('m')?.[0]?.[0]).toBeGreaterThan(0);
    expect(pv.conexiones).toHaveLength(0);
    expect(extremosHaciaSinGuia(pv).has('r\u0000fin')).toBe(true);
  });
});

describe('el tren en el trazo con un segmento cerrado', () => {
  it('a fondo desde el principio se para antes del segmento sin guía, sin salirse, con el aviso del tramo sin guía', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(via, [0, 0, 2]));
    const [r0] = prep.rangosGuia!.get('l')!;
    let fuera = 0;
    let lejos = 0;
    t.correr(60 * 10, { acelerar: 1 }, (r) => {
      if (r.telemetria.tren!.ruedasEnVia < r.telemetria.tren!.ruedasTren) fuera++;
      lejos = Math.max(lejos, ...t.guias.map((g) => g.distanciaM));
    });
    const motivo = t.sim.motivoFin;
    t.liberar();
    expect(fuera).toBe(0);
    expect(lejos).toBeLessThanOrEqual(r0![1] + 1e-6);
    expect(lejos).toBeGreaterThan(r0![1] - 2);
    expect(t.avisos).toContain('fin-de-via');
    expect(motivo).toBe('tramo-sin-guia');
  });

  it('del otro lado del segmento sin guía el trazo guía: el tren anda los 16 m que quedan y frena antes del final', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(via, [1, 0, 13]));
    const [, r1] = prep.rangosGuia!.get('l')!;
    let fuera = 0;
    let cerca = Infinity;
    let lejos = 0;
    t.correr(60 * 8, { acelerar: 1 }, (r) => {
      if (r.telemetria.tren!.ruedasEnVia < r.telemetria.tren!.ruedasTren) fuera++;
      cerca = Math.min(cerca, ...t.guias.map((g) => g.distanciaM));
      lejos = Math.max(lejos, ...t.guias.map((g) => g.distanciaM));
    });
    const motivo = t.sim.motivoFin;
    t.liberar();
    expect(fuera).toBe(0);
    expect(cerca).toBeGreaterThanOrEqual(r1![0] - 1e-6);
    expect(lejos).toBeGreaterThan(L - 2);
    expect(t.avisos).toContain('fin-de-via');
    expect(motivo).toBe('fin-de-via');
  });
});

describe('la hoja del trazo lo dice', () => {
  it('con un segmento cerrado y los demás que guían: «no guía en N segmentos…; el resto guía y el tren se para antes»', async () => {
    const { analizarTrazo } = await import('../../../src/rieles/editor-via');
    const { lineaAvisoTrazo } = await import('../../../src/ui/modo-via');
    const a = analizarTrazo(via, 'l')!;
    expect(a.guiaEnParte).toBe(true);
    expect(lineaAvisoTrazo(a)).toMatch(/^<strong>El trazo no guía<\/strong> en \d segmentos? fuera de medida; el resto guía y el tren se para antes\./);
    // Un trazo que no conecta no guía en ninguna parte: el texto de siempre.
    const suelto: Via = { id: 'v', nombre: 'v', tramos: [TRAZO, { id: 'r', forma: { tipo: 'recto', largoM: 4 }, posicion: [10, 0, 0], rumboGrados: 0 }] };
    expect(analizarTrazo(suelto, 'l')!.guiaEnParte).toBeUndefined();
  });
});
