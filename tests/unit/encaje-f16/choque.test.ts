// F16 (D-138, RD-71): la cuenta de choque que comparten colocar, mover, el espejo y los conjuntos.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada, type Union } from '../../../src/contratos/vehiculo';
import { cajaParaChoque, chocanPiezas, conQueChoca } from '../../../src/editor/candidata';
import { conQuienChoca } from '../../../src/editor/gizmo';
import { aplicarEspejo } from '../../../src/editor/simetria';
import { cajasOrientadasSolapan } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;
const pz = (uid: string, tipo: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0], mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion, enGrilla: true, ...mas });
const con = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio(), piezas });
const choca = (a: PiezaColocada, b: PiezaColocada) => chocanPiezas(def(a.tipo)!, a, def(b.tipo)!, b);

describe('choque entre dos piezas', () => {
  it('una varilla dentro del agujero de una viga no choca con ella, y sí con lo demás', () => {
    const viga = pz('v', 'viga', [0, 1, 0]);
    const varilla = pz('r', 'varilla', [0.2, 1, 0], [0, 90, 0]);
    expect(choca(varilla, viga)).toBe(false);
    expect(choca(viga, varilla)).toBe(false);
    expect(conQueChoca(con(viga, pz('b', 'bloque', [0.2, 1, 0.4])), def, varilla)).toBe('b');
  });

  it('una varilla corrida del agujero, o más gruesa que él, sigue chocando', () => {
    const viga = pz('v', 'viga', [0, 1, 0]);
    expect(choca(pz('r', 'varilla', [0.1, 1, 0], [0, 90, 0]), viga)).toBe(true);
    expect(choca(pz('r', 'varilla', [0.2, 1, 0], [0, 90, 0], { parametros: { escala: [1, 1.5, 1.5], ahusado: 0, densidadKgM3: 7850 } }), viga)).toBe(true);
  });

  it('H4: un engranaje no choca por la esquina de su caja, y sí cuando su disco se mete', () => {
    const engranaje = pz('e', 'engranaje-24', [0, 1, 0]);
    // La caja del disco (radio 0,3) llega a (0,3, 0,7); el disco, no.
    expect(choca(engranaje, pz('b', 'bloque', [0.5, 0.5, 0]))).toBe(false);
    expect(choca(engranaje, pz('b', 'bloque', [0, 0.5, 0]))).toBe(true);
  });

  it('las parejas de piezas de caja dan lo mismo que comparar sus cajas', () => {
    const tipos = ['bloque', 'viga', 'motor-electrico', 'bateria', 'aleta', 'cremallera', 'camara'];
    let chocan = 0;
    for (const a of tipos)
      for (const b of tipos)
        for (const x of [0, 0.2, 0.45, 0.6])
          for (const giro of [0, 30, 45]) {
            const A = pz('a', a, [0, 1, 0]);
            const B = pz('b', b, [x, 1.1, 0.15], [0, giro, 0]);
            const cajas = cajasOrientadasSolapan(cajaParaChoque(def(a)!, A), cajaParaChoque(def(b)!, B));
            expect(choca(A, B), `${a} · ${b} · ${x} · ${giro}`).toBe(cajas);
            if (cajas) chocan++;
          }
    expect(chocan).toBeGreaterThan(100);
  });

  it('mover y el espejo usan la misma cuenta: la gemela de la varilla entra en la viga gemela', () => {
    const vigas = [pz('v1', 'viga', [1, 1, 0], [0, 0, 0], { gemela: 'v2' }), pz('v2', 'viga', [-1, 1, 0], [0, 0, 0], { gemela: 'v1', espejada: true })];
    const antes = con(...vigas);
    const varilla = pz('r', 'varilla', [1.2, 1, 0], [0, 90, 0]);
    const union: Union = { uid: 'u1', tipo: 'bisagra', a: { pieza: 'v1', punto: 'agujero-3+' }, b: { pieza: 'r', punto: 'x+' }, ancla: [1.2, 1, 0], eje: [0, 0, 1], conector: { a: { id: 'agujero-3', clase: 'agujero' }, b: { id: 'eje', clase: 'eje' } } };
    const despues = { ...antes, piezas: [...vigas, varilla], uniones: [union] };
    expect(conQuienChoca(despues, def, new Set(['r']))).toBeNull();
    const r = aplicarEspejo(antes, despues, def);
    expect(r.motivo).toBeUndefined();
    const gemela = r.grafo.piezas.find((p) => p.uid !== 'r' && p.tipo === 'varilla')!;
    expect(gemela.posicion[0]).toBeCloseTo(-1.2, 6);
    const suya = r.grafo.uniones.find((u) => u.b.pieza === gemela.uid || u.a.pieza === gemela.uid)!;
    expect(suya.tipo).toBe('bisagra');
    expect(suya.ancla![0]).toBeCloseTo(-1.2, 6);
  });
});
