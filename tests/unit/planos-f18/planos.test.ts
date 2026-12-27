// F18 · BL-T18-CONTRATOS (criterio 8 de F18): los planos de antes abren y andan igual, y un kit viaja por archivo y por enlace. `fijos/` se generó con el código de F17, eb0ebc4
// (ver su LEEME.md).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { KIT_A_MEDIAS_EJEMPLO, KIT_MOTOR_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import { motivoDescartesF18 } from '../../../src/contratos/kit';
import { leerArmandoDePlano, leerVehiculoDePlano, type PlanoGuardado } from '../../../src/contratos/planos';
import { VERSION_GRAFO, type GrafoSerializado, type GrafoVehiculo, type ResultadoLectura } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { crearPlano } from '../../../src/planos/almacen';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { aTexto, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def, existe, marcha } from '../planos-f16/simular';
import { escenaMuda } from '../repeticion/ayudas';

/** F19 (D-178): lo que se une desde ahora lleva `viva`; lo demás se arma igual. */
const sinVivas = (texto: string): string => texto.replace(/,\s*"viva":\s*true/g, '');

const fijo = (nombre: string): string => readFileSync(new URL(`./fijos/${nombre}`, import.meta.url), 'utf8');
const plano = (nombre: string) => JSON.parse(fijo(nombre)) as GrafoSerializado;
const EJEMPLOS = JSON.parse(fijo('ejemplos.json')) as Record<string, GrafoSerializado>;
const MARCHA = JSON.parse(fijo('marcha.json')) as Record<string, { cuerpos: number; posiciones: number[][] }>;
const TOLERANCIA_M = 0.02;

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
  const antes = MARCHA[id]!;
  expect(ahora.cuerpos).toBe(antes.cuerpos);
  ahora.posiciones.forEach((p, i) => p.forEach((x, k) => expect(Math.abs(x - antes.posiciones[i]![k]!), `cuerpo ${i}, eje ${k}`).toBeLessThan(TOLERANCIA_M)));
}
const sinDescartes = (r: Leido) => expect(Object.keys(r).filter((k) => /descart/i.test(k))).toEqual([]);

beforeAll(async () => {
  await iniciarRapier();
});

describe('los planos de antes de F18 abren iguales y andan igual', () => {
  it('están todos los ejemplos del juego, y el código de ahora los arma igual', () => {
    const ahora = ejemplosDelTaller(def);
    expect(Object.keys(EJEMPLOS).length).toBeGreaterThan(0);
    for (const [id, s] of Object.entries(EJEMPLOS)) expect(JSON.parse(sinVivas(aTexto(ahora[id]!()))), id).toEqual(s);
  });
  it.each(Object.keys(EJEMPLOS))('ejemplo %s', (id) => {
    const r = abrir(EJEMPLOS[id]!);
    sinDescartes(r);
    igual(r.grafo, EJEMPLOS[id]!.grafo);
    expect(serializarGrafo(r.grafo)).toEqual(EJEMPLOS[id]);
    andaIgual(r.grafo, id);
  });
  it.each(['motor-chico', 'dibujos'])('plano exportado %s', (id) => {
    const s = plano(`${id}.blocky.json`);
    const r = abrir(s);
    sinDescartes(r);
    expect(r.faltantes).toEqual([]);
    igual(r.grafo, s.grafo);
    expect(JSON.stringify(serializarGrafo(r.grafo), null, 2)).toBe(fijo(`${id}.blocky.json`));
    andaIgual(r.grafo, id);
  });
  it('un enlace de F17 con un motor chico', async () => {
    const r = await leerEnlace(planoDelFragmento(new URL(fijo('enlace-f17.txt').trim()).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    sinDescartes(r.lectura);
    igual(r.lectura.grafo, plano('enlace-f17.json').grafo);
    andaIgual(r.lectura.grafo, 'enlace');
  });
  it('el que lleva una pieza suelta abre igual y anda como sin ella', () => {
    const s = plano('suelta.blocky.json');
    const r = abrir(s);
    sinDescartes(r);
    igual(r.grafo, s.grafo);
    const antes = JSON.parse(fijo('suelta-velocidad.json')) as { segundos: number; sinSueltaKmh: number };
    const prueba = new SesionPrueba(r.grafo, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    prueba.fijarAcciones(a);
    for (let i = 0; i < antes.segundos * 60; i++) prueba.avanzar(1 / 60);
    // D-165 (BL-VR-33): lo suelto ya no lo frena; anda como si no estuviera (en F17, 28,49 km/h). Es el cambio declarado del criterio 8 de F18.
    expect(Math.abs(prueba.telemetria.velocidadKmh - antes.sinSueltaKmh)).toBeLessThan(0.5);
    prueba.salir();
  });
});

describe('un kit viaja con su vehículo', () => {
  const G = KIT_MOTOR_EJEMPLO;
  const { kit: _etapas, ...SIN_KIT } = G;
  const enlaceDe = async (g: GrafoVehiculo) => {
    // `crearEnlace` lo escribe tal cual: el malo llega como lo mandaría otra persona.
    const c = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
    if (!c.ok) throw new Error(c.motivo);
    return leerEnlace(planoDelFragmento(new URL(c.enlace).hash)!, existe);
  };
  const porEnlace = async (g: GrafoVehiculo): Promise<Leido> => {
    const r = await enlaceDe(g);
    if (!r.ok) throw new Error(r.motivo);
    return r.lectura;
  };
  const conKit = (kit: unknown): GrafoVehiculo => ({ ...SIN_KIT, kit: kit as GrafoVehiculo['kit'] });
  const etapa = (mas: object = {}) => ({ id: 'e1', nombre: 'Una', piezas: ['b1'], ...mas });

  it('por archivo y por enlace, sin subir la versión, y anda como el mismo vehículo sin etapas', async () => {
    expect(VERSION_GRAFO).toBe(1);
    for (const r of [abrir(JSON.parse(aTexto(G)) as GrafoSerializado), await porEnlace(G)]) {
      sinDescartes(r);
      igual(r.grafo, G);
    }
    expect(marcha(G)).toEqual(marcha(SIN_KIT));
  });
  it('una versión del juego de antes de F18 abre el mismo vehículo: lo demás del grafo no cambia por llevar kit', () => {
    const { kit, ...resto } = JSON.parse(aTexto(G)).grafo as GrafoVehiculo;
    expect(kit).toBeDefined();
    expect(resto).toEqual(SIN_KIT);
  });
  it.each<[string, unknown]>([
    ['un id con «<»', { etapas: [etapa({ id: '<b>' })] }],
    ['un nombre con un carácter de control', { etapas: [etapa({ nombre: 'a\u0007b' })] }],
    ['un nombre que voltea la lectura', { etapas: [etapa({ nombre: 'a\u202eb' })] }],
    ['una clave __proto__', JSON.parse('{"etapas":[{"id":"e1","nombre":"Una","piezas":["b1"],"__proto__":{"x":1}}]}')],
    ['una clave __proto__ en el kit', JSON.parse('{"etapas":[{"id":"e1","nombre":"Una","piezas":["b1"]}],"__proto__":{"x":1}}')],
    ['demasiado profundo', { etapas: [etapa({ mas: Array.from({ length: 20 }).reduce<unknown>((x) => [x], 1) })] }],
  ])('por enlace, un kit con %s se quita entero, con su motivo, y el vehículo abre', async (_que, kit) => {
    const r = await porEnlace(conKit(kit));
    expect(r.grafo).toEqual(SIN_KIT);
    expect(r.descartesF18).toEqual([{ que: 'kit', motivo: 'traen texto o datos que no valen' }]);
    expect(motivoDescartesF18(r)).toBe('Las instrucciones por etapas no se pudieron leer (traen texto o datos que no valen): el vehículo abre sin ellas.');
  });
  it('por enlace, un kit limpio pero mal armado también se quita y dice por qué', async () => {
    const r = await porEnlace(conKit({ etapas: [etapa(), etapa()] }));
    expect(r.grafo).toEqual(SIN_KIT);
    expect(r.descartesF18).toEqual([{ que: 'kit', motivo: 'dos etapas tienen el mismo id' }]);
  });
  it('lo mismo fuera del kit sigue cerrando el enlace, con kit bueno, malo o sin él', async () => {
    const malos: ((g: GrafoVehiculo) => void)[] = [
      (g) => (g.piezas[0]!.uid = '<b>'),
      (g) => (g.piezas[0]!.nombre = 'a\u0007b'),
      (g) => Object.defineProperty(g.piezas[0]!, '__proto__', { value: { x: 1 }, enumerable: true, configurable: true, writable: true }),
      (g) => Object.assign(g.piezas[0]!, { mas: Array.from({ length: 20 }).reduce<unknown>((x) => [x], 1) }),
      (g) => Object.assign(g, { otra: '<b>' }),
    ];
    for (const kit of [G.kit, { etapas: [etapa({ id: '<b>' })] }, undefined])
      for (const estropear of malos) {
        const g = structuredClone(kit ? conKit(kit) : SIN_KIT);
        estropear(g);
        const c = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
        expect(c, estropear.toString()).toEqual({ ok: false, motivo: 'el vehículo del enlace está mal armado' });
      }
  });
  it('un nombre de etapa con «<b>» llega como texto y se conserva', async () => {
    const kit = structuredClone(G.kit!);
    kit.etapas[0]!.nombre = '<b>La base</b>';
    const r = await porEnlace(conKit(kit));
    sinDescartes(r);
    expect(r.grafo.kit).toEqual(kit);
  });
});

describe('un kit a medio armar se guarda con el plano', () => {
  const { armado } = KIT_A_MEDIAS_EJEMPLO;
  const base = crearPlano(armado, armado.nombre, null, 'x', '2026-12-23T00:00:00.000Z');
  const guardado = (armando?: unknown): PlanoGuardado => JSON.parse(JSON.stringify({ ...base, ...(armando === undefined ? {} : { armando }) })) as PlanoGuardado;

  it('va y vuelve: lo armado por un lado y la referencia entera por el otro', () => {
    const p = guardado(serializarGrafo(KIT_MOTOR_EJEMPLO));
    const r = leerVehiculoDePlano(p, existe);
    expect(r).toMatchObject({ ok: true, grafo: armado });
    expect(leerArmandoDePlano(p, existe)).toEqual({ ok: true, referencia: KIT_MOTOR_EJEMPLO, faltantes: [] });
  });
  it('no entra al grafo ni al enlace', async () => {
    const p = guardado(serializarGrafo(KIT_MOTOR_EJEMPLO));
    const r = leerVehiculoDePlano(p, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo).not.toHaveProperty('kit');
    expect(aTexto(r.grafo)).not.toMatch(/armando|etapas/);
  });
  it('sin kit a medias no hay nada que leer', () => {
    expect(leerArmandoDePlano(guardado(), existe)).toBeNull();
  });
  it('una referencia dañada dice por qué, no lanza y no toca lo armado', () => {
    const { kit: _etapas, ...sinKit } = KIT_MOTOR_EJEMPLO;
    const casos: [unknown, RegExp][] = [
      [null, /./],
      [7, /./],
      ['<script>', /./],
      [{ formato: 'blocky.vehiculo', version: 1, grafo: { piezas: [null], uniones: [], cables: [], controles: [] } }, /./],
      [serializarGrafo(sinKit), /no trae sus etapas/],
      [serializarGrafo({ ...KIT_MOTOR_EJEMPLO, kit: { etapas: [] } }), /ninguna etapa/],
    ];
    for (const [armando, motivo] of casos) {
      const p = guardado(armando);
      expect(leerArmandoDePlano(p, existe), JSON.stringify(armando)?.slice(0, 40)).toEqual({ ok: false, motivo: expect.stringMatching(motivo) });
      expect(leerVehiculoDePlano(p, existe)).toMatchObject({ ok: true, grafo: armado });
    }
  });
});
