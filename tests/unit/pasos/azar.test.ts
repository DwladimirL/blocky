// 200 cambios al azar, con semilla fija, a la lista de pasos de una pieza: ninguno deja una malla inválida, doblada o sobre el tope, y con caché sale lo mismo que sin ella.
import { describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import { apagarPaso, CachePasos, cambiarPaso, insertarPaso, moverPaso, pasoNuevo, quitarPaso, referenciasAAristas, referenciasACaras, rehacerPasos, type ResultadoLista } from '../../../src/catalogo/malla/pasos';
import { estaDoblada } from '../../../src/catalogo/malla/pasos/bisel';
import { caraTocada } from '../../../src/catalogo/malla/rasgos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import { aristasDeMalla, triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { OperacionPaso, PasoPieza } from '../../../src/contratos/pasos';
import { problemaDePasos } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import { BLOQUE } from './comun';

const CAMBIOS = 200;
const TIPOS = ['dibujo', 'dibujo', 'dibujo', 'extruir', 'bisel', 'corte', 'bucle', 'girar', 'repetir', 'repetir', 'vaciar'] as const;
/** Generador fijo (mulberry32). */
function dado(semilla: number): () => number {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function alAzar(semilla: number, cuenta: Record<string, number>): void {
  const azar = dado(semilla);
  const de = <T>(l: readonly T[]): T => l[Math.floor(azar() * l.length)]!;
  const mm = (a: number, b: number): number => Math.round(a + azar() * (b - a));
  const cache = new CachePasos();
  let lista: readonly PasoPieza[] = [];
  let malla: MallaPieza = BLOQUE;

  const operacion = (): OperacionPaso => {
    const caras = () => referenciasACaras(BLOQUE, lista, [de(malla.caras).id], { cache })!;
    const eje = de<Vec3>([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    switch (de(TIPOS)) {
      case 'dibujo': {
        const cara = de(malla.caras).id;
        const c = caraTocada(malla, cara);
        if (!c.ok) return operacion();
        const forma = de([{ tipo: 'circulo', radioMm: mm(5, 80) }, { tipo: 'rectangulo', anchoMm: mm(10, 150), altoMm: mm(10, 150) }] as const);
        const { caraMalla, de: hizo } = referenciasACaras(BLOQUE, lista, [cara], { cache })![0]!;
        return { tipo: 'dibujo', caraMalla: caraMalla!, ...(hizo ? { de: hizo } : {}), rasgo: { id: 'x', plano: c.cara.plano, centroMm: [mm(-120, 120), mm(-120, 120)], giroGrados: 0, forma, hondoMm: mm(5, 90) * de([1, 1, -1]) } };
      }
      case 'extruir':
        return { tipo: 'extruir', caras: caras(), distanciaMm: mm(5, 80) * de([1, -1]), margenMm: mm(0, 20) };
      case 'bisel':
        return { tipo: 'bisel', aristas: referenciasAAristas(BLOQUE, lista, [de(aristasDeMalla(malla)).id], { cache })!, anchoMm: mm(2, 40), segmentos: mm(1, 4) };
      case 'corte':
        return { tipo: 'corte', puntoMm: [mm(-200, 200), mm(-200, 200), mm(-200, 200)], normal: [azar() - 0.5, azar() - 0.5, azar() - 0.5] };
      case 'bucle':
        return { tipo: 'bucle', arista: referenciasAAristas(BLOQUE, lista, [de(aristasDeMalla(malla)).id], { cache })![0]!, dondePct: mm(10, 90), cortes: mm(1, 3) };
      case 'girar':
        return { tipo: 'girar', como: de(['unir', 'restar'] as const), plano: { origenMm: [mm(-200, 200), 0, 0], normal: [0, 0, 1], ejeU: [1, 0, 0] }, perfilMm: [[20, -100], [mm(40, 150), -100], [mm(40, 150), 100], [20, 100]], eje: { puntoMm: [0, 0], direccion: [0, 1] } };
      case 'repetir':
        return { tipo: 'repetir', que: de([undefined, ...lista.map((p) => p.id)]), patron: azar() < 0.5 ? { clase: 'circulo', centroMm: [0, 0, 0], eje, cantidad: mm(2, 6) } : { clase: 'fila', direccion: eje, pasoMm: mm(20, 120), cantidad: mm(2, 4) } };
      case 'vaciar':
        return { tipo: 'vaciar', abiertas: caras(), espesorMm: mm(5, 60) };
    }
  };
  const medidas = (p: PasoPieza): object => {
    switch (p.tipo) {
      case 'dibujo':
        return { rasgo: { ...p.rasgo, hondoMm: mm(5, 90), centroMm: [mm(-120, 120), mm(-120, 120)], ...(p.rasgo.forma.tipo === 'circulo' ? { forma: { tipo: 'circulo', radioMm: mm(5, 80) } } : {}) } };
      case 'extruir':
        return { distanciaMm: mm(5, 80) * de([1, -1]) };
      case 'bisel':
        return { anchoMm: mm(2, 40), segmentos: mm(1, 4) };
      case 'corte':
        return { puntoMm: [mm(-200, 200), mm(-200, 200), mm(-200, 200)] };
      case 'bucle':
        return { cortes: mm(1, 3) };
      case 'repetir':
        return { patron: { ...p.patron, cantidad: mm(2, 6) } };
      case 'vaciar':
        return { espesorMm: mm(5, 60) };
      case 'girar':
        return { como: de(['unir', 'restar']) };
    }
  };
  const cambio = (): [string, ResultadoLista] => {
    const p = lista.length ? de(lista) : undefined;
    const que = !p || lista.length < 3 ? 'poner' : de(['poner', 'poner', 'poner', 'cambiar', 'cambiar', 'apagar', 'encender', 'encender', 'quitar', 'mover', 'meter'] as const);
    if (que === 'poner' || que === 'meter') return [que, insertarPaso(lista, pasoNuevo(lista, operacion()), que === 'poner' ? (lista.at(-1)?.id ?? null) : p!.id)];
    if (que === 'cambiar') return [que, cambiarPaso(lista, p!.id, medidas(p!))];
    if (que === 'quitar') return [que, quitarPaso(lista, p!.id)];
    if (que === 'mover') return [que, moverPaso(lista, p!.id, mm(0, lista.length - 1))];
    return [que, apagarPaso(lista, p!.id, que === 'apagar')];
  };

  for (let i = 0; i < CAMBIOS; i++) {
    const [que, l] = cambio();
    const pasar = (como: string) => (cuenta[`${que} ${como}`] = (cuenta[`${que} ${como}`] ?? 0) + 1);
    if (!l.ok) {
      pasar('no');
      continue;
    }
    const r = rehacerPasos(BLOQUE, l.lista, { cache });
    if (!r.ok) {
      expect(l.lista.map((p) => p.id)).toContain(r.paso);
      pasar('no se calcula');
      continue;
    }
    const donde = `semilla ${semilla}, cambio ${i} (${que})`;
    expect(validarMalla(r.malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA }), donde).toMatchObject({ ok: true });
    expect(volumenMallaMm3(r.malla), donde).toBeGreaterThan(0);
    expect(triangulosDeMalla(r.malla), donde).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
    expect(estaDoblada(r.malla), donde).toBe(false);
    expect(problemaDePasos({ lista: r.lista, huella: huellaDeMalla(r.malla) }, r.malla), donde).toBeNull();
    if (i % 10 === 0) expect(rehacerPasos(BLOQUE, l.lista), donde).toEqual(r);
    pasar('bien');
    ({ lista, malla } = r);
  }
}

describe('200 cambios al azar', () => {
  it.each([1, 2, 3])('semilla %i: la malla siempre vale', { timeout: 120_000 }, (semilla) => {
    const cuenta: Record<string, number> = {};
    alAzar(semilla, cuenta);
    // Que la prueba pruebe: de los 200, muchos cambian la pieza.
    expect(cuenta['poner bien']!).toBeGreaterThan(10);
  });
});
