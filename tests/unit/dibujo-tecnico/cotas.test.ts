// BL-MJ-15: las cotas del plano. Un cubo de 1 m da 1000 mm en las tres vistas; el carro de ejemplo da distancia entre ejes y altura al suelo a ±1 mm.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vehiculo';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { formasDelVehiculo } from '../../../src/planos/dibujo/geometria';
import { dibujarHoja } from '../../../src/planos/dibujo/hoja';
import { medirVehiculo } from '../../../src/planos/dibujo/medidas';
import { CUBO_1M, def, vehiculo } from './comun';

/** Los textos de las cotas de una vista del SVG: { clave: texto }. */
function cotasDe(svg: string, vista: string): Record<string, string> {
  const g = svg.split(`<g data-vista="${vista}">`)[1]!.split('</g><text class="dt-titulo"')[0]!;
  const out: Record<string, string> = {};
  for (const m of g.matchAll(/data-cota="(\w+)">.*?<text[^>]*>([^<]*)<\/text>/g)) out[m[1]!] = m[2]!;
  return out;
}

describe('cotas del plano (BL-MJ-15)', () => {
  it('un cubo de 1 m da 1000 mm de largo, ancho y alto, en cada vista que los muestra', () => {
    const m = medirVehiculo(formasDelVehiculo(CUBO_1M, def));
    expect(m.cifras.largo.valor).toBe(1000);
    expect(m.cifras.ancho.valor).toBe(1000);
    expect(m.cifras.alto.valor).toBe(1000);
    const { svg } = dibujarHoja(CUBO_1M, def);
    expect(cotasDe(svg, 'frente')).toEqual({ ancho: '1000 mm', alto: '1000 mm' });
    expect(cotasDe(svg, 'lado')).toEqual({ largo: '1000 mm', alto: '1000 mm' });
    expect(cotasDe(svg, 'arriba')).toEqual({ ancho: '1000 mm', largo: '1000 mm' });
  });

  it('sin ruedas, la distancia entre ejes y la altura al suelo salen «—» con su motivo, y el rótulo lo dice', () => {
    const m = medirVehiculo(formasDelVehiculo(CUBO_1M, def));
    expect(m.cifras.entreEjes.valor).toBeNull();
    expect(m.cifras.entreEjes.motivo).toBe('no tiene ruedas');
    expect(m.cifras.alturaSuelo.valor).toBeNull();
    expect(m.cifras.alturaSuelo.motivo).toMatch(/ruedas/);
    const { svg } = dibujarHoja(CUBO_1M, def);
    expect(svg).toContain('Distancia entre ejes: — (no tiene ruedas).');
    expect(svg).toContain('Altura al suelo: — (no tiene ruedas que lo apoyen en el suelo).');
    expect(svg).not.toContain('data-cota="entreEjes"');
  });

  it('el carro de ejemplo: distancia entre ejes y altura al suelo a ±1 mm de lo que dan sus piezas', () => {
    const ruedas = CARRO_EJEMPLO.piezas.filter((p) => p.tipo === 'rueda');
    const radio = (def('rueda')!.collider as { radio: number }).radio;
    const zs = ruedas.map((r) => r.posicion[2]);
    const esperadoEjes = (Math.max(...zs) - Math.min(...zs)) * 1000;
    const suelo = Math.min(...ruedas.map((r) => r.posicion[1] - radio));
    const bloques = CARRO_EJEMPLO.piezas.filter((p) => p.tipo === 'bloque');
    const bajo = Math.min(...bloques.map((b) => b.posicion[1] - 0.25));
    const esperadoSuelo = (bajo - suelo) * 1000;
    const m = medirVehiculo(formasDelVehiculo(CARRO_EJEMPLO, def));
    expect(Math.abs(m.cifras.entreEjes.valor! - esperadoEjes)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.cifras.alturaSuelo.valor! - esperadoSuelo)).toBeLessThanOrEqual(1);
    expect(m.cifras.entreEjes.valor).toBe(1000);
    expect(m.cifras.alturaSuelo.valor).toBe(100);
    // Ancho: de rueda a rueda (centros a ±0,625 m más medio ancho de rueda, 0,125 m).
    expect(m.cifras.ancho.valor).toBe(1500);
    const cotas = cotasDe(dibujarHoja(CARRO_EJEMPLO, def).svg, 'lado');
    expect(cotas.entreEjes).toBe('1000 mm');
    expect(cotas.alturaSuelo).toBe('100 mm');
  });

  it('una rueda girada sigue dando su alto exacto (por fórmula, no por facetas)', () => {
    const rueda = { uid: 'r', tipo: 'rueda', posicion: [0, 0.35, 0], rotacion: [0, 45, 0], enGrilla: false } as PiezaColocada;
    const m = medirVehiculo(formasDelVehiculo(vehiculo('Rueda', [rueda]), def));
    expect(m.cifras.alto.valor).toBe(700);
    // Ancho = largo = 0,125·√½·2 + 0,35·√½·2 en mm.
    const e = Math.round((0.125 * Math.SQRT1_2 + 0.35 * Math.SQRT1_2) * 2 * 10000) / 10;
    expect(m.cifras.ancho.valor).toBeCloseTo(e, 1);
    expect(m.cifras.alturaSuelo.motivo).toBe('solo tiene ruedas');
  });

  it('cada cota es una Cifra con unidad y qué la sube o la baja', () => {
    const m = medirVehiculo(formasDelVehiculo(CARRO_EJEMPLO, def));
    for (const c of Object.values(m.cifras)) {
      expect(c.unidad).toBe('mm');
      expect(c.queLaMueve).toMatch(/Sube.*baja/);
    }
  });

  it('las cotas de una misma vista no se enciman: cada fila va a su nivel', () => {
    const { svg } = dibujarHoja(CARRO_EJEMPLO, def);
    const g = svg.split('<g data-vista="lado">')[1]!.split('</g><text class="dt-titulo"')[0]!;
    const ys = [...g.matchAll(/data-cota="(entreEjes|largo)"><path[^>]*\/><path class="dt-cotalinea" d="M[\d.]+ ([\d.]+)L/g)].map((m) => Number(m[2]));
    expect(ys).toHaveLength(2);
    expect(Math.abs(ys[0]! - ys[1]!)).toBeGreaterThanOrEqual(6);
    const xs = [...g.matchAll(/data-cota="(alturaSuelo|alto)"><path[^>]*\/><path class="dt-cotalinea" d="M([\d.]+) /g)].map((m) => Number(m[2]));
    expect(xs).toHaveLength(2);
    expect(Math.abs(xs[0]! - xs[1]!)).toBeGreaterThanOrEqual(6);
  });
});
