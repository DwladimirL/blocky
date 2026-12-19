// F11 · BL-T11-PINCELES, criterio 17 (D-100, D-92): el trazo en el editor. Cada trazo es un paso de deshacer; al soltar se valida y, si queda cruzado, el
// trazo entero se deshace con aviso; los convexos se piden una vez; con el espejo, la gemela recibe el trazo reflejado o, si la pieza cruza X = 0, ella misma.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AVISO_PASO_A_MALLA } from '../../../src/catalogo/malla';
import { MOTIVO_SIN_SUBDIVIDIR } from '../../../src/catalogo/malla/deformar/pinceles';
import type { MallaPieza, OperacionSubdividir, VerticeMm } from '../../../src/contratos/malla';
import { triangulosDeMalla, validarMalla, VERSION_MALLA } from '../../../src/contratos/malla';
import type { Vec3 } from '../../../src/contratos/comunes';
import {
  afinarPieza,
  empezarTrazo,
  lecturaTrazo,
  localAVehiculoMm,
  mallasEnTrazo,
  moverTrazo,
  pincelOfreceAfinar,
  reflejarSobreEnPieza,
  soltarTrazo,
  SUBDIVIDIR_PINCEL,
  vehiculoALocalMm,
} from '../../../src/editor/malla/pinceles';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { mallaConConvexos } from '../../../src/vehiculo/colliders-malla';
import { ajuste, ARRIBA, cajaFina, DEF, grafoCon, piezaConMalla } from './comun';

beforeAll(async () => {
  await RAPIER.init();
});

const CAJA = cajaFina();
const trazo = (n = 10, sobre = ARRIBA) => Array.from({ length: n }, () => sobre);

describe('un trazo, un paso de deshacer', () => {
  it('empezar → mover → soltar cambia la malla en el grafo devuelto, no en el de entrada; deshacer vuelve la de antes', () => {
    const g = grafoCon(piezaConMalla('a', CAJA, { posicion: [1, 0.25, 0] }));
    const modelo = new ModeloVehiculo(structuredClone(g));
    const e0 = empezarTrazo(modelo.grafo, DEF, 'a', ajuste(), 3);
    expect(e0.ok).toBe(true);
    if (!e0.ok) return;
    let e = e0.estado;
    for (const s of trazo()) e = moverTrazo(e, s);
    expect(mallasEnTrazo(e).get('a')!.vertices).not.toEqual(CAJA.vertices);
    const r = soltarTrazo(modelo.grafo, DEF, e);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cambio).toBe(true);
    expect(r.lectura).toBe('Trazo 3 · Empujar · 100 mm · 40 %');
    expect(modelo.grafo.piezas[0]!.malla!.vertices).toEqual(CAJA.vertices);
    modelo.aplicarCambio(r.grafo);
    const nueva = modelo.grafo.piezas[0]!.malla!;
    expect(nueva.vertices).not.toEqual(CAJA.vertices);
    expect(validarMalla(nueva).ok).toBe(true);
    expect(r.masas[0]!.despuesKg!).toBeLessThan(r.masas[0]!.antesKg!);
    modelo.deshacer();
    expect(modelo.grafo.piezas[0]!.malla!.vertices).toEqual(CAJA.vertices);
    expect(modelo.puedeDeshacer()).toBe(false);
  });
  it('un trazo que no movió nada no pide paso de deshacer', () => {
    const g = grafoCon(piezaConMalla('a', CAJA));
    const e = empezarTrazo(g, DEF, 'a', ajuste({ fuerza: 0 }));
    if (!e.ok) throw new Error(e.motivo);
    const r = soltarTrazo(g, DEF, moverTrazo(e.estado, ARRIBA));
    expect(r).toMatchObject({ ok: true, cambio: false });
    expect(r.grafo).toBe(g);
  });
  it('un trazo que deja caras cruzadas se deshace entero con el aviso de BL-P9; el grafo queda igual', () => {
    const g = grafoCon(piezaConMalla('a', CAJA));
    const e = empezarTrazo(g, DEF, 'a', ajuste({ fuerza: 1, radioMm: 60 }), 4);
    if (!e.ok) throw new Error(e.motivo);
    let est = e.estado;
    // Hunde el centro de arriba hasta atravesar la cara de abajo (400 mm de caja): el pincel sigue la superficie (quien llama lo pone sobre la huella).
    const centro = CAJA.vertices.find((v) => v.p[0] === 0 && v.p[1] === 200 && v.p[2] === 0)!.id;
    for (let i = 0; i < 200; i++) {
      const p = mallasEnTrazo(est).get('a')!.vertices.find((v) => v.id === centro)!.p;
      est = moverTrazo(est, { puntoMm: [p[0] + 17, p[1], p[2] + 9], normal: [0, 1, 0] });
    }
    expect(Math.min(...mallasEnTrazo(est).get('a')!.vertices.map((v) => v.p[1]))).toBeLessThan(-200);
    const r = soltarTrazo(g, DEF, est);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.grafo).toBe(g);
    expect(r.aviso).toBe('Se deshizo el trazo 4: dejaba caras cruzadas. Pasa más suave (menos fuerza) o usa «Afinar» antes.');
    expect(r.lectura).toBe('Trazo 4 deshecho · caras cruzadas');
  });
  it('una pieza sin malla pasa a malla con el trazo (aviso una vez); una rueda no se pinta', () => {
    const g = grafoCon({ uid: 'b', tipo: 'bloque', posicion: [1, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
    const e = empezarTrazo(g, DEF, 'b', ajuste({ tipo: 'tirar', radioMm: 200, fuerza: 1 }));
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.objetivos[0]!.pasoAMalla).toBe(true);
    expect(e.estado.avisos).toEqual([AVISO_PASO_A_MALLA]);
    const r = soltarTrazo(g, DEF, moverTrazo(e.estado, { puntoMm: [250, 250, 250], normal: [1, 1, 1] }));
    expect(r.ok && r.cambio && r.avisos).toEqual([AVISO_PASO_A_MALLA]);
    const gr = grafoCon({ uid: 'r', tipo: 'rueda', posicion: [1, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
    expect(empezarTrazo(gr, DEF, 'r', ajuste()).ok).toBe(false);
    expect(empezarTrazo(gr, DEF, 'no-esta', ajuste()).ok).toBe(false);
    expect(empezarTrazo(g, DEF, 'b', ajuste({ radioMm: 0 })).ok).toBe(false);
  });
  it('lectura con cada pincel', () => {
    expect(lecturaTrazo(1, ajuste({ tipo: 'aplanar', radioMm: 90, fuerza: 0.4 }))).toBe('Trazo 1 · Aplanar · 90 mm · 40 %');
  });
});

describe('convexos una vez por trazo', () => {
  it('soltar pide los convexos una sola vez, también con la gemela (misma forma, los reusa)', () => {
    const a = piezaConMalla('a', CAJA, { posicion: [1, 0.25, 0], gemela: 'b' });
    const b = piezaConMalla('b', CAJA, { posicion: [-1, 0.25, 0], gemela: 'a', espejada: true });
    const g = grafoCon(a, b);
    const e = empezarTrazo(g, DEF, 'a', ajuste({ espejo: true }));
    if (!e.ok) throw new Error(e.motivo);
    let est = e.estado;
    for (const s of trazo()) est = moverTrazo(est, s);
    const espia = vi.fn((m: MallaPieza) => ({ ...m, convexos: [m.vertices.slice(0, 4).map((v) => v.p)] }));
    const r = soltarTrazo(g, DEF, est, { conConvexos: espia });
    expect(espia).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const p of r.grafo.piezas) expect(p.malla!.convexos).toHaveLength(1);
  });
  it('con los convexos de verdad (VHACD de Rapier): la malla soltada los lleva', () => {
    const g = grafoCon(piezaConMalla('a', CAJA));
    const e = empezarTrazo(g, DEF, 'a', ajuste({ fuerza: 0.8 }));
    if (!e.ok) throw new Error(e.motivo);
    let est = e.estado;
    for (const s of trazo(15)) est = moverTrazo(est, s);
    const r = soltarTrazo(g, DEF, est, { conConvexos: (m) => mallaConConvexos(m) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.grafo.piezas[0]!.malla!.convexos!.length).toBeGreaterThan(0);
  });
});

describe('espejo en X = 0 (D-92)', () => {
  it('con gemela: la gemela recibe el mismo trazo en su marco y queda con la misma malla (su marca espejada la refleja)', () => {
    const a = piezaConMalla('a', CAJA, { posicion: [1, 0.25, 0], gemela: 'b' });
    const b = piezaConMalla('b', CAJA, { posicion: [-1, 0.25, 0], gemela: 'a', espejada: true });
    const g = grafoCon(a, b);
    const e = empezarTrazo(g, DEF, 'a', ajuste({ espejo: true }));
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.objetivos.map((o) => o.uid)).toEqual(['a', 'b']);
    expect(e.estado.objetivos[0]!.reflejarEnSi).toBe(false);
    let est = e.estado;
    for (const s of trazo(10, { puntoMm: [80, 200, 40], normal: [0, 1, 0] })) est = moverTrazo(est, s);
    const r = soltarTrazo(g, DEF, est);
    if (!r.ok) throw new Error(r.motivo);
    const ma = r.grafo.piezas[0]!.malla!;
    const mb = r.grafo.piezas[1]!.malla!;
    expect(ma.vertices).not.toEqual(CAJA.vertices);
    expect(mb.vertices).toEqual(ma.vertices);
    // En el marco del vehículo, la huella de b es el reflejo de la de a.
    const huellaA = localAVehiculoMm(a, ma.vertices.find((v) => v.p[1] < 200 && Math.abs(v.p[0] - 75) < 30)!.p);
    const enB = vehiculoALocalMm(b, [-huellaA[0], huellaA[1], huellaA[2]]).map(Math.round);
    expect(mb.vertices.some((v) => v.p.every((x, k) => Math.abs(x - enB[k]!) <= 1))).toBe(true);
    expect(r.piezas).toEqual(['a', 'b']);
  });
  it('sin el espejo, la gemela no se toca', () => {
    const g = grafoCon(piezaConMalla('a', CAJA, { posicion: [1, 0.25, 0], gemela: 'b' }), piezaConMalla('b', CAJA, { posicion: [-1, 0.25, 0], gemela: 'a', espejada: true }));
    const e = empezarTrazo(g, DEF, 'a', ajuste());
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.objetivos).toHaveLength(1);
  });
  it('una pieza que cruza X = 0 y no tiene gemela se refleja en sí misma: la huella sale simétrica', () => {
    const g = grafoCon(piezaConMalla('a', CAJA, { posicion: [0, 0.25, 0.5], rotacion: [0, 0, 0] }));
    const e = empezarTrazo(g, DEF, 'a', ajuste({ espejo: true, tipo: 'tirar' }));
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.objetivos[0]!.reflejarEnSi).toBe(true);
    let est = e.estado;
    for (const s of trazo(10, { puntoMm: [90, 200, -30], normal: [0, 1, 0] })) est = moverTrazo(est, s);
    const r = soltarTrazo(g, DEF, est);
    if (!r.ok) throw new Error(r.motivo);
    const m = r.grafo.piezas[0]!.malla!;
    const porId = new Map(m.vertices.map((v) => [v.id, v.p]));
    const porPos = new Map(CAJA.vertices.map((v) => [v.p.join(','), v.id]));
    let movidos = 0;
    for (const v of CAJA.vertices) {
      const a = porId.get(v.id)!;
      const b = porId.get(porPos.get([-v.p[0], v.p[1], v.p[2]].join(','))!)!;
      if (a.some((x, k) => x !== v.p[k])) movidos++;
      expect(Math.abs(a[0] + b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1 && Math.abs(a[2] - b[2]) <= 1).toBe(true);
    }
    expect(movidos).toBeGreaterThan(10);
  });
  it('una pieza lejos del plano y sin gemela, con espejo, solo se pinta ella', () => {
    const g = grafoCon(piezaConMalla('a', CAJA, { posicion: [2, 0.25, 0] }));
    const e = empezarTrazo(g, DEF, 'a', ajuste({ espejo: true }));
    if (!e.ok) throw new Error(e.motivo);
    expect(e.estado.objetivos).toHaveLength(1);
    expect(e.estado.objetivos[0]!.reflejarEnSi).toBe(false);
  });
  it('reflejar el pincel dos veces vuelve al mismo punto, también con giro y marca espejada', () => {
    for (const pose of [
      { posicion: [0, 0.25, 0] as Vec3, rotacion: [0, 90, 0] as Vec3 },
      { posicion: [0.1, 0.5, 0.2] as Vec3, rotacion: [30, 45, 15] as Vec3, espejada: true as const },
    ]) {
      const s = { puntoMm: [70, 120, -40] as Vec3, normal: [0, 1, 0] as Vec3 };
      const r2 = reflejarSobreEnPieza(pose, reflejarSobreEnPieza(pose, s));
      r2.puntoMm.forEach((x, k) => expect(x).toBeCloseTo(s.puntoMm[k]!, 6));
      r2.normal.forEach((x, k) => expect(x).toBeCloseTo(s.normal[k]!, 6));
      const v = localAVehiculoMm(pose, reflejarSobreEnPieza(pose, s).puntoMm);
      const w = localAVehiculoMm(pose, s.puntoMm);
      expect(v[0]).toBeCloseTo(-w[0], 6);
      expect(v[1]).toBeCloseTo(w[1], 6);
    }
  });
});

describe('«Afinar» (D-100)', () => {
  const g = grafoCon({ uid: 'b', tipo: 'bloque', posicion: [1, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true });
  // BL-T11-HOJAS: SUBDIVIDIR_PINCEL ya es el subdividir de BL-T11-OPS-B; sin él, sigue el motivo.
  it('sin subdividir no se aplica y dice «sin subdividir todavía»; con el de BL-T11-OPS-B, afina', () => {
    expect(SUBDIVIDIR_PINCEL).not.toBeNull();
    expect(afinarPieza(g, DEF, 'b', { radioMm: 100 }, null)).toEqual({ ok: false, motivo: MOTIVO_SIN_SUBDIVIDIR });
    expect(afinarPieza(g, DEF, 'b', { radioMm: 300 }).ok).toBe(true);
  });
  it('se ofrece sobre un Bloque grueso (aristas de 500 mm, radio 100) y no sobre la caja fina con radio 150 (aristas de hasta 71 mm)', () => {
    const eb = empezarTrazo(g, DEF, 'b', ajuste());
    const ec = empezarTrazo(grafoCon(piezaConMalla('a', CAJA)), DEF, 'a', ajuste({ radioMm: 150 }));
    if (!eb.ok || !ec.ok) throw new Error('no empezó');
    expect(pincelOfreceAfinar(eb.estado, [0, 250, 0])).toBe(true);
    expect(pincelOfreceAfinar(ec.estado, [0, 200, 0])).toBe(false);
  });

  // Un subdividir de prueba con la firma del contrato: cada triángulo en cuatro (los de más de cuatro lados, antes en abanico) hasta la arista pedida.
  const subdividirPrueba: OperacionSubdividir = (malla, pedido) => {
    let pos = new Map(malla.vertices.map((v) => [v.id, v.p]));
    let tris = malla.caras.flatMap((c) => c.v.slice(1, -1).map((_, i) => [c.v[0]!, c.v[i + 1]!, c.v[i + 2]!] as [number, number, number]));
    let sig = malla.siguienteId;
    const larga = () => Math.max(...tris.flatMap((t) => t.map((a, k) => Math.hypot(...[0, 1, 2].map((e) => pos.get(a)![e]! - pos.get(t[(k + 1) % 3]!)![e]!)))));
    while (pedido.aristaMaxMm !== undefined && larga() > pedido.aristaMaxMm && tris.length < 1e5) {
      const medio = new Map<string, number>();
      const m2 = (a: number, b: number) => {
        const k = a < b ? `${a}-${b}` : `${b}-${a}`;
        let i = medio.get(k);
        if (i === undefined) {
          i = sig++;
          pos.set(i, [0, 1, 2].map((e) => Math.round((pos.get(a)![e]! + pos.get(b)![e]!) / 2)) as VerticeMm);
          medio.set(k, i);
        }
        return i;
      };
      tris = tris.flatMap(([a, b, c]) => {
        const ab = m2(a, b), bc = m2(b, c), ca = m2(c, a);
        return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]] as [number, number, number][];
      });
      pos = new Map(pos);
    }
    const caras = tris.map((v) => ({ id: sig++, v }));
    return { ok: true, malla: { version: VERSION_MALLA, vertices: [...pos].map(([id, p]) => ({ id, p })), caras, siguienteId: sig } };
  };

  it('con un subdividir de la firma del contrato: aristas de un tercio del radio, malla válida, un paso de deshacer', () => {
    const r = afinarPieza(g, DEF, 'b', { radioMm: 600 }, subdividirPrueba);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = r.grafo.piezas[0]!.malla!;
    expect(validarMalla(m).ok).toBe(true);
    expect(triangulosDeMalla(m)).toBeGreaterThan(12);
    expect(r.avisos).toEqual([AVISO_PASO_A_MALLA]);
    const modelo = new ModeloVehiculo(structuredClone(g));
    modelo.aplicarCambio(r.grafo);
    modelo.deshacer();
    expect(modelo.grafo.piezas[0]!.malla).toBeUndefined();
  });
  it('si pasaría el tope de triángulos, no se aplica y lo dice con la cifra', () => {
    const r = afinarPieza(g, DEF, 'b', { radioMm: 100 }, subdividirPrueba);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toMatch(/^Afinar pasaría el tope: [\d]+ triángulos de 3072$/);
  });
  it('pide al subdividir la arista de un tercio del radio y las caras bajo el pincel', () => {
    const espia = vi.fn<OperacionSubdividir>((m) => ({ ok: true, malla: m }));
    afinarPieza(grafoCon(piezaConMalla('a', CAJA)), DEF, 'a', { radioMm: 90, puntoMm: [0, 200, 0] }, espia);
    const pedido = espia.mock.calls[0]![1];
    expect(pedido.aristaMaxMm).toBeCloseTo(30);
    expect(pedido.caras!.length).toBeGreaterThan(0);
    expect(pedido.caras!.length).toBeLessThan(CAJA.caras.length);
  });
});
