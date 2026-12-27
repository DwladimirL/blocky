// F16 · BL-T16-CONTRATOS (criterio 11 de F16): los planos de antes abren igual. `fijos/` se generó con el código de `develop` ccc8018, antes de F16 (ver su LEEME.md).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_F16_EJEMPLO, PIEZA_B1_DIBUJADA_CON_BASE_EJEMPLO } from '../../../src/contratos/ejemplos';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { VERSION_GRAFO, type GrafoSerializado, type GrafoVehiculo, type ResultadoLectura } from '../../../src/contratos/vehiculo';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { aTexto, leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, marcha } from './simular';

/** F19 (D-178): lo que se une desde ahora lleva `viva`; lo demás se arma igual. */
const sinVivas = (texto: string): string => texto.replace(/,\s*"viva":\s*true/g, '');

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const EXPORTADO = JSON.parse(fijo('exportado.blocky.json')) as GrafoSerializado;
const DEL_ENLACE = JSON.parse(fijo('enlace-f15.json')) as GrafoSerializado;
const MARCHA = JSON.parse(fijo('marcha.json')) as Record<string, { cuerpos: number; posiciones: number[][] }>;
const TOLERANCIA_M = 0.02;
/** D-150 (F17): los cuerpos de `marcha.json` que ya no existen. Son el cigüeñal, la biela y el pistón de «Mi primer motor», que en el banco se mueven por fórmula. */
const POR_FORMULA: Record<string, readonly number[]> = { 'primer-motor': [1, 2, 3] };

type Leido = Extract<ResultadoLectura, { ok: true }>;
function abrir(s: GrafoSerializado): Leido {
  const r = leerVehiculoDePlano({ vehiculo: structuredClone(s) }, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r;
}
/** Pieza por pieza y unión por unión, para que un fallo diga cuál cambió; y lo demás del grafo. */
function igual(leido: GrafoVehiculo, fijado: GrafoVehiculo): void {
  expect(leido.piezas.map((p) => p.uid)).toEqual(fijado.piezas.map((p) => p.uid));
  leido.piezas.forEach((p, i) => expect(p, `pieza ${p.uid}`).toEqual(fijado.piezas[i]));
  expect(leido.uniones.map((u) => u.uid)).toEqual(fijado.uniones.map((u) => u.uid));
  leido.uniones.forEach((u, i) => expect(u, `unión ${u.uid}`).toEqual(fijado.uniones[i]));
  expect(leido).toEqual(fijado);
}
function andaIgual(grafo: GrafoVehiculo, id: string): void {
  const ahora = marcha(grafo);
  const antes = MARCHA[id]!.posiciones.filter((_, i) => !POR_FORMULA[id]?.includes(i));
  expect(ahora.cuerpos).toBe(antes.length);
  ahora.posiciones.forEach((p, i) => p.forEach((x, k) => expect(Math.abs(x - antes[i]![k]!), `cuerpo ${i}, eje ${k}`).toBeLessThan(TOLERANCIA_M)));
}
const sinDescartes = (r: Leido) => expect(Object.keys(r).filter((k) => k.endsWith('Descartados') || k.endsWith('Descartadas') || k === 'logicaDescartada')).toEqual([]);

beforeAll(async () => {
  await iniciarRapier();
});

describe('los planos de antes de F16 abren iguales y andan igual', () => {
  it('están todos los ejemplos del juego, y el código de ahora los arma igual', () => {
    const ahora = ejemplosDelTaller(def);
    expect(Object.keys(EJEMPLOS).length).toBeGreaterThan(0);
    for (const [id, s] of Object.entries(EJEMPLOS)) expect(JSON.parse(sinVivas(aTexto(ahora[id]!()))), id).toEqual(s);
  });
  it.each(Object.keys(EJEMPLOS))('ejemplo %s', (id) => {
    const r = abrir(EJEMPLOS[id]!);
    sinDescartes(r);
    // Los tres `capas-carro` traen a propósito una pieza `z1` de un tipo que el catálogo no tiene.
    expect(r.faltantes).toEqual(id.startsWith('capas-carro') ? ['z1'] : []);
    igual(r.grafo, EJEMPLOS[id]!.grafo);
    expect(serializarGrafo(r.grafo)).toEqual(EJEMPLOS[id]);
    andaIgual(r.grafo, id);
  });
  it('un plano exportado con daño, malla, material y nombre', () => {
    const r = abrir(EXPORTADO);
    sinDescartes(r);
    igual(r.grafo, EXPORTADO.grafo);
    expect(JSON.stringify(serializarGrafo(r.grafo), null, 2)).toBe(fijo('exportado.blocky.json'));
    andaIgual(r.grafo, 'exportado');
  });
  it('un enlace de F15', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f15.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    sinDescartes(r.lectura);
    igual(r.lectura.grafo, DEL_ENLACE.grafo);
    andaIgual(r.lectura.grafo, 'enlace');
  });
});

describe('un plano con `rasgos` y `conector` va y vuelve sin subir la versión', () => {
  const conBase: GrafoVehiculo = { ...CARRO_F16_EJEMPLO, piezas: CARRO_F16_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? PIEZA_B1_DIBUJADA_CON_BASE_EJEMPLO : p)) };
  const porEnlace = async (g: GrafoVehiculo): Promise<Leido> => {
    const c = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
    if (!c.ok) throw new Error(c.motivo);
    const r = await leerEnlace(planoDelFragmento(new URL(c.enlace).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    return r.lectura;
  };
  it('por archivo y por enlace, con y sin forma de partida', async () => {
    expect(VERSION_GRAFO).toBe(1);
    for (const g of [CARRO_F16_EJEMPLO, conBase]) {
      const archivo = leerGrafo(JSON.parse(aTexto(g)), existe);
      if (!archivo.ok) throw new Error(archivo.motivo);
      for (const r of [archivo, await porEnlace(g)]) {
        sinDescartes(r);
        igual(r.grafo, g);
      }
    }
  });
  it('la prueba anda igual con los campos y sin ellos', () => {
    const sin = structuredClone(CARRO_F16_EJEMPLO);
    for (const p of sin.piezas) delete p.rasgos;
    for (const u of sin.uniones) delete u.conector;
    expect(marcha(CARRO_F16_EJEMPLO)).toEqual(marcha(sin));
  });
  it('rotos o de mala fe, por archivo y por enlace: se descartan con motivo, la pieza conserva su malla y la unión sigue', async () => {
    const g = structuredClone(CARRO_F16_EJEMPLO);
    g.piezas.find((p) => p.uid === 'b1')!.rasgos!.huella = '0'.repeat(16);
    g.uniones.find((u) => u.uid === 'u1')!.conector!.b.clase = 'agujero';
    const archivo = leerGrafo(JSON.parse(aTexto(g)), existe);
    if (!archivo.ok) throw new Error(archivo.motivo);
    for (const r of [archivo, await porEnlace(g)]) {
      expect(r.rasgosDescartados).toEqual([{ pieza: 'b1', motivo: 'la pieza cambió después de dibujarla' }]);
      expect(r.conectoresDescartados).toEqual(['u1']);
      expect(r.grafo.piezas.find((p) => p.uid === 'b1')!.malla).toEqual(g.piezas.find((p) => p.uid === 'b1')!.malla);
      expect(r.grafo.uniones).toHaveLength(g.uniones.length);
    }
  });
});
