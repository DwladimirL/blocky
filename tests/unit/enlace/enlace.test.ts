// BL-T15-ENLACE (criterios 2, 3, 4 y 6 de F15): el enlace de un plano. Ida y vuelta idéntica, lo que lleva y lo que no, los topes y los enlaces rotos o
// escritos con mala intención.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { aMalla } from '../../../src/catalogo/malla';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import {
  crearEnlace,
  direccionSinPlano,
  leerEnlace,
  planoDelFragmento,
  problemaDeVehiculo,
  TOPE_DESCOMPRIMIDO_BYTES,
  TOPE_ENLACE_CARACTERES,
  TOPE_PIEZAS_ENLACE,
} from '../../../src/planos/enlace';
import { textoTamanoEnlace } from '../../../src/ui/compartir';
import { htmlTarjetaPlano } from '../../../src/ui/interfaz';
import { htmlVistaPrevia } from '../../../src/ui/vista-previa';
import { serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def } from '../cohete/ayudas';

const BASE = 'https://ejemplo.test/juego/';
const existe = (t: string) => !!def(t);
const ejemplos = ejemplosDelTaller(def);
const carro = (): GrafoVehiculo => ejemplos.carro!();

/** El enlace escrito a mano, como lo haría otra persona. */
async function aMano(x: unknown): Promise<string> {
  const flujo = new Blob([typeof x === 'string' ? x : JSON.stringify(x)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  let s = '';
  for (const b of new Uint8Array(await new Response(flujo).arrayBuffer())) s += String.fromCharCode(b);
  return `1.${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

async function enlaceDe(g: GrafoVehiculo): Promise<string> {
  const r = await crearEnlace(g, BASE, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.enlace;
}
async function abrir(enlace: string): Promise<GrafoVehiculo> {
  const r = await leerEnlace(planoDelFragmento(new URL(enlace).hash)!, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.lectura.grafo;
}
async function motivo(datos: string): Promise<string> {
  const r = await leerEnlace(datos, existe);
  return r.ok ? 'se abrió' : r.motivo;
}

/** El carro con su primer bloque hecho malla y un texto con acentos, emoji y signos de HTML en los nombres. */
function conMalla(): GrafoVehiculo {
  const g = carro();
  const p = g.piezas.find((x) => def(x.tipo)?.categoria === 'estructura')!;
  const r = aMalla(p, def(p.tipo));
  if (!r.ok) throw new Error(r.motivo);
  p.malla = r.malla;
  p.nombre = 'Ñandú <b>«1»</b> & 🚗';
  return g;
}

describe('ida y vuelta', () => {
  it.each(Object.keys(ejemplos))('el ejemplo «%s» vuelve idéntico', async (id) => {
    const g = ejemplos[id]!();
    expect(await abrir(await enlaceDe(g))).toEqual(g);
  });

  it('con malla, con lógica y con daño vuelve idéntico', async () => {
    const g = conMalla();
    expect(g.piezas.some((p) => p.malla)).toBe(true);
    g.piezas[0]!.dano = { abolladura: 0.4, punto: [0, 0.1, 0] };
    g.uniones[0]!.rota = true;
    expect(await abrir(await enlaceDe(g))).toEqual(g);
    const brazo = ejemplos.brazo!();
    expect(brazo.logica!.bloques.length).toBeGreaterThan(0);
    expect((await abrir(await enlaceDe(brazo))).logica).toEqual(brazo.logica);
  });
});

describe('lo que lleva el enlace', () => {
  it('el plano va en el fragmento: lo que se pide al servidor no lo contiene', async () => {
    const u = new URL(await enlaceDe(carro()));
    expect(u.origin + u.pathname + u.search).toBe(`${BASE}?guia=0`);
    expect(u.hash).toMatch(/^#plano=1\.[A-Za-z0-9_-]+$/);
  });

  it('lleva solo el grafo: ni foto, ni fechas, ni id del plano', async () => {
    const plano = JSON.stringify(serializarGrafo(await abrir(await enlaceDe(carro()))));
    for (const campo of ['miniatura', 'creado', 'actualizado', '"id"']) expect(plano).not.toContain(campo);
  });

  it('los ejemplos caben con holgura', async () => {
    for (const crear of Object.values(ejemplos)) expect((await enlaceDe(crear())).length).toBeLessThan(2000);
  });
});

describe('topes', () => {
  it('por encima del tope no hay enlace: dice cuánto mide y el tope, con su unidad', async () => {
    const g = carro();
    // Posiciones sin patrón: no se dejan comprimir.
    let s = 1;
    const azar = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const b = g.piezas[0]!;
    for (let i = 0; i < 1200; i++) g.piezas.push({ ...structuredClone(b), uid: `z${i}`, posicion: [azar() * 9, azar() * 9, azar() * 9] });
    const r = await crearEnlace(g, BASE, existe);
    expect(r.ok).toBe(false);
    expect(r.caracteres).toBeGreaterThan(TOPE_ENLACE_CARACTERES);
    expect(textoTamanoEnlace(r)).toMatch(/^Mide [\d.]+ de 32\.000 caracteres\. Sube con .+; baja /);
  });

  it('sin medida, el tamaño sale «—» con su motivo', () => {
    expect(textoTamanoEnlace({ ok: false, motivo: 'no se pudo' })).toBe('Tamaño del enlace: — (no se pudo).');
  });

  it('un enlace corto con algo enorme dentro se corta al descomprimir', async () => {
    const bomba = await aMano(' '.repeat(TOPE_DESCOMPRIMIDO_BYTES * 5));
    expect(bomba.length).toBeLessThan(TOPE_ENLACE_CARACTERES);
    expect(await motivo(bomba)).toContain('más datos de los que acepta');
  });

  it('miles de piezas iguales, que comprimen muy bien, no se abren', async () => {
    const g = carro();
    for (let i = 0; i < TOPE_PIEZAS_ENLACE; i++) g.piezas.push({ ...structuredClone(g.piezas[0]!), uid: `z${i}` });
    expect(await motivo(await aMano(serializarGrafo(g)))).toContain(`hasta ${TOPE_PIEZAS_ENLACE}`);
  });

  it('un texto más largo que el tope ni se descomprime', async () => {
    expect(await motivo(`1.${'A'.repeat(TOPE_ENLACE_CARACTERES)}`)).toContain('más largo');
  });
});

describe('enlaces rotos o escritos con mala intención', () => {
  it('cortado en cualquier punto o con letras cambiadas: motivo, nunca una excepción', async () => {
    const datos = planoDelFragmento(new URL(await enlaceDe(carro())).hash)!;
    for (let n = 0; n < datos.length; n += 23) expect(await motivo(datos.slice(0, n))).toContain('cortado o dañado');
    for (const x of ['', 'x', '1.', '1.%%%', '0.AAAA', '1.AAAA', 'null', `1.${datos}`, datos.replace('.', '')]) expect(await motivo(x), x).toContain('cortado o dañado');
    for (let i = 5; i < datos.length; i += 31) expect(await leerEnlace(datos.slice(0, i) + (datos[i] === 'A' ? 'B' : 'A') + datos.slice(i + 1), existe)).toHaveProperty('ok');
  });

  it('una versión más nueva del enlace o del vehículo pide recargar', async () => {
    expect(await motivo('2.AAAA')).toContain('versión más nueva');
    expect(await motivo(await aMano({ ...serializarGrafo(carro()), version: 2 }))).toContain('versión más nueva');
  });

  it('lo que no es un vehículo no se abre', async () => {
    for (const x of [null, 1, 'hola', [], {}, { formato: 'otro', version: 1, grafo: carro() }, { grafo: null }]) expect(await motivo(await aMano(JSON.stringify(x))), JSON.stringify(x)).not.toBe('se abrió');
  });

  const cambios: [string, (g: any) => void][] = [
    ['un uid con HTML', (g) => (g.piezas[0].uid = '"><img src=x onerror=alert(1)>')],
    ['un tipo con HTML', (g) => (g.piezas[0].tipo = '<script>')],
    ['un uid que no es texto', (g) => (g.piezas[0].uid = { a: 1 })],
    ['un uid repetido', (g) => (g.piezas[1].uid = g.piezas[0].uid)],
    ['una pieza nula', (g) => (g.piezas[0] = null)],
    ['una posición sin números', (g) => (g.piezas[0].posicion = ['1', 0, 0])],
    ['una posición a un millón de metros', (g) => (g.piezas[0].posicion = [1e6, 0, 0])],
    ['una escala cero', (g) => (g.piezas[0].parametros = { escala: [0, 1, 1], ahusado: 0, densidadKgM3: 1 })],
    ['una unión a una pieza que no está', (g) => (g.uniones[0].a.pieza = 'nadie')],
    ['una unión de tipo desconocido', (g) => (g.uniones[0].tipo = 'pegamento')],
    ['un cable a la nada', (g) => g.cables.push({ uid: 'cc', desde: 'nadie', hasta: 'nadie' })],
    ['un control sin pieza', (g) => g.controles.push({ pieza: 'nadie', accion: 'girar', invertir: false })],
    ['un nombre larguísimo', (g) => (g.nombre = 'a'.repeat(5000))],
    ['un nombre con caracteres de control', (g) => (g.nombre = 'a\u202eb')],
    ['un campo desconocido con HTML', (g) => (g.piezas[0].otro = '<img>')],
    ['un hueco con HTML en su id', (g) => (g.piezas[0].esculpido = { puntos: [], huecos: [{ id: '<img>', tipo: 'corte' }] })],
    ['algo muy anidado', (g) => (g.piezas[0].otro = Array.from({ length: 40 }).reduce((x) => [x], 1 as unknown))],
  ];
  it.each(cambios)('%s: no se abre', async (_que, cambiar) => {
    const s = JSON.parse(JSON.stringify(serializarGrafo(carro())));
    expect(problemaDeVehiculo(s)).toBeNull();
    cambiar(s.grafo);
    expect(await motivo(await aMano(s))).toContain('mal armado');
  });

  it('un número infinito o una clave __proto__ no pasan', async () => {
    const t = JSON.stringify(serializarGrafo(carro()));
    expect(await motivo(await aMano(t.replace('"posicion":[', '"x":1e999,"posicion":[')))).toContain('mal armado');
    expect(await motivo(await aMano(t.replace('"posicion":[', '"__proto__":{"a":1},"posicion":[')))).toContain('mal armado');
  });

  it('una malla mal armada se quita y se dice', async () => {
    const s = JSON.parse(JSON.stringify(serializarGrafo(conMalla())));
    s.grafo.piezas.find((p: any) => p.malla).malla.caras[0].v = [999, 998, 997];
    const r = await leerEnlace(await aMano(s), existe);
    expect(r.ok && r.lectura.mallasDescartadas).toHaveLength(1);
  });
});

describe('nombres de otra persona en la vista previa', () => {
  it('el nombre de una pieza dentro del motivo, el título o la nota no se vuelve HTML', () => {
    const malo = '<img src=x onerror=alert(1)>';
    const html = htmlVistaPrevia({ titulo: malo, motivo: `chocaría con ${malo}`, nota: malo, ayuda: malo, valida: false, pideConfirmar: false, diferencia: { cambios: [] } } as never);
    expect(html).not.toContain('<img');
    expect(html).toContain('chocaría con &lt;img');
  });
});

describe('dirección y botones', () => {
  it('solo `#plano=` trae un plano; después de abrirlo la dirección queda sin él y sin `guia=0`', () => {
    expect(planoDelFragmento('')).toBeNull();
    expect(planoDelFragmento('#otro=1')).toBeNull();
    expect(planoDelFragmento('#plano=1.AB')).toBe('1.AB');
    expect(direccionSinPlano('/juego/', '?guia=0')).toBe('/juego/');
    expect(direccionSinPlano('/juego/', '?guia=0&f12=0')).toBe('/juego/?f12=0');
    expect(direccionSinPlano('/juego/', '?guia=1')).toBe('/juego/?guia=1');
  });

  it('cada tarjeta de Planos trae «Copiar enlace» con el nombre del plano', () => {
    const html = htmlTarjetaPlano({ id: 'p1', nombre: 'Uno', actualizado: '2026-12-21T00:00:00Z', miniatura: null, piezas: 1 });
    expect(html).toContain('data-accion="enlace" data-id="p1"');
    expect(html).toContain('aria-label="Copiar enlace de Uno"');
  });
});
