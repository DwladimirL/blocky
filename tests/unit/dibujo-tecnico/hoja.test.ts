// BL-MJ-15: la hoja SVG. Bien formada, cabe en A4 apaisado, escala normalizada (la mayor que cabe), rótulo con nombre, escala, masa y fecha.
import { describe, expect, it } from 'vitest';
import { CARRO_CHASIS_ESCULPIDO_F10 } from '../../../src/contratos/ejemplos/f10';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vehiculo';
import type { Cifra } from '../../../src/contratos/stats';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { ALTO_HOJA_MM, ANCHO_HOJA_MM, dibujarHoja, ESCALAS, nombreArchivoSvg } from '../../../src/planos/dibujo/hoja';
import { calcularHoja } from '../../../src/stats/calculo';
import { htmlCifrasDibujo } from '../../../src/ui/dibujo-tecnico';
import { CUBO_1M, def, vehiculo } from './comun';

/** Comprueba que el XML está bien formado: cada etiqueta que abre cierra, en orden, y nada queda abierto. Devuelve los nombres de etiqueta vistos. */
function xmlBienFormado(xml: string): string[] {
  const pila: string[] = [];
  const vistas: string[] = [];
  const sinTexto = xml.replace(/<style>[\s\S]*?<\/style>/, '<style></style>');
  for (const m of sinTexto.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const [, cierra, nombre, , sola] = m;
    vistas.push(nombre!);
    if (sola) continue;
    if (cierra) expect(pila.pop()).toBe(nombre);
    else pila.push(nombre!);
  }
  expect(pila).toEqual([]);
  // Nada de '<' suelto fuera de etiquetas, ni NaN o Infinity en números.
  expect(sinTexto.replace(/<[^>]*>/g, '')).not.toMatch(/[<>]/);
  expect(xml).not.toMatch(/NaN|Infinity/);
  return vistas;
}

/** Todos los puntos de los trazos y textos (mm de papel). */
function puntos(svg: string): [number, number][] {
  const out: [number, number][] = [];
  for (const d of svg.matchAll(/ d="([^"]*)"/g)) for (const p of d[1]!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) out.push([Number(p[1]), Number(p[2])]);
  for (const t of svg.matchAll(/<text[^>]* x="(-?[\d.]+)" y="(-?[\d.]+)"/g)) out.push([Number(t[1]), Number(t[2])]);
  return out;
}

const tren = vehiculo(
  'Tren largo',
  Array.from({ length: 24 }, (_, i) => ({ uid: `b${i}`, tipo: 'bloque', posicion: [0, 0.75, -5.75 + i * 0.5], rotacion: [0, 0, 0], enGrilla: true }) as PiezaColocada),
);

describe('hoja del plano (BL-MJ-15)', () => {
  for (const [nombre, g] of [
    ['cubo de 1 m', CUBO_1M],
    ['carro de ejemplo', CARRO_EJEMPLO],
    ['carro con chasis esculpido', CARRO_CHASIS_ESCULPIDO_F10],
    ['tren de 12 m', tren],
  ] as const) {
    it(`${nombre}: SVG bien formado, A4 apaisado, todo dentro de la hoja y escala normalizada`, () => {
      const h = dibujarHoja(g, def, { ocultas: true });
      const etiquetas = xmlBienFormado(h.svg);
      expect(etiquetas[0]).toBe('svg');
      expect(h.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(h.svg).toContain(`width="${ANCHO_HOJA_MM}mm" height="${ALTO_HOJA_MM}mm" viewBox="0 0 297 210"`);
      expect(ESCALAS).toContain(h.escala);
      expect(h.cabe).toBe(true);
      for (const [x, y] of puntos(h.svg)) {
        expect(x).toBeGreaterThanOrEqual(10);
        expect(x).toBeLessThanOrEqual(ANCHO_HOJA_MM - 10);
        expect(y).toBeGreaterThanOrEqual(10);
        expect(y).toBeLessThanOrEqual(ALTO_HOJA_MM - 10);
      }
      for (const v of ['frente', 'lado', 'arriba', 'tresCuartos']) expect(h.svg).toContain(`<g data-vista="${v}">`);
      expect(h.vistas.frente.trazos.length).toBeGreaterThan(0);
      expect(h.vistas.tresCuartos.trazos.length).toBeGreaterThan(0);
    });
  }

  it('la escala es la mayor que cabe: el cubo de 1 m va a 1:20 y el tren de 12 m a 1:200 (la vista de arriba lo pone a lo alto)', () => {
    expect(dibujarHoja(CUBO_1M, def).escala).toBe(20);
    expect(dibujarHoja(tren, def).escala).toBe(200);
    expect(ESCALAS.slice(0, 4)).toEqual([5, 10, 20, 50]);
    // A la escala elegida, el dibujo de 1 m mide lo que dice la escala.
    const h = dibujarHoja(CUBO_1M, def);
    const g = h.svg.split('<g data-vista="frente">')[1]!;
    const xs = [...g.split('<g class="dt-cota"')[0]!.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1000 / h.escala, 1);
  });

  it('el rótulo lleva nombre, escala, masa y fecha', () => {
    const masa = calcularHoja(CARRO_EJEMPLO, def).masa;
    const h = dibujarHoja(CARRO_EJEMPLO, def, { masa, fecha: new Date('2026-12-18T12:00:00Z') });
    const rotulo = h.svg.split('data-prueba="rotulo"')[1]!;
    expect(rotulo).toContain('Carro de ejemplo');
    expect(rotulo).toContain(`Escala 1:${h.escala}`);
    expect(rotulo).toMatch(/Masa: [\d.]+ kg/);
    expect(rotulo).toContain('Fecha: 2026-12-18');
    expect(rotulo).toContain('Cotas en mm');
  });

  it('sin masa calculable el rótulo dice «—» con su motivo, nunca 0', () => {
    const sinMasa: Cifra = { nombre: 'Masa', valor: null, unidad: 'kg', estimada: true, queLaMueve: '', motivo: 'no hay piezas', decimales: 0 };
    const h = dibujarHoja(vehiculo('Vacío', []), def, { masa: sinMasa });
    xmlBienFormado(h.svg);
    expect(h.svg).toContain('Masa: — (no hay piezas)');
    expect(h.svg).toContain('Sin piezas: no hay nada que acotar.');
    expect(h.svg).not.toContain('data-cota=');
  });

  it('los colores van por variables con negro sobre blanco de respaldo (para el archivo y la impresión)', () => {
    const { svg } = dibujarHoja(CUBO_1M, def);
    expect(svg).toContain('stroke:var(--dt-trazo,#000)');
    expect(svg).toContain('fill:var(--dt-papel,#fff)');
  });

  it('líneas ocultas: opcionales y discontinuas', () => {
    const sin = dibujarHoja(CARRO_EJEMPLO, def);
    const con = dibujarHoja(CARRO_EJEMPLO, def, { ocultas: true });
    const todas = (h: typeof sin) => Object.values(h.vistas).flatMap((v) => v.trazos);
    expect(todas(sin).some((t) => t.oculta)).toBe(false);
    // De lado: el chasis detrás de la rueda de este lado queda oculto.
    expect(con.vistas.lado.trazos.some((t) => t.oculta)).toBe(true);
    // Un oculto nunca cae sobre un visible de la misma recta (se fundió y se quitó).
    expect(con.vistas.lado.trazos.filter((t) => !t.oculta).length).toBe(sin.vistas.lado.trazos.length);
    expect(con.svg).toContain('class="dt-oculta"');
    expect(sin.svg).not.toContain('class="dt-oculta"');
  });

  it('el nombre del archivo y la lista de cifras de la hoja', () => {
    expect(nombreArchivoSvg('Mi carro <1>')).toBe('Mi carro 1 - plano.svg');
    expect(nombreArchivoSvg('')).toBe('vehiculo - plano.svg');
    const h = dibujarHoja(CUBO_1M, def);
    const html = htmlCifrasDibujo(h, calcularHoja(CUBO_1M, def).masa);
    expect(html).toContain('data-cifra="largo"');
    expect(html).toContain('1000 mm');
    expect(html).toContain('— (no tiene ruedas)');
    expect(html).toContain(`1:${h.escala}`);
  });
});
