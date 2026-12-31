// F23 · BL-T23-PASOS: la lista de pasos (`PasosPieza.md`). Cambiar, apagar y quitar con un Deshacer cada uno, lo que no cabe, lo perdido, «Ver hasta» y que se guarde igual. Sin DOM.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { volumenMallaMm3 } from '../../../src/contratos/malla';
import type { PasoPieza } from '../../../src/contratos/pasos';
import type { Rasgo } from '../../../src/contratos/rasgos';
import { dibujosALaVista, dibujosDe, piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import { listaDe, piezaConLista } from '../../../src/editor/pasos';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { ControlPasos } from '../../../src/ui/modelar/pasos-control';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { conBloques, def, pieza } from '../hojas-f11/comun';

beforeAll(() => RAPIER.init());

const FRENTE = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] } as Rasgo['plano'];
const HOYO: Rasgo = { id: 'r1', plano: FRENTE, centroMm: [-150, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 30 }, hondoMm: 40 };
const REPETIR = { id: 'p2', tipo: 'repetir', que: 'r1', patron: { clase: 'fila', cantidad: 4, pasoMm: 100, direccion: [1, 0, 0] } } as unknown as PasoPieza;

/** Un bloque con un agujero, solo o repetido. */
function montar(conRepetir = false) {
  const { modelo, uids } = conBloques();
  const uid = uids[0]!;
  const g = structuredClone(modelo.grafo);
  const i = g.piezas.findIndex((p) => p.uid === uid);
  const r = piezaConDibujos(g.piezas[i]!, def('bloque'), [HOYO]);
  if (!r.ok) throw new Error(r.motivo);
  g.piezas[i] = r.pieza;
  if (conRepetir) {
    const q = piezaConLista(r.pieza, def('bloque'), [...listaDe(r.pieza), REPETIR]);
    if (!q.ok) throw new Error(q.motivo);
    g.piezas[i] = q.pieza;
  }
  modelo.aplicarConNombre(g, 'hoyo');
  const c = new ControlPasos({ modelo, def, aplicar: (x, _p, nombre) => modelo.aplicarConNombre(x, nombre), despues: (f) => f() });
  c.mirar(uid);
  const quita = () => 500 ** 3 - volumenMallaMm3(pieza(modelo, uid).malla!);
  const inicio = modelo.historial.indice;
  return { modelo, uid, c, quita, ver: () => pieza(modelo, uid), pasos: () => modelo.historial.indice - inicio };
}

describe('la lista', () => {
  it('un plano viejo con dibujos los muestra como pasos, sin tocar la pieza', () => {
    const t = montar();
    expect(t.ver().rasgos).toBeDefined();
    const antes = aTexto(t.modelo.grafo);
    expect(t.c.estado()).toMatchObject({ filas: [{ id: 'r1', n: 1, nombre: 'Círculo 1', estado: 'bien', tenue: false }], hasta: null, aviso: null });
    expect(aTexto(t.modelo.grafo)).toBe(antes);
  });

  it('cambiar el primero cambia los cuatro, en un paso con su nombre y con lo que pesa', () => {
    const t = montar(true);
    const [antes, plano] = [t.quita(), aTexto(t.modelo.grafo)];
    t.c.elegir('r1');
    t.c.sumar('ancho', 1);
    expect(t.c.medida('ancho')!.valor).toBe(65);
    expect(t.quita() / antes).toBeCloseTo((65 / 60) ** 2, 1);
    expect(t.c.estado()!.cambioKg!).toBeLessThan(0);
    expect(t.pasos()).toBe(1);
    expect(t.modelo.historial.siguienteDeshacer).toMatch(/Círculo 1.*65 mm/);
    t.modelo.deshacer();
    expect(aTexto(t.modelo.grafo)).toBe(plano);
  });

  it('lo que no cabe no se aplica, y dice cuánto sí', () => {
    const t = montar(true);
    const antes = aTexto(t.modelo.grafo);
    t.c.elegir('r1');
    t.c.escribir('ancho', 480);
    expect(aTexto(t.modelo.grafo)).toBe(antes);
    expect(t.pasos()).toBe(0);
    const a = t.c.estado()!.aviso!;
    expect(a.motivo).toBe('no-cabe');
    expect(a.texto).toMatch(/\d+ mm/);
  });

  it('apagar el que se repite deja lo que salía de él perdido, y encenderlo lo trae de vuelta', () => {
    const t = montar(true);
    const [antes, plano] = [t.quita(), aTexto(t.modelo.grafo)];
    t.c.apagar('r1', true);
    expect(t.c.estado()!.filas.map((f) => f.estado)).toEqual(['apagado', 'perdido']);
    expect(t.c.estado()!.aviso).toMatchObject({ motivo: 'perdido', encender: { id: 'r1' } });
    t.c.apagar('r1', false);
    expect(t.c.estado()!.filas.map((f) => f.estado)).toEqual(['bien', 'bien']);
    expect(t.quita()).toBeCloseTo(antes, 0);
    expect(t.pasos()).toBe(2);
    t.modelo.deshacer();
    t.modelo.deshacer();
    expect(aTexto(t.modelo.grafo)).toBe(plano);
  });

  it('quitar uno del que sale otro dice cuál; quitar el último sí se puede', () => {
    const t = montar(true);
    const antes = aTexto(t.modelo.grafo);
    t.c.quitar('r1');
    expect(t.c.estado()!.aviso).toMatchObject({ motivo: 'en-uso', texto: expect.stringMatching(/el paso 2/) });
    expect(aTexto(t.modelo.grafo)).toBe(antes);
    t.c.quitar('p2');
    expect(listaDe(t.ver()).map((x) => x.id)).toEqual(['r1']);
    t.modelo.deshacer();
    expect(aTexto(t.modelo.grafo)).toBe(antes);
  });

  it('«Ver hasta» solo mira: ni el plano ni el historial cambian', () => {
    const t = montar(true);
    const [antes, entera] = [aTexto(t.modelo.grafo), volumenMallaMm3(t.ver().malla!)];
    t.c.verHasta(1);
    expect(t.c.estado()).toMatchObject({ hasta: 1, filas: [{ tenue: false }, { tenue: true }] });
    expect(volumenMallaMm3(t.c.aLaVista()!.malla!)).toBeGreaterThan(entera);
    expect(aTexto(t.modelo.grafo)).toBe(antes);
    t.c.elegir('p2');
    expect(t.c.estado()!.hasta).toBe(2);
    t.c.verHasta(null);
    expect(t.c.aLaVista()).toEqual(t.ver());
    expect(t.pasos()).toBe(0);
  });

  it('tocar un agujero en la escena dice de qué paso es', () => {
    const t = montar(true);
    const bajo = (x: number) => t.c.pasoBajo(t.ver(), { origen: [x, 0, 1000], dir: [0, 0, -1] });
    expect(bajo(-150)).toBe('r1');
    expect(bajo(50)).toBe('p2');
    expect(bajo(-100)).toBeNull();
  });

  it('otra pieza empieza de nuevo', () => {
    const t = montar(true);
    t.c.elegir('p2');
    t.c.verHasta(1);
    t.c.mirar(null);
    expect(t.c.estado()).toBeNull();
    t.c.mirar(t.uid);
    expect(t.c.estado()).toMatchObject({ elegido: null, hasta: null });
  });
});

describe('los dibujos a la vista', () => {
  it('se leen una vez por pieza, no en cada cuadro, y al cambiarla se leen de nuevo', () => {
    const t = montar();
    const p = t.ver();
    expect(dibujosALaVista(p)).toEqual(dibujosDe(p));
    expect(dibujosALaVista(p)).toBe(dibujosALaVista(p));
    expect(dibujosALaVista({ ...p, rasgos: undefined })).toEqual([]);
    p.rasgos = undefined;
    expect(dibujosALaVista(p)).toEqual([]);
  });
});

describe('guardar y abrir', () => {
  const existe = (x: string) => cargarCatalogo().obtener(x) !== undefined;
  it('el archivo y el enlace devuelven los mismos pasos y la misma forma, y se siguen cambiando', async () => {
    const t = montar(true);
    const lectura = leerGrafo(aTexto(t.modelo.grafo), existe);
    const e = await crearEnlace(t.modelo.grafo, 'https://ejemplo.test/', existe);
    if (!e.ok || !lectura.ok) throw new Error('no se guardó');
    const l = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
    if (!l.ok) throw new Error(l.motivo);
    for (const g of [lectura.grafo, l.lectura.grafo]) {
      const p = g.piezas.find((x) => x.uid === t.uid)!;
      expect(p.pasos).toEqual(t.ver().pasos);
      expect(p.malla).toEqual(t.ver().malla);
      const r = piezaConLista(p, def('bloque'), listaDe(p));
      expect(r.ok && volumenMallaMm3(r.pieza.malla!)).toBeCloseTo(volumenMallaMm3(p.malla!), 0);
    }
  });
});
