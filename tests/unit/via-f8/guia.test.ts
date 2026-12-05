// BL-T8-VIA: las funciones puras de la guía (`src/rieles/guia.ts`), con las vías y las cifras del contrato.
import { describe, expect, it } from 'vitest';
import { OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import { ANCHO_VIA_M, avanzarEnVia, muestrearVia, prepararVia, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import {
  centroDeRiel,
  contactoConRiel,
  distanciaParaFrenarM,
  extremosHaciaSinGuia,
  finDentroDe,
  FUERZA_GUIA_MAX_G,
  fuerzaGuiaN,
  fuerzaTopeN,
  MARGEN_FIN_M,
  motivoDeFinal,
  muestraSuavizada,
  pendientePct,
  posicionInicial,
  ruedaEnRiel,
  seguirEnVia,
} from '../../../src/rieles';
import { encadenar } from './ayudas';

const ovalo = prepararVia(OVALO_EJEMPLO);
const largoOvalo = [...ovalo.largos.values()].reduce((s, x) => s + x, 0);

describe('seguir la vía', () => {
  it('un punto que avanza por la curva queda sobre su tramo, con lo que avanzó', () => {
    const desde = { tramo: 'c', distanciaM: 0, sentido: 1 as const };
    const destino = muestrearVia(ovalo, { tramo: 'c', distanciaM: 2, sentido: 1 })!.posicion;
    const r = seguirEnVia(ovalo, desde, destino)!;
    expect(r.posicion.tramo).toBe('c');
    expect(r.posicion.distanciaM).toBeCloseTo(2, 2);
    expect(r.avanceM).toBeCloseTo(2, 2);
    expect(Math.abs(r.sobranteM)).toBeLessThan(1e-3);
  });

  it('pasa de un tramo al siguiente por su conexión', () => {
    const b = muestrearVia(ovalo, { tramo: 'b', distanciaM: 1, sentido: 1 })!.posicion;
    const r = seguirEnVia(ovalo, { tramo: 'a', distanciaM: 3.9, sentido: 1 }, b)!;
    expect(r.posicion.tramo).toBe('b');
    expect(r.posicion.distanciaM).toBeCloseTo(1, 2);
  });

  it('el contacto con el riel mide el desvío desde el centro del riel de su lado', () => {
    const m = muestrearVia(ovalo, { tramo: 'b', distanciaM: 1, sentido: 1 })!;
    const riel = centroDeRiel(m, 1);
    const ancla: Vec3 = [riel[0] + 0.05 * m.izquierda[0], riel[1] + 0.4, riel[2] + 0.05 * m.izquierda[2]];
    const k = contactoConRiel(m, 1, ancla, [0, -1, 0])!;
    expect(k.desvioLateralM).toBeCloseTo(0.05, 6);
    expect(k.d).toBeCloseTo(0.4, 6);
    // Los dos rieles están a un ancho de vía.
    const otro = centroDeRiel(m, -1);
    expect(Math.hypot(riel[0] - otro[0], riel[1] - otro[1], riel[2] - otro[2])).toBeCloseTo(ANCHO_VIA_M, 6);
  });

  it('una rueda está en su riel hasta la tolerancia del contrato, no más', () => {
    expect(ruedaEnRiel(TOLERANCIA_ANCHO_M * 0.99, 0, 0.03)).toBe(true);
    expect(ruedaEnRiel(TOLERANCIA_ANCHO_M * 1.01, 0, 0.03)).toBe(false);
    expect(ruedaEnRiel(0, 0.031, 0.03)).toBe(false);
  });
});

describe('fuerzas de la guía', () => {
  it('la pestaña empuja hacia el riel y tiene su tope en N', () => {
    const m = 100;
    expect(fuerzaGuiaN(0.05, 0, m).fuerzaN).toBeLessThan(0);
    expect(fuerzaGuiaN(-0.05, 0, m).fuerzaN).toBeGreaterThan(0);
    const tope = fuerzaGuiaN(10, 0, m);
    expect(tope.alTope).toBe(true);
    expect(Math.abs(tope.fuerzaN)).toBeCloseTo(FUERZA_GUIA_MAX_G * m * 9.81, 6);
  });

  it('el tope del final empuja de vuelta y nunca jala', () => {
    expect(fuerzaTopeN(0.1, 0, 100)).toBeGreaterThan(0);
    expect(fuerzaTopeN(0, 3, 100)).toBe(0);
    expect(fuerzaTopeN(0.1, -100, 100)).toBe(0);
  });

  it('la distancia para frenar crece con la velocidad al cuadrado, más el margen', () => {
    expect(distanciaParaFrenarM(0, 0.35)).toBeCloseTo(MARGEN_FIN_M, 9);
    const a = distanciaParaFrenarM(10, 0.35) - MARGEN_FIN_M;
    const b = distanciaParaFrenarM(20, 0.35) - MARGEN_FIN_M;
    expect(b / a).toBeCloseTo(4, 6);
  });
});

describe('altura suavizada en los quiebres', () => {
  it('en una cuesta pareja da lo mismo que la muestra exacta', () => {
    const pos = { tramo: 'a', distanciaM: 2, sentido: 1 as const };
    const exacta = muestrearVia(ovalo, pos)!;
    const suave = muestraSuavizada(ovalo, pos, exacta);
    expect(suave.posicion[1]).toBeCloseTo(exacta.posicion[1], 6);
    expect(pendientePct(suave.tangente)).toBeCloseTo(12.5, 4);
  });

  it('en el quiebre de plano a cuesta la pendiente pasa por la mitad', () => {
    const pos = { tramo: 'b', distanciaM: 0, sentido: 1 as const };
    const suave = muestraSuavizada(ovalo, pos, muestrearVia(ovalo, pos)!);
    expect(pendientePct(suave.tangente)).toBeCloseTo(12.5 / 2, 0);
  });
});

describe('finales de la vía', () => {
  it('un óvalo cerrado no tiene final, por larga que sea la frenada', () => {
    expect(finDentroDe(ovalo, { tramo: 'a', distanciaM: 0, sentido: 1 }, 1, largoOvalo * 5)).toBeNull();
    expect(finDentroDe(ovalo, { tramo: 'a', distanciaM: 0, sentido: 1 }, -1, largoOvalo * 5)).toBeNull();
  });

  it('una recta abierta tiene su final a la distancia justa', () => {
    const recta = prepararVia(encadenar('recta', [{ tipo: 'recto', largoM: 10 }]));
    const desde = { tramo: 't0', distanciaM: 4, sentido: 1 as const };
    expect(finDentroDe(recta, desde, 1, 5.9)).toBeNull();
    expect(finDentroDe(recta, desde, 1, 6.1)).not.toBeNull();
    expect(motivoDeFinal(recta, finDentroDe(recta, desde, 1, 6.1)!, extremosHaciaSinGuia(recta))).toBe('fin-de-via');
  });

  it('el borde de un tramo con fallo es un final «tramo-sin-guia»', () => {
    const via = encadenar('con-fallo', [{ tipo: 'recto', largoM: 10 }, { tipo: 'curva', radioM: 1, anguloGrados: 90 }]);
    const prep = prepararVia(via);
    expect(prep.guian.has('t1')).toBe(false);
    const fin = finDentroDe(prep, { tramo: 't0', distanciaM: 5, sentido: 1 }, 1, 6)!;
    expect(motivoDeFinal(prep, fin, extremosHaciaSinGuia(prep))).toBe('tramo-sin-guia');
  });

  it('al empezar, una creación larga se corre hasta caber antes del final', () => {
    const recta = prepararVia(encadenar('recta', [{ tipo: 'recto', largoM: 20 }]));
    const pos = posicionInicial(recta, { cerca: [0, 0, 0], rumboGrados: 0 }, 5, 1)!;
    expect(pos.distanciaM).toBeCloseTo(5 + MARGEN_FIN_M, 6);
    expect(avanzarEnVia(recta, pos, -5).finDeVia).toBe(false);
  });
});

