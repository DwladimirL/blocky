// F10 · BL-T10-SIMETRIA: «Duplicar volteado» (D-92, BL-P8 `Simetria.md` SM5/SM6) de una pieza, lo unido y todo el vehículo.
import { describe, expect, it } from 'vitest';
import { PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import { poseEspejada, problemasGemelas } from '../../../src/contratos/vehiculo';
import { cruzaPlanoCentral, duplicarVolteado, puntosConEspejo } from '../../../src/editor/simetria';
import { CARRO_UN_LADO, CENTRO_Y_LADO, def, MEDIO_CARRO, sin } from './ayuda';

const pieza = (g: { piezas: { uid: string }[] }, uid: string) => g.piezas.find((p) => p.uid === uid) as import('../../../src/contratos/vehiculo').PiezaColocada;
const cerca = (a: Vec3, b: Vec3) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-6);
const angulo = (g: number) => ((Math.round(g * 1000) / 1000) % 360 + 360) % 360;
const mismoGiro = (a: Vec3, b: Vec3) => a.every((v, i) => angulo(v) === angulo(b[i]!));

describe('Duplicar volteado: una pieza', () => {
  const r = duplicarVolteado(CARRO_UN_LADO, def, ['r1']);
  const copia = pieza(r.grafo, r.piezas[0]!);

  it('pone la copia reflejada en X = 0, marcada espejada y atada como gemela', () => {
    expect(r.ok).toBe(true);
    expect(r.piezas).toHaveLength(1);
    expect(copia.posicion).toEqual([-0.625, 0.25, 0.5]);
    expect(mismoGiro(copia.rotacion, [0, -180, 0])).toBe(true);
    expect(copia.espejada).toBe(true);
    expect(copia.gemela).toBe('r1');
    expect(pieza(r.grafo, 'r1').gemela).toBe(copia.uid);
    expect(problemasGemelas(r.grafo)).toEqual([]);
    expect(r.avisos[0]).toBe('Duplicado volteado en X = 0.');
  });

  it('la une del otro lado al bloque que está en el reflejo, en el punto reflejado', () => {
    const u = r.grafo.uniones.find((x) => x.b.pieza === copia.uid || x.a.pieza === copia.uid)!;
    expect(u.tipo).toBe('bisagra');
    expect(u.a).toEqual({ pieza: 'b2', punto: 'x-' });
    // El punto del eje de la copia queda donde el punto x- de b2 (reflejo del de r1 sobre x+ de b1).
    const eje = puntosConEspejo(def('rueda')!, copia).find((p) => p.id === 'eje')!;
    const xm = puntosConEspejo(def('bloque')!, pieza(r.grafo, 'b2')).find((p) => p.id === 'x-')!;
    expect(cerca(eje.posicion, xm.posicion)).toBe(true);
  });

  it('copia sus controles y dice que la rueda gira en espejo', () => {
    expect(r.grafo.controles.filter((c) => c.pieza === copia.uid).map((c) => c.accion).sort()).toEqual(['acelerar', 'frenar', 'girar']);
    expect(r.conGiro).toEqual([copia.uid]);
  });

  it('dos veces es la identidad: voltear la copia da la pose y la unión de la original', () => {
    const g = sin(r.grafo, ['r1']);
    delete pieza(g, copia.uid).gemela;
    const r2 = duplicarVolteado(g, def, [copia.uid]);
    expect(r2.ok).toBe(true);
    const otra = pieza(r2.grafo, r2.piezas[0]!);
    expect(otra.posicion).toEqual([0.625, 0.25, 0.5]);
    expect(mismoGiro(otra.rotacion, [0, 180, 0])).toBe(true);
    expect(otra.espejada).toBeUndefined();
    expect(r2.grafo.uniones.find((u) => u.b.pieza === otra.uid)!.a).toEqual({ pieza: 'b1', punto: 'x+' });
    // Y la pose: reflejar dos veces es la de partida.
    expect(poseEspejada(poseEspejada({ ...pieza(CARRO_UN_LADO, 'r1') }))).toEqual({ posicion: [0.625, 0.25, 0.5], rotacion: [0, 180, 0], espejada: false });
  });

  it('una pieza que ya tiene gemela no se vuelve a copiar', () => {
    const r2 = duplicarVolteado(r.grafo, def, ['r1']);
    expect(r2.ok).toBe(false);
    expect(r2.motivo).toMatch(/ya tiene su gemela/);
  });
});

describe('Duplicar volteado: lo que cruza el plano (SM6)', () => {
  it('una pieza sobre X = 0 no se puede, con el motivo', () => {
    expect(cruzaPlanoCentral(CENTRO_Y_LADO, def, 'c0')).toBe(true);
    expect(cruzaPlanoCentral(CENTRO_Y_LADO, def, 'd1')).toBe(false);
    const r = duplicarVolteado(CENTRO_Y_LADO, def, ['c0']);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/cruza el plano X = 0/);
    expect(r.grafo).toBe(CENTRO_Y_LADO);
  });

  it('con varias, lo que cruza se salta y la copia se une a la pieza central en su punto reflejado', () => {
    const r = duplicarVolteado(CENTRO_Y_LADO, def, ['c0', 'd1']);
    expect(r.ok).toBe(true);
    expect(r.saltadas).toEqual([{ uid: 'c0', motivo: 'cruza el plano X = 0' }]);
    expect(r.avisos).toContain('Bloque 1 cruza el plano: no se copia.');
    const copia = pieza(r.grafo, r.piezas[0]!);
    expect(copia.posicion).toEqual([-0.5, 0.25, 0]);
    const u = r.grafo.uniones.find((x) => x.b.pieza === copia.uid)!;
    expect(u.a).toEqual({ pieza: 'c0', punto: 'x-' });
    expect(u.b.punto).toBe('x-');
  });
});

describe('Duplicar volteado: lo unido', () => {
  // La puerta del ejemplo: bisagra con motor a1 y la puerta b7, en −X.
  it('si la copia chocaría, no se hace nada y el motivo dice con qué', () => {
    const r = duplicarVolteado(PUERTA_EJEMPLO, def, ['a1', 'b7']);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/chocaría con Cámara/);
    expect(r.grafo).toBe(PUERTA_EJEMPLO);
  });

  it('sin la cámara: copia las dos con su unión de adentro y su apoyo del otro lado', () => {
    const base = sin(PUERTA_EJEMPLO, ['k1']);
    const r = duplicarVolteado(base, def, ['a1', 'b7']);
    expect(r.ok).toBe(true);
    const [ca, cb] = r.piezas.map((u) => pieza(r.grafo, u));
    expect(ca!.posicion).toEqual([0.25, 0.625, -0.5]);
    expect(cb!.posicion).toEqual([0.25, 1, -0.5]);
    expect(ca!.actuador).toEqual(pieza(base, 'a1').actuador);
    const adentro = r.grafo.uniones.find((u) => u.a.pieza === ca!.uid && u.b.pieza === cb!.uid)!;
    expect(adentro.a.punto).toBe('salida');
    expect(adentro.b.punto).toBe('y-');
    const apoyo = r.grafo.uniones.find((u) => u.b.pieza === ca!.uid && u.a.pieza !== cb!.uid)!;
    expect(apoyo.a).toEqual({ pieza: 'b5', punto: 'y+' });
    expect(problemasGemelas(r.grafo)).toEqual([]);
  });
});

describe('Duplicar volteado: todo el vehículo', () => {
  it('la mitad +X del carro da el carro entero, simétrico', () => {
    const todo = MEDIO_CARRO.piezas.map((p) => p.uid);
    const r = duplicarVolteado(MEDIO_CARRO, def, todo);
    expect(r.ok).toBe(true);
    expect(r.grafo.piezas).toHaveLength(MEDIO_CARRO.piezas.length * 2);
    for (const uid of todo) {
      const o = pieza(r.grafo, uid);
      const c = pieza(r.grafo, o.gemela!);
      const pose = poseEspejada(o);
      expect(c.posicion).toEqual(pose.posicion.map((v) => (v === 0 ? 0 : v)));
      expect(mismoGiro(c.rotacion, pose.rotacion)).toBe(true);
      expect(c.gemela).toBe(uid);
    }
    // Las uniones de la mitad se copian todas y los tres bloques del centro se unen con su copia por el contacto en X = 0.
    expect(r.grafo.uniones.length).toBe(MEDIO_CARRO.uniones.length * 2 + 3);
    for (const b of ['b1', 'b3', 'b5']) {
      const u = r.grafo.uniones.find((x) => (x.a.pieza === b && x.b.pieza === pieza(r.grafo, b).gemela) || (x.b.pieza === b && x.a.pieza === pieza(r.grafo, b).gemela))!;
      expect(u.tipo).toBe('fija');
      expect([u.a.punto, u.b.punto].sort()).toEqual(['x-', 'x-']);
    }
    expect(r.avisos).not.toContain('La copia quedó suelta: no se une a nada del resto.');
    expect(problemasGemelas(r.grafo)).toEqual([]);
  });

  it('el carro ya entero: las copias chocarían con las del otro lado', () => {
    const base = sin(PUERTA_EJEMPLO, ['a1', 'b7', 'k1']);
    const r = duplicarVolteado(base, def, base.piezas.map((p) => p.uid));
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/^Volteado no se puede: la copia de .+ chocaría con /);
  });
});
