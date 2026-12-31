// F20, F22 y F23 · BL-T20-CONTRATOS (criterio 10 de F20): los planos de antes abren iguales, con las mismas cifras y el mismo recorrido (±1 %). `fijos/` se generó con el código de F19,
// 3855d5d (ver su LEEME.md). Lo nuevo yendo y viniendo está en `../contratos-f20/plano.test.ts`.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { GrafoSerializado, GrafoVehiculo, ResultadoLectura } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { aTexto, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, medir, type Medida } from './simular';

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
const plano = (nombre: string) => JSON.parse(fijo(nombre)) as GrafoSerializado;
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const MEDIDAS = JSON.parse(fijo('medidas.json')) as Record<string, Medida>;
const PARTE = 0.01;
/** Las cifras que BL-T19-ARREGLOS corrigió porque el carro no las alcanzaba: sin transmisión no anda (H2), y con ella la hoja cuenta el patinazo y las pérdidas (H8). */
const CORREGIDAS: Record<string, Medida['hoja']> = {
  'chasis-escalera': { velocidadMax: null, parRueda: null, aceleracion: null },
  transmision: { velocidadMax: 182.48, aceleracion: 2.45 },
};
/** Lo que no se mueve no tiene un 1 % que comparar: hasta 2 mm es quieto. */
const QUIETO_M = 0.002;

type Leido = Extract<ResultadoLectura, { ok: true }>;
function abrir(s: GrafoSerializado): Leido {
  const r = leerVehiculoDePlano({ vehiculo: structuredClone(s) }, existe);
  if (!r.ok) throw new Error(r.motivo);
  expect(Object.keys(r).filter((k) => /descart/i.test(k))).toEqual([]);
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
const cerca = (ahora: number, antes: number, minimo: number, que: string) => expect(Math.abs(ahora - antes), `${que}: ${ahora} y era ${antes}`).toBeLessThanOrEqual(Math.max(Math.abs(antes) * PARTE, minimo));
function mideIgual(grafo: GrafoVehiculo, id: string, enVivo = false): void {
  const [ahora, antes] = [medir(grafo, enVivo), MEDIDAS[id]!];
  expect(Object.keys(ahora.hoja)).toEqual(Object.keys(antes.hoja));
  for (const [clave, x] of Object.entries({ ...antes.hoja, ...CORREGIDAS[id] })) {
    if (x === null || ahora.hoja[clave] === null) expect(ahora.hoja[clave], clave).toBe(x);
    else cerca(ahora.hoja[clave]!, x, 1e-9, clave);
  }
  expect(ahora.cuerpos.length).toBe(antes.cuerpos.length);
  ahora.cuerpos.forEach((c, i) => {
    const a = antes.cuerpos[i]!;
    cerca(c.recorridoM, a.recorridoM, QUIETO_M, `recorrido del cuerpo ${i}`);
    // Y al mismo sitio, no solo la misma distancia.
    c.posicion.forEach((x, k) => expect(Math.abs(x - a.posicion[k]!), `cuerpo ${i}, eje ${k}`).toBeLessThanOrEqual(Math.max(a.recorridoM * PARTE, QUIETO_M)));
  });
}

beforeAll(async () => {
  await iniciarRapier();
});

describe('los planos de antes de F20 abren iguales, con sus cifras y su recorrido', () => {
  it('están todos los ejemplos y los kits del juego, y el código de ahora los arma igual', () => {
    const ahora: Record<string, () => GrafoVehiculo> = { ...ejemplosDelTaller(def), ...Object.fromEntries(KITS_DE_FABRICA.map((k) => [`kit:${k.id}`, k.crear])) };
    expect(Object.keys(EJEMPLOS).sort()).toEqual(Object.keys(EJEMPLOS).filter((id) => ahora[id]).sort());
    expect(Object.keys(EJEMPLOS).length).toBeGreaterThanOrEqual(20);
    for (const [id, s] of Object.entries(EJEMPLOS)) expect(JSON.parse(aTexto(ahora[id]!())), id).toEqual(s);
  });
  it.each(Object.keys(EJEMPLOS))('%s', (id) => {
    const r = abrir(EJEMPLOS[id]!);
    igual(r.grafo, EJEMPLOS[id]!.grafo);
    expect(serializarGrafo(r.grafo)).toEqual(EJEMPLOS[id]);
    mideIgual(r.grafo, id);
  });
  it.each(['transmision', 'todo'])('plano exportado %s', (id) => {
    const s = plano(`${id}.blocky.json`);
    const r = abrir(s);
    expect(r.faltantes).toEqual([]);
    igual(r.grafo, s.grafo);
    mideIgual(r.grafo, id);
  });
  it('un enlace de F19', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f19.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lectura.descartesF20).toBeUndefined();
    igual(r.lectura.grafo, plano('todo.blocky.json').grafo);
  });
});
