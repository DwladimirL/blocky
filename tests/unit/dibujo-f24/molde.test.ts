// BL-T24-DIBUJO (D-209): el molde de los 37 motores de fábrica gasta lo que puede gastar, y sus piezas quedan donde las pone el taller de motores en cualquier ángulo.
import { CylinderGeometry, MeshToonMaterial, TorusGeometry } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Aliviada } from '../../../src/render/motor-propio/aliviar';
import { desplazoDeRoto, DibujoMotorPropio } from '../../../src/render/motor-propio/dibujo';
import { LLAMADAS_MAX, TRIANGULOS_MAX } from '../../../src/render/motor-propio/molde';
import { mallaCerrada, triangulosDe } from '../../../src/render/ver/malla-cerrada';
import { DE_FABRICA } from '../../../src/taller-motores/modelo';
import { bultoDe, cadaVertice, conEstilos, gastoDe, moldeDe, suelto } from './ayudas';

beforeAll(conEstilos);
const material = () => new MeshToonMaterial({ vertexColors: true });

describe('los 37 motores de fábrica', () => {
  it('son 37', () => expect(DE_FABRICA).toHaveLength(37));

  it.each(DE_FABRICA.map((m) => m.id))('%s cabe en las metas, entero y roto, y se mueve igual que en el taller de motores', (id) => {
    const molde = moldeDe(id);
    const d = new DibujoMotorPropio(molde, material);
    expect(molde.llamadas).toBeLessThanOrEqual(LLAMADAS_MAX);
    expect(molde.triangulos).toBeLessThanOrEqual(TRIANGULOS_MAX);
    const era = suelto(id);
    const conTodo = molde.triangulosDeAntes <= molde.triangulos;
    for (const [grados, rpm] of [[0, 0], [777, 2500], [-95, 6000]] as const) {
      era.poner(grados, rpm);
      d.poner(grados, rpm, false);
      const [a, b] = [bultoDe(era.grupo), bultoDe(d.grupo)];
      // Con todo su detalle, vértice por vértice lo mismo; aliviado, la misma caja salvo lo que se quitó (el error se cuenta contra las caras: en una punta puede ser algo más).
      const tol = conTodo ? 2e-5 : 0.002 + (molde.errorMm * 2.5) / 1000;
      for (const k of ['x', 'y', 'z'] as const) {
        expect(Math.abs(a.caja.min[k] - b.caja.min[k]), `${grados}° min ${k}`).toBeLessThan(tol);
        expect(Math.abs(a.caja.max[k] - b.caja.max[k]), `${grados}° max ${k}`).toBeLessThan(tol);
        if (!conTodo) continue;
        expect(Math.abs(a.centro[k] - b.centro[k]), `${grados}° centro ${k}`).toBeLessThan(1e-5);
        expect(Math.abs(a.reparto[k] - b.reparto[k]), `${grados}° reparto ${k}`).toBeLessThan(1e-5);
      }
    }
    d.poner(777, 0, true);
    d.humear(true, 0.5, false);
    const g = gastoDe(d);
    expect(g.llamadas).toBe(molde.llamadas);
    expect(Math.round(g.triangulos)).toBe(molde.triangulos);
    d.liberar();
    molde.liberar();
    era.liberar();
  });
});

it('en pedazos, nada sale de la caja del motor, y siempre igual', () => {
  const molde = moldeDe('v8-cruzado');
  const d = new DibujoMotorPropio(molde, material);
  d.poner(40, 0, false);
  const antes = bultoDe(d.grupo);
  d.poner(40, 0, true);
  expect(bultoDe(d.grupo).reparto.distanceTo(antes.reparto)).toBeGreaterThan(1e-4);
  const caja = molde.caja.clone().expandByScalar(0.03);
  let fuera = 0;
  cadaVertice(d.grupo, (p) => void (caja.containsPoint(p) || fuera++));
  expect(fuera).toBe(0);
  const correr = () => molde.copias[0]!.cuerpos.map((c, i) => desplazoDeRoto(i, c.caja, molde.caja));
  expect(correr().some(Boolean)).toBe(true);
  expect(correr()).toEqual(correr());
  d.poner(40, 0, false);
  expect(bultoDe(d.grupo).reparto.distanceTo(antes.reparto)).toBeLessThan(1e-9);
  d.liberar();
  molde.liberar();
});

describe('quitar detalle', () => {
  it('deja cerrado lo cerrado, baja de triángulos y no se aleja más de lo pedido', () => {
    for (const g of [new TorusGeometry(1, 0.3, 24, 64), new CylinderGeometry(1, 1, 2, 64, 4)]) {
      const a = new Aliviada(g);
      const antes = a.triangulos;
      const r = a.hasta(0.02).geometria();
      expect(a.triangulos).toBeLessThan(antes * 0.6);
      expect(r.getIndex()!.count / 3).toBe(a.triangulos);
      expect(mallaCerrada(triangulosDe(r))).toBe(true);
      g.computeBoundingBox();
      r.computeBoundingBox();
      expect(r.boundingBox!.max.distanceTo(g.boundingBox!.max)).toBeLessThan(0.05);
    }
  });

  it('no encoge la boca de un tubo abierto', () => {
    const r = new Aliviada(new CylinderGeometry(1, 1, 2, 48, 6, true)).hasta(0.05).geometria();
    r.computeBoundingBox();
    expect(r.boundingBox!.max.y).toBeCloseTo(1, 6);
    expect(r.boundingBox!.min.y).toBeCloseTo(-1, 6);
  });
});
