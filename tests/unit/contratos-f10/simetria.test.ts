// F10 · BL-T10-CONTRATOS: simetría (D-92) en `vehiculo.ts`: la pose espejada, la marca y las gemelas.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { aplicarEspejadaLocal, espejarVec3, poseEspejada, problemasGemelas } from '../../../src/contratos/vehiculo';
import { ALERON_DERECHO_F10, ALERON_IZQUIERDO_F10, CARRO_EJEMPLO, CARRO_GEMELAS_F10, CARRO_GEMELAS_ROTAS_F10 } from '../../../src/contratos/ejemplos';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

// Matriz de Euler XYZ (como `Euler` de three.js con orden 'XYZ': R = Rx·Ry·Rz), en grados.
function matriz(r: Vec3): number[][] {
  const [a, b, c] = r.map((g) => (g * Math.PI) / 180) as Vec3;
  const rx = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const ry = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]];
  const rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  const mul = (p: number[][], q: number[][]) => p.map((f) => q[0]!.map((_, j) => f.reduce((s, x, k) => s + x * q[k]![j]!, 0)));
  return mul(mul(rx, ry), rz);
}

describe('pose espejada (D-92)', () => {
  it('cambia el signo de X, de los giros en Y y Z, y alterna la marca', () => {
    expect(poseEspejada({ posicion: [-0.25, 0.75, -0.5], rotacion: [10, 15, 30] })).toEqual({ posicion: [0.25, 0.75, -0.5], rotacion: [10, -15, -30], espejada: true });
    expect(poseEspejada({ posicion: [0.4, 0, 0], rotacion: [0, 0, 0], espejada: true }).espejada).toBe(false);
  });

  it('dos veces es la identidad', () => {
    const casos: { posicion: Vec3; rotacion: Vec3; espejada?: boolean }[] = [
      { posicion: [0.3, 1, -2], rotacion: [15, -30, 45] },
      { posicion: [0, 0.5, 0], rotacion: [0, 0, 0], espejada: true },
      { posicion: [-1.234, 0, 7], rotacion: [-90, 180, 12.5] },
    ];
    for (const p of casos) {
      const dos = poseEspejada(poseEspejada(p));
      expect(dos.posicion).toEqual(p.posicion);
      expect(dos.rotacion).toEqual(p.rotacion);
      expect(dos.espejada).toBe(!!p.espejada);
    }
  });

  it('es el reflejo de verdad: M·R·M = R(espejada) para cualquier giro', () => {
    const r: Vec3 = [23, -41, 67];
    const m = matriz(r);
    const reflejada = m.map((f, i) => f.map((x, j) => x * (i === 0 ? -1 : 1) * (j === 0 ? -1 : 1)));
    const esperada = matriz(poseEspejada({ posicion: [0, 0, 0], rotacion: r }).rotacion);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(reflejada[i]![j]).toBeCloseTo(esperada[i]![j]!, 12);
  });

  it('sin −0 y sin tocar el vector de entrada', () => {
    const v: Vec3 = [0, 1, 2];
    expect(Object.is(espejarVec3(v)[0], 0)).toBe(true);
    expect(v).toEqual([0, 1, 2]);
    expect(Object.is(poseEspejada({ posicion: [1, 0, 0], rotacion: [0, 0, 0] }).rotacion[1], 0)).toBe(true);
  });

  it('los puntos locales de una pieza espejada cambian el signo de X', () => {
    expect(aplicarEspejadaLocal([0.125, 0, 0], true)).toEqual([-0.125, 0, 0]);
    expect(aplicarEspejadaLocal([0.125, 0, 0], undefined)).toEqual([0.125, 0, 0]);
  });

  it('el ejemplo de gemelas usa la misma transformación', () => {
    const p = poseEspejada(ALERON_IZQUIERDO_F10);
    expect([ALERON_DERECHO_F10.posicion, ALERON_DERECHO_F10.rotacion, ALERON_DERECHO_F10.espejada]).toEqual([p.posicion, p.rotacion, true]);
  });
});

describe('gemelas (D-92)', () => {
  it('recíprocas y sin apuntarse a sí mismas: sin problemas', () => {
    expect(problemasGemelas(CARRO_GEMELAS_F10)).toEqual([]);
    expect(problemasGemelas(CARRO_EJEMPLO)).toEqual([]);
  });

  it('dice cada problema', () => {
    expect(problemasGemelas(CARRO_GEMELAS_ROTAS_F10)).toEqual([
      { pieza: 'k1', gemela: 'k9', motivo: 'no existe' },
      { pieza: 'k2', gemela: 'k2', motivo: 'es ella misma' },
    ]);
    const unaSola = { piezas: [{ ...ALERON_IZQUIERDO_F10 }, { ...ALERON_DERECHO_F10, gemela: undefined }] };
    delete unaSola.piezas[1]!.gemela;
    expect(problemasGemelas(unaSola)).toEqual([{ pieza: 'k1', gemela: 'k2', motivo: 'no es recíproca' }]);
  });

  it('el plano guarda las gemelas y la marca, y descarta las rotas y una marca que no es true', () => {
    const bien = leerGrafo(aTexto(CARRO_GEMELAS_F10), () => true);
    expect(bien.ok && bien.grafo).toEqual(CARRO_GEMELAS_F10);
    const malo = structuredClone(CARRO_GEMELAS_ROTAS_F10);
    (malo.piezas.find((p) => p.uid === 'b1') as unknown as { espejada: unknown }).espejada = 'sí';
    const r = leerGrafo(aTexto(malo), () => true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const por = (u: string) => r.grafo.piezas.find((p) => p.uid === u)!;
    expect(por('k1').gemela).toBeUndefined();
    expect(por('k2').gemela).toBeUndefined();
    expect(por('k2').espejada).toBe(true);
    expect(por('b1').espejada).toBeUndefined();
    expect(r.camposDescartados).toEqual(['b1', 'k1', 'k2']);
    expect(problemasGemelas(r.grafo)).toEqual([]);
  });
});
