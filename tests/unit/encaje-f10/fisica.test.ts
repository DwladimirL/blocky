// F10 · BL-T10-ENCAJE (criterio 14): la física con uniones en un punto libre. Un carro armado con encaje sobre un chasis esculpido avanza sin soltarse.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Banco, CARRO_EJEMPLO, def, ESCENARIO_PLANO, iniciarRapier } from '../carro/ayudas';
import { CARRO_CHASIS_ESCULPIDO_F10, CHASIS_CUNA_ESCULPIDO_F10, UNION_FIJA_LIBRE_F10, UNION_RUEDA_LIBRE_F10 } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { PUNTO_LIBRE } from '../../../src/contratos/vehiculo';
import { candidataEnSuperficie, superficieBajoRayo } from '../../../src/editor/encaje-superficie';
import { esUnionDeMecanismo } from '../../../src/fisica/simulacion';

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
/** Las ruedas que la física arma como ruedas (con su suspensión): una rueda que quedó rígida o suelta no está. */
const ruedasDe = (b: Banco) => (b.sim as unknown as { ruedas: { uid: string }[] }).ruedas.map((r) => r.uid).sort();

/** El carro de ejemplo con `b1` y `b2` en cuña y sin ruedas: las ruedas se ponen con el encaje. */
function chasisSinRuedas(): GrafoVehiculo {
  const cuna = (p: PiezaColocada): PiezaColocada => ({ ...structuredClone(CHASIS_CUNA_ESCULPIDO_F10), uid: p.uid, posicion: [...p.posicion] });
  const piezas = CARRO_EJEMPLO.piezas.filter((p) => p.tipo !== 'rueda').map((p) => (p.uid === 'b1' || p.uid === 'b2' ? cuna(p) : structuredClone(p)));
  return {
    ...structuredClone(CARRO_EJEMPLO),
    nombre: 'Carro armado con encaje',
    piezas,
    uniones: CARRO_EJEMPLO.uniones.filter((u) => u.tipo !== 'bisagra').map((u) => structuredClone(u)),
    controles: CARRO_EJEMPLO.controles.filter((c) => c.pieza === 'm1').map((c) => ({ ...c })),
  };
}

/** Pone una rueda con el encaje en el punto del costado que toca un rayo horizontal (lejos de los puntos fijos: z = ±0,4, no ±0,5). */
function ponerRueda(g: GrafoVehiculo, lado: 1 | -1, z: number): GrafoVehiculo {
  const sup = superficieBajoRayo(g, def, { origen: [3 * lado, 0.25, z], dir: [-lado, 0, 0] })!;
  const c = candidataEnSuperficie(g, def, 'rueda', sup)!;
  expect(c.valida).toBe(true);
  expect(c.uniones[0]!.a.punto).toBe(PUNTO_LIBRE);
  return { ...g, piezas: [...g.piezas, c.pieza], uniones: [...g.uniones, ...c.uniones], controles: [...g.controles, ...c.controles] };
}

describe('física con uniones en un punto libre (D-90, criterio 14)', () => {
  it('una bisagra de rueda en un punto libre no es un mecanismo rígido; la de «Unir» sí', () => {
    expect(esUnionDeMecanismo(UNION_RUEDA_LIBRE_F10)).toBe(false);
    expect(esUnionDeMecanismo({ uid: 'u', tipo: 'bisagra', a: { pieza: 'a', punto: 'x+' }, b: { pieza: 'b', punto: 'eje' }, ancla: [0, 0, 0], eje: [1, 0, 0] })).toBe(true);
    expect(esUnionDeMecanismo(UNION_FIJA_LIBRE_F10)).toBe(false);
  });

  it('el carro del contrato (rueda y foco en puntos libres) anda como el de ejemplo: 4 ruedas, un solo cuerpo de chasis', () => {
    const ref = banco(CARRO_EJEMPLO);
    const b = banco(CARRO_CHASIS_ESCULPIDO_F10);
    expect(ruedasDe(b)).toEqual(['r1', 'r2', 'r3', 'r4']);
    // El foco unido por la fija libre va en el mismo cuerpo que el chasis.
    expect(b.sim.idChasis).toBeDefined();
    ref.correr(180, { acelerar: 1 });
    b.correr(180, { acelerar: 1 });
    expect(b.velAdelante).toBeGreaterThan(0.9 * ref.velAdelante);
    expect(Math.abs(b.posicion.y - ref.posicion.y)).toBeLessThan(0.05);
  });

  it('un carro de 4 ruedas armado con el encaje sobre un chasis esculpido avanza sin soltarse', () => {
    let g = chasisSinRuedas();
    g = ponerRueda(g, 1, 0.4);
    g = ponerRueda(g, -1, 0.4);
    g = ponerRueda(g, 1, -0.4);
    g = ponerRueda(g, -1, -0.4);
    const ruedas = g.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.uid).sort();
    expect(ruedas).toHaveLength(4);
    const b = banco(g);
    expect(ruedasDe(b)).toEqual(ruedas);
    const cuerpos0 = (b.sim as unknown as { cuerpos: unknown[] }).cuerpos.length;
    b.correr(240, { acelerar: 1 });
    expect(b.velAdelante).toBeGreaterThan(5);
    expect(b.posicion.z).toBeGreaterThan(5);
    // Nada se soltó: los mismos cuerpos y el chasis derecho (no volcó ni se hundió).
    expect((b.sim as unknown as { cuerpos: unknown[] }).cuerpos.length).toBe(cuerpos0);
    expect(b.posicion.y).toBeGreaterThan(0);
    expect(b.posicion.y).toBeLessThan(0.6);
    // Frena y queda quieto sobre sus ruedas.
    b.correr(240, { frenar: true });
    expect(Math.abs(b.velAdelante)).toBeLessThan(0.5);
  });
});
