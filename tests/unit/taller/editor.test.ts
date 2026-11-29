import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { candidataEnPunto, candidataEnSuelo, grafoCon, puntosLibres } from '../../../src/editor/candidata';
import { cambiarForma } from '../../../src/editor/forma';
import { girarPieza, sumarGiro } from '../../../src/editor/giro';
import { candidataLibre } from '../../../src/editor/libre';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { masaKg, puntosEnVehiculo } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { desoldar, estaSoldada, evaluarSoldadura, miembrosDe, resumenDe, soldar } from '../../../src/vehiculo/soldadura';

const def = cargarCatalogo().obtener;

/** Dos o más bloques en fila sobre +X, unidos con unión fija. */
function fila(n: number): GrafoVehiculo {
  let g = grafoCon(grafoVacio(), candidataEnSuelo(grafoVacio(), def, 'bloque', new Vector3(0, 0, 0))!);
  for (let i = 1; i < n; i++) {
    const libre = puntosLibres(g, def).find((p) => p.pieza === `b${i}` && p.id === 'x+')!;
    g = grafoCon(g, candidataEnPunto(g, def, 'bloque', libre)!);
  }
  return g;
}

describe('forma: escala, ahusado y densidad de una pieza colocada', () => {
  it('escalar una pieza cambia su masa según la fórmula y los stats lo reflejan', () => {
    const g = fila(1);
    const r = cambiarForma(g, def, 'b1', { escala: [2, 1, 1] });
    expect(r.ok).toBe(true);
    expect(r.recortes).toEqual([]);
    const p = r.grafo.piezas[0]!;
    expect(masaKg(def('bloque')!, p)).toBeCloseTo(0.5 * 2 * 0.5 * 0.5 * 200, 9);
    expect(calcularHoja(r.grafo, def).masa.valor).toBeCloseTo(50, 9);
    // El grafo original no se toca: la vista previa trabaja sobre copias.
    expect(g.piezas[0]!.parametros).toBeUndefined();
  });

  it('la vista previa dice que la masa sube (peor) al escalar y baja (mejor) al ahusar', () => {
    const g = fila(1);
    const mas = diferenciaGrafos(g, cambiarForma(g, def, 'b1', { escala: [2, 2, 2] }).grafo, def).cambios.find((c) => c.clave === 'masa')!;
    expect(mas.sentido).toBe('sube');
    expect(mas.esMejor).toBe(false);
    const menos = diferenciaGrafos(g, cambiarForma(g, def, 'b1', { ahusado: 0.6 }).grafo, def).cambios.find((c) => c.clave === 'masa')!;
    expect(menos.sentido).toBe('baja');
    expect(menos.esMejor).toBe(true);
  });

  it('un valor fuera de rango se recorta al límite y se avisa', () => {
    const r = cambiarForma(fila(1), def, 'b1', { escala: [9, 1, 1], ahusado: 2 });
    expect(r.ok).toBe(true);
    expect(r.parametros!.escala[0]).toBe(4);
    expect(r.parametros!.ahusado).toBe(0.9);
    expect(r.recortes).toHaveLength(2);
  });

  it('las piezas que cuelgan se corren para seguir pegadas', () => {
    const g = fila(3); // b1 – b2 – b3 sobre +X
    const r = cambiarForma(g, def, 'b2', { escala: [3, 1, 1] }); // b2 mide 1,5 m: cada cara se corre 0,5 m
    expect(r.ok).toBe(true);
    const x = (uid: string) => r.grafo.piezas.find((p) => p.uid === uid)!.posicion[0];
    const antes = (uid: string) => g.piezas.find((p) => p.uid === uid)!.posicion[0];
    expect(x('b1')).toBeCloseTo(antes('b1') - 0.5, 6);
    expect(x('b3')).toBeCloseTo(antes('b3') + 0.5, 6);
    expect(x('b2')).toBe(antes('b2'));
    expect(r.desplazadas.sort()).toEqual(['b1', 'b3']);
    expect(r.estiradas).toBe(0);
    // Las uniones siguen coincidiendo: el punto x+ de b2 y el x- de b3.
    const pb2 = puntosEnVehiculo(def('bloque')!, r.grafo.piezas.find((p) => p.uid === 'b2')!).find((p) => p.id === 'x+')!;
    const pb3 = puntosEnVehiculo(def('bloque')!, r.grafo.piezas.find((p) => p.uid === 'b3')!).find((p) => p.id === 'x-')!;
    expect(pb2.posicion.distanceTo(pb3.posicion)).toBeLessThan(1e-3);
  });

  it('una forma que choca con otra pieza se rechaza con su motivo', () => {
    // b1 a +Z de b2 más una pieza suelta cerca: escalar b1 en Z la mete en b3, que no cuelga de ella.
    let g = fila(2);
    const arriba = puntosLibres(g, def).find((p) => p.pieza === 'b1' && p.id === 'y+')!;
    g = grafoCon(g, candidataEnPunto(g, def, 'bloque', arriba)!);
    // Sin uniones que arrastren a b3 (la quitamos del grafo de uniones para que no se corra).
    g.uniones = g.uniones.filter((u) => !(u.a.pieza === 'b3' || u.b.pieza === 'b3'));
    const r = cambiarForma(g, def, 'b1', { escala: [1, 3, 1] });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe('con esa forma choca con otra pieza');
  });

  it('solo las piezas de estructura tienen forma, y una soldada hay que separarla primero', () => {
    let g = fila(2);
    const rueda = candidataEnPunto(g, def, 'rueda', puntosLibres(g, def).find((p) => p.pieza === 'b2' && p.id === 'x+')!)!;
    g = grafoCon(g, rueda);
    const sinForma = cambiarForma(g, def, 'r1', { ahusado: 0.5 });
    expect(sinForma.ok).toBe(false);
    expect(sinForma.motivo).toContain('no tiene forma ajustable');
    const s = soldar(g, def, ['b1', 'b2']);
    expect(s.ok).toBe(true);
    if (s.ok) expect(cambiarForma(s.grafo, def, 'b1', { ahusado: 0.5 }).motivo).toContain('soldada');
  });
});

describe('giro en pasos de 15° en los tres ejes', () => {
  it('suma pasos de 15° y da la vuelta a (−180, 180]', () => {
    expect(sumarGiro([0, 0, 0], 'y', 15)).toEqual([0, 15, 0]);
    expect(sumarGiro([0, 165, 0], 'y', 30)).toEqual([0, -165, 0]);
    expect(sumarGiro([0, 0, 0], 'x', -15)).toEqual([-15, 0, 0]);
    expect(sumarGiro([0, 0, 165], 'z', 15)).toEqual([0, 0, 180]);
  });

  it('una pieza sola gira 45° sobre su centro, en tres pasos, y se puede deshacer', () => {
    const m = new ModeloVehiculo(fila(1));
    for (let i = 0; i < 3; i++) {
      const r = girarPieza(m.vista as GrafoVehiculo, def, 'b1', 'y', 15);
      expect(r.ok).toBe(true);
      if (r.ok) m.aplicarCambio(r.grafo);
    }
    expect(m.vista.piezas[0]!.rotacion).toEqual([0, 45, 0]);
    expect(m.vista.piezas[0]!.posicion).toEqual([0.25, 0.25, 0.25]);
    m.deshacer();
    expect(m.vista.piezas[0]!.rotacion).toEqual([0, 30, 0]);
    m.rehacer();
    expect(m.vista.piezas[0]!.rotacion).toEqual([0, 45, 0]);
  });

  it('una pieza con una unión pivota sobre ella: la unión sigue coincidiendo', () => {
    const g = fila(2); // b2 cuelga de b1
    const r = girarPieza(g, def, 'b2', 'z', 15);
    // Rotar un bloque sobre el punto de la cara lo mete en b1: choca.
    expect(r.ok).toBe(false);
    const libre = girarPieza(g, def, 'b2', 'x', 15); // girar sobre el eje de la unión (X) no la mete en b1
    expect(libre.ok).toBe(true);
    if (libre.ok) {
      const b1 = libre.grafo.piezas.find((p) => p.uid === 'b1')!;
      const b2 = libre.grafo.piezas.find((p) => p.uid === 'b2')!;
      const a = puntosEnVehiculo(def('bloque')!, b1).find((p) => p.id === 'x+')!;
      const b = puntosEnVehiculo(def('bloque')!, b2).find((p) => p.id === 'x-')!;
      expect(a.posicion.distanceTo(b.posicion)).toBeLessThan(1e-3);
      expect(b2.rotacion).toEqual([15, 0, 0]);
    }
  });

  it('una pieza con dos uniones no se gira: se rechaza con el motivo', () => {
    const g = fila(3);
    const r = girarPieza(g, def, 'b2', 'y', 15);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('uniones');
  });

  it('la candidata con giro extra pivota sobre su punto de unión', () => {
    const g = fila(1);
    const punto = puntosLibres(g, def).find((p) => p.id === 'x+')!;
    const c = candidataEnPunto(g, def, 'bloque', punto, [45, 0, 0])!;
    expect(c.pieza.rotacion).toEqual([45, 0, 0]);
    const pt = puntosEnVehiculo(def('bloque')!, c.pieza).find((p) => p.id === 'x-')!;
    expect(pt.posicion.distanceTo(punto.posicion)).toBeLessThan(1e-3);
    // Sin giro extra, igual que antes.
    expect(candidataEnPunto(g, def, 'bloque', punto)!.pieza.rotacion).toEqual([0, 0, 0]);
  });
});

describe('colocar libre (free placement)', () => {
  it('el primer bloque va donde apunta el cursor, sin grilla, y queda en el suelo', () => {
    const c = candidataLibre(grafoVacio(), def, 'bloque', [0, 0, 0], null, new Vector3(0.123, 0, -0.377))!;
    expect(c.valida).toBe(true);
    expect(c.pieza.enGrilla).toBe(false);
    expect(c.pieza.posicion).toEqual([0.123, 0.25, -0.377]);
  });

  it('una pieza girada 45° se apoya en el suelo sin meterse bajo él', () => {
    const c = candidataLibre(grafoVacio(), def, 'bloque', [0, 45, 45], null, new Vector3(0, 0, 0))!;
    expect(c.valida).toBe(true);
    expect(c.pieza.posicion[1]).toBeGreaterThan(0.25);
  });

  it('pegada a una cara del vehículo, a media celda de la grilla, toca un punto de unión y crea la unión', () => {
    const g = fila(1);
    const b = g.piezas[0]!;
    // Cursor sobre la cara +X de b1, un poco hacia arriba de su centro.
    const imp = { pieza: 'b1', punto: new Vector3(b.posicion[0] + 0.25, b.posicion[1] + 0.07, b.posicion[2]), normal: new Vector3(1, 0, 0) };
    const c = candidataLibre(g, def, 'bloque', [0, 0, 0], imp, null)!;
    expect(c.valida).toBe(true);
    expect(c.pieza.enGrilla).toBe(false);
    expect(c.pieza.posicion[1]).toBeCloseTo(b.posicion[1] + 0.07, 3);
    expect(c.uniones).toHaveLength(1);
    expect(c.uniones[0]!.a).toEqual({ pieza: 'b1', punto: 'x+' });
  });

  it('el fantasma sale rojo si no toca un punto de unión', () => {
    const g = fila(1);
    const b = g.piezas[0]!;
    // Un bloque girado 45° apoyado en su arista, a 0,1 m del centro de la cara de arriba: el punto de unión queda debajo.
    const imp = { pieza: 'b1', punto: new Vector3(b.posicion[0] + 0.1, b.posicion[1] + 0.25, b.posicion[2]), normal: new Vector3(0, 1, 0) };
    const c = candidataLibre(g, def, 'bloque', [0, 0, 45], imp, null)!;
    expect(c.valida).toBe(false);
    expect(c.motivo).toBe('no toca ningún punto de unión del vehículo');
  });

  it('el fantasma sale rojo si choca con otra pieza', () => {
    let g = fila(2);
    // Un bloque sobre b2; otro apoyado sobre b1 corrido hacia b2 se mete en él.
    g = grafoCon(g, candidataEnPunto(g, def, 'bloque', puntosLibres(g, def).find((p) => p.pieza === 'b2' && p.id === 'y+')!)!);
    const b = g.piezas[0]!;
    const imp = { pieza: 'b1', punto: new Vector3(b.posicion[0] + 0.2, b.posicion[1] + 0.25, b.posicion[2]), normal: new Vector3(0, 1, 0) };
    const c = candidataLibre(g, def, 'bloque', [0, 0, 0], imp, null)!;
    expect(c.valida).toBe(false);
    expect(c.motivo).toBe('choca con otra pieza');
  });
});

describe('soldar (weld / compound merge)', () => {
  it('suelda piezas unidas fijas en un grupo; la masa es la suma y el grafo original no cambia', () => {
    const g = fila(3);
    const r = soldar(g, def, ['b1', 'b2']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.piezas).toEqual(['b1', 'b2']);
    expect(estaSoldada(r.grafo, 'b1')).toBe(true);
    expect(estaSoldada(r.grafo, 'b3')).toBe(false);
    expect(miembrosDe(r.grafo, 'b2').sort()).toEqual(['b1', 'b2']);
    expect(estaSoldada(g, 'b1')).toBe(false);
    expect(calcularHoja(r.grafo, def).masa.valor).toBeCloseTo(calcularHoja(g, def).masa.valor!, 9);
    expect(resumenDe(r.grafo, def, ['b1', 'b2']).masaKg).toBeCloseTo(50, 9);
    // Las uniones fijas se conservan: la física sigue armando un solo cuerpo.
    expect(r.grafo.uniones).toEqual(g.uniones);
  });

  it('soldar una pieza ya soldada suma todo su grupo', () => {
    const g = fila(3);
    const a = soldar(g, def, ['b1', 'b2']);
    if (!a.ok) throw new Error('no soldó');
    const b = soldar(a.grafo, def, ['b2', 'b3']);
    expect(b.ok && b.piezas.sort()).toEqual(['b1', 'b2', 'b3']);
  });

  it('rechaza con su motivo: una sola pieza, piezas sin unir, ruedas', () => {
    const g = fila(2);
    expect(evaluarSoldadura(g, def, ['b1'])).toEqual({ ok: false, motivo: 'elige dos o más piezas de estructura' });
    const suelta = { ...g, uniones: [] };
    const sinUnion = evaluarSoldadura(suelta, def, ['b1', 'b2']);
    expect(sinUnion.ok).toBe(false);
    const conRueda = grafoCon(g, candidataEnPunto(g, def, 'rueda', puntosLibres(g, def).find((p) => p.pieza === 'b2' && p.id === 'x+')!)!);
    const r = evaluarSoldadura(conRueda, def, ['b2', 'r1']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('no es de estructura');
  });

  it('el grupo gira entero alrededor de su centro y se separa con desoldar', () => {
    const s = soldar(fila(2), def, ['b1', 'b2']);
    if (!s.ok) throw new Error('no soldó');
    const r = girarPieza(s.grafo, def, 'b1', 'y', 90);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [b1, b2] = ['b1', 'b2'].map((u) => r.grafo.piezas.find((p) => p.uid === u)!);
    expect(b1!.rotacion).toEqual([0, 90, 0]);
    expect(b2!.rotacion).toEqual([0, 90, 0]);
    // Siguen pegadas entre sí: giraron como una sola.
    expect(new Vector3(...b1!.posicion).distanceTo(new Vector3(...b2!.posicion))).toBeCloseTo(0.5, 3);
    const d = desoldar(r.grafo, 'b1');
    expect(d.ok && estaSoldada(d.grafo, 'b1')).toBe(false);
  });

  it('deshacer y rehacer cubren forma, giro y soldadura', () => {
    const m = new ModeloVehiculo(fila(2));
    const f = cambiarForma(m.grafo, def, 'b1', { ahusado: 0.5 });
    m.aplicarCambio(f.grafo);
    const s = soldar(m.grafo, def, ['b1', 'b2']);
    if (!s.ok) throw new Error('no soldó');
    m.aplicarCambio(s.grafo);
    const gi = girarPieza(m.grafo, def, 'b1', 'y', 15);
    if (!gi.ok) throw new Error('no giró');
    m.aplicarCambio(gi.grafo);
    expect(estaSoldada(m.vista as GrafoVehiculo, 'b1')).toBe(true);
    m.deshacer();
    expect(m.vista.piezas[0]!.rotacion).toEqual([0, 0, 0]);
    m.deshacer();
    expect(estaSoldada(m.vista as GrafoVehiculo, 'b1')).toBe(false);
    expect(m.vista.piezas[0]!.parametros!.ahusado).toBe(0.5);
    m.deshacer();
    expect(m.vista.piezas[0]!.parametros).toBeUndefined();
    m.rehacer();
    m.rehacer();
    m.rehacer();
    expect(m.vista.piezas[0]!.rotacion).toEqual([0, 15, 0]);
    expect(estaSoldada(m.vista as GrafoVehiculo, 'b1')).toBe(true);
  });
});
