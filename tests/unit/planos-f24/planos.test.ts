// F24 · BL-T24-CONTRATOS (criterio 12): los planos de antes abren iguales, con las mismas cifras y el mismo recorrido (±1 %). `fijos/` se generó con el código de antes, 64e3163 (ver su
// LEEME.md). El motor propio yendo y viniendo está en `motor.test.ts`.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { GrafoSerializado, GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { aTexto, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, medir, type Medida } from '../planos-f19/simular';

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const EXPORTADOS = Object.fromEntries(['transmision', 'taller-tecnico'].map((id) => [id, JSON.parse(fijo(`${id}.blocky.json`)) as GrafoSerializado]));
const TODOS: Record<string, GrafoSerializado> = { ...EJEMPLOS, ...EXPORTADOS };
const MEDIDAS = JSON.parse(fijo('medidas.json')) as Record<string, Medida>;
const PARTE = 0.01;
/** Lo que no se mueve no tiene un 1 % que comparar: hasta 2 mm es quieto. */
const QUIETO_M = 0.002;
const cerca = (ahora: number, antes: number, minimo: number, que: string) => expect(Math.abs(ahora - antes), `${que}: ${ahora} y era ${antes}`).toBeLessThanOrEqual(Math.max(Math.abs(antes) * PARTE, minimo));

function mideIgual(grafo: GrafoVehiculo, id: string): void {
  const [ahora, antes] = [medir(grafo), MEDIDAS[id]!];
  expect(Object.keys(ahora.hoja)).toEqual(Object.keys(antes.hoja));
  for (const [clave, x] of Object.entries(antes.hoja)) {
    if (x === null || ahora.hoja[clave] === null) expect(ahora.hoja[clave], clave).toBe(x);
    else cerca(ahora.hoja[clave]!, x, 1e-9, clave);
  }
  expect(ahora.cuerpos.length).toBe(antes.cuerpos.length);
  ahora.cuerpos.forEach((c, i) => {
    const a = antes.cuerpos[i]!;
    cerca(c.recorridoM, a.recorridoM, QUIETO_M, `recorrido del cuerpo ${i}`);
    c.posicion.forEach((x, k) => expect(Math.abs(x - a.posicion[k]!), `cuerpo ${i}, eje ${k}`).toBeLessThanOrEqual(Math.max(a.recorridoM * PARTE, QUIETO_M)));
  });
}

beforeAll(async () => {
  await iniciarRapier();
});

describe('los planos de antes de F24 abren iguales, con sus cifras y su recorrido', () => {
  it('están todos los ejemplos y los kits del juego, y el código de ahora los arma igual', () => {
    const ahora: Record<string, () => GrafoVehiculo> = { ...ejemplosDelTaller(def), ...Object.fromEntries(KITS_DE_FABRICA.map((k) => [`kit:${k.id}`, k.crear])) };
    // Los de las capas van en `planos-f20`: son vehículos de muestra con sus datos.
    expect(Object.keys(EJEMPLOS).sort()).toEqual(Object.keys(ahora).filter((id) => !id.startsWith('capas-')).sort());
    for (const [id, s] of Object.entries(EJEMPLOS)) expect(JSON.parse(aTexto(ahora[id]!())), id).toEqual(s);
  });
  it.each(Object.keys(TODOS))('%s', (id) => {
    const r = leerVehiculoDePlano({ vehiculo: structuredClone(TODOS[id]!) }, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(Object.keys(r).filter((k) => /descart/i.test(k))).toEqual([]);
    expect(r.faltantes).toEqual([]);
    expect(serializarGrafo(r.grafo)).toEqual(TODOS[id]);
    mideIgual(r.grafo, id);
  });
  it('un enlace de F23', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f23.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lectura.descartesF24).toBeUndefined();
    expect(r.lectura.grafo).toEqual(EXPORTADOS['taller-tecnico']!.grafo);
  });
});
