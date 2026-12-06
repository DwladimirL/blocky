// BL-T10-TECNICO: la lógica del modo técnico (D-91, `ModoTecnico.md`): leer y escribir posición en mm, giro en 0,1° y tamaño en mm de una pieza, lo unido y
// varias; acotado con su motivo, coma decimal y un solo paso de deshacer.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Seleccion } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import {
  calcularTecnico,
  comprobarCampo,
  conCampo,
  EditorTecnico,
  leerCampo,
  leerTecnico,
  placaCambio,
  textoDeCampo,
  textoNumero,
} from '../../../src/editor/modo-tecnico';
import { centroDe } from '../../../src/editor/grupo';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const pieza = (u: string): Seleccion => ({ tipo: 'pieza', pieza: u });
const p = (g: GrafoVehiculo, u: string) => g.piezas.find((x) => x.uid === u)!;
const cerca = (a: number, b: number, tol: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('leer lo elegido', () => {
  it('una pieza: centro en mm, giro en décimas y tamaño si se estira', () => {
    const b = leerTecnico(CARRO_EJEMPLO, def, pieza('b1'))!;
    expect(b.tipo).toBe('pieza');
    expect(b.valores.posicionMm).toEqual([250, 250, 500]);
    expect(b.valores.giroDecimas).toEqual([0, 0, 0]);
    expect(b.valores.tamanoMm).toEqual([500, 500, 500]);
    expect(b.rangoTamanoMm![0].every((x) => x >= 10)).toBe(true);
  });
  it('una rueda no tiene fila Tamaño y dice por qué (T6)', () => {
    const r = leerTecnico(CARRO_EJEMPLO, def, pieza('r1'))!;
    expect(r.valores.tamanoMm).toBeUndefined();
    expect(r.sinTamano).toMatch(/no se estira/);
    expect(r.valores.giroDecimas).toEqual([0, 1800, 0]);
  });
  it('lo unido y varias: centro de su caja y escala 100 %', () => {
    const v = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'varias', piezas: ['m1', 'e1'] })!;
    const c = centroDe(CARRO_EJEMPLO, def, ['m1', 'e1']);
    expect(v.tipo).toBe('varias');
    expect(v.valores.posicionMm).toEqual([Math.round(c.x * 1000), Math.round(c.y * 1000), Math.round(c.z * 1000)]);
    expect(v.valores.escalaPct).toBe(100);
    const g = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'grupo', ancla: 'm1', piezas: ['m1', 'b4'] })!;
    expect(g.tipo).toBe('grupo');
    expect(g.nombre).toMatch(/Lo unido/);
  });
  it('nada o un punto: no hay hoja (T7)', () => {
    expect(leerTecnico(CARRO_EJEMPLO, def, { tipo: 'nada' })).toBeNull();
  });
});

describe('escribir valores en una pieza', () => {
  it('posición al milímetro: la rueda va a X = 812 mm (±1 mm)', () => {
    const l = leerTecnico(CARRO_EJEMPLO, def, pieza('r1'))!;
    const r = calcularTecnico(CARRO_EJEMPLO, def, pieza('r1'), conCampo(l.valores, 'posicionX', 812));
    expect(r.ok).toBe(true);
    cerca(p(r.grafo, 'r1').posicion[0] * 1000, 812, 1);
    expect(p(r.grafo, 'r1').posicion.slice(1)).toEqual([0.25, 0.5]);
    expect(r.cambios).toEqual(['X: 625 → 812 mm']);
  });
  it('giro a la décima: 7,5° en X (±0,1°)', () => {
    const l = leerTecnico(CARRO_EJEMPLO, def, pieza('r1'))!;
    const r = calcularTecnico(CARRO_EJEMPLO, def, pieza('r1'), conCampo(l.valores, 'giroX', 7.5));
    expect(r.ok).toBe(true);
    cerca(p(r.grafo, 'r1').rotacion[0], 7.5, 0.1);
    expect(leerTecnico(r.grafo, def, pieza('r1'))!.valores.giroDecimas[0]).toBe(75);
  });
  it('posición y giro a la vez: la posición escrita queda exacta aunque el giro corra la pieza', () => {
    const l = leerTecnico(CARRO_EJEMPLO, def, pieza('r1'))!;
    const v = conCampo(conCampo(l.valores, 'posicionX', 812), 'giroX', 7.5);
    const r = calcularTecnico(CARRO_EJEMPLO, def, pieza('r1'), v);
    expect(r.ok).toBe(true);
    const lr = leerTecnico(r.grafo, def, pieza('r1'))!;
    expect(lr.valores.posicionMm).toEqual([812, 250, 500]);
    expect(lr.valores.giroDecimas[0]).toBe(75);
  });
  it('tamaño al milímetro con el centro quieto', () => {
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [{ uid: 'b9', tipo: 'bloque', posicion: [0, 3, 0], rotacion: [0, 0, 0], enGrilla: false }], uniones: [], cables: [], controles: [] };
    const l = leerTecnico(g, def, pieza('b9'))!;
    const r = calcularTecnico(g, def, pieza('b9'), conCampo(l.valores, 'tamanoZ', 1250));
    expect(r.ok).toBe(true);
    const lr = leerTecnico(r.grafo, def, pieza('b9'))!;
    cerca(lr.valores.tamanoMm![2], 1250, 1);
    expect(lr.valores.posicionMm).toEqual([0, 3000, 0]);
  });
  it('lo que choca no se aplica y dice por qué', () => {
    const l = leerTecnico(CARRO_EJEMPLO, def, pieza('r1'))!;
    const r = calcularTecnico(CARRO_EJEMPLO, def, pieza('r1'), conCampo(l.valores, 'posicionX', 250));
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/choca/);
    expect(r.grafo).toBe(CARRO_EJEMPLO);
  });
});

describe('escribir valores en lo unido y varias', () => {
  const sel: Seleccion = { tipo: 'varias', piezas: ['m1', 'e1'] };
  it('el centro del conjunto va al milímetro y todas se mueven igual', () => {
    const l = leerTecnico(CARRO_EJEMPLO, def, sel)!;
    const r = calcularTecnico(CARRO_EJEMPLO, def, sel, conCampo(l.valores, 'posicionY', 1650));
    expect(r.ok).toBe(true);
    const lr = leerTecnico(r.grafo, def, sel)!;
    cerca(lr.valores.posicionMm[1], 1650, 1);
    cerca(p(r.grafo, 'm1').posicion[1] - p(CARRO_EJEMPLO, 'm1').posicion[1], 1, 0.001);
    cerca(p(r.grafo, 'e1').posicion[1] - p(CARRO_EJEMPLO, 'e1').posicion[1], 1, 0.001);
  });
  it('el giro del conjunto a la décima, alrededor de su centro (lo unido sigue el ancla)', () => {
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [
      { uid: 'b8', tipo: 'bloque', posicion: [0, 3, 0], rotacion: [0, 0, 0], enGrilla: false },
      { uid: 'b9', tipo: 'bloque', posicion: [0, 3, 0.5], rotacion: [0, 0, 0], enGrilla: false },
    ], uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b8', punto: 'z+' }, b: { pieza: 'b9', punto: 'z-' } }], cables: [], controles: [] };
    const s: Seleccion = { tipo: 'grupo', ancla: 'b8', piezas: ['b8', 'b9'] };
    const l = leerTecnico(g, def, s)!;
    const r = calcularTecnico(g, def, s, conCampo(l.valores, 'giroY', 22.5));
    expect(r.ok).toBe(true);
    const lr = leerTecnico(r.grafo, def, s)!;
    expect(lr.valores.giroDecimas[1]).toBe(225);
    cerca(p(r.grafo, 'b9').rotacion[1], 22.5, 0.1);
    for (let i = 0; i < 3; i++) cerca(lr.valores.posicionMm[i]!, l.valores.posicionMm[i]!, 1);
    expect(r.grafo.uniones.some((u) => u.a.pieza === 'b8' && u.b.pieza === 'b9')).toBe(true);
  });
  it('la escala en % es relativa y vuelve a leer 100 %', () => {
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [{ uid: 'b8', tipo: 'bloque', posicion: [0, 3, 0], rotacion: [0, 0, 0], enGrilla: false }, { uid: 'b9', tipo: 'bloque', posicion: [0, 3, 0.5], rotacion: [0, 0, 0], enGrilla: false }], uniones: [], cables: [], controles: [] };
    const s: Seleccion = { tipo: 'varias', piezas: ['b8', 'b9'] };
    const l = leerTecnico(g, def, s)!;
    const r = calcularTecnico(g, def, s, { ...l.valores, escalaPct: 150 });
    expect(r.ok).toBe(true);
    expect(leerTecnico(r.grafo, def, s)!.valores.escalaPct).toBe(100);
    cerca(p(r.grafo, 'b9').posicion[2] - p(r.grafo, 'b8').posicion[2], 0.75, 0.001);
  });
});

describe('acotado y escritura', () => {
  const l = leerTecnico(CARRO_EJEMPLO, def, pieza('b1'))!;
  it('coma o punto decimal, miles con espacio y el menos tipográfico', () => {
    expect(leerCampo('giroY', '7,5')).toBe(7.5);
    expect(leerCampo('giroY', '7.5')).toBe(7.5);
    expect(leerCampo('giroY', '7,54')).toBe(7.5);
    expect(leerCampo('posicionX', '1 250')).toBe(1250);
    expect(leerCampo('posicionX', '−250')).toBe(-250);
    expect(leerCampo('posicionX', '812,4')).toBe(812);
    expect(leerCampo('posicionX', '')).toBeNull();
    expect(leerCampo('posicionX', 'abc')).toBeNull();
    expect(leerCampo('posicionX', '-')).toBeNull();
  });
  it('fuera del taller no se aplica: dice el máximo y qué valor se queda (T5)', () => {
    const k = comprobarCampo(l, 'posicionX', 12000);
    expect(k.ok).toBe(false);
    expect(!k.ok && k.texto).toBe('X: 12 000 mm está fuera del taller. El máximo es ±10 000 mm desde el centro. Se queda 250 mm.');
    expect(calcularTecnico(CARRO_EJEMPLO, def, pieza('b1'), conCampo(l.valores, 'posicionX', 12000)).ok).toBe(false);
  });
  it('el tamaño fuera de los rangos de la pieza no se aplica', () => {
    const k = comprobarCampo(l, 'tamanoX', 5);
    expect(k.ok).toBe(false);
    expect(!k.ok && k.texto).toMatch(/Tamaño X: 5 mm no cabe/);
  });
  it('un giro de más de 180° se lleva a su forma corta y lo dice', () => {
    const k = comprobarCampo(l, 'giroY', 370);
    expect(k).toEqual({ ok: true, valor: 10, aviso: 'Giro Y: 370,0° es lo mismo que 10,0° (de −180,0 a 180,0°).' });
  });
  it('la escala fuera de 50–200 % no se aplica', () => {
    const v = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'varias', piezas: ['m1', 'e1'] })!;
    expect(comprobarCampo(v, 'escala', 300).ok).toBe(false);
    expect(comprobarCampo(v, 'escala', 150)).toEqual({ ok: true, valor: 150 });
  });
  it('textos: miles con espacio fino, coma, menos tipográfico y la placa del gizmo', () => {
    expect(textoNumero(-1250)).toBe('−1 250');
    expect(textoNumero(7.5, 1)).toBe('7,5');
    expect(textoNumero(-0.04, 1)).toBe('0,0');
    expect(textoDeCampo(l.valores, 'giroX')).toBe('0,0');
    expect(placaCambio('posicionZ', 1000, 1250)).toBe('Z: 1 000 → 1 250 mm');
    expect(placaCambio('giroY', 15, 22.5)).toBe('Giro Y: 15,0 → 22,5°');
  });
});

describe('un paso de deshacer', () => {
  it('aplicar posición y giro juntos es un solo paso; deshacer lo devuelve entero', () => {
    const modelo = new ModeloVehiculo(CARRO_EJEMPLO);
    const sel = { seleccion: pieza('r1') };
    const ed = new EditorTecnico(modelo, def, sel);
    const l = ed.lectura()!;
    const previa = ed.previa(conCampo(conCampo(l.valores, 'posicionX', 812), 'giroX', 7.5));
    expect(previa.ok).toBe(true);
    expect(p(modelo.grafo, 'r1').posicion[0]).toBe(0.625);
    const r = ed.aplicar(conCampo(conCampo(l.valores, 'posicionX', 812), 'giroX', 7.5));
    expect(r.ok).toBe(true);
    expect(ed.lectura()!.valores.posicionMm[0]).toBe(812);
    expect(ed.lectura()!.valores.giroDecimas[0]).toBe(75);
    modelo.deshacer();
    expect(modelo.grafo).toEqual(CARRO_EJEMPLO);
    expect(modelo.puedeDeshacer()).toBe(false);
  });
  it('sin cambios no deja paso de deshacer; lo que no vale tampoco', () => {
    const modelo = new ModeloVehiculo(CARRO_EJEMPLO);
    const ed = new EditorTecnico(modelo, def, { seleccion: pieza('b1') });
    expect(ed.aplicar(ed.lectura()!.valores).ok).toBe(true);
    expect(ed.aplicar(conCampo(ed.lectura()!.valores, 'posicionX', 12000)).ok).toBe(false);
    expect(modelo.puedeDeshacer()).toBe(false);
  });
});
