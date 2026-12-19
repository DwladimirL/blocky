// BL-VR-7: una rueda unida al chasis con «Unir» y bisagra gira como rueda al probar el vehículo, sin «Mecanismos en vivo» y sin soltarse.
// Antes la bisagra de «Unir» (trae `ancla`) contaba como mecanismo armado y quedaba rígida fuera del banco (D-47): el carro no avanzaba.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Banco, CARRO_EJEMPLO, def, ESCENARIO_PLANO, iniciarRapier } from '../carro/ayudas';
import { carroConUnir as conUnir } from './carro-con-unir';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { Vector3 } from 'three';
import { HerramientaUnir } from '../../../src/editor/herramienta-unir';
import { esBisagraDeRueda, esUnionDeMecanismo } from '../../../src/fisica/simulacion';

let bancos: Banco[] = [];
beforeAll(async () => {
  await iniciarRapier();
});
afterEach(() => {
  for (const b of bancos) b.liberar();
  bancos = [];
});
const banco = (g: GrafoVehiculo) => {
  const b = new Banco(g, ESCENARIO_PLANO);
  bancos.push(b);
  return b;
};
const ruedasDe = (b: Banco) => (b.sim as unknown as { ruedas: { uid: string }[] }).ruedas.map((r) => r.uid).sort();
const cuerposDe = (b: Banco) => (b.sim as unknown as { cuerpos: unknown[] }).cuerpos.length;

const carroConUnir = (desdeRueda: boolean, separacionM = 0) => conUnir(def, desdeRueda, separacionM);

describe('BL-VR-7 · rueda unida con «Unir» y bisagra', () => {
  it('la bisagra de «Unir» con una rueda en un lado no es un mecanismo rígido; sin grafo, la regla queda como antes', () => {
    const g = carroConUnir(false);
    const u = g.uniones.find((x) => x.b.pieza === 'r1')!;
    expect(u.ancla).toBeDefined();
    expect(esBisagraDeRueda(u, g, def)).toBe(true);
    expect(esUnionDeMecanismo(u, g, def)).toBe(false);
    expect(esUnionDeMecanismo(u)).toBe(true);
  });

  it('una bisagra de «Unir» entre dos piezas que no son ruedas, o entre dos ruedas, sigue siendo mecanismo (D-47)', () => {
    const g = carroConUnir(false);
    const entreBloques: Union = { uid: 'x1', tipo: 'bisagra', a: { pieza: 'b1', punto: 'x-' }, b: { pieza: 'b2', punto: 'x+' }, ancla: [0, 0.25, 0.5], eje: [1, 0, 0] };
    const entreRuedas: Union = { uid: 'x2', tipo: 'bisagra', a: { pieza: 'r1', punto: 'eje' }, b: { pieza: 'r2', punto: 'eje' }, ancla: [0, 0.25, 0.5], eje: [1, 0, 0] };
    expect(esUnionDeMecanismo(entreBloques, g, def)).toBe(true);
    expect(esUnionDeMecanismo(entreRuedas, g, def)).toBe(true);
  });

  for (const desdeRueda of [false, true]) {
    it(`fuera del banco y sin «Mecanismos en vivo», el carro con ruedas de «Unir» (${desdeRueda ? 'rueda primero' : 'chasis primero'}) anda como el de catálogo`, () => {
      const ref = banco(CARRO_EJEMPLO);
      const b = banco(carroConUnir(desdeRueda));
      expect(ruedasDe(b)).toEqual(['r1', 'r2', 'r3', 'r4']);
      expect(b.sim.mecanismosQuedanRigidos).toBe(false);
      const cuerpos0 = cuerposDe(b);
      ref.correr(240, { acelerar: 1 });
      b.correr(240, { acelerar: 1 });
      expect(b.velAdelante).toBeGreaterThan(5);
      expect(b.velAdelante).toBeGreaterThan(0.95 * ref.velAdelante);
      // No se soltó: los mismos cuerpos, el chasis a la altura del de catálogo y las ruedas girando.
      expect(cuerposDe(b)).toBe(cuerpos0);
      expect(Math.abs(b.posicion.y - ref.posicion.y)).toBeLessThan(0.05);
      expect(b.ultimo.ruedas.every((r) => r.enSuelo)).toBe(true);
      expect((b.sim as unknown as { ruedas: { omega: number }[] }).ruedas.every((r) => Math.abs(r.omega) > 1)).toBe(true);
      b.correr(240, { frenar: true });
      expect(Math.abs(b.velAdelante)).toBeLessThan(0.5);
    });
  }

  it('una rueda unida con «Unir» a unos centímetros del chasis (sin tocarlo) también gira y no se suelta', () => {
    const b = banco(carroConUnir(false, 0.05));
    expect(ruedasDe(b)).toEqual(['r1', 'r2', 'r3', 'r4']);
    const cuerpos0 = cuerposDe(b);
    b.correr(240, { acelerar: 1 });
    expect(b.velAdelante).toBeGreaterThan(5);
    expect(cuerposDe(b)).toBe(cuerpos0);
    expect(b.posicion.y).toBeGreaterThan(0);
    expect(b.posicion.y).toBeLessThan(0.6);
  });

  it('la ayuda de «Unir» dice que la rueda gira al probar; la de otra bisagra sigue diciendo «Mecanismos en vivo»', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    g.uniones = g.uniones.filter((u) => u.b.pieza !== 'r1');
    const h = new HerramientaUnir();
    h.tocar(g, def, { pieza: 'b1', punto: new Vector3(0.5, 0.25, 0.5), normal: new Vector3(1, 0, 0) });
    h.tocar(g, def, { pieza: 'r1', punto: new Vector3(0.625, 0.25, 0.5), normal: new Vector3(1, 0, 0) });
    const e = h.estado(g, def);
    expect(e.puede).toBe(true);
    expect(e.ayuda).toContain('Gira como rueda también al probar el vehículo.');
    const h2 = new HerramientaUnir();
    h2.tocar(g, def, { pieza: 'b1', punto: new Vector3(0.25, 0.5, 0.5), normal: new Vector3(0, 1, 0) });
    h2.tocar(g, def, { pieza: 'b3', punto: new Vector3(0.25, 0.5, 0), normal: new Vector3(0, 1, 0) });
    expect(h2.estado(g, def).ayuda).toContain('solo con «Mecanismos en vivo»');
  });
});
