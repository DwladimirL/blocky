// F19 · BL-T19-CONTRATOS (criterio 10 de F19, D-175): los planos de antes abren iguales, con las mismas cifras y el mismo recorrido (±1 %). `fijos/` se generó con el código de F18,
// c36294f (ver su LEEME.md). Lo nuevo de F19 yendo y viniendo está en `../contratos-f19/plano.test.ts`.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { leerArmandoDePlano, leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { GrafoSerializado, GrafoVehiculo, ResultadoLectura } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { aTexto, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, medir, type Medida } from './simular';

/** F19 (D-178): lo que se une desde ahora lleva `viva`; lo demás se arma igual. */
const sinVivas = (texto: string): string => texto.replace(/,\s*"viva":\s*true/g, '');

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
/** «Exportar» escribe el vehículo serializado y, si hay un kit a medias, `armando`. */
const plano = (nombre: string) => JSON.parse(fijo(nombre)) as GrafoSerializado & { armando?: GrafoSerializado };
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const MEDIDAS = JSON.parse(fijo('medidas.json')) as Record<string, Medida>;
const PARTE = 0.01;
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
  for (const [clave, x] of Object.entries(antes.hoja)) {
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

describe('los planos de antes de F19 abren iguales, con sus cifras y su recorrido', () => {
  it('están todos los ejemplos y los kits del juego, y el código de ahora los arma igual', () => {
    const ahora: Record<string, () => GrafoVehiculo> = { ...ejemplosDelTaller(def), ...Object.fromEntries(KITS_DE_FABRICA.map((k) => [`kit:${k.id}`, k.crear])) };
    expect(Object.keys(EJEMPLOS).sort()).toEqual(Object.keys(EJEMPLOS).filter((id) => ahora[id]).sort());
    expect(Object.keys(EJEMPLOS).length).toBeGreaterThanOrEqual(20);
    for (const [id, s] of Object.entries(EJEMPLOS)) expect(JSON.parse(sinVivas(aTexto(ahora[id]!()))), id).toEqual(s);
  });
  it.each(Object.keys(EJEMPLOS))('%s', (id) => {
    const r = abrir(EJEMPLOS[id]!);
    igual(r.grafo, EJEMPLOS[id]!.grafo);
    expect(serializarGrafo(r.grafo)).toEqual(EJEMPLOS[id]);
    mideIgual(r.grafo, id);
  });
  it.each(['exportado', 'kit-a-medias', 'cajon-y-tapa'])('plano exportado %s', (id) => {
    const s = plano(`${id}.blocky.json`);
    const r = abrir(s);
    expect(r.faltantes).toEqual([]);
    igual(r.grafo, s.grafo);
    mideIgual(r.grafo, id);
  });
  it('el kit a medias trae su referencia entera', () => {
    const s = plano('kit-a-medias.blocky.json');
    const r = leerArmandoDePlano({ armando: structuredClone(s.armando) } as Parameters<typeof leerArmandoDePlano>[0], existe);
    expect(r).toMatchObject({ ok: true, referencia: s.armando!.grafo });
  });
  it('un cajón y una tapa hechos a mano siguen rígidos al manejar, y con «Mecanismos en vivo» se mueven como antes', () => {
    const { grafo } = abrir(plano('cajon-y-tapa.blocky.json'));
    expect(grafo.uniones.some((u) => u.viva)).toBe(false);
    expect(MEDIDAS['cajon-y-tapa:en-vivo']!.cuerpos.length).toBe(MEDIDAS['cajon-y-tapa']!.cuerpos.length + 2);
    mideIgual(grafo, 'cajon-y-tapa:en-vivo', true);
  });
  it('un enlace de F18', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f18.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lectura.descartesF19).toBeUndefined();
    igual(r.lectura.grafo, plano('enlace-f18.json').grafo);
    mideIgual(r.lectura.grafo, 'enlace');
  });
});
