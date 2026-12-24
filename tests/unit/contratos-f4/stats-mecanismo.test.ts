// BL-T4-CONTRATOS: cifras de un mecanismo (src/stats/mecanismo.ts), las tres claves nuevas de la hoja y qué muestra el panel (D-34, D-39, D-43).
import { describe, expect, it } from 'vitest';
import { CLAVES_STAT } from '../../../src/contratos/stats';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, HOJA_EJEMPLO, HOJA_MECANISMO_EJEMPLO, PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { cargarCatalogo } from '../../../src/catalogo';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { cifrasMecanismo, MOTIVO_SUSPENSION, tiempoDespliegueS } from '../../../src/stats/mecanismo';
import { clavesDelPanel, CLAVES_SOLO_CON_VALOR } from '../../../src/ui/claves-panel';

const cat = cargarCatalogo();
const def = cat.obtener;
const colocada = (tipo: string, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'x', tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });

describe('cifrasMecanismo', () => {
  it('bisagra: recorrido 180°, par 200 N·m y despliegue |activo − reposo| / velocidadMax', () => {
    const p = colocada('bisagra-motor', { actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90 } });
    const c = cifrasMecanismo(p, def('bisagra-motor')!);
    expect(c.map((x) => [x.nombre, x.valor, x.unidad])).toEqual([
      ['Recorrido', 180, '°'],
      ['Par máximo', 200, 'N·m'],
      ['Tiempo de despliegue', 1, 's'],
    ]);
    for (const x of c) expect(x.queLaMueve.length, x.nombre).toBeGreaterThan(20);
  });

  it('pistón: recorrido 0,5 m, fuerza 2000 N; sin configuración va de 0 a 0,5 m en 2 s', () => {
    const c = cifrasMecanismo(colocada('piston'), def('piston')!);
    expect(c.map((x) => [x.nombre, x.valor, x.unidad])).toEqual([
      ['Recorrido', 0.5, 'm'],
      ['Fuerza máxima', 2000, 'N'],
      ['Tiempo de despliegue', 2, 's'],
    ]);
    expect(tiempoDespliegueS(colocada('piston', { actuador: { grupo: null, modo: 'mantener', reposo: 0.4, activo: 0.1 } }), def('piston')!.actuador!)).toBeCloseTo(1.2, 9);
  });

  it('una pieza que no es mecanismo no da cifras', () => {
    expect(cifrasMecanismo(colocada('bloque'), def('bloque')!)).toEqual([]);
  });
});

describe('las tres claves nuevas de la hoja', () => {
  it('CLAVES_STAT las suma al final sin quitar ni mover las de antes, y los ejemplos las traen', () => {
    expect(CLAVES_STAT.slice(-3)).toEqual(['tiempoDespliegue', 'frecuenciaSuspension', 'hundimientoSuspension']);
    expect(CLAVES_STAT).toHaveLength(25);
    expect(Object.keys(HOJA_EJEMPLO).sort()).toEqual([...CLAVES_STAT].sort());
    expect(HOJA_MECANISMO_EJEMPLO.tiempoDespliegue.valor).toBe(1);
  });

  it('con la puerta, tiempoDespliegue es el del mecanismo más lento, en s', () => {
    const h = calcularHoja(PUERTA_EJEMPLO, def);
    expect(h.tiempoDespliegue.valor).toBeCloseTo(1, 9);
    expect(h.tiempoDespliegue.unidad).toBe('s');
    expect(h.tiempoDespliegue.queLaMueve.length).toBeGreaterThan(20);
    const conPiston = { ...PUERTA_EJEMPLO, piezas: [...PUERTA_EJEMPLO.piezas, colocada('piston', { uid: 'p9', posicion: [3, 3, 3] })], uniones: [...PUERTA_EJEMPLO.uniones, { uid: 'up9', tipo: 'fija' as const, a: { pieza: PUERTA_EJEMPLO.piezas[0]!.uid, punto: 'y+' }, b: { pieza: 'p9', punto: 'base' } }] };
    expect(calcularHoja(conPiston, def).tiempoDespliegue.valor).toBeCloseTo(2, 9);
  });

  it('sin mecanismos sale «—» con su motivo, nunca 0; sin ruedas con suspensión, la suspensión sale «—» con su motivo (BL-T4-RUEDAS: con ruedas ya tiene valor)', () => {
    expect(calcularHoja(CARRO_EJEMPLO, def).tiempoDespliegue.valor).toBeNull();
    expect(calcularHoja(CARRO_EJEMPLO, def).tiempoDespliegue.motivo).toBe('no hay mecanismos');
    const h = calcularHoja({ nombre: 'Solo un bloque', piezas: [colocada('bloque')], uniones: [], cables: [], controles: [] }, def);
    for (const k of ['frecuenciaSuspension', 'hundimientoSuspension'] as const) {
      expect(h[k].valor).toBeNull();
      expect(h[k].motivo).toBe(MOTIVO_SUSPENSION);
      expect(h[k].queLaMueve.length).toBeGreaterThan(20);
    }
    expect(h.frecuenciaSuspension.unidad).toBe('Hz');
    expect(h.hundimientoSuspension.unidad).toBe('cm');
  });

  it('la vista previa ve aparecer el tiempo de despliegue al sumar la puerta', () => {
    const c = diferenciaGrafos(CARRO_EJEMPLO, PUERTA_EJEMPLO, def).cambios.find((x) => x.clave === 'tiempoDespliegue')!;
    expect(c.sentido).toBe('aparece');
  });
});

describe('el panel', () => {
  it('oculta tiempoDespliegue sin actuadores y las dos de la suspensión mientras salgan «—» (sin ruedas con suspensión); con ruedas las muestra', () => {
    const sinRuedas = { nombre: 'Solo un bloque', piezas: [colocada('bloque')], uniones: [], cables: [], controles: [] };
    const sin = clavesDelPanel(false, false, calcularHoja(sinRuedas, def));
    for (const k of CLAVES_SOLO_CON_VALOR) expect(sin).not.toContain(k);
    const con = clavesDelPanel(false, false, calcularHoja(PUERTA_EJEMPLO, def));
    expect(con).toContain('tiempoDespliegue');
    expect(con).toContain('frecuenciaSuspension');
    expect(con).toContain('hundimientoSuspension');
  });

  it('sin hoja (como lo llama hoy la interfaz) no muestra ninguna de las tres', () => {
    for (const k of CLAVES_SOLO_CON_VALOR) expect(clavesDelPanel(true, true)).not.toContain(k);
  });
});
