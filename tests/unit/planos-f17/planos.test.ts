// F17 · BL-T17-CONTRATOS (criterio 9 de F17): los planos de antes abren igual. `fijos/` se generó con el código de `develop` fd1cbca, antes de F17 (ver su LEEME.md).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { MOTOR_CHICO_EN_CONJUNTO_EJEMPLO, PIEZAS_MOTOR_CHICO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { motivoDescartesF17, VERSION_GRAFO, type GrafoSerializado, type GrafoVehiculo, type ResultadoLectura } from '../../../src/contratos/vehiculo';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { medidasAjustablesDe } from '../../../src/contratos/catalogo';
import { aTexto, leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, marcha } from '../planos-f16/simular';

/** F19 (D-178): lo que se une desde ahora lleva `viva`; lo demás se arma igual. */
const sinVivas = (texto: string): string => texto.replace(/,\s*"viva":\s*true/g, '');

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const EXPORTADO = JSON.parse(fijo('exportado.blocky.json')) as GrafoSerializado;
const DEL_ENLACE = JSON.parse(fijo('enlace-f16.json')) as GrafoSerializado;
const MARCHA = JSON.parse(fijo('marcha.json')) as Record<string, { cuerpos: number; posiciones: number[][] }>;
const TOLERANCIA_M = 0.02;
/** D-150 (F17): los cuerpos de `marcha.json` que ya no existen. Son el cigüeñal, la biela y el pistón de «Mi primer motor», que en el banco se mueven por fórmula. */
const POR_FORMULA: Record<string, readonly number[]> = { 'primer-motor': [1, 2, 3], enlace: [1, 2, 3] };
/**
 * D-165 (F18, BL-T18-SEPARAR): el enlace trae un grupo suelto con la pieza más pesada (la varilla, 28,3 kg). Antes ese grupo era el núcleo del daño; ahora lo es el bloque del
 * vehículo (26,5 kg), y a los 3 s lo que cae quedó en otro sitio (el cuerpo 1, a 3,3 m de donde quedaba). El vehículo, que es el cuerpo 0, no se movió.
 */
const OTRO_NUCLEO: Record<string, Record<number, number[]>> = { enlace: { 1: [0.0757, -1.6, 0.1523], 2: [-1.828, -0.705, 0.37], 3: [1.253, -1.302, 0.015] } };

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
  const antes = MARCHA[id]!.posiciones.filter((_, i) => !POR_FORMULA[id]?.includes(i)).map((p, i) => OTRO_NUCLEO[id]?.[i] ?? p);
  expect(ahora.cuerpos).toBe(antes.length);
  ahora.posiciones.forEach((p, i) => p.forEach((x, k) => expect(Math.abs(x - antes[i]![k]!), `cuerpo ${i}, eje ${k}`).toBeLessThan(TOLERANCIA_M)));
}
const sinDescartes = (r: Leido) => expect(Object.keys(r).filter((k) => k.endsWith('Descartados') || k.endsWith('Descartadas') || k === 'descartesF17' || k === 'logicaDescartada')).toEqual([]);

beforeAll(async () => {
  await iniciarRapier();
});

describe('los planos de antes de F17 abren iguales y andan igual', () => {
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
  it('un plano exportado con dibujos, conectores, daño, material y nombre', () => {
    const r = abrir(EXPORTADO);
    sinDescartes(r);
    igual(r.grafo, EXPORTADO.grafo);
    expect(JSON.stringify(serializarGrafo(r.grafo), null, 2)).toBe(fijo('exportado.blocky.json'));
    andaIgual(r.grafo, 'exportado');
  });
  it('un enlace de F16, con sus conectores', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f16.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    sinDescartes(r.lectura);
    igual(r.lectura.grafo, DEL_ENLACE.grafo);
    andaIgual(r.lectura.grafo, 'enlace');
  });
});

describe('un plano con conjuntos y medidas va y vuelve sin subir la versión', () => {
  const G = MOTOR_CHICO_EN_CONJUNTO_EJEMPLO;
  const ajustables = new Map(PIEZAS_MOTOR_CHICO_EJEMPLO.map((d) => [d.id, medidasAjustablesDe(d)]));
  const hay = (t: string) => existe(t) || ajustables.has(t);
  const porArchivo = (g: GrafoVehiculo): Leido => {
    const r = leerGrafo(JSON.parse(aTexto(g)), hay, undefined, (t) => ajustables.get(t));
    if (!r.ok) throw new Error(r.motivo);
    return r;
  };
  /** Por enlace, como llega al juego: con las medidas del catálogo de ahora. */
  const porEnlace = async (g: GrafoVehiculo): Promise<Leido> => {
    const c = await crearEnlace(g, 'https://ejemplo.test/juego/', hay);
    if (!c.ok) throw new Error(c.motivo);
    const r = await leerEnlace(planoDelFragmento(new URL(c.enlace).hash)!, hay);
    if (!r.ok) throw new Error(r.motivo);
    return r.lectura;
  };
  const sinUnaPieza = (g: GrafoVehiculo) => ({ piezas: g.piezas.map((p) => p.uid), uniones: g.uniones.map((u) => u.uid) });

  it('por archivo y por enlace', async () => {
    expect(VERSION_GRAFO).toBe(1);
    expect(G.conjuntos).toHaveLength(1);
    expect(G.piezas.some((p) => p.medidas)).toBe(true);
    for (const r of [porArchivo(G), await porEnlace(G)]) {
      sinDescartes(r);
      igual(r.grafo, G);
    }
  });
  it('en un juego sin esas piezas salen como faltantes, y no se pierde nada', () => {
    const r = leerGrafo(JSON.parse(aTexto(G)), (t) => existe(t) && !ajustables.has(t), undefined, () => undefined);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.faltantes).toEqual(['m1', 'c1', 'd1', 'p1', 'k1', 'v1']);
    igual(r.grafo, G);
  });
  it('mal armados, por archivo y por enlace: se descartan con su motivo y lo demás abre', async () => {
    const g = structuredClone(G);
    const c = g.conjuntos![0]!;
    g.conjuntos = [c, { ...c, nombre: 'Otro' }, { ...c, id: 'vacio' }, { ...c, id: 'girado', rotacion: [0, 9999, 0] }];
    g.piezas.find((p) => p.uid === 'b1')!.conjunto = 'no-esta';
    g.piezas.find((p) => p.uid === 'k1')!.medidas = { largo: 1e6 };
    for (const r of [porArchivo(g), await porEnlace(g)]) {
      expect(r.descartesF17!.filter((d) => d.que === 'conjunto').map((d) => d.motivo)).toEqual(['su id está repetido', 'no tiene piezas', 'no tiene un giro que valga']);
      expect(r.descartesF17!.filter((d) => d.que !== 'conjunto').map((d) => [d.que, d.pieza])).toEqual([['pertenencia', 'b1'], ['medida', 'k1']]);
      expect(r.grafo.conjuntos).toEqual([c]);
      expect(r.grafo.piezas.find((p) => p.uid === 'b1')).not.toHaveProperty('conjunto');
      expect(r.grafo.piezas.find((p) => p.uid === 'k1')).not.toHaveProperty('medidas');
      expect(sinUnaPieza(r.grafo)).toEqual(sinUnaPieza(G));
      expect(motivoDescartesF17(r)).toContain('3 conjuntos no se pudieron leer');
    }
  });
  it('una medida fuera de sus límites o de su paso vuelve a la de fábrica, y las demás se quedan', () => {
    const g = structuredClone(G);
    g.piezas.find((p) => p.uid === 'm1')!.medidas = { alto: 200, diametro: 500, tramo: 80, ancho: 3 };
    const r = porArchivo(g);
    expect(r.grafo.piezas.find((p) => p.uid === 'm1')!.medidas).toEqual({ alto: 200 });
    expect(r.descartesF17).toHaveLength(3);
    expect(motivoDescartesF17(r)).toMatch(/^Una pieza traía una medida que no vale .*vuelve a la de fábrica\.$/);
  });
  it('de mala fe por archivo: no entra ni sale en el aviso; por enlace, no llega a abrirse', async () => {
    const malo = '<img src=x onerror=alert(1)>';
    const g = structuredClone(G) as GrafoVehiculo;
    g.conjuntos![0]!.nombre = `Motor\u202e${malo}`;
    (g.conjuntos as unknown[]).push(null, 7, malo, { id: malo, nombre: 'x', posicion: [0, 0, 0], rotacion: [0, 0, 0] }, { id: 'motor-2', nombre: 'x', posicion: [0, '0', 0], rotacion: [0, 0, 0] });
    (g.piezas[0] as { conjunto: unknown }).conjunto = { toString: malo };
    const texto = aTexto(g).replace('"medidas":{"largo":105}', '"medidas":{"largo":105,"__proto__":5,"constructor":5}');
    const r = leerGrafo(texto, hay, undefined, (t) => ajustables.get(t));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo.conjuntos).toEqual([{ ...G.conjuntos![0]!, nombre: 'Conjunto' }]);
    expect(r.grafo.piezas.find((p) => p.uid === 'd1')!.medidas).toEqual({ largo: 105 });
    expect(JSON.stringify(r.descartesF17) + motivoDescartesF17(r) + JSON.stringify(r.grafo)).not.toContain('onerror');
    const lista = leerGrafo(aTexto({ ...G, conjuntos: malo as never }), hay);
    expect(lista.ok && lista.grafo.conjuntos).toBeUndefined();
    const c = await crearEnlace(g, 'https://ejemplo.test/juego/', hay);
    const e = c.ok ? await leerEnlace(planoDelFragmento(new URL(c.enlace).hash)!, hay) : c;
    expect(e.ok).toBe(false);
  });
});
