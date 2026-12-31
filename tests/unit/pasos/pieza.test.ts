// Los pasos en una pieza colocada: leer, poner, volver a `rasgos`, fundir y chocar. Y los planos fijos con dibujos, que dan la misma forma que antes.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formaDePartida, rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { apagarPaso, aplicarPasos, convexosDePasos, fundirPasos, partidaDePasos, pasosARasgos, rehacerPasos } from '../../../src/catalogo/malla/pasos';
import type { PasoPieza } from '../../../src/contratos/pasos';
import { pasosDePieza, problemaDePasos } from '../../../src/contratos/pasos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { def as definicionDe } from '../planos-f16/simular';
import { agujero, BLOQUE, listo, refCaras } from './comun';

const PIEZA = { uid: 'b1', tipo: 'bloque', malla: BLOQUE } as unknown as PiezaColocada;
const poner = (p: PiezaColocada, lista: readonly PasoPieza[]): { r: Extract<ReturnType<typeof aplicarPasos>, { ok: true }>; p: PiezaColocada } => {
  const r = aplicarPasos(p, undefined, lista);
  if (!r.ok) throw new Error(r.motivo);
  const { rasgos: _r, pasos: _p, malla: _m, ...sola } = p;
  return { r, p: { ...sola, ...(r.malla ? { malla: r.malla } : {}), ...(r.pasos ? { pasos: r.pasos } : {}) } as PiezaColocada };
};

/** Todas las piezas con `rasgos` de un plano, estén donde estén en el archivo. */
function conRasgos(x: unknown): PiezaColocada[] {
  if (!x || typeof x !== 'object') return [];
  if ('rasgos' in x && 'malla' in x) return [x as PiezaColocada];
  return Object.values(x).flatMap(conRasgos);
}
/** Los planos fijos que llevan dibujos; los de F16 y F19 no tienen ninguno. */
const FIJOS = ['planos-f17/fijos/exportado', 'planos-f18/fijos/dibujos', 'planos-f20/fijos/todo'].flatMap((f) =>
  conRasgos(JSON.parse(readFileSync(new URL(`../${f}.blocky.json`, import.meta.url), 'utf8'))).map((p) => [`${f} ${p.uid}`, p] as const),
);

describe('los planos fijos con dibujos', () => {
  it('hay', () => expect(FIJOS.length).toBeGreaterThan(2));
  it.each(FIJOS)('%s: la misma huella que antes, y vuelve a `rasgos` igual', (_n, p) => {
    const def = definicionDe(p.tipo);
    const pasos = pasosDePieza(p)!;
    const partida = partidaDePasos(p, def);
    if (!partida.ok) throw new Error(partida.motivo);
    const r = rehacerPasos(partida.base, pasos.lista);
    if (!r.ok) throw new Error(r.motivo);
    const antes = formaDePartida(p, def);
    if (!antes.ok) throw new Error(antes.motivo);
    const f16 = rehacerRasgos(antes.base, p.rasgos!.lista);
    if (!f16.ok) throw new Error(f16.motivo);
    expect(r.malla).toEqual(f16.malla);
    // La que daba develop antes de los pasos. No es `rasgos.huella`: la malla de ese ejemplo está escrita a mano, con otros ids.
    expect(huellaDeMalla(r.malla)).toBe('30e7f55a1c38a30b');
    expect(pasosARasgos(pasos)).toEqual(p.rasgos);
    expect(pasosARasgos({ ...pasos, lista: r.lista })!.lista).toEqual(p.rasgos!.lista);
  });
});

describe('ponerle pasos a una pieza', () => {
  it('guarda la partida, la lista y la huella; quitarlos todos la devuelve', () => {
    const { p, r } = poner(PIEZA, [agujero('r1', 60)]);
    expect(p.pasos!.base).toEqual(BLOQUE);
    expect(problemaDePasos(p.pasos!, p.malla!)).toBeNull();
    expect(r).toMatchObject({ faltaChoque: true, avisos: [], estados: [{ id: 'r1', estado: 'bien' }] });
    expect(poner(p, []).p).toEqual(PIEZA);
    expect(PIEZA.malla).toBe(BLOQUE);
  });
  it('sigue tras guardar y leer, y otra huella los descarta', () => {
    const p = JSON.parse(JSON.stringify(poner(PIEZA, [agujero('r1', 60)]).p)) as PiezaColocada;
    const dos = poner(p, [...p.pasos!.lista, agujero('r2', 20, [150, 150])]).p;
    expect(dos.malla).toEqual(poner(PIEZA, [agujero('r1', 60), agujero('r2', 20, [150, 150])]).p.malla);
    // La movieron a mano: la malla que tiene es la partida.
    const suelta = partidaDePasos({ ...p, pasos: { ...p.pasos!, huella: 'otra' } }, undefined);
    expect(suelta.ok && huellaDeMalla(suelta.base)).toBe(huellaDeMalla(p.malla!));
  });
  it('un bloque de fábrica pasa a tener malla y no guarda la partida', () => {
    const def = definicionDe('bloque');
    const r = aplicarPasos({ uid: 'b1', tipo: 'bloque' } as unknown as PiezaColocada, def, [agujero('r1', 60)]);
    expect(r).toMatchObject({ ok: true, pasoAMalla: true });
    expect(r.ok && r.pasos!.base).toBeUndefined();
  });
  it('una pieza espejada lleva la misma lista y la misma malla que su gemela: los pasos van en el marco de la malla, sin reflejar', () => {
    const lista = [agujero('r1', 30, [120, 60]), { id: 'p2', tipo: 'corte', puntoMm: [200, 0, 0], normal: [1, 0, 0] } satisfies PasoPieza];
    const una = poner(PIEZA, lista).p;
    const gemela = poner({ ...PIEZA, espejada: true }, lista).p;
    expect({ malla: gemela.malla, pasos: gemela.pasos }).toEqual({ malla: una.malla, pasos: una.pasos });
    expect(gemela.espejada).toBe(true);
  });
  it('un paso que falla se nombra', () => {
    expect(aplicarPasos(PIEZA, undefined, [agujero('r1', 60), { id: 'p2', tipo: 'vaciar', abiertas: [], espesorMm: 400 }])).toMatchObject({ ok: false, paso: 'p2' });
  });
  it('con otra cosa que dibujos encendidos no vuelve a `rasgos`', () => {
    const { p } = poner(PIEZA, [agujero('r1', 60)]);
    expect(pasosARasgos(p.pasos!)).not.toBeNull();
    expect(pasosARasgos({ ...p.pasos!, lista: listo(apagarPaso(p.pasos!.lista, 'r1')) })).toBeNull();
    expect(pasosARasgos({ ...p.pasos!, lista: [...p.pasos!.lista, { id: 'p2', tipo: 'corte', puntoMm: [0, 0, 0], normal: [1, 0, 0] }] })).toBeNull();
  });
  it('fundir deja la forma y borra la lista; lo siguiente parte de ahí', () => {
    const { p } = poner(PIEZA, [agujero('r1', 60)]);
    const f = fundirPasos(p);
    expect(f).toEqual({ ...PIEZA, malla: p.malla });
    expect(poner(f, [agujero('r1', 20, [150, 150])]).p.pasos!.base).toEqual(p.malla);
    expect(fundirPasos(PIEZA)).toBe(PIEZA);
  });
});

describe('el choque', () => {
  const vaciar: PasoPieza = { id: 'p1', tipo: 'vaciar', abiertas: refCaras([], [0, 1, 0], 250), espesorMm: 40 };
  it('una caja vaciada choca hueca; una maciza, como siempre', () => {
    const c = convexosDePasos(BLOQUE, [vaciar])!;
    expect(c.length).toBeGreaterThanOrEqual(5);
    // Ninguno cubre el centro del hueco.
    for (const pieza of c) expect(([0, 1, 2] as const).every((k) => Math.min(...pieza.map((v) => v[k])) < 0 && Math.max(...pieza.map((v) => v[k])) > 0)).toBe(false);
    expect(convexosDePasos(BLOQUE, [agujero('r1', 60)])).toBeNull();
    expect(convexosDePasos(BLOQUE, [{ ...vaciar, apagado: true }])).toBeNull();
    expect(convexosDePasos(BLOQUE, [vaciar, { id: 'p2', tipo: 'corte', puntoMm: [100, 0, 0], normal: [1, 0, 0] }])).toBeNull();
  });
});
