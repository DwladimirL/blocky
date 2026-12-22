// F16: lo que dice la barra de la mano, los botones a la vista, el aviso de separar, el sonido y lo que se une solo al montar.
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { seSeparo } from '../../../src/arranque/encaje';
import { encaje as vozEncaje } from '../../../src/audio/voces';
import type { Union } from '../../../src/contratos/vehiculo';
import type { VistaMano } from '../../../src/editor/conectores/taller-mano';
import { nombreCortoDe } from '../../../src/editor/conectores/nombres';
import { BotonesTaller, MAX_BOTONES, botonesVisibles } from '../../../src/render/botones';
import { calcularHoja } from '../../../src/stats/calculo';
import { textoEncajada, textoPlaca } from '../../../src/ui/mano-encaje';
import { FuenteFalsa, ContextoFalso, OscFalso } from '../audio/falso-contexto';
import { Banco, con, def, pz } from './ayudas';

/** La placa tal como sale de lo que apunta el banco. */
function placa(b: Banco, tipo: string, mas: Partial<VistaMano> = {}, enVivo = false) {
  const r = b.mano.resultado!;
  const nombre = nombreCortoDe({ ...b.grafo, piezas: [pz('x', tipo, [0, 0, 0])] }, def, 'x');
  const v: VistaMano = { tipo, nombre, pegando: false, encaje: r.encaje, valida: !!r.candidata?.valida, motivo: r.candidata?.motivo ?? null, nota: null, luces: r.luces, suelto: false, eje: null, espejo: false, gemela: false, ...mas };
  return textoPlaca(v, { enVivo, hayPiezas: b.grafo.piezas.length > 0, forma: b.mano.formaDeEncajar, nombreDe: (uid) => nombreCortoDe(b.grafo, def, uid), nombrePropio: (uid) => !!b.grafo.piezas.find((p) => p.uid === uid)?.nombre });
}

describe('la placa de la barra', () => {
  it('dice dónde entra y si va a girar; fuera del banco, que solo gira con «Mecanismos en vivo» (D-47)', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0.43, 1.04, 0.05]);
    expect(placa(b, 'varilla')).toMatchObject({ icono: 'gira', motivo: null, texto: 'Varilla · entra en el agujero 5 de la Viga · va a girar (al probar, solo con «Mecanismos en vivo»)' });
    expect(placa(b, 'varilla', {}, true).texto).toMatch(/va a girar$/);
    expect(placa(b, 'varilla', { gemela: true }).texto).toMatch(/y su gemelo del otro lado$/);
  });
  it('en la cuadrícula queda fijo, y dice en qué cara', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.apuntar('bloque', [0, 0.5, 0], [0, 1, 0.01]);
    expect(placa(b, 'bloque')).toMatchObject({ icono: 'fija', motivo: null, texto: 'Bloque · en la cara de arriba del Bloque · queda fijo' });
  });
  it('cada «no entra» con su porqué: ocupado, choca (con el nombre propio sin artículo)', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0, 1, 0.05]);
    b.soltar();
    b.apuntar('varilla', [0, 1.02, 0.05], [0.5, 0.5, 1]);
    expect(placa(b, 'varilla')).toMatchObject({ icono: 'no', motivo: 'ocupado', texto: 'Agujero ocupado por otra Varilla · prueba con Siguiente' });
    for (const [nombre, texto] of [[undefined, 'chocaría con el Bloque 2'], ['Techo', 'chocaría con Techo.']] as const) {
      const c = new Banco(pz('b', 'bloque', [0, 0.25, 0]), pz('t', 'bloque', [0, 0.9, 0], [0, 0, 0], nombre ? { nombre } : {}));
      c.apuntar('bloque', [0, 0.5, 0.2], [0, 0.2, 1]);
      expect(placa(c, 'bloque')).toMatchObject({ icono: 'no', motivo: 'choca' });
      expect(placa(c, 'bloque').texto).toContain(texto);
    }
  });
  it('sin nada cerca dice a dónde llevarla, según por dónde encaja', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    const lejos = (tipo: string, mas: Partial<VistaMano> = {}) => {
      b.mano.tomar(tipo);
      b.mano.apuntar({ rayo: { origen: [0, 9, 9], dir: [0, 1, 0] }, metrosPorPx: () => 0.001 });
      return placa(b, tipo, mas).texto;
    };
    expect(lejos('varilla')).toBe('Varilla · acércala a un agujero o a un botón');
    expect(lejos('bloque')).toBe('Bloque · acércalo a los botones de otra pieza');
    expect(lejos('bloque', { suelto: true })).toBe('Bloque · acércalo a otra pieza');
  });
  it('al encajar, con quién', () => expect(textoEncajada('Viga')).toBe('Encajó en la Viga'));
});

describe('separar', () => {
  const u = (a: string, b: string, conector = true): Union => ({ uid: a + b, tipo: 'fija', a: { pieza: a, punto: 'y+' }, b: { pieza: b, punto: 'y-' }, ...(conector ? { conector: { a: { id: 'boton-y+0', clase: 'boton' }, b: { id: 'boton-y-0', clase: 'boton' } } } : {}) }) as Union;
  const p = (...uids: string[]) => uids.map((x) => pz(x, 'bloque', [0, 0, 0]));
  it('suena al quitar una de las dos o su unión; no al abrir otro vehículo ni con uniones sin conector', () => {
    expect(seSeparo({ uniones: [u('a', 'b')] }, { piezas: p('a'), uniones: [] })).toBe(true);
    expect(seSeparo({ uniones: [u('a', 'b')] }, { piezas: p('a', 'b'), uniones: [] })).toBe(true);
    expect(seSeparo({ uniones: [u('a', 'b')] }, { piezas: p('a', 'b'), uniones: [u('b', 'a')] })).toBe(false);
    expect(seSeparo({ uniones: [u('a', 'b')] }, { piezas: p('c'), uniones: [] })).toBe(false);
    expect(seSeparo({ uniones: [u('a', 'b', false)] }, { piezas: p('a'), uniones: [] })).toBe(false);
  });
});

describe('el sonido del encaje', () => {
  it('encajar son dos chasquidos y el tono baja; separar, uno y sube; todo se para solo', () => {
    const voz = (tipo: 'encaja' | 'separa') => {
      const ac = new ContextoFalso();
      vozEncaje(ac as unknown as BaseAudioContext, ac.destination as unknown as AudioNode, tipo);
      const o = ac.nodos.find((n): n is OscFalso => n instanceof OscFalso)!;
      const ruidos = ac.nodos.filter((n): n is FuenteFalsa => n instanceof FuenteFalsa);
      expect(o.parado && ruidos.every((r) => r.parado)).toBe(true);
      return { ruidos: ruidos.length, sube: o.frequency.objetivo! > o.frequency.value };
    };
    expect(voz('encaja')).toEqual({ ruidos: 2, sube: false });
    expect(voz('separa')).toEqual({ ruidos: 1, sube: true });
  });
});

describe('los botones son solo dibujo (D-141)', () => {
  it('100 bloques: una malla más y a lo sumo 40 000 triángulos', () => {
    const cien = con(...Array.from({ length: 100 }, (_, i) => pz(`b${i}`, 'bloque', [(i % 10) * 0.5, 0.25, Math.floor(i / 10) * 0.5])));
    const b = new BotonesTaller(new Color(1, 1, 0));
    b.poner(botonesVisibles(cien, def), () => new Color(1, 1, 1), () => null);
    expect(b.cuantos).toBeGreaterThan(1000);
    expect(b.cuantos).toBeLessThanOrEqual(MAX_BOTONES);
    const mallas = b.grupo.children.filter((m) => m.visible) as unknown as { count: number; geometry: { attributes: { position: { count: number } } } }[];
    expect(mallas).toHaveLength(1);
    expect((mallas[0]!.count * mallas[0]!.geometry.attributes.position.count) / 3).toBeLessThanOrEqual(40_000);
  });
  it('la hoja de cifras no cambia por el conector con que se unió', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.apuntar('bloque', [0, 0.5, 0], [0, 1, 0.01]);
    b.soltar();
    expect(b.grafo.uniones[0]!.conector).toBeDefined();
    const sin = { ...b.grafo, uniones: b.grafo.uniones.map(({ conector: _, ...u }) => u) };
    expect(calcularHoja(b.grafo, def)).toEqual(calcularHoja(sin, def));
    expect(calcularHoja(b.grafo, def).masa.valor).toBeCloseTo(50, 6);
  });
});
