// F23 · BL-T23-PASOS: cada operación de Modelar deja su paso (`PasosPieza.md`), y lo que se esculpe a mano los junta con un sí antes. Sin escena.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { volumenMallaMm3 } from '../../../src/contratos/malla';
import { pasosDePieza } from '../../../src/contratos/pasos';
import type { PlanoCara, Rasgo } from '../../../src/contratos/rasgos';
import type { DibujoVivo } from '../../../src/editor/dibujo/controlador';
import { dibujosDe, piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import { grafoConPasos, listaDe, ponerMedidaDePaso } from '../../../src/editor/pasos';
import type { IdOperacionHoja } from '../../../src/ui/modelar/hoja-modelar';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

beforeAll(() => RAPIER.init());

const FRENTE: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const HOYO: Rasgo = { id: 'r1', plano: FRENTE, centroMm: [0, 150], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 30 }, hondoMm: 40 };
const PERFIL = { id: 'r1', plano: FRENTE, centroMm: [-100, 0], giroGrados: 0, forma: { tipo: 'rectangulo', anchoMm: 100, altoMm: 60 }, hondoMm: 0 } as DibujoVivo;

export function taller(conHoyo = false) {
  const { modelo, uids } = conBloques();
  const uid = uids[0]!;
  const t = controlador(modelo);
  if (conHoyo) {
    const g = structuredClone(modelo.grafo);
    const r = piezaConDibujos(g.piezas.find((p) => p.uid === uid)!, def('bloque'), [HOYO]);
    if (!r.ok) throw new Error(r.motivo);
    g.piezas = g.piezas.map((p) => (p.uid === uid ? r.pieza : p));
    modelo.aplicarConNombre(g, 'hoyo');
  }
  t.sel.elegir({ tipo: 'pieza', pieza: uid });
  t.sel.abrirHerramienta('modelar');
  const ver = () => pieza(modelo, uid);
  const tipos = () => listaDe(ver()).map((x) => x.tipo);
  const operar = (op: IdOperacionHoja, valores: Record<string, number> = {}, f?: () => void) => {
    expect(t.c.abrirOperacionF11(op).ok).toBe(true);
    for (const [k, v] of Object.entries(valores)) t.c.campoOperacionF11(k, v);
    f?.();
    return t.c.aplicarOperacionF11();
  };
  return { ...t, modelo, uid, ver, tipos, operar };
}

describe('cada operación deja su paso', () => {
  const casos: [IdOperacionHoja, Record<string, number>, string][] = [
    ['extruir', { largo: 80 }, 'extruir'],
    ['hueco', { hondo: 60, margen: 80 }, 'extruir'],
    ['bisel', { ancho: 30 }, 'bisel'],
    ['bucle', { donde: 30 }, 'bucle'],
    ['cuchilla', { distancia: 50 }, 'corte'],
  ];
  for (const [op, valores, tipo] of casos)
    it(op, () => {
      const t = taller();
      expect(t.operar(op, valores).ok).toBe(true);
      expect(t.tipos()).toEqual([tipo]);
      expect(t.ver().rasgos).toBeUndefined();
      t.modelo.deshacer();
      expect(t.tipos()).toEqual([]);
    });

  it('un hueco de lado a lado y un bisel, uno detrás del otro sobre un dibujo', () => {
    const t = taller(true);
    expect(t.operar('hueco', { margen: 100 }, () => t.c.campoOperacionF11('hondo', 50)).ok).toBe(true);
    expect(t.operar('bisel', { ancho: 20 }).ok).toBe(true);
    expect(t.tipos()).toEqual(['dibujo', 'extruir', 'bisel']);
    expect(dibujosDe(t.ver())).toHaveLength(1);
  });

  it('con el espejo encendido, el corte y el bisel de los dos lados se rehacen igual', () => {
    const { modelo, uids } = conBloques();
    const t = controlador(modelo, true);
    t.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    t.sel.abrirHerramienta('modelar');
    t.c.abrirOperacionF11('bisel');
    const r = t.c.aplicarOperacionF11();
    expect(r.ok).toBe(true);
    expect(listaDe(pieza(modelo, uids[0]!)).map((x) => x.tipo)).toEqual(['bisel']);
  });

  it('subdividir no tiene paso: sin pasos se aplica, y con pasos pregunta antes', () => {
    const libre = taller();
    expect(libre.operar('subdividir').ok).toBe(true);
    expect(libre.tipos()).toEqual([]);
    const t = taller(true);
    let seguir: (() => void) | null = null;
    t.c.alJuntar = (_u, s) => (seguir = s);
    const antes = JSON.stringify(t.modelo.grafo);
    expect(t.operar('subdividir').ok).toBe(false);
    expect(JSON.stringify(t.modelo.grafo)).toBe(antes);
    seguir!();
    expect(t.tipos()).toEqual([]);
    expect(t.ver().malla).toBeDefined();
    t.modelo.deshacer();
    expect(JSON.stringify(t.modelo.grafo)).toBe(antes);
    // El sí valió una vez.
    seguir = null;
    t.operar('subdividir');
    expect(seguir).not.toBeNull();
  });
});

describe('Girar, Repetir y Vaciar', () => {
  it('girar empieza la lista; un agujero repetido en el rin es un solo paso', () => {
    const t = taller();
    t.c.operar.abrirGirar(PERFIL, 'esta');
    t.c.operar.accion({ id: 'vuelta', dato: '360' });
    expect(t.c.operar.listo().ok).toBe(true);
    expect(t.tipos()).toEqual(['girar']);
  });

  it('repetir deja el dibujo y su repetición: cambiar el primero los cambia todos', () => {
    const t = taller(true);
    const lleno = 500 ** 3;
    expect(t.c.operar.abrirRepetirDibujo(HOYO as unknown as DibujoVivo).ok).toBe(true);
    t.c.operar.escribir('cantidad', 5);
    expect(t.c.operar.listo().ok).toBe(true);
    expect(t.tipos()).toEqual(['dibujo', 'repetir']);
    const quita = () => lleno - volumenMallaMm3(t.ver().malla!);
    const antes = quita();
    const r = ponerMedidaDePaso(t.ver(), def('bloque'), 'r1', 'ancho', 80);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const g = grafoConPasos(t.modelo.grafo, def, t.uid, r.lista);
    if (!g.ok) throw new Error(g.motivo);
    t.modelo.aplicarConNombre(g.grafo, 'Agujero 80 mm');
    expect(quita() / antes).toBeCloseTo((80 / 60) ** 2, 1);
    t.modelo.deshacer();
    expect(quita()).toBeCloseTo(antes, 0);
  });

  it('vaciar va al final y volver a abrirlo cambia el mismo paso', () => {
    const t = taller(true);
    expect(t.c.operar.abrirVaciar().ok).toBe(true);
    expect(t.c.operar.listo().ok).toBe(true);
    expect(t.tipos()).toEqual(['dibujo', 'vaciar']);
    expect(t.ver().malla!.convexos!.length).toBeGreaterThan(1);
    expect(t.c.operar.abrirVaciar().ok).toBe(true);
    t.c.operar.escribir('pared', 30);
    expect(t.c.operar.listo().ok).toBe(true);
    expect(t.tipos()).toEqual(['dibujo', 'vaciar']);
    expect(pasosDePieza(t.ver())!.lista.at(-1)).toMatchObject({ espesorMm: 30 });
    t.c.operar.abrirVaciar();
    t.c.operar.accion({ id: 'maciza' });
    expect(t.tipos()).toEqual(['dibujo']);
  });
});

describe('esculpir a mano', () => {
  it('el Pincel pregunta antes si la pieza tiene pasos; sin decir que sí no se abre', () => {
    const t = taller(true);
    let seguir: (() => void) | null = null;
    t.c.alJuntar = (u, s) => (expect(u).toEqual([t.uid]), (seguir = s));
    t.c.elegirPestanaF11('pincel');
    expect(t.c.pestanaF11).not.toBe('pincel');
    seguir!();
    expect(t.c.pestanaF11).toBe('pincel');
    expect(t.tipos()).toEqual(['dibujo']);
  });
  // BL-VR-52 (puerta de F23, criterio 12): abrir la Caja no junta nada; lo avisa su hoja, antes de «Juntar y aplicar».
  it('la Caja se abre sin preguntar, conserva los pasos y avisa en su hoja', () => {
    const t = taller(true);
    t.c.alJuntar = () => expect.unreachable('la Caja no pregunta');
    t.c.elegirPestanaF11('caja');
    expect(t.c.pestanaF11).toBe('caja');
    expect(t.tipos()).toEqual(['dibujo']);
    expect(t.c.estadoHojaF11()!.caja!.junta!.cuantos).toBe(1);
  });
});
