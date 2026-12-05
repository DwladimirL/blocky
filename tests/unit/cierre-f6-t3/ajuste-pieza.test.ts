// BL-T6-T3-CIERRE · ajustar el cilindro armado a mano (diámetro, compresión, mezcla y avance en `PiezaColocada.motor`) y el escape (largo del péndulo y
// dientes en `PiezaColocada.escape`, dentro de `RANGOS_ESCAPE`) desde el taller. Funciones puras de `src/editor/ajuste-pieza.ts`.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { periodoPenduloS, RANGOS_ESCAPE } from '../../../src/contratos/catalogo';
import { primerMotor } from '../../../src/contratos/ejemplos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { cambiarAjustePieza, filasAjustePieza, filasDeAjustePieza, grafoConPieza, tipoDeAjustePieza } from '../../../src/editor/ajuste-pieza';
import { primerReloj } from '../../../src/editor/ejemplos-mecanismos';
import { tipoDeAjuste } from '../../../src/editor/motor';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { escapeDePieza } from '../../../src/vehiculo/acoples';

const cat = cargarCatalogo();
const def = cat.obtener;
const pieza = (g: { piezas: PiezaColocada[] }, uid: string) => g.piezas.find((p) => p.uid === uid)!;

describe('ajustar el cilindro armado desde el taller', () => {
  const g = primerMotor();
  const k1 = pieza(g, 'k1');
  const d = def(k1.tipo)!;

  it('el cilindro y el escape tienen su propio ajuste; las demás piezas, como antes', () => {
    expect(tipoDeAjuste(d)).toBe('cilindro');
    expect(tipoDeAjuste(def('escape'))).toBe('escape');
    expect(tipoDeAjuste(def('bloque'))).toBe('material');
    expect(tipoDeAjuste(def('motor-cilindros'))).toBe('motor');
    expect(tipoDeAjustePieza(def('bloque'))).toBeNull();
  });

  it('cuatro filas con unidad y qué las mueve: diámetro, compresión, mezcla y avance', () => {
    const f = filasAjustePieza(d, k1);
    expect(f.map((x) => x.campo)).toEqual(['diametroMm', 'compresion', 'mezcla', 'avanceGrados']);
    for (const x of f) {
      expect(x.unidad.length).toBeGreaterThan(0);
      expect(x.queLaMueve.length).toBeGreaterThan(10);
      expect(x.valor).toBeGreaterThanOrEqual(x.min);
      expect(x.valor).toBeLessThanOrEqual(x.max);
    }
    expect(f[0]!.valor).toBe(80);
  });

  it('cambiar el diámetro escribe PiezaColocada.motor y sube la cilindrada y el par del motor armado', () => {
    const r = cambiarAjustePieza(d, k1, 'diametroMm', 100);
    expect(r.pieza.motor?.cilindros[0]?.diametroMm).toBe(100);
    expect(k1.motor).toBeUndefined(); // no toca la pieza original
    const g2 = grafoConPieza(g, r.pieza);
    expect(motoresArmados(g2, def)[0]!.configuracion.cilindros[0]!.diametroMm).toBe(100);
    const filas = filasDeAjustePieza(g, def, k1, r.pieza);
    const par = filas.find((x) => x.clave === 'parMotor')!;
    const cil = filas.find((x) => x.clave === 'cilindrada')!;
    expect(cil.despues.valor!).toBeGreaterThan(cil.antes.valor!);
    expect(par.despues.valor!).toBeGreaterThan(par.antes.valor!);
    expect(par.despues.unidad).toBe('N·m');
  });

  it('compresión, mezcla y avance van a la mecánica; fuera de rango se recorta con aviso', () => {
    const r = cambiarAjustePieza(d, k1, 'compresion', 99);
    expect(r.aviso).toMatch(/Compresión va de/);
    expect(r.pieza.motor!.mecanica!.compresion).toBeLessThan(99);
    const m = cambiarAjustePieza(d, r.pieza, 'mezcla', 0.9).pieza;
    expect(m.motor!.mecanica!.mezcla).toBeCloseTo(0.9);
    expect(m.motor!.mecanica!.compresion).toBe(r.pieza.motor!.mecanica!.compresion);
  });

  it('un cilindro suelto (sin biela ni manivela) da «—» con su motivo, nunca 0', () => {
    const solo = { nombre: '', piezas: [k1], uniones: [], cables: [], controles: [] };
    const filas = filasDeAjustePieza(solo, def, k1, cambiarAjustePieza(d, k1, 'diametroMm', 90).pieza);
    for (const f of filas) {
      expect(f.despues.valor).toBeNull();
      expect(f.despues.motivo).toMatch(/Unir/);
    }
  });

  it('un motor con cilindro ajustado se guarda y se abre igual (criterio 12)', () => {
    const g2 = grafoConPieza(g, cambiarAjustePieza(d, k1, 'avanceGrados', 20).pieza);
    const l = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g2))), (t) => !!def(t));
    expect(l.ok).toBe(true);
    if (l.ok) expect(pieza(l.grafo, 'k1').motor).toEqual(pieza(g2, 'k1').motor);
  });
});

describe('ajustar el escape desde el taller (criterio 7)', () => {
  const g = primerReloj(def);
  const x1 = pieza(g, 'x1');
  const d = def(x1.tipo)!;

  it('dos filas: largo del péndulo (m) y dientes, dentro de RANGOS_ESCAPE', () => {
    const f = filasAjustePieza(d, x1);
    expect(f.map((x) => [x.campo, x.min, x.max])).toEqual([
      ['largoPenduloM', ...RANGOS_ESCAPE.largoPenduloM],
      ['dientes', ...RANGOS_ESCAPE.dientes],
    ]);
  });

  it('un péndulo más largo sube el período en s (T = 2π·√(L/g)); los dientes no lo cambian, pero alargan la vuelta', () => {
    const r = cambiarAjustePieza(d, x1, 'largoPenduloM', 1.5);
    expect(r.pieza.escape?.largoPenduloM).toBe(1.5);
    const filas = filasDeAjustePieza(g, def, x1, r.pieza);
    const periodo = filas[0]!;
    expect(periodo.despues.unidad).toBe('s');
    expect(periodo.despues.valor!).toBeCloseTo(periodoPenduloS(1.5), 6);
    expect(periodo.despues.valor!).toBeGreaterThan(periodo.antes.valor!);
    expect(periodo.despues.queLaMueve).toMatch(/más largo/);
    const r2 = cambiarAjustePieza(d, r.pieza, 'dientes', 45);
    const f2 = filasDeAjustePieza(g, def, r.pieza, r2.pieza);
    expect(f2[0]!.despues.valor).toBeCloseTo(f2[0]!.antes.valor!, 9);
    expect(f2[1]!.despues.valor!).toBeGreaterThan(f2[1]!.antes.valor!);
  });

  it('fuera de rango se recorta al tope con aviso; los dientes quedan enteros', () => {
    const r = cambiarAjustePieza(d, x1, 'largoPenduloM', 5);
    expect(r.pieza.escape!.largoPenduloM).toBe(RANGOS_ESCAPE.largoPenduloM[1]);
    expect(r.aviso).toMatch(/Largo del péndulo va de/);
    const n = cambiarAjustePieza(d, x1, 'dientes', 33.4).pieza;
    expect(Number.isInteger(n.escape!.dientes)).toBe(true);
    expect(escapeDePieza(n, d)!.aviso).toBeUndefined();
  });

  it('un reloj con el escape ajustado se guarda y se abre igual (criterio 12)', () => {
    const g2 = grafoConPieza(g, cambiarAjustePieza(d, x1, 'largoPenduloM', 0.5).pieza);
    const l = leerGrafo(JSON.parse(JSON.stringify(serializarGrafo(g2))), (t) => !!def(t));
    expect(l.ok).toBe(true);
    if (l.ok) expect(pieza(l.grafo, 'x1').escape).toEqual({ ...pieza(g2, 'x1').escape });
  });
});
