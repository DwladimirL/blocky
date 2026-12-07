// F10 · BL-T10-SIMETRIA: el modo espejo en vivo (D-92, BL-P8 `Simetria.md` SM3/SM4): colocar, mover, esculpir y quitar se repiten del otro lado
// en un solo paso de deshacer.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { poseEspejada, problemasGemelas } from '../../../src/contratos/vehiculo';
import { moverPunto } from '../../../src/editor/esculpir';
import { moverGrupo } from '../../../src/editor/grupo';
import { aplicarEspejo, duplicarVolteado, ejeReflejado, fantasmaGemelo, puntoGemelo, quitarConGemela } from '../../../src/editor/simetria';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { CARRO_UN_LADO, CENTRO_Y_LADO, def } from './ayuda';

const pieza = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;

/** La matriz que dibuja la pieza: pose y, si está espejada, escala −1 en X local. */
const matrizDibujo = (p: PiezaColocada) => new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), new Vector3(p.espejada ? -1 : 1, 1, 1));
const M = new Matrix4().makeScale(-1, 1, 1);

/** Las dos ruedas de +X con su gemela del otro lado. */
function conGemelas() {
  const r = duplicarVolteado(CARRO_UN_LADO, def, ['r1', 'r3']);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
}

describe('espejo en vivo: mover', () => {
  it('mover una rueda mueve su gemela reflejada, en un solo paso de deshacer', () => {
    const antes = conGemelas();
    const gem = pieza(antes, 'r1').gemela!;
    const movido = moverGrupo(antes, def, ['r1'], [0, 0, 0.25]);
    expect(movido.ok).toBe(true);
    const r = aplicarEspejo(antes, movido.grafo, def);
    expect(r.ok).toBe(true);
    expect(r.piezas).toContain(gem);
    const p = pieza(r.grafo, 'r1');
    const g = pieza(r.grafo, gem);
    expect(p.posicion).toEqual([0.625, 0.25, 0.75]);
    expect(g.posicion).toEqual([-0.625, 0.25, 0.75]);
    expect(g.rotacion).toEqual(poseEspejada(p).rotacion);
    expect(g.espejada).toBe(true);
    // Un paso de deshacer vuelve las dos.
    const modelo = new ModeloVehiculo(antes);
    modelo.aplicarCambio(r.grafo);
    modelo.deshacer();
    expect(pieza(modelo.grafo, 'r1').posicion).toEqual([0.625, 0.25, 0.5]);
    expect(pieza(modelo.grafo, gem).posicion).toEqual([-0.625, 0.25, 0.5]);
    expect(modelo.puedeDeshacer()).toBe(false);
  });

  it('si la gemela chocaría, no se aplica ninguna de las dos', () => {
    const antes = duplicarVolteado(CENTRO_Y_LADO, def, ['d1']).grafo;
    const gem = pieza(antes, 'd1').gemela!;
    // d1 sube sobre c0 y se corre hacia el centro: su gemela caería encima de d1.
    const despues = structuredClone(antes);
    pieza(despues, 'd1').posicion = [0.1, 0.75, 0];
    const r = aplicarEspejo(antes, despues, def);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/^Espejo: la gemela de Bloque \d chocaría con Bloque \d\.$/);
    expect(r.grafo).toBe(antes);
    expect(gem).toBeTruthy();
  });

  it('si las dos se movieron juntas, se respeta lo hecho', () => {
    const antes = conGemelas();
    const gem = pieza(antes, 'r1').gemela!;
    const despues = structuredClone(antes);
    pieza(despues, 'r1').posicion = [0.625, 0.5, 0.5];
    pieza(despues, gem).posicion = [-0.625, 0.75, 0.5];
    const r = aplicarEspejo(antes, despues, def);
    expect(pieza(r.grafo, gem).posicion).toEqual([-0.625, 0.75, 0.5]);
  });
});

describe('espejo en vivo: esculpir', () => {
  it('esculpir un punto de una pieza con gemela da la misma forma reflejada del otro lado', () => {
    const antes = duplicarVolteado(CENTRO_Y_LADO, def, ['d1']).grafo;
    const gem = pieza(antes, 'd1').gemela!;
    const e = moverPunto(antes, def, 'd1', 'v6', [0.25, 0.375, -0.25], { vecinas: 'quietas' });
    expect(e.ok).toBe(true);
    const r = aplicarEspejo(antes, e.grafo, def);
    expect(r.ok).toBe(true);
    const p = pieza(r.grafo, 'd1');
    const g = pieza(r.grafo, gem);
    expect(g.esculpido).toEqual(p.esculpido);
    // Cada vértice de la gemela, dibujado, es el reflejo del de la pieza.
    for (const q of p.esculpido!.puntos) {
      const enP = new Vector3(...q.posicion).applyMatrix4(matrizDibujo(p)).applyMatrix4(M);
      const enG = new Vector3(...q.posicion).applyMatrix4(matrizDibujo(g));
      expect(enG.distanceTo(enP)).toBeLessThan(1e-9);
    }
  });

  it('esculpir el punto 6 de la pieza del centro mueve también su gemelo, el 4 (SM4)', () => {
    const antes = CENTRO_Y_LADO;
    expect(puntoGemelo({ ...pieza(antes, 'c0'), esculpido: { puntos: [{ id: 'v6', posicion: [0.25, 0.25, -0.25] }, { id: 'v4', posicion: [-0.25, 0.25, -0.25] }], huecos: [] } }, 'v6')).toBe('v4');
    const e = moverPunto(antes, def, 'c0', 'v6', [0.25, 0.375, -0.25], { vecinas: 'quietas' });
    expect(e.ok).toBe(true);
    const r = aplicarEspejo(antes, e.grafo, def);
    const puntos = new Map(pieza(r.grafo, 'c0').esculpido!.puntos.map((q) => [q.id, q.posicion]));
    expect(puntos.get('v6')).toEqual([0.25, 0.375, -0.25]);
    expect(puntos.get('v4')).toEqual([-0.25, 0.375, -0.25]);
    expect(r.piezas).toContain('c0');
  });
});

describe('espejo en vivo: colocar y quitar', () => {
  it('colocar con el espejo pone también la gemela, atada', () => {
    const antes = CENTRO_Y_LADO;
    const despues = structuredClone(antes);
    despues.piezas.push({ uid: 'a9', tipo: 'aleta', posicion: [0.5, 0.6, 0], rotacion: [0, 0, 0], enGrilla: false });
    const r = aplicarEspejo(antes, despues, def);
    expect(r.ok).toBe(true);
    const gem = pieza(r.grafo, pieza(r.grafo, 'a9').gemela!);
    expect(gem.posicion).toEqual([-0.5, 0.6, 0]);
    expect(gem.espejada).toBe(true);
    expect(problemasGemelas(r.grafo)).toEqual([]);
    // El fantasma gemelo que se ve antes de colocar es esa misma pose.
    const f = fantasmaGemelo(antes, def, pieza(despues, 'a9'))!;
    expect(f.posicion).toEqual(gem.posicion);
    expect(f.espejada).toBe(true);
  });

  it('quitar con el espejo quita las dos; sin él, la otra queda sin marca de gemela', () => {
    const g = conGemelas();
    const gem = pieza(g, 'r1').gemela!;
    const con = quitarConGemela(g, 'r1', true);
    expect(con.quitadas).toEqual(['r1', gem]);
    expect(con.grafo.piezas.some((p) => p.uid === gem)).toBe(false);
    expect(con.grafo.uniones.some((u) => u.a.pieza === gem || u.b.pieza === gem)).toBe(false);
    const sinEspejo = quitarConGemela(g, 'r1', false);
    expect(pieza(sinEspejo.grafo, gem).gemela).toBeUndefined();
    expect(pieza(sinEspejo.grafo, gem).espejada).toBe(true);
    // Lo mismo por `aplicarEspejo` (quitar con el modelo y reflejar después).
    const r = aplicarEspejo(g, { ...structuredClone(g), piezas: g.piezas.filter((p) => p.uid !== 'r1') }, def);
    expect(r.grafo.piezas.some((p) => p.uid === gem)).toBe(false);
  });
});

describe('eje de una unión reflejado', () => {
  it('una bisagra refleja su eje como eje de giro: el mismo ángulo da el giro en espejo', () => {
    const e: Vec3 = [0.6, 0.8, 0];
    const e2 = ejeReflejado('bisagra', e);
    for (const grados of [30, -75]) {
      const a = (grados * Math.PI) / 180;
      const R = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(...e), a));
      const R2 = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(...e2), a));
      const esperado = M.clone().multiply(R).multiply(M);
      expect(R2.elements.every((v, i) => Math.abs(v - esperado.elements[i]!) < 1e-9)).toBe(true);
    }
  });

  it('una corredera refleja su dirección', () => {
    expect(ejeReflejado('corredera', [0.6, 0.8, 0])).toEqual([-0.6, 0.8, 0]);
  });
});
