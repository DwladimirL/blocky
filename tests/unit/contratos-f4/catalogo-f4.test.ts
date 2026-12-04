// BL-T4-CONTRATOS: contrato `catalogo` con mecanismos, cámaras y ruedas ajustables, y las tres piezas nuevas de CATALOGO_BASE.
import { describe, expect, it } from 'vitest';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import { erroresDePieza, MAX_STATS_POR_PIEZA, unidadActuador, validarCatalogo } from '../../../src/contratos/catalogo';
import { CATALOGO_BASE, cargarCatalogo, PIEZAS_F4 } from '../../../src/catalogo';

const cat = cargarCatalogo();
const pieza = (id: string): DefinicionPieza => cat.obtener(id)!;

describe('las tres piezas de F4 en CATALOGO_BASE', () => {
  it('entran al final, el catálogo sigue validando y las de antes no cambian de orden', () => {
    expect(PIEZAS_F4.map((p) => p.id)).toEqual(['bisagra-motor', 'piston', 'camara']);
    // BL-MEC: después de las de F4 entran las piezas estilo Technic (PIEZAS_MEC); las de F4 siguen juntas y en su orden.
    const i = CATALOGO_BASE.piezas.findIndex((p) => p.id === 'bisagra-motor');
    expect(CATALOGO_BASE.piezas.slice(i, i + 3)).toEqual(PIEZAS_F4);
    expect(CATALOGO_BASE.piezas.slice(0, 8).map((p) => p.id)).toEqual(['bloque', 'rueda', 'motor-electrico', 'bateria', 'propulsor', 'cono', 'aleta', 'tanque-combustible']);
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
  });

  it('bisagra-motor: mecanismo de −90° a 90°, 200 N·m, 90 °/s, 40 W', () => {
    const p = pieza('bisagra-motor');
    expect(p.categoria).toBe('mecanismo');
    expect(p.actuador).toEqual({ tipo: 'bisagra-motor', recorrido: [-90, 90], esfuerzoMax: 200, velocidadMax: 90, consumoW: 40 });
    expect(p.energia.consumoW).toBe(40);
    expect(unidadActuador(p.actuador!.tipo)).toBe('grados');
  });

  it('pistón: mecanismo de 0 a 0,5 m, 2000 N, 0,25 m/s, 60 W', () => {
    const p = pieza('piston');
    expect(p.categoria).toBe('mecanismo');
    expect(p.actuador).toEqual({ tipo: 'piston', recorrido: [0, 0.5], esfuerzoMax: 2000, velocidadMax: 0.25, consumoW: 60 });
    expect(p.energia.consumoW).toBe(60);
    expect(unidadActuador(p.actuador!.tipo)).toBe('m');
  });

  it('cámara: 0,2 kg y 70° de campo de visión', () => {
    const p = pieza('camara');
    expect(p.categoria).toBe('camara');
    expect(p.masa).toEqual({ modo: 'fija', kg: 0.2 });
    expect(p.camara).toEqual({ campoVisionGrados: 70 });
  });

  it('cada una con masa, puntos de unión y como mucho 3 stats con unidad (RD-10)', () => {
    for (const p of PIEZAS_F4) {
      expect(p.masa.modo === 'fija' && p.masa.kg > 0, p.id).toBe(true);
      expect(p.puntosUnion.length, p.id).toBeGreaterThan(0);
      expect(p.stats.length, p.id).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
      for (const s of p.stats) expect(s.unidad.trim(), `${p.id}.${s.clave}`).not.toBe('');
      expect(erroresDePieza(p), p.id).toEqual([]);
    }
  });

  it('la rueda de siempre declara sus rangos: radio 0,05–0,8 m y ancho 0,03–0,6 m (D-43, BL-MOD parte 7)', () => {
    expect(pieza('rueda').rangosRueda).toEqual({ radioM: [0.05, 0.8], anchoM: [0.03, 0.6] });
  });
});

describe('validador del catálogo con los campos de F4', () => {
  const base = pieza('bisagra-motor');

  it('rechaza un mecanismo sin actuador y una cámara sin campo de visión', () => {
    expect(erroresDePieza({ ...base, actuador: undefined })).toContain('un mecanismo necesita su `actuador`');
    expect(erroresDePieza({ ...pieza('camara'), camara: undefined }).length).toBeGreaterThan(0);
    expect(erroresDePieza({ ...pieza('camara'), camara: { campoVisionGrados: 200 } }).length).toBeGreaterThan(0);
  });

  it('rechaza un recorrido al revés y esfuerzo o velocidad no positivos', () => {
    const a = base.actuador!;
    expect(erroresDePieza({ ...base, actuador: { ...a, recorrido: [90, -90] } }).length).toBeGreaterThan(0);
    expect(erroresDePieza({ ...base, actuador: { ...a, esfuerzoMax: 0 } }).length).toBeGreaterThan(0);
    expect(erroresDePieza({ ...base, actuador: { ...a, velocidadMax: -1 } }).length).toBeGreaterThan(0);
  });

  it('rechaza rangos de rueda al revés o no positivos, y el catálogo no entra a medias', () => {
    const rueda = pieza('rueda');
    expect(erroresDePieza({ ...rueda, rangosRueda: { radioM: [0.8, 0.2], anchoM: [0.1, 0.6] } }).length).toBeGreaterThan(0);
    expect(erroresDePieza({ ...rueda, rangosRueda: { radioM: [0, 0.8], anchoM: [0.1, 0.6] } }).length).toBeGreaterThan(0);
    const r = validarCatalogo({ ...CATALOGO_BASE, piezas: [...CATALOGO_BASE.piezas.slice(0, -1), { ...pieza('camara'), camara: undefined }] });
    expect(r.ok).toBe(false);
  });
});
